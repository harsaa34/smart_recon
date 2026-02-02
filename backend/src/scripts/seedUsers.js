const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../model/User');
require('dotenv').config();

async function seedUsers() {
  try {
    // Connect to MongoDB
    await mongoose.connect(
      process.env.MONGO_URI || 'mongodb://localhost:27017/smart_reconciliation',
      {
        useNewUrlParser: true,
        useUnifiedTopology: true
      }
    );

    console.log('Connected to MongoDB');

    // Demo users to create
    const demoUsers = [
      {
        name: 'Admin User',
        email: 'admin@example.com',
        password: 'password123',
        role: 'admin'
      },
      {
        name: 'Analyst User',
        email: 'analyst@example.com',
        password: 'password123',
        role: 'analyst'
      },
      {
        name: 'Viewer User',
        email: 'viewer@example.com',
        password: 'password123',
        role: 'viewer'
      }
    ];

    // Clear existing users
    await User.deleteMany({});
    console.log('Cleared existing users');

    // Create new users
    for (const userData of demoUsers) {
      // Check if user exists
      const existingUser = await User.findOne({ email: userData.email });
      
      if (!existingUser) {
        // Hash password
        const hashedPassword = await bcrypt.hash(userData.password, 12);

        // Create user
        const user = await User.create({
          name: userData.name,
          email: userData.email,
          password: hashedPassword,
          role: userData.role,
          isActive: true
        });

        console.log(`Created ${userData.role}: ${userData.email}`);
      } else {
        console.log(`User already exists: ${userData.email}`);
      }
    }

    console.log('\nDemo users created successfully!');
    console.log('\nLogin credentials:');
    console.log('Admin: admin@example.com / password123');
    console.log('Analyst: analyst@example.com / password123');
    console.log('Viewer: viewer@example.com / password123');

    await mongoose.connection.close();
    process.exit(0);
  } catch (error) {
    console.error('Error seeding users:', error);
    process.exit(1);
  }
}

seedUsers();
