const mongoose = require('mongoose');

const verifiedPhotoSchema = new mongoose.Schema(
  {
    verificationId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    url: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    publicId: {
      type: String,
      default: '',
    },
    storageProvider: {
      type: String,
      enum: ['cloudinary', 'local'],
      required: true,
    },
    sha256: {
      type: String,
      required: true,
      index: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    bytes: {
      type: Number,
      required: true,
    },
    width: {
      type: Number,
      default: null,
    },
    height: {
      type: Number,
      default: null,
    },
    hasExif: {
      type: Boolean,
      default: false,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    decision: {
      type: String,
      enum: ['ACCEPT', 'MANUAL_REVIEW'],
      required: true,
    },
    requiresManualReview: {
      type: Boolean,
      default: false,
    },
    aiGenerationSuspicion: {
      type: String,
      enum: ['none', 'low', 'medium', 'high'],
      default: 'none',
    },
    animalDetected: {
      type: Boolean,
      default: true,
    },
    animalType: {
      type: String,
      default: 'unknown',
    },
    animalCount: {
      type: Number,
      default: 1,
    },
    photographicImage: {
      type: Boolean,
      default: true,
    },
    illustrationDetected: {
      type: Boolean,
      default: false,
    },
    imageIntegrity: {
      type: String,
      default: 'valid',
    },
    reason: {
      type: String,
      default: '',
    },
    model: {
      type: String,
      default: '',
    },
    duplicateCount: {
      type: Number,
      default: 0,
    },
    isDuplicateHash: {
      type: Boolean,
      default: false,
    },
    usedByCaseId: {
      type: String,
      default: null,
    },
    consumedAt: {
      type: Date,
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expireAfterSeconds: 0 },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('VerifiedPhoto', verifiedPhotoSchema);
