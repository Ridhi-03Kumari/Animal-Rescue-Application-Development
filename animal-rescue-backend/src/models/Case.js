const mongoose = require('mongoose');

const caseSchema = new mongoose.Schema(
  {
    citizen: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null, // Nullable for guest reports
    },
    reporterName: {
      type: String,
      default: 'Anonymous Citizen',
    },
    reporterPhone: {
      type: String,
      default: '',
    },
    animalType: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    description: {
      type: String,
      default: '',
    },
    photoUrl: {
      type: String,
      default: '',
    },
    photoVerification: {
      verifiedByServer: { type: Boolean, default: false },
      verificationId: { type: String, default: '' },
      decision: {
        type: String,
        enum: ['NONE', 'ACCEPT', 'MANUAL_REVIEW'],
        default: 'NONE',
      },
      requiresManualReview: { type: Boolean, default: false },
      aiGenerationSuspicion: {
        type: String,
        enum: ['none', 'low', 'medium', 'high'],
        default: 'none',
      },
      animalDetected: { type: Boolean, default: false },
      animalType: { type: String, default: '' },
      animalCount: { type: Number, default: 0 },
      photographicImage: { type: Boolean, default: false },
      illustrationDetected: { type: Boolean, default: false },
      imageIntegrity: { type: String, default: '' },
      isDuplicateHash: { type: Boolean, default: false },
      duplicateCount: { type: Number, default: 0 },
      sha256: { type: String, default: '' },
      reason: { type: String, default: '' },
      model: { type: String, default: '' },
      verifiedAt: { type: Date, default: null },
    },
    location: {
      latitude: { type: Number, required: true },
      longitude: { type: Number, required: true },
      address: { type: String, default: '' },
    },
    urgency: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH'],
      default: 'MEDIUM',
    },
    status: {
      type: String,
      enum: [
        'reported',
        'assigned',
        'accepted',
        'on_the_way',
        'reached_location',
        'animal_picked_up',
        'at_shelter',
        'treatment_started',
        'completed',
        'cancelled',
      ],
      default: 'reported',
    },
    assignedRescuer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Rescuer',
      default: null,
    },
    timeline: [
      {
        status: { type: String, required: true },
        timestamp: { type: Date, default: Date.now },
        note: { type: String, default: '' },
        updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      },
    ],
    medicalNotes: {
      type: String,
      default: '',
    },
    treatment: {
      type: String,
      default: '',
    },
    // Safe advice shown to the citizen (kept so a repeated submit can show the same advice)
    guidance: {
      type: String,
      default: '',
    },
    // Sent by the app once per report form. If the same key arrives again (double tap, retry after a
    // timeout) the existing case is returned instead of creating a duplicate.
    clientRequestId: {
      type: String,
      default: undefined,
      index: { unique: true, sparse: true },
    },
  },
  { timestamps: true }
);

// Indexes supporting high-frequency application queries
caseSchema.index({ citizen: 1, createdAt: -1, _id: -1 });
caseSchema.index({ assignedRescuer: 1, createdAt: -1, _id: -1 });
caseSchema.index({ assignedRescuer: 1, status: 1 });
caseSchema.index({ status: 1, createdAt: -1, _id: -1 });
caseSchema.index({ 'timeline.status': 1 });

module.exports = mongoose.model('Case', caseSchema);
