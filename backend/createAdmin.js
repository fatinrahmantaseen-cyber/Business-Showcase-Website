const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');

// Run manually from terminal: node backend/createAdmin.js "Admin Name" "admin@example.com" "StrongPassword123"
async function createAdmin() {
  const name = process.argv[2] || 'Site Admin';
  const email = (process.argv[3] || process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.argv[4] || process.env.ADMIN_PASSWORD || '';

  if (!email || !password || password.length < 6) {
    console.error('Usage: node backend/createAdmin.js "Admin Name" "admin@example.com" "Password123"');
    process.exit(1);
  }

  await connectDB();

  const existing = await User.findOne({ email });
  if (existing) {
    console.log('An account with this email already exists (role:', existing.role + ').');
    await mongoose.disconnect();
    return;
  }

  await User.create({ name, email, password, role: 'admin' });
  console.log('Admin account created successfully for:', email);
  await mongoose.disconnect();
}

createAdmin().catch((err) => {
  console.error('Failed to create admin:', err.message);
  process.exit(1);
});
