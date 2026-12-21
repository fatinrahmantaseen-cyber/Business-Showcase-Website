
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');

// Load environment variables from the project root
require('dotenv').config({
  path: path.join(__dirname, '..', '.env')
});

// Import database connection and routes
const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const productRoutes = require('./routes/productRoutes');
const sellerRoutes = require('./routes/sellerRoutes');
const enquiryRoutes = require('./routes/enquiryRoutes');
const { router: categoryRoutes, seedDefaultCategories } = require('./routes/categoryRoutes');
const adminRoutes = require('./routes/adminRoutes');
const orderRoutes = require('./routes/orderRoutes');
const paymentGatewayRoutes = require('./routes/paymentGatewayRoutes');

// Initialize Express
const app = express();

// Render provides PORT automatically.
// Local development uses port 5000.
const PORT = process.env.PORT || 5000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Serve frontend static files
const frontendPath = path.join(__dirname, '..', 'frontend');
app.use(express.static(frontendPath));

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/seller', sellerRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/payment-gateway', paymentGatewayRoutes);
app.use('/api', orderRoutes);
app.use('/api', enquiryRoutes);

// Homepage
app.get('/', (req, res) => {
  res.sendFile(path.join(frontendPath, 'index.html'));
});

// Health check
app.get('/api/health', (req, res) => {
  const dbStates = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting'
  };

  res.status(200).json({
    status: 'ok',
    message: 'Business Showcase API is running',
    database:
      dbStates[mongoose.connection.readyState] || 'unknown'
  });
});

// Start server after MongoDB connects
async function startServer() {
  try {
    await connectDB();
    await seedDefaultCategories();

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Business Showcase server running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
}

startServer();
