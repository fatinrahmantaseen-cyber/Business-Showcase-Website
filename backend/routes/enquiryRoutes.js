const express = require('express');
const mongoose = require('mongoose');
const Enquiry = require('../models/Enquiry');
const Product = require('../models/Product');
const { protect, requireRole } = require('../middleware/auth');

const router = express.Router();

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// POST /api/enquiries - Public route for contact and product enquiries
router.post('/enquiries', async (req, res) => {
  try {
    const customerName = String(req.body.customerName || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const phone = String(req.body.phone || '').trim();
    const subject = String(req.body.subject || '').trim();
    const message = String(req.body.message || '').trim();
    const rawProductId = String(req.body.productId || '').trim();

    if (!customerName || !email || !phone || !subject || !message) {
      return res.status(400).json({
        message: 'Name, email, phone, subject, and message are all required.'
      });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({
        message: 'Please enter a valid email address.'
      });
    }

    let product = null;
    if (rawProductId) {
      if (!mongoose.Types.ObjectId.isValid(rawProductId)) {
        return res.status(400).json({ message: 'Invalid product selected.' });
      }

      product = await Product.findById(rawProductId);
      if (!product) {
        return res.status(404).json({ message: 'Selected product was not found.' });
      }
    }

    // Never trust sellerId from the browser; derive it from the product
    const enquiry = await Enquiry.create({
      customerName,
      email,
      phone,
      subject,
      message,
      productId: product ? product._id : null,
      sellerId: product && product.sellerId ? product.sellerId : null,
      status: 'New'
    });

    return res.status(201).json({
      message: 'Thank you! Your enquiry has been submitted successfully.',
      enquiry
    });
  } catch (error) {
    console.error('Create enquiry error:', error.message);
    return res.status(500).json({
      message: 'Failed to submit enquiry. Please try again.'
    });
  }
});

// GET /api/seller/enquiries - Seller-only route to view enquiries for their own products
router.get('/seller/enquiries', protect, requireRole('seller'), async (req, res) => {
  try {
    const enquiries = await Enquiry.find({ sellerId: req.user._id })
      .populate('productId', 'productName category')
      .sort({ createdAt: -1 });

    return res.json({ enquiries });
  } catch (error) {
    console.error('Fetch seller enquiries error:', error.message);
    return res.status(500).json({
      message: 'Failed to load your enquiries.'
    });
  }
});

module.exports = router;
