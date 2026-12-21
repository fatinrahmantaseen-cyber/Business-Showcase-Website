const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Payment = require('../models/Payment');
const { protect, requireRole } = require('../middleware/auth');

const router = express.Router();

const SSLCOMMERZ_SANDBOX_INIT_URL = 'https://sandbox.sslcommerz.com/gwprocess/v4/api.php';
const SSLCOMMERZ_SANDBOX_VALIDATE_URL = 'https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php';

function getShurjoPayConfig() {
  const username = (process.env.SHURJOPAY_USERNAME || '').trim();
  const password = (process.env.SHURJOPAY_PASSWORD || '').trim();
  const baseApiUrl = (process.env.SHURJOPAY_BASE_URL || 'https://sandbox.shurjopayment.com/api')
    .trim()
    .replace(/\/+$/, '');
  const prefix = (process.env.SHURJOPAY_PREFIX || 'NOK').trim();
  const appBaseUrl = (process.env.APP_BASE_URL || 'http://localhost:5000').trim().replace(/\/+$/, '');

  if (!username || !password) return null;
  return { username, password, baseApiUrl, prefix, appBaseUrl };
}

let shurjoTokenCache = { token: null, storeId: null, expiresAt: 0 };

async function getShurjoPayToken(spConfig) {
  const now = Date.now();
  if (shurjoTokenCache.token && shurjoTokenCache.expiresAt > now + 60000) {
    return shurjoTokenCache;
  }

  const res = await fetch(`${spConfig.baseApiUrl}/get_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: spConfig.username, password: spConfig.password })
  });
  const data = await res.json();

  if (!res.ok || String(data.sp_code) !== '200' || !data.token) {
    throw new Error('shurjoPay authentication failed.');
  }

  const expiresInSec = Number(data.expires_in) || 900;
  shurjoTokenCache = {
    token: data.token,
    storeId: data.store_id,
    expiresAt: now + expiresInSec * 1000
  };
  return shurjoTokenCache;
}

function getGatewayConfig() {
  const storeId = (process.env.SSLCOMMERZ_STORE_ID || '').trim();
  const storePassword = (process.env.SSLCOMMERZ_STORE_PASSWORD || '').trim();
  const baseUrl = (process.env.APP_BASE_URL || 'http://localhost:5000').trim().replace(/\/+$/, '');

  if (!storeId || !storePassword) {
    return null;
  }

  return { storeId, storePassword, baseUrl };
}

async function validateWithSSLCommerz(valId, storeId, storePassword) {
  const params = new URLSearchParams({
    val_id: String(valId),
    store_id: storeId,
    store_passwd: storePassword,
    v: '1',
    format: 'json'
  });

  const response = await fetch(`${SSLCOMMERZ_SANDBOX_VALIDATE_URL}?${params.toString()}`, {
    method: 'GET'
  });

  if (!response.ok) {
    throw new Error('Gateway validation request failed.');
  }

  return response.json();
}

// POST /api/payment-gateway/initiate - Start Hosted Checkout (shurjoPay if configured, else SSLCommerz)
router.post('/initiate', protect, requireRole('customer'), async (req, res) => {
  try {
    const spConfig = getShurjoPayConfig();
    const config = getGatewayConfig();
    if (!spConfig && !config) {
      return res.status(503).json({
        message: 'Payment gateway is not configured on the server.'
      });
    }

    const { orderId, paymentId } = req.body;
    let order = null;
    let payment = null;

    if (paymentId) {
      if (!mongoose.Types.ObjectId.isValid(paymentId)) {
        return res.status(400).json({ message: 'Invalid payment ID.' });
      }
      payment = await Payment.findById(paymentId);
      if (!payment) {
        return res.status(404).json({ message: 'Payment record not found.' });
      }
      if (payment.customerId.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Access denied. You do not own this payment.' });
      }
      order = await Order.findById(payment.orderId).populate('productId', 'productName category');
    } else {
      if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
        return res.status(400).json({ message: 'Invalid order ID.' });
      }
      order = await Order.findById(orderId).populate('productId', 'productName category');
      if (!order) {
        return res.status(404).json({ message: 'Order not found.' });
      }
      if (order.customerId.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Access denied. You do not own this order.' });
      }
      payment = await Payment.findOne({
        $or: [{ orderId: order._id }, { orderIds: order._id }]
      });

      // If this order is part of a multi-order combined payment, split it into its own dedicated Payment
      if (payment && payment.paymentStatus !== 'Verified' && Array.isArray(payment.orderIds) && payment.orderIds.length > 1) {
        const remainingIds = payment.orderIds.filter((id) => id.toString() !== order._id.toString());
        const remainingOrders = await Order.find({
          _id: { $in: remainingIds },
          orderStatus: { $not: /^cancelled$/i }
        });
        payment.orderIds = remainingIds;
        if (payment.orderId && payment.orderId.toString() === order._id.toString() && remainingIds.length > 0) {
          payment.orderId = remainingIds[0];
        }
        payment.amount = Number(
          remainingOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0).toFixed(2)
        );
        if (remainingOrders.length === 0) {
          payment.paymentStatus = 'Rejected';
        }
        await payment.save();
        payment = null;
      }
    }

    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    if (order.orderStatus === 'Cancelled') {
      return res.status(400).json({ message: 'Cancelled orders cannot be paid.' });
    }

    if (payment && payment.paymentStatus === 'Verified') {
      return res.status(400).json({ message: 'This order is already paid and verified.' });
    }

    let payableAmount = 0;
    if (payment && Array.isArray(payment.orderIds) && payment.orderIds.length > 0) {
      const activeOrders = await Order.find({
        _id: { $in: payment.orderIds },
        orderStatus: { $not: /^cancelled$/i }
      });
      if (!activeOrders.length) {
        return res.status(400).json({ message: 'No active payable orders remain in this checkout.' });
      }
      payableAmount = Number(
        activeOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0).toFixed(2)
      );
    } else {
      payableAmount = Number(order.totalAmount);
    }

    if (!Number.isFinite(payableAmount) || payableAmount <= 0) {
      return res.status(400).json({ message: 'Invalid payable order amount.' });
    }

    const tranPrefix = spConfig ? (spConfig.prefix || 'SP') : 'SSLC';
    const tranId = `${tranPrefix}_${order._id.toString().slice(-6)}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    if (payment) {
      payment.transactionId = tranId;
      payment.paymentMethod = 'SSLCommerz Sandbox';
      payment.paymentStatus = 'Pending';
      payment.amount = payableAmount;
      if (!Array.isArray(payment.attempts)) payment.attempts = [];
      payment.attempts.push({ transactionId: tranId, amount: payableAmount, status: 'Pending' });
      await payment.save();
    } else {
      payment = await Payment.create({
        orderId: order._id,
        orderIds: [order._id],
        customerId: req.user._id,
        sellerId: order.sellerId || null,
        transactionId: tranId,
        amount: payableAmount,
        paymentMethod: 'SSLCommerz Sandbox',
        paymentStatus: 'Pending',
        attempts: [{ transactionId: tranId, amount: payableAmount, status: 'Pending' }]
      });
    }

    if (spConfig) {
      const auth = await getShurjoPayToken(spConfig);
      const spPayload = {
        prefix: spConfig.prefix,
        token: auth.token,
        return_url: `${spConfig.appBaseUrl}/api/payment-gateway/shurjopay/return`,
        cancel_url: `${spConfig.appBaseUrl}/api/payment-gateway/shurjopay/cancel`,
        store_id: auth.storeId,
        amount: payableAmount.toFixed(2),
        order_id: tranId,
        currency: 'BDT',
        customer_name: order.customerName || req.user.name || 'Customer',
        customer_address: 'Dhaka',
        customer_phone: order.phone || '01700000000',
        customer_city: 'Dhaka',
        customer_post_code: '1212',
        customer_email: order.email || req.user.email || 'customer@example.com',
        client_ip: req.ip || '127.0.0.1'
      };

      const spRes = await fetch(`${spConfig.baseApiUrl}/secret-pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(spPayload)
      });
      const spData = await spRes.json();

      if (!spRes.ok || !spData.checkout_url || !spData.sp_order_id) {
        console.error('shurjoPay initiate error:', { httpStatus: spRes.status, spCode: spData && spData.sp_code });
        return res.status(502).json({ message: 'Unable to initiate shurjoPay payment session.' });
      }

      const latestAttempt = payment.attempts[payment.attempts.length - 1];
      if (latestAttempt) {
        latestAttempt.spOrderId = String(spData.sp_order_id);
      }
      payment.paymentMethod = 'shurjoPay Sandbox';
      await payment.save();

      return res.status(200).json({
        gatewayUrl: spData.checkout_url,
        transactionId: tranId,
        spOrderId: spData.sp_order_id
      });
    }

    const productName =
      (order.productId && (order.productId.productName || order.productId.category)) || 'Order Item';

    const payload = new URLSearchParams({
      store_id: config.storeId,
      store_passwd: config.storePassword,
      total_amount: payableAmount.toFixed(2),
      currency: 'BDT',
      tran_id: tranId,
      success_url: `${config.baseUrl}/api/payment-gateway/success`,
      fail_url: `${config.baseUrl}/api/payment-gateway/fail`,
      cancel_url: `${config.baseUrl}/api/payment-gateway/cancel`,
      ipn_url: `${config.baseUrl}/api/payment-gateway/ipn`,
      shipping_method: 'NO',
      product_name: productName,
      product_category: (order.productId && order.productId.category) || 'General',
      product_profile: 'general',
      cus_name: order.customerName || req.user.name || 'Customer',
      cus_email: order.email || req.user.email || 'customer@example.com',
      cus_add1: 'Dhaka',
      cus_city: 'Dhaka',
      cus_country: 'Bangladesh',
      cus_phone: order.phone || '01700000000'
    });

    const gatewayRes = await fetch(SSLCOMMERZ_SANDBOX_INIT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: payload.toString()
    });

    const gatewayData = await gatewayRes.json();

    if (!gatewayRes.ok || gatewayData.status !== 'SUCCESS' || !gatewayData.GatewayPageURL) {
      console.error('SSLCommerz initiate gateway error:', {
        httpStatus: gatewayRes.status,
        gatewayStatus: gatewayData && gatewayData.status,
        failedreason: gatewayData && gatewayData.failedreason
      });
      return res.status(502).json({
        message: gatewayData.failedreason || 'Unable to initiate SSLCommerz payment session.'
      });
    }

    return res.status(200).json({
      gatewayUrl: gatewayData.GatewayPageURL,
      transactionId: tranId
    });
  } catch (error) {
    const c = error && error.cause;
    const nc = c && c.cause;
    console.error('Payment initiate error:', {
      name: error && error.name,
      message: error && error.message,
      cause: c
        ? {
            name: c.name,
            message: c.message,
            code: c.code,
            errno: c.errno,
            syscall: c.syscall,
            hostname: c.hostname,
            nestedCause: nc
              ? { name: nc.name, message: nc.message, code: nc.code }
              : undefined
          }
        : undefined
    });
    return res.status(500).json({ message: 'Failed to initiate online payment.' });
  }
});

async function findPaymentByTranId(tranId) {
  return Payment.findOne({
    $or: [{ transactionId: tranId }, { 'attempts.transactionId': tranId }]
  });
}

// Shared helper to validate and mark payment Verified idempotently
async function verifyAndMarkPayment(tranId, valId, config) {
  const payment = await findPaymentByTranId(tranId);
  if (!payment) {
    return { ok: false, reason: 'Payment record not found.' };
  }

  if (payment.paymentStatus === 'Verified') {
    return { ok: true, payment };
  }

  const attempt = Array.isArray(payment.attempts)
    ? payment.attempts.find((a) => a.transactionId === tranId)
    : null;
  const expectedAmount = attempt ? Number(attempt.amount) : Number(payment.amount);

  const validation = await validateWithSSLCommerz(valId, config.storeId, config.storePassword);
  const validStatus = validation.status === 'VALID' || validation.status === 'VALIDATED';
  const amountMatches = Math.abs(Number(validation.amount) - expectedAmount) < 0.01;
  const tranMatches = String(validation.tran_id || '') === String(tranId);
  const currencyMatches = String(validation.currency_type || validation.currency || 'BDT').toUpperCase() === 'BDT';

  if (!validStatus || !amountMatches || !tranMatches || !currencyMatches) {
    return { ok: false, reason: 'Gateway validation failed.', payment };
  }

  payment.paymentStatus = 'Verified';
  payment.transactionId = tranId;
  payment.validationId = String(valId);
  if (attempt) {
    attempt.status = 'Verified';
    attempt.validationId = String(valId);
  }
  if (validation.card_type) {
    payment.paymentMethod = `SSLCommerz (${validation.card_type})`;
  }
  await payment.save();

  return { ok: true, payment };
}

// POST /api/payment-gateway/success - Handle SSLCommerz success redirect
router.post('/success', async (req, res) => {
  const tranId = String((req.body && req.body.tran_id) || '').trim();
  const valId = String((req.body && req.body.val_id) || '').trim();

  try {
    const config = getGatewayConfig();
    if (!config || !tranId || !valId) {
      return res.redirect('/payment-result.html?status=fail');
    }

    const result = await verifyAndMarkPayment(tranId, valId, config);
    if (!result.ok) {
      return res.redirect(`/payment-result.html?status=fail&tran_id=${encodeURIComponent(tranId)}`);
    }

    return res.redirect(
      `/payment-result.html?status=success&tran_id=${encodeURIComponent(tranId)}&order_id=${encodeURIComponent(
        result.payment.orderId.toString()
      )}`
    );
  } catch (error) {
    return res.redirect(`/payment-result.html?status=fail&tran_id=${encodeURIComponent(tranId)}`);
  }
});

// POST /api/payment-gateway/fail - Handle SSLCommerz failure redirect
router.post('/fail', async (req, res) => {
  const tranId = String((req.body && req.body.tran_id) || '').trim();
  try {
    if (tranId) {
      const payment = await findPaymentByTranId(tranId);
      if (payment && payment.paymentStatus !== 'Verified') {
        const attempt = Array.isArray(payment.attempts)
          ? payment.attempts.find((a) => a.transactionId === tranId)
          : null;
        if (attempt) attempt.status = 'Failed';
        payment.paymentStatus = 'Rejected';
        await payment.save();
      }
    }
  } catch (error) {
    // Ignore DB errors on fail redirect so user still lands on result page
  }
  return res.redirect(`/payment-result.html?status=fail&tran_id=${encodeURIComponent(tranId)}`);
});

// POST /api/payment-gateway/cancel - Handle SSLCommerz cancel redirect
router.post('/cancel', async (req, res) => {
  const tranId = String((req.body && req.body.tran_id) || '').trim();
  try {
    if (tranId) {
      const payment = await findPaymentByTranId(tranId);
      if (payment && payment.paymentStatus !== 'Verified') {
        const attempt = Array.isArray(payment.attempts)
          ? payment.attempts.find((a) => a.transactionId === tranId)
          : null;
        if (attempt) attempt.status = 'Cancelled';
        payment.paymentStatus = 'Pending';
        await payment.save();
      }
    }
  } catch (error) {
    // Ignore DB errors on cancel redirect
  }
  return res.redirect(`/payment-result.html?status=cancel&tran_id=${encodeURIComponent(tranId)}`);
});

// POST /api/payment-gateway/ipn - Server-to-server IPN listener (no customer login required)
router.post('/ipn', async (req, res) => {
  try {
    const config = getGatewayConfig();
    if (!config) {
      return res.status(503).json({ message: 'Gateway not configured.' });
    }

    const tranId = String((req.body && req.body.tran_id) || '').trim();
    const valId = String((req.body && req.body.val_id) || '').trim();

    if (!tranId || !valId) {
      return res.status(400).json({ message: 'Missing transaction or validation ID.' });
    }

    const result = await verifyAndMarkPayment(tranId, valId, config);
    if (!result.ok) {
      return res.status(400).json({ message: result.reason });
    }

    return res.status(200).json({ message: 'IPN verified.' });
  } catch (error) {
    return res.status(500).json({ message: 'IPN processing error.' });
  }
});

// GET /api/payment-gateway/shurjopay/return - Verify shurjoPay transaction server-side
router.get('/shurjopay/return', async (req, res) => {
  const spOrderId = String((req.query && req.query.order_id) || '').trim();
  try {
    const spConfig = getShurjoPayConfig();
    if (!spConfig || !spOrderId) {
      return res.redirect('/payment-result.html?status=fail');
    }

    const payment = await Payment.findOne({ 'attempts.spOrderId': spOrderId });
    if (!payment) {
      return res.redirect('/payment-result.html?status=fail');
    }

    if (payment.paymentStatus === 'Verified') {
      return res.redirect(
        `/payment-result.html?status=success&tran_id=${encodeURIComponent(payment.transactionId)}&order_id=${encodeURIComponent(
          payment.orderId.toString()
        )}`
      );
    }

    const auth = await getShurjoPayToken(spConfig);
    const verRes = await fetch(`${spConfig.baseApiUrl}/verification`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth.token}`
      },
      body: JSON.stringify({ order_id: spOrderId })
    });
    const verJson = await verRes.json();
    const verData = Array.isArray(verJson) ? verJson[0] : verJson;

    const attempt = payment.attempts.find((a) => a.spOrderId === spOrderId);
    const expectedAmount = attempt ? Number(attempt.amount) : Number(payment.amount);
    const expectedTranId = attempt ? attempt.transactionId : payment.transactionId;

    const spCodeOk = Number(verData && verData.sp_code) === 1000;
    const bankOk = String((verData && verData.bank_status) || '').toLowerCase() === 'success';
    const amountOk = Math.abs(Number(verData && verData.amount) - expectedAmount) < 0.01;
    const currencyOk = String((verData && verData.currency) || '').toUpperCase() === 'BDT';
    const tranOk = String((verData && verData.customer_order_id) || '') === String(expectedTranId);

    if (!verRes.ok || !spCodeOk || !bankOk || !amountOk || !currencyOk || !tranOk) {
      if (attempt && payment.paymentStatus !== 'Verified') {
        attempt.status = 'Failed';
        await payment.save();
      }
      return res.redirect(`/payment-result.html?status=fail&tran_id=${encodeURIComponent(expectedTranId)}`);
    }

    payment.paymentStatus = 'Verified';
    payment.transactionId = expectedTranId;
    payment.validationId = spOrderId;
    payment.paymentMethod = verData.method ? `shurjoPay (${verData.method})` : 'shurjoPay Sandbox';
    if (attempt) {
      attempt.status = 'Verified';
      attempt.validationId = spOrderId;
    }
    await payment.save();

    return res.redirect(
      `/payment-result.html?status=success&tran_id=${encodeURIComponent(expectedTranId)}&order_id=${encodeURIComponent(
        payment.orderId.toString()
      )}`
    );
  } catch (error) {
    console.error('shurjoPay return error:', { name: error && error.name, message: error && error.message });
    return res.redirect('/payment-result.html?status=fail');
  }
});

// GET /api/payment-gateway/shurjopay/cancel - Handle shurjoPay cancel redirect
router.get('/shurjopay/cancel', async (req, res) => {
  const spOrderId = String((req.query && req.query.order_id) || '').trim();
  try {
    if (spOrderId) {
      const payment = await Payment.findOne({ 'attempts.spOrderId': spOrderId });
      if (payment && payment.paymentStatus !== 'Verified') {
        const attempt = payment.attempts.find((a) => a.spOrderId === spOrderId);
        if (attempt) attempt.status = 'Cancelled';
        payment.paymentStatus = 'Pending';
        await payment.save();
      }
    }
  } catch (error) {
    // Ignore DB errors on cancel redirect
  }
  return res.redirect('/payment-result.html?status=cancel');
});

module.exports = router;
