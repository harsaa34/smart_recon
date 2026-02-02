const jwt = require('jsonwebtoken');
const User = require('../model/User');
const AuditLog = require('../model/AuditLog');
const logger = require('../utils/logger');

const auth = async (req, res, next) => {
  try {
    const authHeader = req.header('Authorization');
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new Error('No authentication token');
    }

    const token = authHeader.replace('Bearer ', '');
    
    // Dev mode: allow tokens with 'devsignature' for testing
    let decoded;
    if (token.endsWith('.devsignature') && process.env.NODE_ENV !== 'production') {
      // Parse dev token without verification (dev mode only)
      try {
        const parts = token.split('.');
        if (parts.length === 3) {
          const payload = Buffer.from(parts[1], 'base64').toString('utf-8');
          decoded = JSON.parse(payload);
          console.log('Dev token accepted (development mode)');
        } else {
          throw new Error('Invalid dev token format');
        }
      } catch (err) {
        throw new Error('Invalid dev token');
      }
    } else {
      // Normal production token verification
      decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
    }
    
    const user = await User.findOne({
      _id: decoded.userId,
      isActive: true
    }).select('+blacklistedTokens');

    if (!user) {
      throw new Error('User not found or inactive');
    }

    // Check if token is blacklisted
    if (user.blacklistedTokens && user.blacklistedTokens.includes(token)) {
      throw new Error('Token has been invalidated');
    }

    // Check if password was changed after token was issued
    if (user.changedPasswordAfter(decoded.iat)) {
      throw new Error('Password was changed. Please login again.');
    }

    req.token = token;
    req.user = user;
    
    // Log API call (not every auth, that's too much logging)
    // Removed: was causing validation errors with invalid action 'user_authenticated'
    
    next();
  } catch (error) {
    logger.error('Authentication error:', error);
    
    // Log failed authentication attempt (use system_error instead of auth_failed)
    try {
      await AuditLog.create({
        action: 'system_error',
        source: 'api',
        userId: null,
        details: {
          error: error.message,
          endpoint: req.path,
          ip: req.ip,
          errorType: 'authentication_failed'
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        dataHash: 'N/A',
        metadata: {
          endpoint: req.path,
          method: req.method,
          statusCode: 401
        }
      });
    } catch (auditError) {
      // If audit log fails, just continue with error response
      logger.warn('Could not log authentication error:', auditError.message);
    }
    
    res.status(401).json({
      success: false,
      message: 'Please authenticate',
      error: error.message
    });
  }
};

const roleGuard = (roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required'
      });
    }

    if (!roles.includes(req.user.role)) {
      // Log unauthorized access attempt
      AuditLog.create({
        action: 'unauthorized_access',
        userId: req.user._id,
        source: 'api',
        details: {
          requiredRoles: roles,
          userRole: req.user.role,
          endpoint: req.path
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      return res.status(403).json({
        success: false,
        message: 'Insufficient permissions'
      });
    }

    next();
  };
};

const permissionGuard = (permissions) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required'
      });
    }

    const userPermissions = getPermissionsForRole(req.user.role);
    const hasPermission = permissions.some(permission => 
      userPermissions.includes(permission)
    );

    if (!hasPermission) {
      // Log permission denied
      AuditLog.create({
        action: 'permission_denied',
        userId: req.user._id,
        source: 'api',
        details: {
          requiredPermissions: permissions,
          userPermissions: userPermissions,
          endpoint: req.path
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });
      
      return res.status(403).json({
        success: false,
        message: 'Permission denied'
      });
    }

    next();
  };
};

const getPermissionsForRole = (role) => {
  const permissions = {
    admin: [
      'user:create', 'user:read', 'user:update', 'user:delete',
      'upload:create', 'upload:read', 'upload:update', 'upload:delete',
      'reconciliation:run', 'reconciliation:read', 'reconciliation:update', 'reconciliation:export',
      'audit:read', 'audit:export',
      'settings:read', 'settings:update',
      'system:monitor'
    ],
    analyst: [
      'upload:create', 'upload:read',
      'reconciliation:read', 'reconciliation:update',
      'audit:read'
    ],
    viewer: [
      'upload:read',
      'reconciliation:read',
      'audit:read'
    ]
  };

  return permissions[role] || [];
};

// Generate JWT token
const generateToken = (userId) => {
  return jwt.sign(
    { userId },
    process.env.JWT_SECRET || 'your-secret-key',
    { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
  );
};

// Generate refresh token
const generateRefreshToken = (userId) => {
  return jwt.sign(
    { userId, type: 'refresh' },
    process.env.JWT_REFRESH_SECRET || 'your-refresh-secret-key',
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' }
  );
};

// Blacklist token (for logout)
const blacklistToken = async (userId, token) => {
  try {
    await User.findByIdAndUpdate(userId, {
      $push: { blacklistedTokens: token }
    });
  } catch (error) {
    logger.error('Failed to blacklist token:', error);
    throw error;
  }
};

// Clear old blacklisted tokens
const cleanupBlacklistedTokens = async (userId) => {
  try {
    const user = await User.findById(userId).select('+blacklistedTokens');
    if (user && user.blacklistedTokens) {
      // Keep only tokens from last 7 days
      const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      
      // This is a simplified cleanup - in production, you'd want to store
      // tokens with timestamps for proper cleanup
      if (user.blacklistedTokens.length > 100) {
        user.blacklistedTokens = user.blacklistedTokens.slice(-50);
        await user.save();
      }
    }
  } catch (error) {
    logger.error('Failed to cleanup blacklisted tokens:', error);
  }
};

module.exports = {
  auth,
  roleGuard,
  permissionGuard,
  generateToken,
  generateRefreshToken,
  blacklistToken,
  cleanupBlacklistedTokens,
  getPermissionsForRole
};