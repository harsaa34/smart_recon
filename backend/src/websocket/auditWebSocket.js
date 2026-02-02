const socketIo = require('socket.io');
const jwt = require('jsonwebtoken');
const User = require('../model/User');
const logger = require('../utils/logger');

class AuditWebSocket {
  constructor(server) {
    this.io = socketIo(server, {
      cors: {
        origin: process.env.FRONTEND_URL || 'http://localhost:3000',
        credentials: true
      }
    });
    
    this.userConnections = new Map(); // userId -> Set of socketIds
    this.setupMiddleware();
    this.setupEventHandlers();
  }

  setupMiddleware() {
    // Authentication middleware for socket connections
    this.io.use(async (socket, next) => {
      try {
        const token = socket.handshake.auth.token;
        
        if (!token) {
          return next(new Error('Authentication error: No token provided'));
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
        
        const user = await User.findOne({
          _id: decoded.userId,
          isActive: true
        });

        if (!user) {
          return next(new Error('Authentication error: User not found'));
        }

        socket.userId = user._id;
        socket.userRole = user.role;
        socket.userData = {
          id: user._id,
          email: user.email,
          name: user.name,
          role: user.role
        };
        
        logger.info(`Socket authenticated for user: ${user._id}`);
        next();
      } catch (error) {
        logger.error('Socket authentication error:', error);
        next(new Error(`Authentication error: ${error.message}`));
      }
    });
  }

  setupEventHandlers() {
    this.io.on('connection', (socket) => {
      const userId = socket.userId;
      
      logger.info(`User ${userId} connected via WebSocket`);
      
      // Track user connections
      if (!this.userConnections.has(userId)) {
        this.userConnections.set(userId, new Set());
      }
      this.userConnections.get(userId).add(socket.id);

      // Join user-specific room
      socket.join(`user-${userId}`);
      socket.join(`role-${socket.userRole}`);

      // Handle upload progress
      socket.on('upload:progress', (data) => {
        this.io.to(`user-${userId}`).emit('upload:progress', data);
      });

      // Handle reconciliation progress
      socket.on('reconciliation:progress', (data) => {
        this.io.to(`user-${userId}`).emit('reconciliation:progress', data);
      });

      // Handle audit log subscription
      socket.on('audit:subscribe', (data) => {
        const auditRoom = `audit-${data.entityId || 'all'}`;
        socket.join(auditRoom);
        logger.info(`User ${userId} subscribed to audit room: ${auditRoom}`);
      });

      // Handle audit log unsubscription
      socket.on('audit:unsubscribe', (data) => {
        const auditRoom = `audit-${data.entityId || 'all'}`;
        socket.leave(auditRoom);
        logger.info(`User ${userId} unsubscribed from audit room: ${auditRoom}`);
      });

      // Broadcast upload job updates
      socket.on('uploadJob:subscribe', (jobId) => {
        const jobRoom = `uploadJob-${jobId}`;
        socket.join(jobRoom);
      });

      // Disconnect handler
      socket.on('disconnect', () => {
        const connections = this.userConnections.get(userId);
        if (connections) {
          connections.delete(socket.id);
          if (connections.size === 0) {
            this.userConnections.delete(userId);
            logger.info(`User ${userId} fully disconnected`);
          }
        }
        logger.info(`Socket ${socket.id} disconnected from user ${userId}`);
      });

      // Error handler
      socket.on('error', (error) => {
        logger.error(`Socket error for user ${userId}:`, error);
      });
    });
  }

  // Broadcast methods
  broadcastUploadProgress(jobId, data) {
    this.io.to(`uploadJob-${jobId}`).emit('upload:progress', {
      jobId,
      ...data
    });
  }

  broadcastReconciliationProgress(jobId, data) {
    this.io.to(`uploadJob-${jobId}`).emit('reconciliation:progress', {
      jobId,
      ...data
    });
  }

  broadcastAuditLog(auditLog, entityId) {
    this.io.to(`audit-${entityId}`).emit('audit:new', auditLog);
    this.io.to('audit-all').emit('audit:new', auditLog);
  }

  broadcastUploadJobStatus(jobId, status) {
    this.io.to(`uploadJob-${jobId}`).emit('uploadJob:status', {
      jobId,
      status,
      timestamp: new Date()
    });
  }

  broadcastReconciliationComplete(jobId, results) {
    this.io.to(`uploadJob-${jobId}`).emit('reconciliation:complete', {
      jobId,
      results,
      timestamp: new Date()
    });
  }

  broadcastToUser(userId, event, data) {
    this.io.to(`user-${userId}`).emit(event, data);
  }

  broadcastToRole(role, event, data) {
    this.io.to(`role-${role}`).emit(event, data);
  }

  getConnectedUsers() {
    return Array.from(this.userConnections.keys());
  }

  getUserSockets(userId) {
    return this.userConnections.get(userId) || new Set();
  }

  isUserConnected(userId) {
    const connections = this.userConnections.get(userId);
    return connections && connections.size > 0;
  }
}

// Singleton instance
let wsInstance = null;

const setupWebSocket = (server) => {
  wsInstance = new AuditWebSocket(server);
  logger.info('WebSocket server initialized');
  return wsInstance;
};

const getWebSocket = () => {
  if (!wsInstance) {
    throw new Error('WebSocket not initialized');
  }
  return wsInstance;
};

module.exports = {
  setupWebSocket,
  getWebSocket,
  AuditWebSocket
};
