const mongoose = require('mongoose');

// Schema for products listed by sellers
const productSchema = new mongoose.Schema({
  sellerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  productName: {
    type: String,
    required: [true, 'Product name is required'],
    trim: true
  },
  description: {
    type: String,
    required: [true, 'Product description is required'],
    trim: true
  },
  category: {
    type: String,
    required: [true, 'Category is required'],
    trim: true
  },
  price: {
    type: Number,
    required: [true, 'Price is required'],
    min: [0, 'Price cannot be negative']
  },
  discount: {
    type: Number,
    default: 0,
    min: [0, 'Discount cannot be less than 0%'],
    max: [100, 'Discount cannot be greater than 100%']
  },
  finalPrice: {
    type: Number,
    required: true,
    min: [0, 'Final price cannot be negative']
  },
  image: {
    type: String,
    required: [true, 'Product image URL is required'],
    trim: true
  },
  galleryImages: {
    type: [String],
    default: []
  },
  specifications: [
    {
      name: { type: String, required: true, trim: true },
      value: { type: String, required: true, trim: true }
    }
  ],
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Automatically calculate finalPrice before validating and saving
productSchema.pre('validate', function () {
  if (typeof this.price === 'number' && !Number.isNaN(this.price) && this.price >= 0) {
    const discountPercent =
      typeof this.discount === 'number' && !Number.isNaN(this.discount) ? this.discount : 0;
    const calculated = this.price - (this.price * discountPercent) / 100;
    this.finalPrice = calculated >= 0 ? Number(calculated.toFixed(2)) : 0;
  }
});

module.exports = mongoose.model('Product', productSchema);
