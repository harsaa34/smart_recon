const User = require('../model/User');
const AuditLog = require('../model/AuditLog');
const logger = require('../utils/logger');
const bcrypt = require('bcryptjs');

class UserController {
  // Get all users
  async getAllUsers(req, res, next) {
    try {
      const users = await User.find().select('-password');
      res.json({
        success: true,
        data: users
      });
    } catch (error) {
      next(error);
    }
  }

  // Get current user profile
  async getProfile(req, res, next) {
    try {
      const user = await User.findById(req.user._id).select('-password');
      res.json({
        success: true,
        data: user
      });
    } catch (error) {
      next(error);
    }
  }

  // Get user by ID
  async getUserById(req, res, next) {
    try {
      const user = await User.findById(req.params.userId).select('-password');
      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found'
        });
      }
      res.json({
        success: true,
        data: user
      });
    } catch (error) {
      next(error);
    }
  }

  // Create new user
  async createUser(req, res, next) {
    try {
      const { name, email, password, role } = req.body;

      if (!name || !email || !password || !role) {
        return res.status(400).json({
          success: false,
          message: 'All fields are required'
        });
      }

      const existingUser = await User.findOne({ email });
      if (existingUser) {
        return res.status(400).json({
          success: false,
          message: 'Email already in use'
        });
      }

      const user = new User({
        name,
        email,
        password,
        role
      });

      await user.save();

      // Log user creation
      await AuditLog.create({
        action: 'user_created',
        userId: req.user._id,
        source: 'api',
        entityType: 'User',
        entityId: user._id,
        newValue: { name, email, role },
        details: { createdBy: req.user._id }
      });

      res.status(201).json({
        success: true,
        message: 'User created successfully',
        data: user
      });
    } catch (error) {
      next(error);
    }
  }

  // Update user
  async updateUser(req, res, next) {
    try {
      const { userId } = req.params;
      const { name, email, isActive } = req.body;

      // Users can only update their own profile unless they're admin
      if (req.user._id.toString() !== userId && req.user.role !== 'admin') {
        return res.status(403).json({
          success: false,
          message: 'You do not have permission to update this user'
        });
      }

      const user = await User.findById(userId);
      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found'
        });
      }

      const oldValue = {
        name: user.name,
        email: user.email,
        isActive: user.isActive
      };

      if (name) user.name = name;
      if (email) user.email = email;
      if (typeof isActive === 'boolean') user.isActive = isActive;

      await user.save();

      // Log user update
      await AuditLog.create({
        action: 'user_updated',
        userId: req.user._id,
        source: 'api',
        entityType: 'User',
        entityId: user._id,
        oldValue,
        newValue: { name, email, isActive },
        details: { updatedFields: Object.keys(req.body) }
      });

      res.json({
        success: true,
        message: 'User updated successfully',
        data: user
      });
    } catch (error) {
      next(error);
    }
  }

  // Delete user
  async deleteUser(req, res, next) {
    try {
      const user = await User.findByIdAndDelete(req.params.userId);
      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found'
        });
      }

      // Log user deletion
      await AuditLog.create({
        action: 'user_deleted',
        userId: req.user._id,
        source: 'api',
        entityType: 'User',
        entityId: user._id,
        oldValue: { name: user.name, email: user.email, role: user.role },
        details: { deletedBy: req.user._id }
      });

      res.json({
        success: true,
        message: 'User deleted successfully'
      });
    } catch (error) {
      next(error);
    }
  }

  // Change password
  async changePassword(req, res, next) {
    try {
      const { userId } = req.params;
      const { currentPassword, newPassword } = req.body;

      // Users can only change their own password
      if (req.user._id.toString() !== userId) {
        return res.status(403).json({
          success: false,
          message: 'You can only change your own password'
        });
      }

      if (!currentPassword || !newPassword) {
        return res.status(400).json({
          success: false,
          message: 'Current and new password are required'
        });
      }

      const user = await User.findById(userId).select('+password');
      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found'
        });
      }

      const isPasswordValid = await user.comparePassword(currentPassword);
      if (!isPasswordValid) {
        return res.status(400).json({
          success: false,
          message: 'Current password is incorrect'
        });
      }

      user.password = newPassword;
      await user.save();

      // Log password change
      await AuditLog.create({
        action: 'password_changed',
        userId: req.user._id,
        source: 'api',
        entityType: 'User',
        entityId: user._id,
        details: { changedBy: req.user._id }
      });

      res.json({
        success: true,
        message: 'Password changed successfully'
      });
    } catch (error) {
      next(error);
    }
  }

  // Change user role (Admin only)
  async changeUserRole(req, res, next) {
    try {
      const { userId } = req.params;
      const { role } = req.body;

      if (!['admin', 'analyst', 'viewer'].includes(role)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid role'
        });
      }

      const user = await User.findById(userId);
      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found'
        });
      }

      const oldRole = user.role;
      user.role = role;
      await user.save();

      // Log role change
      await AuditLog.create({
        action: 'role_changed',
        userId: req.user._id,
        source: 'api',
        entityType: 'User',
        entityId: user._id,
        oldValue: { role: oldRole },
        newValue: { role },
        details: { changedBy: req.user._id }
      });

      res.json({
        success: true,
        message: 'User role updated successfully',
        data: user
      });
    } catch (error) {
      next(error);
    }
  }

  // Toggle user lock status
  async toggleUserLock(req, res, next) {
    try {
      const user = await User.findById(req.params.userId);
      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found'
        });
      }

      const wasLocked = user.lockUntil && user.lockUntil > new Date();
      user.lockUntil = wasLocked ? null : new Date(Date.now() + 24 * 60 * 60 * 1000);
      await user.save();

      res.json({
        success: true,
        message: wasLocked ? 'User unlocked' : 'User locked',
        data: user
      });
    } catch (error) {
      next(error);
    }
  }

  // Get user activity
  async getUserActivity(req, res, next) {
    try {
      const { userId } = req.params;
      const { limit = 50, page = 1 } = req.query;

      const skip = (page - 1) * limit;

      const activity = await AuditLog.find({
        userId
      })
        .sort({ timestamp: -1 })
        .limit(parseInt(limit))
        .skip(skip);

      const total = await AuditLog.countDocuments({ userId });

      res.json({
        success: true,
        data: activity,
        pagination: {
          total,
          page: parseInt(page),
          limit: parseInt(limit),
          pages: Math.ceil(total / limit)
        }
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new UserController();
