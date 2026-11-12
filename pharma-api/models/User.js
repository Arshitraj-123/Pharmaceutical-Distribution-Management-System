const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String }, // Optional for Google-only users
  phone: { type: String },
  empId: { type: String },
  role: { type: String },
  branch: { type: String },
  status: { type: String, default: 'Pending_KYC' },
  deactivatedAt: { type: Date },
  deactivatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  failedLoginAttempts: { type: Number, default: 0 },
  lockedUntil: { type: Date },
  failedResetAttempts: { type: Number, default: 0 },
  resetLockedUntil: { type: Date },
  retailerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Retailer' },
  googleId: { type: String, sparse: true, index: true },
  authProvider: { type: String, enum: ['local', 'google', 'both'], default: 'local' },
  profilePhoto: { type: String },
  address: { type: String },
  shopName: { type: String },
  addressLine1: { type: String },
  addressLine2: { type: String },
  city: { type: String },
  state: { type: String },
  pinCode: { type: String },
  deliveryPhone: { type: String },
  isVerified: { type: Boolean, default: false },
  securityQuestion1: { type: String },
  securityAnswer1: { type: String },
  securityQuestion2: { type: String },
  securityAnswer2: { type: String },
  resetToken: { type: String },
  resetTokenExpiry: { type: Date }
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
