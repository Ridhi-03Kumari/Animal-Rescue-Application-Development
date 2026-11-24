const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const VerifiedPhoto = require('../models/VerifiedPhoto');
const {
  isDbConnected,
  saveVerifiedPhoto,
  getVerifiedPhotoById,
  getVerifiedPhotoByUrl,
  countVerifiedPhotosBySha256,
  markVerifiedPhotoConsumed,
} = require('./devStore');

const UPLOAD_DIR = path.join(__dirname, '../../public/uploads');
const VERIFIED_PHOTO_TTL_MS = 24 * 60 * 60 * 1000;

// Ephemeral fallback key only for non-production runs lacking JWT_SECRET/PHOTO_VERIFICATION_SECRET.
const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString('hex');

const LOCAL_FILE_PATTERN = /^animal-\d+-\d+\.(jpe?g|png|webp|heic|heif)$/i;
const CLOUDINARY_PATH_PATTERN =
  /^\/([^/]+)\/image\/upload\/(?:v\d+\/)?animal_rescue\/reports\/rescue-\d+-\d+\.[a-z0-9]+$/i;

function getVerificationSecret() {
  const configured = process.env.PHOTO_VERIFICATION_SECRET || process.env.JWT_SECRET;
  if (configured && String(configured).trim().length >= 16) {
    return String(configured).trim();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('PHOTO_VERIFICATION_SECRET or JWT_SECRET is required in production');
  }
  return EPHEMERAL_DEV_SECRET;
}

/**
 * Structural host/path validation for photo URLs stored by routes/upload.js.
 * NOTE: URL shape alone never authorizes a report photo; DB/token verification is also required.
 */
function isSafeStorageUrlShape(photoUrl, { host } = {}) {
  if (typeof photoUrl !== 'string' || photoUrl.length === 0 || photoUrl.length > 500) return false;
  if (photoUrl.includes('..')) return false;

  let url;
  try {
    url = new URL(photoUrl, 'http://placeholder.invalid');
  } catch {
    return false;
  }

  if (url.hostname === 'res.cloudinary.com') {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const match = url.pathname.match(CLOUDINARY_PATH_PATTERN);
    return url.protocol === 'https:' && Boolean(cloudName) && Boolean(match) && match[1] === cloudName;
  }

  const isRelative = !/^[a-z][a-z0-9+.-]*:/i.test(photoUrl) && !photoUrl.startsWith('//');
  if (!isRelative && (!host || url.host !== host)) return false;

  const match = url.pathname.match(/^\/uploads\/([^/]+)$/);
  if (!match || !LOCAL_FILE_PATTERN.test(match[1])) return false;
  return fs.existsSync(path.join(UPLOAD_DIR, match[1]));
}

function signVerificationToken({ verificationId, sha256, url, decision, expiresAt }) {
  const payload = {
    v: 1,
    vId: verificationId,
    sha256,
    url,
    decision,
    exp: new Date(expiresAt).getTime(),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getVerificationSecret()).update(encoded).digest('base64url');
  return `v1.${encoded}.${sig}`;
}

function verifyTokenSignature(token) {
  if (typeof token !== 'string' || !token.startsWith('v1.')) {
    return { ok: false, reason: 'Invalid photo verification token format.' };
  }
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1] || !parts[2]) {
    return { ok: false, reason: 'Malformed photo verification token.' };
  }

  const [, encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getVerificationSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, reason: 'Photo verification token signature is invalid.' };
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload || !payload.vId || !payload.url || !payload.sha256 || !payload.exp) {
      return { ok: false, reason: 'Photo verification token payload is incomplete.' };
    }
    if (Date.now() > Number(payload.exp)) {
      return { ok: false, reason: 'Photo verification token has expired. Please upload the photo again.' };
    }
    return { ok: true, payload };
  } catch {
    return { ok: false, reason: 'Photo verification token could not be decoded.' };
  }
}

async function countPriorBySha256(sha256) {
  if (!sha256) return 0;
  if (isDbConnected()) {
    return VerifiedPhoto.countDocuments({ sha256 });
  }
  return countVerifiedPhotosBySha256(sha256);
}

/**
 * Records a verified photo upload in MongoDB / devStore and returns signed provenance metadata.
 */
async function recordVerifiedUpload({
  url,
  publicId = '',
  storageProvider,
  inspection,
  validationCheck,
  uploadedBy = null,
}) {
  const verificationId = new mongoose.Types.ObjectId().toString();
  const sha256 = (inspection && inspection.sha256) || crypto.createHash('sha256').update(url).digest('hex');
  const duplicateCount = await countPriorBySha256(sha256);
  const isDuplicateHash = duplicateCount >= 1;

  const assessment = validationCheck.assessment || {};
  let decision = validationCheck.status === 'manual_review' ? 'MANUAL_REVIEW' : 'ACCEPT';
  let requiresManualReview = decision === 'MANUAL_REVIEW';
  let reason = validationCheck.reason || '';

  if (isDuplicateHash) {
    decision = 'MANUAL_REVIEW';
    requiresManualReview = true;
    const dupNote = `Exact photo hash matched ${duplicateCount} prior upload(s); flagged for coordinator review.`;
    reason = reason ? `${reason} (${dupNote})` : dupNote;
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + VERIFIED_PHOTO_TTL_MS);

  const recordInput = {
    verificationId,
    url,
    publicId: publicId || '',
    storageProvider,
    sha256,
    mimeType: (inspection && inspection.detectedMime) || 'image/jpeg',
    bytes: (inspection && inspection.bytes) || 0,
    width: (inspection && inspection.width) || null,
    height: (inspection && inspection.height) || null,
    hasExif: Boolean(inspection && inspection.hasExif),
    uploadedBy: uploadedBy || null,
    decision,
    requiresManualReview,
    aiGenerationSuspicion: assessment.ai_generation_suspicion || 'none',
    animalDetected: assessment.animal_detected !== undefined ? Boolean(assessment.animal_detected) : true,
    animalType: assessment.animal_type || 'unknown',
    animalCount: Number.isInteger(assessment.animal_count) ? assessment.animal_count : 1,
    photographicImage:
      assessment.photographic_image !== undefined ? Boolean(assessment.photographic_image) : true,
    illustrationDetected: Boolean(assessment.illustration_detected),
    imageIntegrity: assessment.image_integrity || 'valid',
    reason,
    model: validationCheck.model || '',
    duplicateCount,
    isDuplicateHash,
    usedByCaseId: null,
    consumedAt: null,
    verifiedAt: now,
    expiresAt,
  };

  let saved;
  if (isDbConnected()) {
    saved = await VerifiedPhoto.create(recordInput);
  } else {
    saved = saveVerifiedPhoto(recordInput);
  }

  const verificationToken = signVerificationToken({
    verificationId,
    sha256,
    url,
    decision,
    expiresAt,
  });

  const verificationSummary = {
    verificationId,
    status: decision === 'MANUAL_REVIEW' ? 'manual_review' : 'valid',
    decision,
    requiresManualReview,
    animalDetected: recordInput.animalDetected,
    animalType: recordInput.animalType,
    animalCount: recordInput.animalCount,
    photographicImage: recordInput.photographicImage,
    aiGenerationSuspicion: recordInput.aiGenerationSuspicion,
    isDuplicateHash,
    duplicateCount,
    reason,
    model: recordInput.model,
    sha256,
  };

  return { record: saved, verificationToken, verificationSummary };
}

/**
 * Authoritatively verifies that a report photoUrl originated from /api/v1/upload,
 * has valid provenance, matches any supplied verificationToken, and has not already
 * been consumed by another report.
 */
async function verifyUploadedPhotoProvenance({ photoUrl, photoVerificationToken, host } = {}) {
  if (!isSafeStorageUrlShape(photoUrl, { host })) {
    return {
      ok: false,
      reason: 'Invalid image. Only animal photos uploaded and verified through the app are accepted.',
    };
  }

  let tokenPayload = null;
  if (photoVerificationToken !== undefined && photoVerificationToken !== null && photoVerificationToken !== '') {
    const tokenResult = verifyTokenSignature(photoVerificationToken);
    if (!tokenResult.ok) {
      return { ok: false, reason: tokenResult.reason };
    }
    tokenPayload = tokenResult.payload;
    if (tokenPayload.url !== photoUrl) {
      return {
        ok: false,
        reason: 'Photo verification mismatch: supplied URL does not match verified upload.',
      };
    }
  }

  let record;
  if (isDbConnected()) {
    record = tokenPayload
      ? await VerifiedPhoto.findOne({ verificationId: tokenPayload.vId }).lean()
      : await VerifiedPhoto.findOne({ url: photoUrl }).lean();
  } else {
    record = tokenPayload ? getVerifiedPhotoById(tokenPayload.vId) : getVerifiedPhotoByUrl(photoUrl);
  }

  if (!record) {
    return {
      ok: false,
      reason: 'Unverified photo URL. Please upload the animal photograph through the app first.',
    };
  }

  if (record.url !== photoUrl) {
    return {
      ok: false,
      reason: 'Photo substitution rejected: image URL does not match server verification record.',
    };
  }

  if (tokenPayload && record.sha256 !== tokenPayload.sha256) {
    return {
      ok: false,
      reason: 'Photo verification digest mismatch.',
    };
  }

  if (record.expiresAt && new Date(record.expiresAt).getTime() < Date.now()) {
    return {
      ok: false,
      reason: 'Photo verification has expired. Please upload the photo again.',
    };
  }

  if (record.usedByCaseId) {
    return {
      ok: false,
      reason: 'This verified photo has already been attached to another emergency report.',
    };
  }

  return { ok: true, record };
}

async function markPhotoConsumed(verificationId, caseId) {
  if (!verificationId || !caseId) return null;
  if (isDbConnected()) {
    return VerifiedPhoto.findOneAndUpdate(
      { verificationId, usedByCaseId: null },
      { $set: { usedByCaseId: String(caseId), consumedAt: new Date() } },
      { new: true }
    );
  }
  return markVerifiedPhotoConsumed(verificationId, caseId);
}

function buildCasePhotoVerification(record) {
  if (!record) {
    return {
      verifiedByServer: false,
      verificationId: '',
      decision: 'NONE',
      requiresManualReview: false,
      aiGenerationSuspicion: 'none',
      animalDetected: false,
      animalType: '',
      animalCount: 0,
      photographicImage: false,
      illustrationDetected: false,
      imageIntegrity: '',
      isDuplicateHash: false,
      duplicateCount: 0,
      sha256: '',
      reason: '',
      model: '',
      verifiedAt: null,
    };
  }

  return {
    verifiedByServer: true,
    verificationId: String(record.verificationId || ''),
    decision: record.decision === 'MANUAL_REVIEW' ? 'MANUAL_REVIEW' : 'ACCEPT',
    requiresManualReview: Boolean(record.requiresManualReview),
    aiGenerationSuspicion: record.aiGenerationSuspicion || 'none',
    animalDetected: Boolean(record.animalDetected),
    animalType: String(record.animalType || 'unknown'),
    animalCount: Number.isInteger(record.animalCount) ? record.animalCount : 1,
    photographicImage: Boolean(record.photographicImage),
    illustrationDetected: Boolean(record.illustrationDetected),
    imageIntegrity: String(record.imageIntegrity || 'valid'),
    isDuplicateHash: Boolean(record.isDuplicateHash),
    duplicateCount: Number(record.duplicateCount) || 0,
    sha256: String(record.sha256 || ''),
    reason: String(record.reason || ''),
    model: String(record.model || ''),
    verifiedAt: record.verifiedAt || new Date(),
  };
}

module.exports = {
  isCheckedPhotoUrl: isSafeStorageUrlShape,
  isSafeStorageUrlShape,
  recordVerifiedUpload,
  verifyUploadedPhotoProvenance,
  markPhotoConsumed,
  buildCasePhotoVerification,
};
