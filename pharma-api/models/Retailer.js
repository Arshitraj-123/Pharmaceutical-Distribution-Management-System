const mongoose = require('mongoose');

const RetailerSchema = new mongoose.Schema({
  name: { type: String, required: true },
  city: { type: String },
  beat: { type: String },
  gstin: { type: String },
  drugLicense: { type: String },
  licenseExpiry: { type: Date },
  creditLimit: { type: Number, default: 0 },
  creditDays: { type: Number, default: 0 },
  tier: { type: String, default: 'Standard' },
  status: { type: String, default: 'Pending_KYC' },
  outstandingBalance: { type: Number, default: 0 },
  shopName: { type: String },
  addressLine1: { type: String },
  addressLine2: { type: String },
  state: { type: String },
  pinCode: { type: String },
  deliveryPhone: { type: String }
}, { timestamps: true });

// Indexes for fast aggregations
RetailerSchema.index({ status: 1 });
RetailerSchema.index({ licenseExpiry: 1 });

module.exports = mongoose.model('Retailer', RetailerSchema);
