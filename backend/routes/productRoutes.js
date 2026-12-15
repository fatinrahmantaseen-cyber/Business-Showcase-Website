const express = require('express');
const mongoose = require('mongoose');
const Product = require('../models/Product');
const User = require('../models/User');
const SellerProfile = require('../models/SellerProfile');

const router = express.Router();

// Escape special regex characters so user search text cannot break regex queries
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Attach seller and shop details to each product without exposing sensitive fields
async function attachSellerInfo(products) {
  if (!products.length) {
    return [];
  }

  const sellerIds = [
    ...new Set(
      products
        .filter((item) => item && item.sellerId)
        .map((item) => item.sellerId.toString())
    )
  ];

  const [users, profiles] = sellerIds.length
    ? await Promise.all([
        User.find({ _id: { $in: sellerIds } }).select('name email'),
        SellerProfile.find({ userId: { $in: sellerIds } })
      ])
    : [[], []];

  const userMap = new Map(
    users.filter((u) => u && u._id).map((u) => [u._id.toString(), u])
  );
  const profileMap = new Map(
    profiles.filter((p) => p && p.userId).map((p) => [p.userId.toString(), p])
  );

  return products.map((product) => {
    const sellerKey = product.sellerId ? product.sellerId.toString() : '';
    const user = sellerKey ? userMap.get(sellerKey) : null;
    const profile = sellerKey ? profileMap.get(sellerKey) : null;
    const price = Number(product.price || 0);
    const discount = Number(product.discount || 0);
    const finalPrice =
      typeof product.finalPrice === 'number'
        ? product.finalPrice
        : Number((price - (price * discount) / 100).toFixed(2));

    return {
      _id: product._id,
      sellerId: product.sellerId || null,
      productName: product.productName,
      description: product.description,
      category: product.category,
      price,
      discount,
      finalPrice,
      image: product.image,
      galleryImages: Array.isArray(product.galleryImages) ? product.galleryImages : [],
      specifications: Array.isArray(product.specifications) ? product.specifications : [],
      createdAt: product.createdAt,
      seller: {
        name: user ? user.name : 'Seller',
        email: user ? user.email : '',
        shopName: profile ? profile.shopName : user ? user.name + "'s Shop" : 'Independent Seller',
        phone: profile ? profile.phone : '',
        address: profile ? profile.address : '',
        description: profile ? profile.description : ''
      }
    };
  });
}

// GET /api/products - Public route to list, search, and filter products
router.get('/', async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const category = String(req.query.category || '').trim();
    const limitParam = Number.parseInt(req.query.limit, 10);

    const filter = {};

    if (category && category.toLowerCase() !== 'all') {
      filter.category = new RegExp('^' + escapeRegex(category) + '$', 'i');
    }

    if (search) {
      const searchRegex = new RegExp(escapeRegex(search), 'i');
      filter.$or = [
        { productName: searchRegex },
        { description: searchRegex },
        { category: searchRegex }
      ];
    }

    let query = Product.find(filter).sort({ createdAt: -1 });
    if (Number.isInteger(limitParam) && limitParam > 0) {
      query = query.limit(limitParam);
    }

    const products = await query;
    const productsWithSellers = await attachSellerInfo(products);

    return res.json({ products: productsWithSellers });
  } catch (error) {
    console.error('Fetch products error:', error.message);
    return res.status(500).json({
      message: 'Failed to load products from the database.'
    });
  }
});

// GET /api/products/:id - Public route to get a single product with seller info
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid product ID.' });
    }

    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({ message: 'Product not found.' });
    }

    const [productWithSeller] = await attachSellerInfo([product]);
    return res.json({ product: productWithSeller });
  } catch (error) {
    console.error('Fetch single product error:', error.message);
    return res.status(500).json({
      message: 'Failed to load product details.'
    });
  }
});

module.exports = router;
