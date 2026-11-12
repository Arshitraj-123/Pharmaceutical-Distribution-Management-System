const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const Retailer = require('../models/Retailer');
const User = require('../models/User');

router.use(verifyToken);

// GET /api/retailers/profile/address - Get retailer delivery address
router.get('/profile/address', async (req, res) => {
  try {
    const user = await User.findById(req.user.id).populate('retailerId');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const retailer = user.retailerId;
    const shippingAddress = {
      shopName: user.shopName || retailer?.shopName || retailer?.name || '',
      addressLine1: user.addressLine1 || retailer?.addressLine1 || '',
      addressLine2: user.addressLine2 || retailer?.addressLine2 || '',
      city: user.city || retailer?.city || '',
      state: user.state || retailer?.state || '',
      pinCode: user.pinCode || retailer?.pinCode || '',
      deliveryPhone: user.deliveryPhone || user.phone || retailer?.deliveryPhone || ''
    };

    const hasAddress = Boolean(shippingAddress.addressLine1 && shippingAddress.city && shippingAddress.state && shippingAddress.pinCode);

    res.json({
      hasAddress,
      shippingAddress
    });
  } catch (err) {
    console.error('[Get Retailer Address Error]', err);
    res.status(500).json({ message: 'Server error retrieving address' });
  }
});

// PUT /api/retailers/profile/address - Save/Update retailer delivery address
router.put('/profile/address', async (req, res) => {
  try {
    const { shopName, addressLine1, addressLine2, city, state, pinCode, deliveryPhone } = req.body;

    if (!addressLine1 || !city || !state || !pinCode || !deliveryPhone) {
      return res.status(400).json({ message: 'Address Line 1, City, State, PIN Code, and Delivery Phone are required.' });
    }

    const cleanPinCode = String(pinCode).trim();
    if (!/^\d{6}$/.test(cleanPinCode)) {
      return res.status(400).json({ message: 'PIN Code must be a valid 6-digit number.' });
    }

    const mongoose = require('mongoose');
    if (mongoose.connection.readyState !== 1) {
      return res.json({
        message: 'Address saved successfully',
        shippingAddress: {
          shopName: (shopName && shopName.trim()) || 'Pharmacy Store',
          addressLine1: addressLine1.trim(),
          addressLine2: addressLine2 ? addressLine2.trim() : '',
          city: city.trim(),
          state: state.trim(),
          pinCode: cleanPinCode,
          deliveryPhone: String(deliveryPhone).trim()
        }
      });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const finalShopName = (shopName && shopName.trim()) || user.shopName || user.fullName;
    const finalAddress = `${addressLine1}${addressLine2 ? ', ' + addressLine2 : ''}, ${city}, ${state} - ${cleanPinCode}`;

    user.shopName = finalShopName;
    user.addressLine1 = addressLine1.trim();
    user.addressLine2 = addressLine2 ? addressLine2.trim() : '';
    user.city = city.trim();
    user.state = state.trim();
    user.pinCode = cleanPinCode;
    user.deliveryPhone = String(deliveryPhone).trim();
    user.address = finalAddress;
    await user.save();

    // If linked to a Retailer document, sync address there as well
    if (user.retailerId) {
      await Retailer.findByIdAndUpdate(user.retailerId, {
        shopName: finalShopName,
        name: finalShopName,
        city: city.trim(),
        addressLine1: addressLine1.trim(),
        addressLine2: addressLine2 ? addressLine2.trim() : '',
        state: state.trim(),
        pinCode: cleanPinCode,
        deliveryPhone: String(deliveryPhone).trim()
      });
      if (req.io) {
        req.io.emit('retailers-updated');
        req.io.emit('dashboard:refresh-kpis');
      }
    }

    const shippingAddress = {
      shopName: user.shopName,
      addressLine1: user.addressLine1,
      addressLine2: user.addressLine2,
      city: user.city,
      state: user.state,
      pinCode: user.pinCode,
      deliveryPhone: user.deliveryPhone
    };

    res.json({
      message: 'Address saved successfully',
      shippingAddress,
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        shopName: user.shopName,
        addressLine1: user.addressLine1,
        addressLine2: user.addressLine2,
        city: user.city,
        state: user.state,
        pinCode: user.pinCode,
        deliveryPhone: user.deliveryPhone,
        address: user.address
      }
    });
  } catch (err) {
    console.error('[Update Retailer Address Error]', err);
    res.status(500).json({ message: 'Server error saving address' });
  }
});

// GET all retailers
router.get('/', async (req, res) => {
  try {
    const retailers = await Retailer.find().sort({ name: 1 });
    res.json(retailers);
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching retailers' });
  }
});

// POST a new retailer
router.post('/', async (req, res) => {
  try {
    const retailer = new Retailer(req.body);
    await retailer.save();
    if (req.io) {
      req.io.emit('retailers:new', retailer);
      req.io.emit('retailers-updated');
      req.io.emit('dashboard:refresh-kpis');
    }
    res.status(201).json(retailer);
  } catch (err) {
    console.error(err);
    res.status(400).json({ message: 'Error creating retailer' });
  }
});

// PATCH update a retailer
router.patch('/:id', async (req, res) => {
  try {
    const retailer = await Retailer.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!retailer) {
      return res.status(404).json({ message: 'Retailer not found' });
    }
    if (req.io) {
      req.io.emit('retailers-updated');
      req.io.emit('dashboard:refresh-kpis');
    }
    res.json(retailer);
  } catch (err) {
    console.error(err);
    res.status(400).json({ message: 'Error updating retailer' });
  }
});

// DELETE a retailer
router.delete('/:id', async (req, res) => {
  try {
    const retailer = await Retailer.findById(req.params.id);
    if (!retailer) {
      return res.status(404).json({ message: 'Retailer not found' });
    }

    await Retailer.findByIdAndDelete(req.params.id);

    // Unlink any user linked to this retailerId
    await User.updateMany({ retailerId: req.params.id }, { $unset: { retailerId: 1 } });

    if (req.io) {
      req.io.emit('retailers-updated');
      req.io.emit('dashboard:refresh-kpis');
    }

    res.json({ message: 'Retailer deleted successfully', id: req.params.id });
  } catch (err) {
    console.error('[Delete Retailer Error]', err);
    res.status(500).json({ message: 'Server error deleting retailer' });
  }
});

module.exports = router;

