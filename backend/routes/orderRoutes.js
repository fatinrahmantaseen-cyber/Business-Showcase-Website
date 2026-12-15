const express = require('express');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Payment = require('../models/Payment');
const Product = require('../models/Product');
const { protect, requireRole } = require('../middleware/auth');

const router = express.Router();

const ORDER_STATUSES = ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Attach payment info to a list of orders
async function attachPayments(orders) {
  if (!orders.length) return [];
  const orderIds = orders.map((o) => o._id);
  const payments = await Payment.find({ orderId: { $in: orderIds } });
  const paymentMap = new Map(payments.map((p) => [p.orderId.toString(), p]));

  return orders.map((order) => {
    const obj = order.toObject();
    obj.payment = paymentMap.get(order._id.toString()) || null;
    return obj;
  });
}

// POST /api/orders - Authenticated Customer places an order
router.post('/orders', protect, requireRole('customer'), async (req, res) => {
  try {
    const productId = String(req.body.productId || '').trim();
    const customerName = String(req.body.customerName || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const phone = String(req.body.phone || '').trim();
    const quantity = Number(req.body.quantity);
    const paymentMethod = String(req.body.paymentMethod || 'Manual Reference').trim() || 'Manual Reference';
    const transactionId = String(req.body.transactionId || '').trim();

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ message: 'Invalid product ID.' });
    }

    if (!customerName || !email || !phone) {
      return res.status(400).json({ message: 'Customer name, email, and phone are required.' });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }

    if (!Number.isInteger(quantity) || quantity < 1) {
      return res.status(400).json({ message: 'Quantity must be a positive whole number.' });
    }

    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({ message: 'Product not found.' });
    }

    if (transactionId) {
      const existingTx = await Payment.findOne({ transactionId });
      if (existingTx) {
        return res.status(400).json({ message: 'This transaction ID has already been used.' });
      }
    }

    // Always calculate prices on the backend from the product's current finalPrice
    const unitPrice = Number(product.finalPrice);
    const totalAmount = Number((unitPrice * quantity).toFixed(2));

    const order = await Order.create({
      customerId: req.user._id,
      productId: product._id,
      sellerId: product.sellerId || null,
      customerName,
      email,
      phone,
      quantity,
      unitPrice,
      totalAmount,
      orderStatus: 'Pending'
    });

    const paymentData = {
      orderId: order._id,
      customerId: req.user._id,
      sellerId: product.sellerId || null,
      amount: totalAmount,
      paymentMethod,
      paymentStatus: transactionId ? 'Submitted' : 'Pending'
    };
    if (transactionId) {
      paymentData.transactionId = transactionId;
    }

    const payment = await Payment.create(paymentData);

    return res.status(201).json({
      message: 'Order placed successfully! Payment is ' + payment.paymentStatus + '.',
      order,
      payment
    });
  } catch (error) {
    console.error('Create order error:', error.message);
    return res.status(500).json({ message: 'Failed to place order.' });
  }
});

// GET /api/orders/my - Logged-in Customer views their own orders
router.get('/orders/my', protect, requireRole('customer'), async (req, res) => {
  try {
    const orders = await Order.find({ customerId: req.user._id })
      .populate('productId', 'productName category image')
      .sort({ createdAt: -1 });

    const ordersWithPayments = await attachPayments(orders);
    return res.json({ orders: ordersWithPayments });
  } catch (error) {
    console.error('Get customer orders error:', error.message);
    return res.status(500).json({ message: 'Failed to load your orders.' });
  }
});

// PUT /api/orders/:id/payment - Customer submits a manual transaction ID for their order
router.put('/orders/:id/payment', protect, requireRole('customer'), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid order ID.' });
    }

    const transactionId = String(req.body.transactionId || '').trim();
    const paymentMethod = String(req.body.paymentMethod || 'Manual Reference').trim() || 'Manual Reference';

    if (!transactionId) {
      return res.status(400).json({ message: 'Transaction ID is required.' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    if (order.customerId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const payment = await Payment.findOne({ orderId: order._id });
    if (!payment) {
      return res.status(404).json({ message: 'Payment record not found.' });
    }

    const duplicate = await Payment.findOne({ transactionId, _id: { $ne: payment._id } });
    if (duplicate) {
      return res.status(400).json({ message: 'This transaction ID is already in use.' });
    }

    payment.transactionId = transactionId;
    payment.paymentMethod = paymentMethod;
    if (payment.paymentStatus === 'Pending' || payment.paymentStatus === 'Rejected') {
      payment.paymentStatus = 'Submitted';
    }
    await payment.save();

    return res.json({ message: 'Payment reference submitted for verification.', payment });
  } catch (error) {
    console.error('Submit payment error:', error.message);
    return res.status(500).json({ message: 'Failed to submit payment reference.' });
  }
});

// GET /api/seller/orders - Seller views orders for their own products only
router.get('/seller/orders', protect, requireRole('seller'), async (req, res) => {
  try {
    const orders = await Order.find({ sellerId: req.user._id })
      .populate('productId', 'productName category')
      .sort({ createdAt: -1 });

    const ordersWithPayments = await attachPayments(orders);
    return res.json({ orders: ordersWithPayments });
  } catch (error) {
    console.error('Get seller orders error:', error.message);
    return res.status(500).json({ message: 'Failed to load seller orders.' });
  }
});

// PUT /api/seller/orders/:id/status - Seller updates status of their own order
router.put('/seller/orders/:id/status', protect, requireRole('seller'), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid order ID.' });
    }

    const orderStatus = String(req.body.orderStatus || '').trim();
    if (!ORDER_STATUSES.includes(orderStatus)) {
      return res.status(400).json({ message: 'Invalid order status.' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    if (!order.sellerId || order.sellerId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied. You can only update your own orders.' });
    }

    order.orderStatus = orderStatus;
    await order.save();

    return res.json({ message: 'Order status updated.', order });
  } catch (error) {
    console.error('Seller update order status error:', error.message);
    return res.status(500).json({ message: 'Failed to update order status.' });
  }
});

module.exports = router;
