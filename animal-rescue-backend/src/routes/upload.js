const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const upload = require('../middleware/upload');
const { optionalProtect } = require('../middleware/auth');
const { uploadLimiter } = require('../middleware/rateLimiter');
const { isConfigured, uploadToCloudinary } = require('../config/cloudinary');
const { inspectImageBuffer } = require('../utils/imageInspector');
const { recordVerifiedUpload } = require('../utils/checkedPhoto');
// Used as imageValidation.validateAnimalPhoto(...) (not destructured) so tests can replace it
const imageValidation = require('../services/imageValidationService');

const INVALID_IMAGE_MESSAGE =
  'Invalid image. Please upload a real camera photograph of the animal (not a drawing, cartoon, screenshot, AI artwork, or non-animal image).';

// POST /api/v1/upload (Single photo upload)
// Sequence: Multer -> Binary signature/container validation -> Gemini Vision verification ->
// Cloudinary / dev storage -> Server-side VerifiedPhoto provenance record.
// Anything invalid or unverified is refused BEFORE touching Cloudinary or local disk.
router.post('/', uploadLimiter, optionalProtect, (req, res, next) => {
  upload.single('photo')(req, res, async (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            error: 'File too large: The selected image exceeds the maximum allowed size of 10 MB.',
            code: 'INVALID_IMAGE',
          });
        }
        return res.status(400).json({ error: `Upload error: ${err.message}` });
      }
      return res.status(400).json({ error: err.message, code: 'INVALID_IMAGE' });
    }

    try {
      if (!req.file) {
        return res.status(400).json({
          error: 'Missing file: Please provide an image file under the field "photo".',
        });
      }

      // 0a. Deterministic binary container + file signature validation BEFORE Gemini or Cloudinary
      const inspection = inspectImageBuffer(req.file.buffer, req.file.mimetype);
      if (!inspection.ok) {
        return res.status(422).json({
          error: INVALID_IMAGE_MESSAGE,
          code: 'INVALID_IMAGE',
          decision: 'REJECT',
          reason: inspection.errorReason,
        });
      }

      // 0b. AI + forensic metadata animal-photo check
      const check = await imageValidation.validateAnimalPhoto({
        buffer: req.file.buffer,
        mimeType: inspection.detectedMime,
      });

      if (check.status === 'invalid') {
        return res.status(422).json({
          error: INVALID_IMAGE_MESSAGE,
          code: 'INVALID_IMAGE',
          decision: 'REJECT',
          reason: check.reason,
        });
      }

      if (check.status !== 'valid' && check.status !== 'manual_review') {
        return res.status(503).json({
          error: 'We could not check the photo right now. Please try again in a moment.',
          code: 'IMAGE_CHECK_UNAVAILABLE',
          decision: 'UNAVAILABLE',
        });
      }

      const uploadedBy = req.user ? req.user.id : null;
      const isManualReview = check.status === 'manual_review' || check.requiresManualReview === true;

      // 1. Production / Configured: Stream directly to Cloudinary ONLY after passing check
      if (isConfigured) {
        try {
          const result = await uploadToCloudinary(req.file.buffer, {
            public_id: `rescue-${Date.now()}-${Math.round(Math.random() * 1e6)}`,
            tags: isManualReview ? ['animal-rescue', 'manual-review'] : ['animal-rescue', 'verified'],
          });

          const provenance = await recordVerifiedUpload({
            url: result.secure_url,
            publicId: result.public_id,
            storageProvider: 'cloudinary',
            inspection,
            validationCheck: check,
            uploadedBy,
          });

          return res.status(201).json({
            success: true,
            message: provenance.verificationSummary.requiresManualReview
              ? 'Photo uploaded and flagged for coordinator review'
              : 'Photo verified and uploaded successfully to Cloudinary',
            url: result.secure_url,
            publicId: result.public_id,
            format: result.format,
            bytes: result.bytes,
            verificationToken: provenance.verificationToken,
            verification: provenance.verificationSummary,
          });
        } catch (cloudinaryErr) {
          const errorMsg = String(cloudinaryErr.message || '');
          const isAuthError = /api_key|signature|credentials|unauthorized|must supply/i.test(errorMsg);

          console.error('[CLOUDINARY ERROR]', isAuthError ? 'Authentication failure' : errorMsg);

          if (process.env.NODE_ENV === 'production') {
            if (isAuthError) {
              return res.status(502).json({
                error: 'Cloudinary authentication failure: Invalid or expired storage credentials.',
              });
            }
            return res.status(502).json({
              error: 'Cloudinary upload failure: Storage service unavailable. Please try again.',
            });
          }

          console.warn(
            '[UPLOAD DEV FALLBACK] Cloudinary failed. Falling back to local disk storage for development testing.'
          );
        }
      }

      // 2. Production safety guard: Refuse unconfigured storage in production
      if (process.env.NODE_ENV === 'production') {
        return res.status(503).json({
          error: 'Cloudinary photo storage is required in production but not configured.',
        });
      }

      // 3. Development / Test fallback: Save verified buffer to public/uploads
      const uploadDir = path.join(__dirname, '../../public/uploads');
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }

      const ext = `.${inspection.extension || 'jpg'}`;
      const filename = `animal-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
      fs.writeFileSync(path.join(uploadDir, filename), req.file.buffer);

      const relativeUrl = `/uploads/${filename}`;
      const fullUrl = `${req.protocol}://${req.get('host')}${relativeUrl}`;

      const provenance = await recordVerifiedUpload({
        url: fullUrl,
        publicId: filename,
        storageProvider: 'local',
        inspection,
        validationCheck: check,
        uploadedBy,
      });

      return res.status(201).json({
        success: true,
        message: provenance.verificationSummary.requiresManualReview
          ? 'Photo uploaded (local dev fallback) and flagged for coordinator review'
          : 'Photo uploaded successfully (local dev fallback)',
        filename,
        url: fullUrl,
        path: relativeUrl,
        verificationToken: provenance.verificationToken,
        verification: provenance.verificationSummary,
      });
    } catch (handlerErr) {
      next(handlerErr);
    }
  });
});

module.exports = router;
