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
async function attachPayments(orders, { hideArchived = false } = {}) {
  if (!orders.length) return [];
  const orderIds = orders.map((o) => o._id);
  const payments = await Payment.find({
    $or: [{ orderId: { $in: orderIds } }, { orderIds: { $in: orderIds } }]
  });
  const paymentMap = new Map();
  payments.forEach((p) => {
    if (p.orderId) paymentMap.set(p.orderId.toString(), p);
    if (Array.isArray(p.orderIds)) {
      p.orderIds.forEach((id) => paymentMap.set(id.toString(), p));
    }
  });

  return orders.map((order) => {
    const obj = order.toObject();
    const matched = paymentMap.get(order._id.toString()) || null;
    if (hideArchived && matched && matched.isArchived) {
      obj.payment = { isArchived: true, paymentStatus: 'Archived' };
    } else {
      obj.payment = matched;
    }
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

// POST /api/orders/checkout - Combined multi-product / multi-seller cart checkout
router.post('/orders/checkout', protect, requireRole('customer'), async (req, res) => {
  try {
    const customerName = String(req.body.customerName || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const phone = String(req.body.phone || '').trim();
    const deliveryAddress = String(req.body.deliveryAddress || '').trim();
    const paymentMethod = String(req.body.paymentMethod || 'SSLCommerz Sandbox').trim() || 'SSLCommerz Sandbox';
    const transactionId = String(req.body.transactionId || '').trim();
    const items = Array.isArray(req.body.items) ? req.body.items : [];

    if (!customerName || !email || !phone || !deliveryAddress) {
      return res.status(400).json({ message: 'Customer name, email, phone, and delivery address are required.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }
    if (items.length === 0) {
      return res.status(400).json({ message: 'Your cart is empty.' });
    }

    if (transactionId) {
      const existingTx = await Payment.findOne({ transactionId });
      if (existingTx) {
        return res.status(400).json({ message: 'This transaction ID has already been used.' });
      }
    }

    // Validate all items and fetch authoritative prices from MongoDB
    const preparedItems = [];
    for (const item of items) {
      const productId = String((item && item.productId) || '').trim();
      const quantity = Number(item && item.quantity);

      if (!mongoose.Types.ObjectId.isValid(productId)) {
        return res.status(400).json({ message: 'Invalid product ID in cart.' });
      }
      if (!Number.isInteger(quantity) || quantity < 1) {
        return res.status(400).json({ message: 'Each cart item quantity must be a positive whole number.' });
      }

      const product = await Product.findById(productId);
      if (!product) {
        return res.status(404).json({ message: 'One or more products in your cart are no longer available.' });
      }

      const unitPrice = Number(product.finalPrice);
      const itemTotal = Number((unitPrice * quantity).toFixed(2));
      preparedItems.push({ product, quantity, unitPrice, itemTotal });
    }

    const grandTotal = Number(
      preparedItems.reduce((sum, entry) => sum + entry.itemTotal, 0).toFixed(2)
    );

    // Create separate seller orders so each seller sees only their own items
    const createdOrders = [];
    for (const entry of preparedItems) {
      const order = await Order.create({
        customerId: req.user._id,
        productId: entry.product._id,
        sellerId: entry.product.sellerId || null,
        customerName,
        email,
        phone,
        deliveryAddress,
        quantity: entry.quantity,
        unitPrice: entry.unitPrice,
        totalAmount: entry.itemTotal,
        orderStatus: 'Pending'
      });
      createdOrders.push(order);
    }

    // Create one combined Payment record covering all orders in this checkout
    const paymentData = {
      orderId: createdOrders[0]._id,
      orderIds: createdOrders.map((o) => o._id),
      customerId: req.user._id,
      sellerId: null,
      amount: grandTotal,
      paymentMethod,
      paymentStatus: transactionId ? 'Submitted' : 'Pending'
    };
    if (transactionId) {
      paymentData.transactionId = transactionId;
    }

    const payment = await Payment.create(paymentData);

    return res.status(201).json({
      message: 'Checkout completed! ' + createdOrders.length + ' order(s) created.',
      orders: createdOrders,
      payment,
      grandTotal
    });
  } catch (error) {
    console.error('Checkout error:', error.message);
    return res.status(500).json({ message: 'Failed to complete checkout.' });
  }
});

// GET /api/orders/my - Logged-in Customer views their own orders
router.get('/orders/my', protect, requireRole('customer'), async (req, res) => {
  try {
    const orders = await Order.find({
      customerId: req.user._id,
      orderStatus: { $not: /^cancelled$/i }
    })
      .populate('productId', 'productName category image')
      .sort({ createdAt: -1 });

    const ordersWithPayments = await attachPayments(orders, { hideArchived: true });
    const visibleOrders = ordersWithPayments.filter((o) => !(o.payment && o.payment.isArchived));
    return res.json({ orders: visibleOrders });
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

    const ordersWithPayments = await attachPayments(orders, { hideArchived: true });
    const visibleOrders = ordersWithPayments.filter((o) => !(o.payment && o.payment.isArchived));
    return res.json({ orders: visibleOrders });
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

// PUT /api/orders/:id/cancel - Customer cancels an eligible unpaid Pending order
router.put('/orders/:id/cancel', protect, requireRole('customer'), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid order ID.' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    if (order.customerId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied. You can only cancel your own orders.' });
    }

    if (order.orderStatus !== 'Pending') {
      return res.status(400).json({ message: 'Only Pending orders can be cancelled.' });
    }

    const payment = await Payment.findOne({
      $or: [{ orderId: order._id }, { orderIds: order._id }]
    });

    if (payment && payment.paymentStatus === 'Verified') {
      return res.status(400).json({ message: 'Verified or paid orders cannot be cancelled.' });
    }

    order.orderStatus = 'Cancelled';
    await order.save();

    if (payment && payment.paymentStatus !== 'Verified') {
      if (Array.isArray(payment.orderIds) && payment.orderIds.length > 0) {
        payment.orderIds = payment.orderIds.filter((id) => id.toString() !== order._id.toString());
        const remainingOrders = await Order.find({
          _id: { $in: payment.orderIds },
          orderStatus: { $not: /^cancelled$/i }
        });
        payment.amount = Number(
          remainingOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0).toFixed(2)
        );
        if (remainingOrders.length === 0) {
          payment.paymentStatus = 'Rejected';
        }
        await payment.save();
      }
    }

    return res.json({ message: 'Order cancelled successfully.', order });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to cancel order.' });
  }
});

module.exports = router;
