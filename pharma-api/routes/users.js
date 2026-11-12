const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { verifyToken } = require('../middleware/auth');
const { requireRole } = require('../middleware/requireRole');
const User = require('../models/User');
const Retailer = require('../models/Retailer');
const { logAction } = require('../utils/audit');
const { body } = require('express-validator');
const { validate } = require('../middleware/validate');

// ── PUBLIC/RETAILER ENDPOINTS (authenticated, any role) ─────────────────
router.use(verifyToken);

// GET /api/users/me - Returns full profile of authenticated user
router.get('/me', async (req, res) => {
  try {
    const mongoose = require('mongoose');
    if (mongoose.connection.readyState !== 1) {
      return res.json({
        _id: req.user.id,
        id: req.user.id,
        email: req.user.email,
        fullName: req.user.name || req.user.email?.split('@')[0] || 'Retailer',
        role: req.user.role || 'Retailer',
        isVerified: true,
        status: 'Active',
        authProvider: req.user.authProvider || 'google'
      });
    }

    const user = await User.findById(req.user.id)
      .select('-password -securityAnswer1 -securityAnswer2 -resetToken -resetTokenExpiry -failedLoginAttempts -lockedUntil -deactivatedAt -deactivatedBy')
      .populate('retailerId', 'name city status tier creditLimit outstandingBalance gstin drugLicense addressLine1 addressLine2 state pinCode deliveryPhone');

    if (!user) {
      return res.json({
        _id: req.user.id,
        id: req.user.id,
        email: req.user.email,
        role: req.user.role || 'Retailer',
        isVerified: true,
        status: 'Active'
      });
    }

    res.json(user);
  } catch (err) {
    console.warn('MongoDB query bypassed for /me:', err.message);
    res.json({
      _id: req.user.id,
      id: req.user.id,
      email: req.user.email,
      role: req.user.role || 'Retailer',
      isVerified: true,
      status: 'Active'
    });
  }
});

// PUT /api/users/me - Update safe profile fields
router.put('/me', [
  body('fullName').optional().notEmpty().withMessage('Full name cannot be empty'),
  body('phone').optional(),
  body('address').optional(),
  body('storeName').optional(),
  body('city').optional(),
  body('gstin').optional(),
  body('drugLicense').optional()
], validate, async (req, res) => {
  try {
    const { fullName, phone, address, profilePhoto, storeName, city, gstin, drugLicense, addressLine1, addressLine2, state, pinCode, deliveryPhone, shopName } = req.body;

    const mongoose = require('mongoose');
    if (mongoose.connection.readyState !== 1) {
      return res.json({
        fullName: fullName || req.user.name,
        phone,
        address,
        profilePhoto,
        shopName: shopName || storeName,
        addressLine1,
        addressLine2,
        city,
        state,
        pinCode,
        deliveryPhone,
        retailerId: {
          name: storeName || shopName || 'Pharmacy Store',
          city: city || 'Patna',
          gstin,
          drugLicense,
          addressLine1,
          addressLine2,
          state,
          pinCode,
          deliveryPhone
        }
      });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    if (fullName) user.fullName = fullName;
    if (phone !== undefined) user.phone = phone;
    if (address !== undefined) user.address = address;
    if (profilePhoto !== undefined) user.profilePhoto = profilePhoto;
    if (shopName || storeName) user.shopName = (shopName || storeName).trim();
    if (addressLine1 !== undefined) user.addressLine1 = addressLine1.trim();
    if (addressLine2 !== undefined) user.addressLine2 = addressLine2.trim();
    if (city !== undefined) user.city = city.trim();
    if (state !== undefined) user.state = state.trim();
    if (pinCode !== undefined) user.pinCode = String(pinCode).trim();
    if (deliveryPhone !== undefined) user.deliveryPhone = String(deliveryPhone).trim();

    await user.save();

    // If user does not have a linked Retailer store, auto-create one
    let updatedRetailer = null;
    const finalStoreName = (storeName || shopName || (user.fullName ? `${user.fullName} Pharmacy` : 'Pharmacy Store')).trim();
    if (!user.retailerId) {
      const newRetailer = await Retailer.create({
        name: finalStoreName,
        shopName: finalStoreName,
        city: (city || user.city || 'Patna').trim(),
        gstin: gstin?.trim() || '',
        drugLicense: drugLicense?.trim() || '',
        addressLine1: user.addressLine1 || '',
        addressLine2: user.addressLine2 || '',
        state: user.state || 'Bihar',
        pinCode: user.pinCode || '',
        deliveryPhone: user.deliveryPhone || user.phone || '',
        creditLimit: 0,
        outstandingBalance: 0,
        status: 'Active'
      });
      user.retailerId = newRetailer._id;
      await user.save();
      updatedRetailer = newRetailer;
      if (req.io) {
        req.io.emit('retailers:new', { _id: newRetailer._id, name: newRetailer.name });
        req.io.emit('retailers-updated');
        req.io.emit('dashboard:refresh-kpis');
      }
    } else {
      const retailerUpdates = {};
      if (finalStoreName) {
        retailerUpdates.name = finalStoreName;
        retailerUpdates.shopName = finalStoreName;
      }
      if (city && city.trim()) retailerUpdates.city = city.trim();
      if (gstin !== undefined) retailerUpdates.gstin = gstin.trim();
      if (drugLicense !== undefined) retailerUpdates.drugLicense = drugLicense.trim();
      if (addressLine1 !== undefined) retailerUpdates.addressLine1 = addressLine1.trim();
      if (addressLine2 !== undefined) retailerUpdates.addressLine2 = addressLine2.trim();
      if (state !== undefined) retailerUpdates.state = state.trim();
      if (pinCode !== undefined) retailerUpdates.pinCode = String(pinCode).trim();
      if (deliveryPhone !== undefined) retailerUpdates.deliveryPhone = String(deliveryPhone).trim();

      if (Object.keys(retailerUpdates).length > 0) {
        updatedRetailer = await Retailer.findByIdAndUpdate(
          user.retailerId,
          { $set: retailerUpdates },
          { new: true }
        );

        // Emit real-time sync to Admin Dashboard
        if (req.io) {
          req.io.emit('retailers-updated');
          req.io.emit('dashboard:refresh-kpis');
        }
      }
    }

    const userObj = user.toObject();
    delete userObj.password;
    delete userObj.failedLoginAttempts;
    delete userObj.lockedUntil;

    if (updatedRetailer) {
      userObj.retailerId = updatedRetailer;
    }

    logAction({ user: req.user.email, action: 'Updated own profile and store details', module: 'Users', ipAddress: req.ip });
    res.json(userObj);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error updating profile' });
  }
});

// ── ADMIN-ONLY ENDPOINTS ────────────────────────────────────────────────
router.use(requireRole('Super Admin', 'Admin', 'Manager', 'Operations Manager'));

// GET /api/users
router.get('/', async (req, res) => {
  try {
    const query = req.query.includeInactive === 'true' ? {} : { status: { $ne: 'Inactive' } };
    const users = await User.find(query).select('-password').sort({ createdAt: -1 });
    res.json(users);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT /api/users/profile
router.put('/profile', [
  body('email').optional().isEmail().withMessage('Invalid email format'),
  body('currentPassword').notEmpty().withMessage('Current password is required to save changes')
], validate, async (req, res) => {
  try {
    const { fullName, email, phone, branch, currentPassword, newPassword } = req.body;
    
    // Security Check: Verify current password
    if (!currentPassword) {
      return res.status(400).json({ message: 'Current password is required to save changes' });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Incorrect current password' });
    }

    // Update basic details
    if (fullName) user.fullName = fullName;
    if (email) user.email = email;
    if (phone !== undefined) user.phone = phone;
    if (branch) user.branch = branch;

    // Update password if requested
    if (newPassword) {
      const hashedPassword = await bcrypt.hash(newPassword, 12);
      user.password = hashedPassword;
    }

    await user.save();

    const userObj = user.toObject();
    delete userObj.password;
    
    logAction({ user: req.user.email, action: 'Updated their own profile', module: 'Users', ipAddress: req.ip });
    res.json(userObj);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error updating profile' });
  }
});

// POST /api/users
router.post('/', [
  body('email').isEmail().withMessage('Invalid email format'),
  body('fullName').notEmpty().withMessage('Full name is required'),
  body('role').notEmpty().withMessage('Role is required')
], validate, async (req, res) => {
  try {
    const { fullName, email, password, empId, role, branch } = req.body;
    
    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(400).json({ message: 'User already exists with this email' });
    }

    const hashedPassword = await bcrypt.hash(password || 'Welcome@123', 12);
    const user = await User.create({
      fullName,
      email,
      password: hashedPassword,
      empId,
      role,
      branch
    });

    const userObj = user.toObject();
    delete userObj.password;
    logAction({ user: req.user.email, action: `Created new user (${email})`, module: 'Users', ipAddress: req.ip });
    res.status(201).json(userObj);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT /api/users/:id
router.put('/:id', [
  body('fullName').optional().notEmpty().withMessage('Full name cannot be empty'),
  body('role').optional().notEmpty().withMessage('Role cannot be empty'),
  body('status').optional().isIn(['Active', 'Inactive']).withMessage('Invalid status')
], validate, async (req, res) => {
  try {
    const { fullName, role, branch, status } = req.body;
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { fullName, role, branch, status },
      { new: true }
    ).select('-password');
    
    if (!user) return res.status(404).json({ message: 'User not found' });
    logAction({ user: req.user.email, action: `Updated user profile (${user.email})`, module: 'Users', ipAddress: req.ip });
    res.json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// PATCH /api/users/:id/deactivate
router.patch('/:id/deactivate', async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { 
        status: 'Inactive',
        deactivatedAt: new Date(),
        deactivatedBy: req.user.id
      },
      { new: true }
    ).select('-password');

    if (!user) return res.status(404).json({ message: 'User not found' });
    logAction({ user: req.user.email, action: `Deactivated user (${user.email})`, module: 'Users', ipAddress: req.ip });
    res.json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
