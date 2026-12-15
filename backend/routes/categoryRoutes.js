const express = require('express');
const mongoose = require('mongoose');
const Category = require('../models/Category');
const Product = require('../models/Product');
const { protect, requireRole } = require('../middleware/auth');

const router = express.Router();

const DEFAULT_CATEGORIES = [
  { name: 'Electronics', description: 'Gadgets, accessories, and everyday tech items.' },
  { name: 'Fashion & Apparel', description: 'Clothing, footwear, and lifestyle wear.' },
  { name: 'Home & Living', description: 'Decor, furnishings, and home essentials.' },
  { name: 'Books & Stationery', description: 'Study supplies, notebooks, and reading picks.' },
  { name: 'Crafts & Handmade', description: 'Unique artisan and locally crafted goods.' },
  { name: 'Food & Beverages', description: 'Snacks, specialty drinks, and pantry items.' },
  { name: 'Other', description: 'General products and miscellaneous items.' }
];

// Seed default categories once without creating duplicates
async function seedDefaultCategories() {
  try {
    const count = await Category.countDocuments();
    if (count > 0) return;

    for (const item of DEFAULT_CATEGORIES) {
      await Category.updateOne(
        { name: item.name },
        { $setOnInsert: item },
        { upsert: true }
      );
    }
    console.log('Default categories seeded.');
  } catch (error) {
    console.error('Category seed error:', error.message);
  }
}

// GET /api/categories - Public route to list all categories
router.get('/', async (req, res) => {
  try {
    const categories = await Category.find().sort({ name: 1 });
    return res.json({ categories });
  } catch (error) {
    console.error('Fetch categories error:', error.message);
    return res.status(500).json({ message: 'Failed to load categories.' });
  }
});

// POST /api/categories - Admin-only route to create a category
router.post('/', protect, requireRole('admin'), async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();

    if (!name) {
      return res.status(400).json({ message: 'Category name is required.' });
    }

    const existing = await Category.findOne({ name: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') });
    if (existing) {
      return res.status(400).json({ message: 'A category with this name already exists.' });
    }

    const category = await Category.create({ name, description });
    return res.status(201).json({ message: 'Category created successfully.', category });
  } catch (error) {
    console.error('Create category error:', error.message);
    return res.status(500).json({ message: 'Failed to create category.' });
  }
});

// PUT /api/categories/:id - Admin-only route to update a category
router.put('/:id', protect, requireRole('admin'), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid category ID.' });
    }

    const category = await Category.findById(req.params.id);
    if (!category) {
      return res.status(404).json({ message: 'Category not found.' });
    }

    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();

    if (!name) {
      return res.status(400).json({ message: 'Category name is required.' });
    }

    const duplicate = await Category.findOne({
      _id: { $ne: category._id },
      name: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i')
    });
    if (duplicate) {
      return res.status(400).json({ message: 'Another category with this name already exists.' });
    }

    category.name = name;
    category.description = description;
    await category.save();

    return res.json({ message: 'Category updated successfully.', category });
  } catch (error) {
    console.error('Update category error:', error.message);
    return res.status(500).json({ message: 'Failed to update category.' });
  }
});

// DELETE /api/categories/:id - Admin-only route to delete an unused category
router.delete('/:id', protect, requireRole('admin'), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid category ID.' });
    }

    const category = await Category.findById(req.params.id);
    if (!category) {
      return res.status(404).json({ message: 'Category not found.' });
    }

    const inUseCount = await Product.countDocuments({
      category: new RegExp('^' + category.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i')
    });
    if (inUseCount > 0) {
      return res.status(400).json({
        message: 'Cannot delete this category because ' + inUseCount + ' product(s) are using it.'
      });
    }

    await category.deleteOne();
    return res.json({ message: 'Category deleted successfully.' });
  } catch (error) {
    console.error('Delete category error:', error.message);
    return res.status(500).json({ message: 'Failed to delete category.' });
  }
});

module.exports = { router, seedDefaultCategories };
