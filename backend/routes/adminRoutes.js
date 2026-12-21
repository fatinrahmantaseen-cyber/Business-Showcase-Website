const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const SellerProfile = require('../models/SellerProfile');
const Product = require('../models/Product');
const Enquiry = require('../models/Enquiry');
const Order = require('../models/Order');
const Payment = require('../models/Payment');
const { protect, requireRole } = require('../middleware/auth');

const router = express.Router();

// Every admin route requires a valid JWT cookie AND the 'admin' role
router.use(protect, requireRole('admin'));

// GET /api/admin/stats - Dashboard overview counts
router.get('/stats', async (req, res) => {
  try {
    const [
      totalUsers,
      totalCustomers,
      totalSellers,
      totalProducts,
      totalEnquiries,
      newEnquiries,
      totalOrders,
      totalPayments
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ role: 'customer' }),
      User.countDocuments({ role: 'seller' }),
      Product.countDocuments(),
      Enquiry.countDocuments(),
      Enquiry.countDocuments({ status: 'New' }),
      Order.countDocuments(),
      Payment.countDocuments()
    ]);

    return res.json({
      stats: {
        totalUsers,
        totalCustomers,
        totalSellers,
        totalProducts,
        totalEnquiries,
        newEnquiries,
        totalOrders,
        totalPayments
      }
    });
  } catch (error) {
    console.error('Admin stats error:', error.message);
    return res.status(500).json({ message: 'Failed to load admin statistics.' });
  }
});

// GET /api/admin/users - List all registered users without passwords
router.get('/users', async (req, res) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 });
    return res.json({ users });
  } catch (error) {
    console.error('Admin users error:', error.message);
    return res.status(500).json({ message: 'Failed to load users.' });
  }
});

// PUT /api/admin/users/:id/role - Switch a user between customer and seller
router.put('/users/:id/role', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid user ID.' });
    }

    const newRole = String(req.body.role || '').trim().toLowerCase();
    if (newRole !== 'customer' && newRole !== 'seller') {
      return res.status(400).json({
        message: 'Role can only be changed to customer or seller.'
      });
    }

    const user = await User.findById(req.params.id).select('-password');
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (user.role === 'admin') {
      return res.status(403).json({
        message: 'Admin account roles cannot be modified through this endpoint.'
      });
    }

    user.role = newRole;
    await user.save();

    return res.json({
      message: 'User role updated successfully.',
      user
    });
  } catch (error) {
    console.error('Admin update role error:', error.message);
    return res.status(500).json({ message: 'Failed to update user role.' });
  }
});

// DELETE /api/admin/users/:id - Safely delete a non-admin user and their related data
router.delete('/users/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid user ID.' });
    }

    if (req.params.id === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot delete your own admin account.' });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (user.role === 'admin') {
      return res.status(403).json({ message: 'Admin accounts cannot be deleted through this endpoint.' });
    }

    await Promise.all([
      Product.deleteMany({ sellerId: user._id }),
      SellerProfile.deleteMany({ userId: user._id }),
      Enquiry.updateMany({ sellerId: user._id }, { $set: { sellerId: null } })
    ]);

    await user.deleteOne();
    return res.json({ message: 'User and related seller data deleted successfully.' });
  } catch (error) {
    console.error('Admin delete user error:', error.message);
    return res.status(500).json({ message: 'Failed to delete user.' });
  }
});

// GET /api/admin/products - List all products across all sellers
router.get('/products', async (req, res) => {
  try {
    const products = await Product.find()
      .populate('sellerId', 'name email')
      .sort({ createdAt: -1 });
    return res.json({ products });
  } catch (error) {
    console.error('Admin products error:', error.message);
    return res.status(500).json({ message: 'Failed to load products.' });
  }
});

// DELETE /api/admin/products/:id - Delete any product
router.delete('/products/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid product ID.' });
    }

    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ message: 'Product not found.' });
    }

    await product.deleteOne();
    return res.json({ message: 'Product deleted by admin.' });
  } catch (error) {
    console.error('Admin delete product error:', error.message);
    return res.status(500).json({ message: 'Failed to delete product.' });
  }
});

// GET /api/admin/enquiries - List all customer & product enquiries
router.get('/enquiries', async (req, res) => {
  try {
    const statusFilter = String(req.query.status || '').trim();
    const filter = {};
    if (statusFilter && ['New', 'In Progress', 'Resolved'].includes(statusFilter)) {
      filter.status = statusFilter;
    }

    const enquiries = await Enquiry.find(filter)
      .populate('productId', 'productName category')
      .sort({ createdAt: -1 });

    return res.json({ enquiries });
  } catch (error) {
    console.error('Admin enquiries error:', error.message);
    return res.status(500).json({ message: 'Failed to load enquiries.' });
  }
});

// PUT /api/admin/enquiries/:id/status - Update enquiry status
router.put('/enquiries/:id/status', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid enquiry ID.' });
    }

    const status = String(req.body.status || '').trim();
    if (!['New', 'In Progress', 'Resolved'].includes(status)) {
      return res.status(400).json({
        message: 'Status must be New, In Progress, or Resolved.'
      });
    }

    const enquiry = await Enquiry.findById(req.params.id);
    if (!enquiry) {
      return res.status(404).json({ message: 'Enquiry not found.' });
    }

    enquiry.status = status;
    await enquiry.save();

    return res.json({
      message: 'Enquiry status updated.',
      enquiry
    });
  } catch (error) {
    console.error('Admin enquiry status error:', error.message);
    return res.status(500).json({ message: 'Failed to update enquiry status.' });
  }
});

// GET /api/admin/orders - View all orders
router.get('/orders', async (req, res) => {
  try {
    const orders = await Order.find()
      .populate('productId', 'productName category')
      .sort({ createdAt: -1 });
    return res.json({ orders });
  } catch (error) {
    console.error('Admin orders error:', error.message);
    return res.status(500).json({ message: 'Failed to load orders.' });
  }
});

// PUT /api/admin/orders/:id/status - Update any order's status
router.put('/orders/:id/status', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid order ID.' });
    }

    const orderStatus = String(req.body.orderStatus || '').trim();
    if (!['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'].includes(orderStatus)) {
      return res.status(400).json({ message: 'Invalid order status.' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    order.orderStatus = orderStatus;
    await order.save();
    return res.json({ message: 'Order status updated.', order });
  } catch (error) {
    console.error('Admin order status error:', error.message);
    return res.status(500).json({ message: 'Failed to update order status.' });
  }
});

// GET /api/admin/payments - View payments (filterable by archived=false|true|all)
router.get('/payments', async (req, res) => {
  try {
    const archivedParam = String(req.query.archived || 'false').trim().toLowerCase();
    let filter = { isArchived: { $ne: true } };
    if (archivedParam === 'true') {
      filter = { isArchived: true };
    } else if (archivedParam === 'all') {
      filter = {};
    }

    const payments = await Payment.find(filter)
      .populate('orderId', 'customerName totalAmount orderStatus')
      .sort({ createdAt: -1 });
    return res.json({ payments });
  } catch (error) {
    console.error('Admin payments error:', error.message);
    return res.status(500).json({ message: 'Failed to load payments.' });
  }
});

// PUT /api/admin/payments/:id/archive - Archive or unarchive a payment without deleting it
router.put('/payments/:id/archive', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid payment ID.' });
    }

    if (typeof req.body.isArchived !== 'boolean') {
      return res.status(400).json({ message: 'isArchived must be a boolean.' });
    }

    const payment = await Payment.findById(req.params.id);
    if (!payment) {
      return res.status(404).json({ message: 'Payment not found.' });
    }

    payment.isArchived = req.body.isArchived;
    await payment.save();
    return res.json({
      message: payment.isArchived ? 'Payment archived.' : 'Payment unarchived.',
      payment
    });
  } catch (error) {
    console.error('Admin payment archive error:', error.message);
    return res.status(500).json({ message: 'Failed to update payment archive status.' });
  }
});

// PUT /api/admin/payments/:id/status - Verify, reject, or refund a payment
router.put('/payments/:id/status', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid payment ID.' });
    }

    const paymentStatus = String(req.body.paymentStatus || '').trim();
    if (!['Pending', 'Submitted', 'Verified', 'Rejected', 'Refunded'].includes(paymentStatus)) {
      return res.status(400).json({ message: 'Invalid payment status.' });
    }

    const payment = await Payment.findById(req.params.id);
    if (!payment) {
      return res.status(404).json({ message: 'Payment not found.' });
    }

    payment.paymentStatus = paymentStatus;
    if (req.body.validationId !== undefined) {
      payment.validationId = String(req.body.validationId || '').trim();
    }
    await payment.save();
    return res.json({ message: 'Payment status updated.', payment });
  } catch (error) {
    console.error('Admin payment status error:', error.message);
    return res.status(500).json({ message: 'Failed to update payment status.' });
  }
});

module.exports = router;
