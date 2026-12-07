const mongoose = require('mongoose');

// Connect Express app to MongoDB Atlas using Mongoose
async function connectDB() {
  const mongoURI = process.env.MONGODB_URI;

  // Make sure the user configured a real MongoDB Atlas URI in .env
  if (!mongoURI || mongoURI.includes('<username>') || mongoURI.includes('<cluster-url>')) {
    console.error('MongoDB connection error: Please add your real MONGODB_URI in the .env file.');
    return false;
  }

  try {
    const conn = await mongoose.connect(mongoURI);
    console.log(`MongoDB Atlas connected: ${conn.connection.host}`);
    return true;
  } catch (error) {
    console.error('MongoDB Atlas connection failed:', error.message);
    return false;
  }
}

module.exports = connectDB;
