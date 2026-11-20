const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    phone: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: ['citizen', 'rescuer', 'coordinator', 'admin'],
      required: true,
      default: 'citizen',
    },
    profilePhotoUrl: { type: String, default: '' },
    fcmToken: { type: String, default: null },
    resetPasswordTokenHash: { type: String, default: null },
    resetPasswordExpires: { type: Date, default: null },
  },
  { timestamps: true }
);

userSchema.index({ fcmToken: 1 }, { sparse: true });

module.exports = mongoose.model('User', userSchema);
