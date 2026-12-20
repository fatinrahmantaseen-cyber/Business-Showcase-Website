const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const SellerProfile = require('../models/SellerProfile');
const { protect, requireRole } = require('../middleware/auth');

const router = express.Router();

// Simple email format check
function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// POST /api/auth/register - Register a new Customer or Seller
router.post('/register', async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      confirmPassword,
      role,
      shopName,
      description,
      phone
    } = req.body;

    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanRole = String(role || '').trim().toLowerCase();
    const cleanShopName = String(shopName || '').trim();
    const cleanDescription = String(description || '').trim();
    const cleanPhone = String(phone || '').trim();

    // Only allow 'customer' or 'seller' during public registration
    if (cleanRole !== 'customer' && cleanRole !== 'seller') {
      return res.status(400).json({
        message: 'Please choose a valid account type: customer or seller.'
      });
    }

    // Validate required fields for all users
    if (!cleanName || !cleanEmail || !password || !confirmPassword) {
      return res.status(400).json({
        message: 'Full name, email, password, and confirm password are required.'
      });
    }

    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({
        message: 'Please enter a valid email address.'
      });
    }

    if (String(password).length < 6) {
      return res.status(400).json({
        message: 'Password must be at least 6 characters long.'
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        message: 'Password and confirm password do not match.'
      });
    }

    // Validate extra fields required for Seller accounts
    if (cleanRole === 'seller') {
      if (!cleanShopName || !cleanDescription || !cleanPhone) {
        return res.status(400).json({
          message: 'Shop name, shop description, and contact number are required for sellers.'
        });
      }
    }

    // Prevent duplicate email registrations
    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      return res.status(400).json({
        message: 'An account with this email already exists.'
      });
    }

    // Save the new user (User model pre-save hook hashes the password automatically)
    const user = await User.create({
      name: cleanName,
      email: cleanEmail,
      password: String(password),
      role: cleanRole
    });

    // Create a SellerProfile document if the user registered as a seller
    if (cleanRole === 'seller') {
      try {
        await SellerProfile.create({
          userId: user._id,
          shopName: cleanShopName,
          description: cleanDescription,
          phone: cleanPhone,
          address: ''
        });
      } catch (profileError) {
        // Remove the user if creating SellerProfile fails so data stays consistent
        await User.findByIdAndDelete(user._id);
        throw profileError;
      }
    }

    return res.status(201).json({
      message: 'Registration successful! You can now log in.',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Register error:', error.message);
    return res.status(500).json({
      message: 'Something went wrong during registration. Please try again.'
    });
  }
});

// POST /api/auth/login - Authenticate user and store JWT in HTTP-only cookie
router.post('/login', async (req, res) => {
  try {
    const cleanEmail = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!cleanEmail || !password) {
      return res.status(400).json({
        message: 'Please enter both email and password.'
      });
    }

    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      return res.status(401).json({
        message: 'Invalid email or password.'
      });
    }

    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
      return res.status(401).json({
        message: 'Invalid email or password.'
      });
    }

    const token = jwt.sign(
      { id: user._id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '1d' }
    );

    // Store token in an HTTP-only cookie (secure in production HTTPS)
    res.cookie('token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 24 * 60 * 60 * 1000
    });

    return res.json({
      message: 'Login successful.',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Login error:', error.message);
    return res.status(500).json({
      message: 'Something went wrong during login. Please try again.'
    });
  }
});

// POST /api/auth/logout - Clear the authentication cookie
router.post('/logout', (req, res) => {
  res.clearCookie('token', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production'
  });

  return res.json({ message: 'Logged out successfully.' });
});

// GET /api/auth/me - Return the currently logged-in user's details
router.get('/me', protect, async (req, res) => {
  try {
    let sellerProfile = null;
    if (req.user.role === 'seller') {
      sellerProfile = await SellerProfile.findOne({ userId: req.user._id });
    }

    return res.json({
      user: req.user,
      sellerProfile
    });
  } catch (error) {
    console.error('Fetch current user error:', error.message);
    return res.status(500).json({ message: 'Failed to load account details.' });
  }
});

// PUT /api/auth/profile - Update basic profile fields (name and email)
router.put('/profile', protect, async (req, res) => {
  try {
    const cleanName = String(req.body.name || '').trim();
    const cleanEmail = String(req.body.email || '').trim().toLowerCase();

    if (!cleanName || !cleanEmail) {
      return res.status(400).json({
        message: 'Full name and email are required.'
      });
    }

    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({
        message: 'Please enter a valid email address.'
      });
    }

    // Check if the new email belongs to another account
    if (cleanEmail !== req.user.email) {
      const existingUser = await User.findOne({ email: cleanEmail });
      if (existingUser) {
        return res.status(400).json({
          message: 'This email is already in use by another account.'
        });
      }
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    user.name = cleanName;
    user.email = cleanEmail;
    await user.save();

    return res.json({
      message: 'Profile updated successfully.',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt
      }
    });
  } catch (error) {
    console.error('Update profile error:', error.message);
    return res.status(500).json({ message: 'Failed to update profile.' });
  }
});

// GET /api/auth/customer-dashboard - Role-protected Customer Dashboard data
router.get('/customer-dashboard', protect, requireRole('customer'), (req, res) => {
  return res.json({
    message: 'Welcome to your Customer Dashboard.',
    user: req.user
  });
});

// GET /api/auth/seller-dashboard - Role-protected Seller Dashboard data
router.get('/seller-dashboard', protect, requireRole('seller'), async (req, res) => {
  try {
    const sellerProfile = await SellerProfile.findOne({ userId: req.user._id });
    return res.json({
      message: 'Welcome to your Seller Dashboard.',
      user: req.user,
      sellerProfile
    });
  } catch (error) {
    console.error('Seller dashboard error:', error.message);
    return res.status(500).json({ message: 'Failed to load seller dashboard.' });
  }
});

module.exports = router;
