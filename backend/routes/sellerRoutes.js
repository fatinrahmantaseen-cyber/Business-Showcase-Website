const express = require('express');
const mongoose = require('mongoose');
const Product = require('../models/Product');
const SellerProfile = require('../models/SellerProfile');
const { protect, requireRole } = require('../middleware/auth');

const router = express.Router();

// Protect all seller routes so only logged-in sellers can access them
router.use(protect, requireRole('seller'));

// Validate product input fields and compute authoritative finalPrice on the backend
function validateProductInput(body) {
  const productName = String(body.productName || '').trim();
  const description = String(body.description || '').trim();
  const category = String(body.category || '').trim();
  const image = String(body.image || '').trim();
  const price = Number(body.price);
  const rawDiscount = body.discount === '' || body.discount === undefined || body.discount === null
    ? 0
    : Number(body.discount);

  if (!productName || !description || !category || !image) {
    return { error: 'Product name, description, category, and image URL are required.' };
  }

  const isValidUrl =
    image.startsWith('http://') || image.startsWith('https://') || image.startsWith('/');
  if (!isValidUrl) {
    return { error: 'Please enter a valid image URL starting with http://, https://, or /.' };
  }

  if (!Number.isFinite(price) || price <= 0) {
    return { error: 'Price must be greater than zero.' };
  }

  if (!Number.isFinite(rawDiscount) || rawDiscount < 0 || rawDiscount > 100) {
    return { error: 'Discount percentage must be between 0 and 100.' };
  }

  const finalPrice = Number((price - (price * rawDiscount) / 100).toFixed(2));

  // Validate optional galleryImages array
  const rawGallery = Array.isArray(body.galleryImages) ? body.galleryImages : [];
  const galleryImages = [];
  for (const url of rawGallery) {
    const cleanUrl = String(url || '').trim();
    if (!cleanUrl) continue;
    const validGalleryUrl =
      cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://') || cleanUrl.startsWith('/');
    if (!validGalleryUrl) {
      return { error: 'Each gallery image URL must start with http://, https://, or /.' };
    }
    galleryImages.push(cleanUrl);
  }

  // Validate optional specifications array
  const rawSpecs = Array.isArray(body.specifications) ? body.specifications : [];
  const specifications = [];
  for (const spec of rawSpecs) {
    if (!spec) continue;
    const specName = String(spec.name || '').trim();
    const specValue = String(spec.value || '').trim();
    if (!specName && !specValue) continue;
    if (!specName || !specValue) {
      return { error: 'Each specification must include both a name and a value.' };
    }
    specifications.push({ name: specName, value: specValue });
  }

  return {
    data: {
      productName,
      description,
      category,
      image,
      galleryImages,
      specifications,
      price,
      discount: rawDiscount,
      finalPrice
    }
  };
}

// Helper to load a product and verify that the logged-in seller owns it
async function findOwnedProduct(productId, sellerId) {
  if (!mongoose.Types.ObjectId.isValid(productId)) {
    return { status: 400, error: 'Invalid product ID.' };
  }

  const product = await Product.findById(productId);
  if (!product) {
    return { status: 404, error: 'Product not found.' };
  }

  if (!product.sellerId || product.sellerId.toString() !== sellerId.toString()) {
    return { status: 403, error: 'Access denied. You can only manage your own products.' };
  }

  return { product };
}

// GET /api/seller/profile - Get the logged-in seller's shop profile
router.get('/profile', async (req, res) => {
  try {
    const profile = await SellerProfile.findOne({ userId: req.user._id });
    return res.json({
      user: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      profile
    });
  } catch (error) {
    console.error('Get seller profile error:', error.message);
    return res.status(500).json({ message: 'Failed to load seller profile.' });
  }
});

// PUT /api/seller/profile - Update the logged-in seller's shop profile
router.put('/profile', async (req, res) => {
  try {
    const shopName = String(req.body.shopName || '').trim();
    const phone = String(req.body.phone || '').trim();
    const address = String(req.body.address || '').trim();
    const description = String(req.body.description || '').trim();

    if (!shopName || !phone || !address || !description) {
      return res.status(400).json({
        message: 'Shop name, phone number, address, and shop description are required.'
      });
    }

    let profile = await SellerProfile.findOne({ userId: req.user._id });

    if (!profile) {
      profile = new SellerProfile({
        userId: req.user._id,
        shopName,
        phone,
        address,
        description
      });
    } else {
      profile.shopName = shopName;
      profile.phone = phone;
      profile.address = address;
      profile.description = description;
    }

    await profile.save();

    return res.json({
      message: 'Seller profile updated successfully.',
      profile
    });
  } catch (error) {
    console.error('Update seller profile error:', error.message);
    return res.status(500).json({ message: 'Failed to update seller profile.' });
  }
});

// GET /api/seller/products - List only products belonging to the logged-in seller
router.get('/products', async (req, res) => {
  try {
    const products = await Product.find({ sellerId: req.user._id }).sort({ createdAt: -1 });
    return res.json({ products });
  } catch (error) {
    console.error('Get seller products error:', error.message);
    return res.status(500).json({ message: 'Failed to load your products.' });
  }
});

// GET /api/seller/products/:id - Get one product owned by the logged-in seller
router.get('/products/:id', async (req, res) => {
  try {
    const result = await findOwnedProduct(req.params.id, req.user._id);
    if (result.error) {
      return res.status(result.status).json({ message: result.error });
    }

    return res.json({ product: result.product });
  } catch (error) {
    console.error('Get single seller product error:', error.message);
    return res.status(500).json({ message: 'Failed to load product.' });
  }
});

// POST /api/seller/products - Create a new product for the logged-in seller
router.post('/products', async (req, res) => {
  try {
    const validation = validateProductInput(req.body);
    if (validation.error) {
      return res.status(400).json({ message: validation.error });
    }

    const product = await Product.create({
      sellerId: req.user._id,
      ...validation.data
    });

    return res.status(201).json({
      message: 'Product added successfully.',
      product
    });
  } catch (error) {
    console.error('Create product error:', error.message);
    return res.status(500).json({ message: 'Failed to create product.' });
  }
});

// PUT /api/seller/products/:id - Update a product owned by the logged-in seller
router.put('/products/:id', async (req, res) => {
  try {
    const result = await findOwnedProduct(req.params.id, req.user._id);
    if (result.error) {
      return res.status(result.status).json({ message: result.error });
    }

    const validation = validateProductInput(req.body);
    if (validation.error) {
      return res.status(400).json({ message: validation.error });
    }

    const product = result.product;
    product.productName = validation.data.productName;
    product.description = validation.data.description;
    product.category = validation.data.category;
    product.image = validation.data.image;
    product.galleryImages = validation.data.galleryImages;
    product.specifications = validation.data.specifications;
    product.price = validation.data.price;
    product.discount = validation.data.discount;
    product.finalPrice = validation.data.finalPrice;

    await product.save();

    return res.json({
      message: 'Product updated successfully.',
      product
    });
  } catch (error) {
    console.error('Update product error:', error.message);
    return res.status(500).json({ message: 'Failed to update product.' });
  }
});

// DELETE /api/seller/products/:id - Delete a product owned by the logged-in seller
router.delete('/products/:id', async (req, res) => {
  try {
    const result = await findOwnedProduct(req.params.id, req.user._id);
    if (result.error) {
      return res.status(result.status).json({ message: result.error });
    }

    await result.product.deleteOne();

    return res.json({ message: 'Product deleted successfully.' });
  } catch (error) {
    console.error('Delete product error:', error.message);
    return res.status(500).json({ message: 'Failed to delete product.' });
  }
});

module.exports = router;
