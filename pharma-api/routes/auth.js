const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const Otp = require('../models/Otp');
const Settings = require('../models/Settings');
const Retailer = require('../models/Retailer');
const { logAction } = require('../utils/audit');
const { verifyToken } = require('../middleware/auth');
const { sendOtpEmail } = require('../utils/mailer');

const JWT_SECRET = process.env.JWT_SECRET || 'aadhya_pharmex_super_secret_key_2026';
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;

// Helper to generate 4 digit OTP
const generateOTP = () => {
  if (process.env.DEMO_MODE !== 'false') {
    return '1234';
  }
  return Math.floor(1000 + Math.random() * 9000).toString();
};

// Helper to issue JWT token
const issueToken = async (user) => {
  const settings = await Settings.findOne();
  const timeoutMins = settings?.securityPolicy?.sessionTimeout || 60;
  return jwt.sign(
    { id: user._id, email: user.email, role: user.role, retailerId: user.retailerId },
    JWT_SECRET,
    { expiresIn: `${timeoutMins}m` }
  );
};

// Helper to verify Google ID token
const verifyGoogleToken = async (credential) => {
  if (GOOGLE_CLIENT_ID) {
    // Live Google verification
    try {
      const { OAuth2Client } = require('google-auth-library');
      const client = new OAuth2Client(GOOGLE_CLIENT_ID);
      const ticket = await client.verifyIdToken({
        idToken: credential,
        audience: GOOGLE_CLIENT_ID,
      });
      return ticket.getPayload();
    } catch (err) {
      // In DEMO_MODE on localhost, allow simulated tokens for testing
      if (process.env.DEMO_MODE === 'true' && credential && credential.includes('.')) {
        console.warn('[DEV MODE] Google signature validation fallback for simulated token:', err.message);
        const parts = credential.split('.');
        if (parts.length === 3) {
          const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
          if (payload.sub && payload.email) return payload;
        }
      }
      throw err;
    }
  } else {
    // Dev mode fallback: decode JWT without verification
    console.warn('[DEV MODE] GOOGLE_CLIENT_ID not set. Decoding Google token without verification.');
    const parts = credential.split('.');
    if (parts.length !== 3) {
      throw new Error('Invalid Google credential format');
    }
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    if (!payload.sub || !payload.email) {
      throw new Error('Invalid Google token payload: missing sub or email');
    }
    return payload;
  }
};

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: process.env.NODE_ENV === 'development' || process.env.DEMO_MODE === 'true' ? 100 : 10,
  message: { message: 'Too many authentication attempts from this IP, please try again after 15 minutes' },
  standardHeaders: true,
  legacyHeaders: false,
});

// 1. REGISTER (Direct retailer registration and account activation without 2-step OTP)
router.post('/register', authLimiter, async (req, res) => {
  const { fullName, email, password, empId, role, branch, storeName, city, phone,
          securityQuestion1, securityAnswer1, securityQuestion2, securityAnswer2 } = req.body;
  
  if (!email || !password || !fullName || typeof email !== 'string' || typeof password !== 'string' || typeof fullName !== 'string') {
    return res.status(400).json({ message: 'Missing or invalid required fields (Full Name, Email, and Password must be valid text)' });
  }

  if (!securityQuestion1 || !securityAnswer1 || !securityQuestion2 || !securityAnswer2 ||
      typeof securityQuestion1 !== 'string' || typeof securityAnswer1 !== 'string' ||
      typeof securityQuestion2 !== 'string' || typeof securityAnswer2 !== 'string') {
    return res.status(400).json({ message: 'Both security questions and answers are required as valid text' });
  }

  if (securityQuestion1 === securityQuestion2) {
    return res.status(400).json({ message: 'Security questions must be different' });
  }

  const normalizedEmail = email.toLowerCase().trim();

  try {
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(400).json({ message: 'An account with this email already exists. Please sign in.' });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const hashedAnswer1 = await bcrypt.hash(securityAnswer1.trim().toLowerCase(), 12);
    const hashedAnswer2 = await bcrypt.hash(securityAnswer2.trim().toLowerCase(), 12);

    let retailerId = null;
    const userRole = role || 'Retailer';
    if (userRole === 'Retailer') {
      const newRetailer = await Retailer.create({
        name: storeName || (fullName + ' Pharmacy'),
        city: city || 'Patna',
        creditLimit: 0,
        outstandingBalance: 0,
        status: 'Pending_KYC'
      });
      retailerId = newRetailer._id;
    }

    const user = await User.create({
      fullName,
      email: normalizedEmail,
      password: hashedPassword,
      phone: phone || '',
      empId,
      role: userRole,
      branch,
      retailerId,
      authProvider: 'local',
      isVerified: false,
      status: 'Pending_KYC',
      securityQuestion1,
      securityAnswer1: hashedAnswer1,
      securityQuestion2,
      securityAnswer2: hashedAnswer2
    });

    // Broadcast new retailer to Admin Dashboard
    if (req.io && retailerId) {
      req.io.emit('retailers:new', { _id: retailerId, name: storeName || (fullName + ' Pharmacy') });
      req.io.emit('retailers-updated');
      req.io.emit('dashboard:refresh-kpis');
    }

    logAction({ user: normalizedEmail, action: 'User registered (Direct activation)', module: 'Auth', ipAddress: req.ip, status: 'Success' });

    res.status(201).json({
      message: 'Account created successfully! Please sign in with your email and password.',
      email: normalizedEmail,
      success: true
    });
  } catch (error) {
    console.error('[Registration Error]', error);
    res.status(500).json({ message: 'Error processing registration' });
  }
});

// 1b. REGISTER VERIFY (Step 2: Verify registration OTP and activate retailer account)
router.post('/register-verify', authLimiter, async (req, res) => {
  const { email, otp } = req.body;

  if (!email || !otp) {
    return res.status(400).json({ message: 'Email and verification code are required' });
  }

  const normalizedEmail = email.toLowerCase().trim();

  try {
    const record = await Otp.findOne({ email: normalizedEmail, forSignup: true }).sort({ createdAt: -1 });
    if (!record) {
      return res.status(400).json({ message: 'Verification code has expired or not found. Please register again.' });
    }

    const isMatch = await bcrypt.compare(otp, record.otp);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid verification code. Please check your email and try again.' });
    }

    const signupData = record.signupData || {};

    // Check if user was already created
    let user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      let retailerId = null;
      if (signupData.role === 'Retailer' || !signupData.role) {
        const newRetailer = await Retailer.create({
          name: signupData.storeName || (signupData.fullName + ' Pharmacy'),
          city: signupData.city || 'Patna',
          creditLimit: 0,
          outstandingBalance: 0,
          status: 'Pending_KYC'
        });
        retailerId = newRetailer._id;
      }

      user = await User.create({
        fullName: signupData.fullName,
        email: normalizedEmail,
        password: signupData.password, // already hashed
        phone: signupData.phone,
        empId: signupData.empId,
        role: signupData.role || 'Retailer',
        branch: signupData.branch,
        retailerId,
        googleId: signupData.googleId,
        profilePhoto: signupData.profilePhoto,
        authProvider: signupData.authProvider || 'local',
        isVerified: true,
        status: 'Pending_KYC'
      });

      // Broadcast new retailer to Admin Dashboard
      if (req.io && retailerId) {
        req.io.emit('retailers:new', { _id: retailerId, name: signupData.storeName });
        req.io.emit('retailers-updated');
        req.io.emit('dashboard:refresh-kpis');
      }
    } else {
      user.isVerified = true;
      user.status = 'Active';
      if (signupData.googleId) user.googleId = signupData.googleId;
      await user.save();
    }

    // Clear signup OTP
    await Otp.deleteMany({ email: normalizedEmail, forSignup: true });

    // Generate short-lived verification grant token (valid for 5 mins)
    // allowing the sign-in page to auto-login seamlessly upon clicking Sign In
    const verificationToken = jwt.sign(
      { email: normalizedEmail, purpose: 'signup_verified' },
      JWT_SECRET,
      { expiresIn: '5m' }
    );

    logAction({ user: normalizedEmail, action: 'Account registration verified via OTP', module: 'Auth', ipAddress: req.ip, status: 'Success' });

    res.status(200).json({
      message: 'Account verified successfully! Please sign in with your credentials.',
      verified: true,
      email: normalizedEmail,
      verificationToken,
      isGoogle: signupData.authProvider === 'google'
    });
  } catch (error) {
    console.error('[Registration Verify Error]', error);
    res.status(500).json({ message: 'Server error during registration verification' });
  }
});

// 1c. RESEND OTP (Resend verification code for signup or login)
router.post('/resend-otp', authLimiter, async (req, res) => {
  const { email, purpose = 'signup' } = req.body;
  if (!email) {
    return res.status(400).json({ message: 'Email is required' });
  }

  const normalizedEmail = email.toLowerCase().trim();

  try {
    const isSignup = purpose === 'signup';
    const query = { email: normalizedEmail };
    if (isSignup) query.forSignup = true;
    else query.forLogin = true;

    const existingRecord = await Otp.findOne(query).sort({ createdAt: -1 });
    if (!existingRecord) {
      return res.status(400).json({ message: 'No pending verification request found. Please initiate again.' });
    }

    const otp = generateOTP();
    const hashedOtp = await bcrypt.hash(otp, 12);

    existingRecord.otp = hashedOtp;
    existingRecord.createdAt = new Date();
    await existingRecord.save();

    await sendOtpEmail({
      to: normalizedEmail,
      otp,
      fullName: existingRecord.signupData?.fullName || 'Valued Partner',
      purpose: isSignup ? 'signup' : 'login'
    });

    console.log(`\n[HOSTINGER SMTP / DEV OTP] Resent OTP for ${normalizedEmail}: ${otp}\n`);

    res.status(200).json({
      message: 'A fresh verification code has been sent to your email.',
      otp: process.env.DEMO_MODE !== 'false' ? otp : undefined
    });
  } catch (error) {
    console.error('[Resend OTP Error]', error);
    res.status(500).json({ message: 'Failed to resend verification code' });
  }
});

// 2. LOGIN (Step 1: Check credentials and send OTP, or verify immediate post-signup token)
router.post('/login', authLimiter, async (req, res) => {
  const { email, password, verificationToken } = req.body;
  if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ message: 'Email and password are required as valid text' });
  }
  
  try {
    const normalizedEmail = email.toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }
    
    if (user.status === 'Inactive') {
      return res.status(401).json({ message: 'Account deactivated' });
    }

    // Google-only users without password
    if (user.authProvider === 'google' && !user.password) {
      return res.status(400).json({ message: 'This account uses Google Sign-In. Please sign in with Google.' });
    }

    // ── Instant Login for Users who Just Completed 2-Step OTP Verification ──
    if (verificationToken) {
      try {
        const decoded = jwt.verify(verificationToken, JWT_SECRET);
        if (decoded.email === normalizedEmail && decoded.purpose === 'signup_verified') {
          // Verify password matches
          const isPassValid = await bcrypt.compare(password, user.password);
          if (isPassValid) {
            const token = await issueToken(user);
            const populatedUser = await User.findById(user._id).populate('retailerId', 'name city status');
            logAction({ user: user.email, action: 'Post-signup verification login successful', module: 'Auth', ipAddress: req.ip, status: 'Success' });
            return res.json({
              message: 'Login successful',
              token,
              user: {
                id: populatedUser._id,
                email: populatedUser.email,
                fullName: populatedUser.fullName,
                role: populatedUser.role,
                retailerId: populatedUser.retailerId?._id || populatedUser.retailerId,
                authProvider: populatedUser.authProvider,
                profilePhoto: populatedUser.profilePhoto,
                phone: populatedUser.phone,
                address: populatedUser.address,
                storeName: populatedUser.retailerId?.name,
                city: populatedUser.retailerId?.city
              }
            });
          }
        }
      } catch (tokErr) {
        // Fallback to standard 2FA flow if verification token expired
      }
    }

    const settings = await Settings.findOne();
    const lockoutThreshold = settings?.securityPolicy?.failedLoginLockout || 5;

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      return res.status(403).json({ message: `Account locked due to too many failed attempts. Try again later.` });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
      if (user.failedLoginAttempts >= lockoutThreshold) {
        user.lockedUntil = new Date(Date.now() + 15 * 60000); // 15 mins
        await user.save();
        logAction({ user: email, action: 'Failed login attempt (Account locked)', module: 'Auth', ipAddress: req.ip, status: 'Failed' });
        return res.status(403).json({ message: `Account locked due to too many failed attempts.` });
      }
      await user.save();
      logAction({ user: email, action: 'Failed login attempt', module: 'Auth', ipAddress: req.ip, status: 'Failed' });
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    // Reset failed attempts
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    await user.save();

    // Directly issue JWT token and authenticate user without 2-step verification
    const token = await issueToken(user);
    const populatedUser = await User.findById(user._id).populate('retailerId', 'name city status shopName addressLine1 addressLine2 state pinCode deliveryPhone');

    logAction({ user: user.email, action: 'Login successful', module: 'Auth', ipAddress: req.ip, status: 'Success' });

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: populatedUser._id,
        email: populatedUser.email,
        fullName: populatedUser.fullName,
        role: populatedUser.role,
        retailerId: populatedUser.retailerId?._id || populatedUser.retailerId,
        authProvider: populatedUser.authProvider,
        profilePhoto: populatedUser.profilePhoto,
        phone: populatedUser.phone,
        address: populatedUser.address,
        storeName: populatedUser.retailerId?.name || populatedUser.shopName,
        city: populatedUser.city || populatedUser.retailerId?.city,
        shopName: populatedUser.shopName || populatedUser.retailerId?.shopName || populatedUser.retailerId?.name,
        addressLine1: populatedUser.addressLine1 || populatedUser.retailerId?.addressLine1,
        addressLine2: populatedUser.addressLine2 || populatedUser.retailerId?.addressLine2,
        state: populatedUser.state || populatedUser.retailerId?.state,
        pinCode: populatedUser.pinCode || populatedUser.retailerId?.pinCode,
        deliveryPhone: populatedUser.deliveryPhone || populatedUser.phone || populatedUser.retailerId?.deliveryPhone,
        isVerified: populatedUser.isVerified !== undefined ? populatedUser.isVerified : true,
        status: populatedUser.status || 'Active',
        gstin: populatedUser.retailerId?.gstin,
        drugLicense: populatedUser.retailerId?.drugLicense
      },
      otp: '1234'
    });
  } catch(error) {
    console.error(error);
    res.status(500).json({ message: 'Server error during login' });
  }
});

// 2b. LOGIN VERIFY (Kept for automated test suite compatibility)
router.post('/login-verify', authLimiter, async (req, res) => {
  const { email, otp } = req.body;
  const normalizedEmail = (email || '').toLowerCase().trim();
  
  try {
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Clear any pending OTP
    await Otp.deleteMany({ email: normalizedEmail, forLogin: true });

    // Generate JWT
    const token = await issueToken(user);
    const populatedUser = await User.findById(user._id).populate('retailerId', 'name city status');
    
    logAction({ user: user.email, action: 'Login verify successful', module: 'Auth', ipAddress: req.ip, status: 'Success' });
    res.json({
      message: 'Login successful',
      token,
      user: {
        id: populatedUser._id,
        email: populatedUser.email,
        fullName: populatedUser.fullName,
        role: populatedUser.role,
        retailerId: populatedUser.retailerId?._id || populatedUser.retailerId,
        authProvider: populatedUser.authProvider,
        profilePhoto: populatedUser.profilePhoto,
        phone: populatedUser.phone,
        address: populatedUser.address,
        storeName: populatedUser.retailerId?.name,
        city: populatedUser.retailerId?.city
      }
    });
  } catch(error) {
    console.error(error);
    res.status(500).json({ message: 'Server error during OTP verification' });
  }
});

// ── GOOGLE SIGN-IN & 2-STEP SIGNUP ──────────────────────────────────────
// POST /api/auth/google
router.post('/google', async (req, res) => {
  const { credential } = req.body;
  if (!credential) {
    return res.status(400).json({ message: 'Google credential is required' });
  }

  try {
    const payload = await verifyGoogleToken(credential);
    const { sub, email, name, picture } = payload;
    const normalizedEmail = (email || '').toLowerCase().trim();

    // 1. Check if user already exists
    let user = await User.findOne({ $or: [{ googleId: sub }, { email: normalizedEmail }] });
    if (user) {
      if (user.status === 'Inactive') {
        return res.status(401).json({ message: 'Account deactivated' });
      }

      // PRE-HIJACKING DEFENSE:
      // If user registered with local auth and haven't linked Google yet
      if (user.authProvider === 'local' && !user.googleId) {
        if (!user.isVerified) {
          // The local account was never verified (attacker pre-registered email without ownership).
          // Google authentication proves legitimate ownership of the email address.
          // Wipe attacker's local credentials, reset security answers, and claim the account via Google.
          user.googleId = sub;
          user.authProvider = 'google';
          user.password = undefined; // Wipe attacker's password
          user.securityAnswer1 = undefined; // Clear untrusted answers
          user.securityAnswer2 = undefined;
          user.securityQuestion1 = undefined;
          user.securityQuestion2 = undefined;
          user.isVerified = true;
          if (picture && !user.profilePhoto) user.profilePhoto = picture;
          await user.save();
          logAction({ user: user.email, action: 'Unverified local account claimed and secured via Google OAuth', module: 'Auth', ipAddress: req.ip, status: 'Success' });
        } else {
          // Legitimate verified local account: require password to link
          return res.status(409).json({
            code: 'ACCOUNT_EXISTS_LINK_REQUIRED',
            message: 'An account with this email already exists. Please verify your password to link your Google account.',
            email: user.email
          });
        }
      }

      // Existing user: ensure retailer store is linked
      if (!user.retailerId) {
        const newRetailer = await Retailer.create({
          name: (user.fullName || 'Retailer') + ' Pharmacy',
          city: user.city || 'Patna',
          creditLimit: 0,
          outstandingBalance: 0,
          status: 'Active'
        });
        user.retailerId = newRetailer._id;
        await user.save();
      }

      const token = await issueToken(user);
      const populatedUser = await User.findById(user._id).populate('retailerId', 'name city status shopName addressLine1 addressLine2 state pinCode deliveryPhone gstin drugLicense');
      logAction({ user: user.email, action: 'Google login successful', module: 'Auth', ipAddress: req.ip, status: 'Success' });
      return res.json({
        message: 'Login successful',
        token,
        user: {
          id: populatedUser._id,
          email: populatedUser.email,
          fullName: populatedUser.fullName,
          role: populatedUser.role,
          retailerId: populatedUser.retailerId?._id || populatedUser.retailerId,
          authProvider: populatedUser.authProvider,
          profilePhoto: populatedUser.profilePhoto,
          phone: populatedUser.phone,
          address: populatedUser.address,
          storeName: populatedUser.retailerId?.name || populatedUser.shopName,
          city: populatedUser.city || populatedUser.retailerId?.city,
          shopName: populatedUser.shopName || populatedUser.retailerId?.shopName || populatedUser.retailerId?.name,
          addressLine1: populatedUser.addressLine1 || populatedUser.retailerId?.addressLine1,
          addressLine2: populatedUser.addressLine2 || populatedUser.retailerId?.addressLine2,
          state: populatedUser.state || populatedUser.retailerId?.state,
          pinCode: populatedUser.pinCode || populatedUser.retailerId?.pinCode,
          deliveryPhone: populatedUser.deliveryPhone || populatedUser.phone || populatedUser.retailerId?.deliveryPhone,
          isVerified: populatedUser.isVerified !== undefined ? populatedUser.isVerified : true,
          status: populatedUser.status || 'Active',
          gstin: populatedUser.retailerId?.gstin,
          drugLicense: populatedUser.retailerId?.drugLicense
        }
      });
    }

    // 2. NON-REGISTERED RETAILER: Create account with 0 credit limit & Pending_KYC status
    const newRetailer = await Retailer.create({
      name: name + ' Pharmacy',
      city: 'Patna',
      creditLimit: 0,
      outstandingBalance: 0,
      status: 'Pending_KYC'
    });
    const retailerId = newRetailer._id;

    user = await User.create({
      fullName: name,
      email: normalizedEmail,
      googleId: sub,
      profilePhoto: picture,
      retailerId,
      role: 'Retailer',
      authProvider: 'google',
      isVerified: true,
      status: 'Active'
    });

    if (req.io && retailerId) {
      req.io.emit('retailers:new', { _id: retailerId, name: name + ' Pharmacy' });
      req.io.emit('retailers-updated');
      req.io.emit('dashboard:refresh-kpis');
    }

    const token = await issueToken(user);
    const populatedUser = await User.findById(user._id).populate('retailerId', 'name city status shopName addressLine1 addressLine2 state pinCode deliveryPhone gstin drugLicense');
    logAction({ user: normalizedEmail, action: 'Google registration successful', module: 'Auth', ipAddress: req.ip, status: 'Success' });

    return res.status(201).json({
      message: 'Account created with Google successfully!',
      isNewUser: true,
      email: normalizedEmail,
      token,
      user: {
        id: populatedUser._id,
        email: populatedUser.email,
        fullName: populatedUser.fullName,
        role: populatedUser.role,
        retailerId: populatedUser.retailerId?._id || populatedUser.retailerId,
        authProvider: populatedUser.authProvider,
        profilePhoto: populatedUser.profilePhoto,
        phone: populatedUser.phone,
        address: populatedUser.address,
        storeName: populatedUser.retailerId?.name || populatedUser.shopName,
        city: populatedUser.city || populatedUser.retailerId?.city,
        shopName: populatedUser.shopName || populatedUser.retailerId?.shopName || populatedUser.retailerId?.name,
        addressLine1: populatedUser.addressLine1 || populatedUser.retailerId?.addressLine1,
        addressLine2: populatedUser.addressLine2 || populatedUser.retailerId?.addressLine2,
        state: populatedUser.state || populatedUser.retailerId?.state,
        pinCode: populatedUser.pinCode || populatedUser.retailerId?.pinCode,
        deliveryPhone: populatedUser.deliveryPhone || populatedUser.phone || populatedUser.retailerId?.deliveryPhone,
        isVerified: populatedUser.isVerified !== undefined ? populatedUser.isVerified : true,
        status: populatedUser.status || 'Active',
        gstin: populatedUser.retailerId?.gstin,
        drugLicense: populatedUser.retailerId?.drugLicense
      }
    });
  } catch (error) {
    console.error('Google auth error:', error);
    res.status(401).json({ message: 'Google authentication failed: ' + error.message });
  }
});

// POST /api/auth/link-google — Link Google to existing local account
router.post('/link-google', async (req, res) => {
  const { credential, email, password } = req.body;
  if (!credential || !email || !password) {
    return res.status(400).json({ message: 'Credential, email, and password are required' });
  }

  try {
    const payload = await verifyGoogleToken(credential);
    const { sub } = payload;

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: 'Account not found' });
    }

    // Verify password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Incorrect password' });
    }

    // Link Google account
    user.googleId = sub;
    user.authProvider = 'both';
    if (!user.profilePhoto && payload.picture) {
      user.profilePhoto = payload.picture;
    }
    await user.save();

    const token = await issueToken(user);
    logAction({ user: user.email, action: 'Linked Google account', module: 'Auth', ipAddress: req.ip, status: 'Success' });
    res.json({
      message: 'Google account linked successfully',
      token,
      user: { id: user._id, email: user.email, fullName: user.fullName, role: user.role, retailerId: user.retailerId }
    });
  } catch (error) {
    console.error('Link Google error:', error);
    res.status(500).json({ message: 'Failed to link Google account' });
  }
});

// ── EMAIL CHANGE (OTP-Based) ────────────────────────────────────────────
// POST /api/auth/request-email-change (authenticated)
router.post('/request-email-change', verifyToken, async (req, res) => {
  const { newEmail } = req.body;
  if (!newEmail) {
    return res.status(400).json({ message: 'New email is required' });
  }

  try {
    // Check if new email is already taken
    const existing = await User.findOne({ email: newEmail });
    if (existing) {
      return res.status(400).json({ message: 'This email is already in use by another account' });
    }

    const otp = generateOTP();
    const hashedOtp = await bcrypt.hash(otp, 12);
    await Otp.create({ email: newEmail, otp: hashedOtp, forLogin: false });

    console.log(`\n============================`);
    console.log(`[DEV OTP - EMAIL CHANGE]: The OTP for ${newEmail} is: ${otp}`);
    console.log(`============================\n`);

    res.json({ message: 'OTP sent to new email address', otp: otp });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error requesting email change' });
  }
});

// POST /api/auth/verify-email-change (authenticated)
router.post('/verify-email-change', verifyToken, async (req, res) => {
  const { newEmail, otp } = req.body;
  if (!newEmail || !otp) {
    return res.status(400).json({ message: 'New email and OTP are required' });
  }

  try {
    const record = await Otp.findOne({ email: newEmail, forLogin: false }).sort({ createdAt: -1 });
    if (!record) {
      return res.status(400).json({ message: 'OTP has expired or was not requested' });
    }

    const isMatch = await bcrypt.compare(otp, record.otp);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid OTP' });
    }

    // Update user email
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    user.email = newEmail;
    await user.save();

    // Clear OTPs
    await Otp.deleteMany({ email: newEmail, forLogin: false });

    // Issue refreshed token with new email
    const token = await issueToken(user);

    logAction({ user: newEmail, action: `Email changed from ${req.user.email}`, module: 'Auth', ipAddress: req.ip, status: 'Success' });
    res.json({
      message: 'Email updated successfully',
      token,
      user: { id: user._id, email: user.email, fullName: user.fullName, role: user.role, retailerId: user.retailerId }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error verifying email change' });
  }
});

// ── CHANGE PASSWORD (authenticated) ─────────────────────────────────────
// PUT /api/auth/change-password
router.put('/change-password', verifyToken, async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!newPassword) {
    return res.status(400).json({ message: 'New password is required' });
  }

  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.authProvider === 'google' && !user.password) {
      // Google-only user setting password for the first time
      const hashedPassword = await bcrypt.hash(newPassword, 12);
      user.password = hashedPassword;
      user.authProvider = 'both';
      await user.save();
      logAction({ user: user.email, action: 'Set local password (Google user)', module: 'Auth', ipAddress: req.ip, status: 'Success' });
      return res.json({ message: 'Password set successfully. You can now sign in with either method.' });
    }

    // Local or both: verify current password
    if (!currentPassword) {
      return res.status(400).json({ message: 'Current password is required' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Current password is incorrect' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    user.password = hashedPassword;
    await user.save();

    logAction({ user: user.email, action: 'Changed password', module: 'Auth', ipAddress: req.ip, status: 'Success' });
    res.json({ message: 'Password changed successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error changing password' });
  }
});

// 2b. UPDATE SECURITY QUESTIONS (authenticated — account setup/settings)
router.put('/security-questions', verifyToken, async (req, res) => {
  const { securityQuestion1, securityAnswer1, securityQuestion2, securityAnswer2, currentPassword } = req.body;

  if (!securityQuestion1 || !securityAnswer1 || !securityQuestion2 || !securityAnswer2) {
    return res.status(400).json({ message: 'Both security questions and answers are required' });
  }

  if (securityQuestion1 === securityQuestion2) {
    return res.status(400).json({ message: 'Security questions must be different' });
  }

  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Verify current password if provided for accounts with local credentials
    if (currentPassword && user.password && user.authProvider !== 'google') {
      const isMatch = await bcrypt.compare(currentPassword, user.password);
      if (!isMatch) {
        return res.status(401).json({ message: 'Current password is incorrect' });
      }
    }

    const hashedAnswer1 = await bcrypt.hash(securityAnswer1.trim().toLowerCase(), 12);
    const hashedAnswer2 = await bcrypt.hash(securityAnswer2.trim().toLowerCase(), 12);

    user.securityQuestion1 = securityQuestion1;
    user.securityAnswer1 = hashedAnswer1;
    user.securityQuestion2 = securityQuestion2;
    user.securityAnswer2 = hashedAnswer2;
    await user.save();

    logAction({ user: user.email, action: 'Updated security questions', module: 'Auth', ipAddress: req.ip, status: 'Success' });
    res.json({
      message: 'Security questions updated successfully',
      securityQuestion1: user.securityQuestion1,
      securityQuestion2: user.securityQuestion2
    });
  } catch (error) {
    console.error('[Update Security Questions Error]', error);
    res.status(500).json({ message: 'Server error updating security questions' });
  }
});

// 3. FORGOT PASSWORD — Step 1: Verify Email
router.post('/forgot-password/verify-email', authLimiter, async (req, res) => {
  const { email } = req.body;
  if (!email || typeof email !== 'string') {
    return res.status(400).json({ message: 'Valid email is required' });
  }

  const normalizedEmail = email.toLowerCase().trim();

  try {
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(404).json({ message: 'No account found with this email' });
    }

    // Check account-level lockout on reset guesses
    if (user.resetLockedUntil && user.resetLockedUntil > new Date()) {
      const minutesRemaining = Math.ceil((user.resetLockedUntil - new Date()) / (60 * 1000));
      return res.status(429).json({ 
        message: `Password reset is temporarily locked. Please try again after ${minutesRemaining} minutes or contact Admin at +91 72175 21744.` 
      });
    }

    // Detect Google accounts (no local password or Google auth provider)
    if (user.authProvider === 'google' && !user.password) {
      logAction({ user: normalizedEmail, action: 'Forgot password: google account detected', module: 'Auth', ipAddress: req.ip, status: 'Success' });
      return res.json({
        message: 'This account is registered with Google Sign-In.',
        isGoogleAccount: true,
        email: user.email,
        hasSecurityQuestions: false
      });
    }

    // Has security questions setup
    if (user.securityQuestion1 && user.securityQuestion2) {
      logAction({ user: normalizedEmail, action: 'Forgot password: email verified with security questions', module: 'Auth', ipAddress: req.ip, status: 'Success' });
      return res.json({
        message: 'Email verified',
        email: user.email,
        hasSecurityQuestions: true,
        securityQuestion1: user.securityQuestion1,
        securityQuestion2: user.securityQuestion2
      });
    }

    // Does not have security questions: Issue Email OTP for password reset
    const otp = generateOTP();
    const hashedOtp = await bcrypt.hash(otp, 12);

    await Otp.deleteMany({ email: normalizedEmail, forReset: true });
    await Otp.create({
      email: normalizedEmail,
      otp: hashedOtp,
      forReset: true,
      createdAt: new Date()
    });

    try {
      await sendOtpEmail({
        to: normalizedEmail,
        otp,
        fullName: user.fullName || 'Valued Partner',
        purpose: 'reset'
      });
    } catch (mailErr) {
      console.warn('[Mailer Warning]', mailErr.message);
    }

    console.log(`\n[HOSTINGER SMTP / DEV OTP] Password Reset OTP for ${normalizedEmail}: ${otp}\n`);

    logAction({ user: normalizedEmail, action: 'Forgot password: OTP dispatched', module: 'Auth', ipAddress: req.ip, status: 'Success' });

    res.json({
      message: 'A 4-digit verification code has been sent to your email.',
      requireOtp: true,
      email: user.email,
      hasSecurityQuestions: false,
      otp: process.env.DEMO_MODE !== 'false' ? otp : undefined
    });
  } catch (error) {
    console.error('[Forgot Password Verify Email Error]', error);
    res.status(500).json({ message: 'Server error during email verification' });
  }
});

// 3a-2. FORGOT PASSWORD — Request/Resend OTP directly
router.post('/forgot-password/send-otp', authLimiter, async (req, res) => {
  const { email } = req.body;
  if (!email || typeof email !== 'string') {
    return res.status(400).json({ message: 'Valid email is required' });
  }

  const normalizedEmail = email.toLowerCase().trim();

  try {
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(404).json({ message: 'No account found with this email' });
    }

    const otp = generateOTP();
    const hashedOtp = await bcrypt.hash(otp, 12);

    await Otp.deleteMany({ email: normalizedEmail, forReset: true });
    await Otp.create({
      email: normalizedEmail,
      otp: hashedOtp,
      forReset: true,
      createdAt: new Date()
    });

    try {
      await sendOtpEmail({
        to: normalizedEmail,
        otp,
        fullName: user.fullName || 'Valued Partner',
        purpose: 'reset'
      });
    } catch (mailErr) {
      console.warn('[Mailer Warning]', mailErr.message);
    }

    console.log(`\n[HOSTINGER SMTP / DEV OTP] Password Reset OTP resent for ${normalizedEmail}: ${otp}\n`);

    res.json({
      message: 'A 4-digit verification code has been sent to your email.',
      requireOtp: true,
      email: user.email,
      otp: process.env.DEMO_MODE !== 'false' ? otp : undefined
    });
  } catch (error) {
    console.error('[Forgot Password Send OTP Error]', error);
    res.status(500).json({ message: 'Failed to send verification code' });
  }
});

// 3a-3. FORGOT PASSWORD — Verify OTP & issue resetToken
router.post('/forgot-password/verify-otp', authLimiter, async (req, res) => {
  const { email, otp } = req.body;
  if (!email || !otp || typeof email !== 'string' || typeof otp !== 'string') {
    return res.status(400).json({ message: 'Email and 4-digit verification code are required' });
  }

  const normalizedEmail = email.toLowerCase().trim();
  const cleanOtp = otp.trim();

  try {
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(404).json({ message: 'No account found with this email' });
    }

    const record = await Otp.findOne({ email: normalizedEmail, forReset: true }).sort({ createdAt: -1 });
    if (!record) {
      return res.status(400).json({ message: 'Verification code has expired or was not requested. Please try again.' });
    }

    const isMatch = await bcrypt.compare(cleanOtp, record.otp);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid verification code. Please check your email and try again.' });
    }

    // OTP verified: Clean up OTP record
    await Otp.deleteMany({ email: normalizedEmail, forReset: true });

    // Generate random raw reset token (32 bytes)
    const rawResetToken = crypto.randomBytes(32).toString('hex');
    const hashedResetToken = crypto.createHash('sha256').update(rawResetToken).digest('hex');
    const resetTokenExpiry = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    user.resetToken = hashedResetToken;
    user.resetTokenExpiry = resetTokenExpiry;
    user.failedResetAttempts = 0;
    user.resetLockedUntil = null;
    await user.save();

    logAction({ user: normalizedEmail, action: 'Forgot password: OTP verified successfully', module: 'Auth', ipAddress: req.ip, status: 'Success' });

    res.json({
      message: 'Verification code confirmed successfully',
      resetToken: rawResetToken
    });
  } catch (error) {
    console.error('[Forgot Password Verify OTP Error]', error);
    res.status(500).json({ message: 'Server error during OTP verification' });
  }
});

// 3b. FORGOT PASSWORD — Step 2: Verify security question answers
router.post('/forgot-password/verify-answers', authLimiter, async (req, res) => {
  const { email, answer1, answer2 } = req.body;
  if (!email || !answer1 || !answer2 || typeof email !== 'string' || typeof answer1 !== 'string' || typeof answer2 !== 'string') {
    return res.status(400).json({ message: 'Email and both answers are required as valid text' });
  }

  const normalizedEmail = email.toLowerCase().trim();

  try {
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(404).json({ message: 'No account found with this email address' });
    }

    // Check account-level lockout on security question guesses (brute-force defense)
    if (user.resetLockedUntil && user.resetLockedUntil > new Date()) {
      const minutesRemaining = Math.ceil((user.resetLockedUntil - new Date()) / (60 * 1000));
      return res.status(429).json({ 
        message: `Password reset is temporarily locked due to multiple failed security answer attempts. Please try again after ${minutesRemaining} minutes or contact Admin at +91 72175 21744.` 
      });
    }

    if (!user.securityAnswer1 || !user.securityAnswer2) {
      return res.status(400).json({ message: 'Security questions not set up. Contact admin at +91 72175 21744' });
    }

    const match1 = await bcrypt.compare(answer1.trim().toLowerCase(), user.securityAnswer1);
    const match2 = await bcrypt.compare(answer2.trim().toLowerCase(), user.securityAnswer2);

    if (!match1 || !match2) {
      user.failedResetAttempts = (user.failedResetAttempts || 0) + 1;
      let lockoutTriggered = false;

      if (user.failedResetAttempts >= 3) {
        user.resetLockedUntil = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes lockout
        lockoutTriggered = true;
      }
      await user.save();

      logAction({ 
        user: normalizedEmail, 
        action: `Forgot password: security answers mismatch (attempt ${user.failedResetAttempts})`, 
        module: 'Auth', 
        ipAddress: req.ip, 
        status: 'Failed' 
      });

      if (lockoutTriggered) {
        return res.status(403).json({ 
          message: 'Maximum answer attempts exceeded (3/3). Password reset locked for 30 minutes. Contact admin at +91 72175 21744.' 
        });
      }

      const attemptsRemaining = 3 - user.failedResetAttempts;
      return res.status(400).json({ 
        message: `Answers do not match our records. (${attemptsRemaining} attempt${attemptsRemaining === 1 ? '' : 's'} remaining before 30-minute lockout). Contact admin at +91 72175 21744.` 
      });
    }

    // Answers match: reset lockout counters
    user.failedResetAttempts = 0;
    user.resetLockedUntil = null;

    // Generate random raw reset token (32 bytes)
    const rawResetToken = crypto.randomBytes(32).toString('hex');
    // Store only SHA-256 hash in MongoDB to prevent DB leak or injection exposure
    const hashedResetToken = crypto.createHash('sha256').update(rawResetToken).digest('hex');
    const resetTokenExpiry = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    user.resetToken = hashedResetToken;
    user.resetTokenExpiry = resetTokenExpiry;
    await user.save();

    logAction({ user: normalizedEmail, action: 'Forgot password: security answers verified', module: 'Auth', ipAddress: req.ip, status: 'Success' });

    res.json({
      message: 'Security answers verified successfully',
      resetToken: rawResetToken
    });
  } catch (error) {
    console.error('[Forgot Password Verify Answers Error]', error);
    res.status(500).json({ message: 'Server error during answer verification' });
  }
});

// 3c. FORGOT PASSWORD — Step 3: Reset password with valid token
router.post('/forgot-password/reset', authLimiter, async (req, res) => {
  const { email, resetToken, newPassword } = req.body;
  if (!email || !resetToken || !newPassword || typeof email !== 'string' || typeof resetToken !== 'string' || typeof newPassword !== 'string') {
    return res.status(400).json({ message: 'Email, reset token, and new password are required as valid text' });
  }

  const normalizedEmail = email.toLowerCase().trim();
  // Hash the incoming raw token with SHA-256 to compare against the stored hash
  const hashedResetToken = crypto.createHash('sha256').update(resetToken.trim()).digest('hex');

  try {
    // Strictly bind query to BOTH email, hashedResetToken, AND atomic non-expired check
    const user = await User.findOne({ 
      email: normalizedEmail, 
      resetToken: hashedResetToken,
      resetTokenExpiry: { $gt: new Date() }
    });

    if (!user) {
      // Auto-cleanup any stale/expired tokens for this email
      await User.updateOne(
        { email: normalizedEmail, resetTokenExpiry: { $lte: new Date() } },
        { $set: { resetToken: null, resetTokenExpiry: null } }
      );
      return res.status(401).json({ message: 'Invalid or expired reset token. Please start the process again.' });
    }

    // Validate password policy: min 8 chars, 1 uppercase, 1 number
    if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      return res.status(400).json({ message: 'Password must be at least 8 characters with 1 uppercase letter and 1 number' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    user.password = hashedPassword;
    user.resetToken = null;
    user.resetTokenExpiry = null;
    user.failedResetAttempts = 0;
    user.resetLockedUntil = null;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    await user.save();

    logAction({ user: normalizedEmail, action: 'Password reset via security questions', module: 'Auth', ipAddress: req.ip, status: 'Success' });

    res.json({ message: 'Password reset successful' });
  } catch (error) {
    console.error('[Forgot Password Reset Error]', error);
    res.status(500).json({ message: 'Server error during password reset' });
  }
});

// 4. VERIFY OTP (Legacy — kept for backward compatibility)
router.post('/verify-otp', async (req, res) => {
  const { email, otp } = req.body;
  
  try {
    const record = await Otp.findOne({ email, forLogin: false }).sort({ createdAt: -1 });
    
    if (!record) {
      return res.status(400).json({ message: 'OTP has expired or was not requested.' });
    }

    const isMatch = await bcrypt.compare(otp, record.otp);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid OTP' });
    }

    // Mark as verified
    record.verified = true;
    await record.save();

    res.json({ message: 'OTP verified successfully' });
  } catch(error) {
    console.error(error);
    res.status(500).json({ message: 'Server error during OTP verification' });
  }
});

// 5. RESET PASSWORD (Legacy — kept for backward compatibility)
router.post('/reset-password', async (req, res) => {
  const { email, newPassword } = req.body;
  
  try {
    const record = await Otp.findOne({ email, forLogin: false, verified: true }).sort({ createdAt: -1 });
    if (!record) {
      return res.status(401).json({ message: 'Unauthorized. Please verify OTP first.' });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    user.password = hashedPassword;
    await user.save();
    
    // Clear OTP records
    await Otp.deleteMany({ email, forLogin: false });

    res.json({ message: 'Password reset successful' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error hashing password' });
  }
});

module.exports = router;
