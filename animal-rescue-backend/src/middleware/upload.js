const multer = require('multer');
const path = require('path');
const { normalizeMimeType } = require('../utils/imageInspector');

// Memory storage keeps uploaded files in RAM as a Buffer, allowing direct streaming
// to Cloudinary without creating temporary artifacts on the server filesystem.
const storage = multer.memoryStorage();

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp|heic|heif)$/i;

const MIME_TO_DEFAULT_EXT = {
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'image/jpeg': '.jpg',
};

const fileFilter = (req, file, cb) => {
  const mime = normalizeMimeType(file.mimetype || '');
  if (mime) {
    file.mimetype = mime;
  }
  const ext = path.extname(file.originalname || '').toLowerCase();

  // 1. Strict MIME type validation (camera photo formats only; rejects GIF, PDF, SVG, etc.)
  if (!mime || !ALLOWED_MIME_TYPES.has(mime)) {
    return cb(
      new Error(
        `Invalid MIME type: "${mime || 'unknown'}". Only JPEG, PNG, WEBP, and HEIC/HEIF camera images are allowed.`
      )
    );
  }

  // 2. Extension validation & safe Android content URI normalization
  if (ext) {
    if (!ALLOWED_EXTENSIONS.test(ext)) {
      return cb(
        new Error(
          `Invalid file extension: "${ext}". Only .jpg, .jpeg, .png, .webp, .heic, and .heif extensions are allowed.`
        )
      );
    }
  } else {
    // Android ContentProvider URIs may submit extensionless filenames (e.g. "1000000034").
    // Safely append the legitimate extension matching the normalized MIME type.
    const derivedExt = MIME_TO_DEFAULT_EXT[mime] || '.jpg';
    file.originalname = `${file.originalname || 'rescue-photo'}${derivedExt}`;
  }

  return cb(null, true);
};

const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
    files: 1,
  },
  fileFilter,
});

module.exports = upload;
