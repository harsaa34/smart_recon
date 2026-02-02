require('dotenv').config();
const app = require('./src/app');
const mongoose = require('mongoose');
const { setupWebSocket } = require('./src/websocket/auditWebSocket');
const logger = require('./src/utils/logger');

const PORT = process.env.PORT || 5000;
const MONGODB_URI =
  process.env.MONGO_URI || 'mongodb://localhost:27017/smart_reconciliation';


// Create HTTP server
const server = app.listen(PORT, async () => {
  try {
    logger.info(`Server running on port ${PORT}`);
    
    // Setup WebSocket
    setupWebSocket(server);
    
    // Connect to MongoDB (non-blocking in development)
    try {
      await mongoose.connect(MONGODB_URI, {
        useNewUrlParser: true,
        useUnifiedTopology: true,
        serverSelectionTimeoutMS: 5000
      });
      logger.info(`Connected to MongoDB at ${MONGODB_URI}`);
      
      // Start queue processor only if DB connected
      try {
        const { queueService } = require('./src/services/queueService');
        queueService.startProcessor();
      } catch (queueError) {
        logger.warn('Could not start queue processor:', queueError.message);
      }
    } catch (dbError) {
      logger.warn(`MongoDB connection failed: ${dbError.message}`);
      logger.warn('Running in development mode without database');
      logger.warn(`Try starting MongoDB at ${MONGODB_URI}`);
    }
    
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received. Shutting down gracefully...');
  server.close(() => {
    mongoose.connection.close(false, () => {
      logger.info('MongoDB connection closed.');
      process.exit(0);
    });
  });
});

process.on('SIGINT', () => {
  logger.info('SIGINT received. Shutting down gracefully...');
  server.close(() => {
    mongoose.connection.close(false, () => {
      logger.info('MongoDB connection closed.');
      process.exit(0);
    });
  });
});

// Handle unhandled rejections
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error);
  process.exit(1);
});