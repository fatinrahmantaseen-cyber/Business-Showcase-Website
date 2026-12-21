const mongoose = require('mongoose');

// Schema for manual payment references linked to an Order
const paymentSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
      unique: true
    },
    orderIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Order'
      }
    ],
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    transactionId: {
      type: String,
      trim: true,
      unique: true,
      sparse: true
    },
    validationId: {
      type: String,
      trim: true,
      default: ''
    },
    amount: {
      type: Number,
      required: true,
      min: [0, 'Amount cannot be negative']
    },
    paymentMethod: {
      type: String,
      trim: true,
      default: 'Manual Reference'
    },
    paymentStatus: {
      type: String,
      enum: ['Pending', 'Submitted', 'Verified', 'Rejected', 'Refunded'],
      default: 'Pending'
    },
    isArchived: {
      type: Boolean,
      default: false
    },
    attempts: [
      {
        transactionId: { type: String, required: true },
        spOrderId: { type: String, default: '' },
        amount: { type: Number, required: true },
        status: {
          type: String,
          enum: ['Pending', 'Failed', 'Cancelled', 'Verified'],
          default: 'Pending'
        },
        validationId: { type: String, default: '' },
        createdAt: { type: Date, default: Date.now }
      }
    ]
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model('Payment', paymentSchema);
