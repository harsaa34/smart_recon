const winston = require('winston');
const path = require('path');
const fs = require('fs');

// Ensure log directory exists
const logDir = path.join(__dirname, '../../logs');
if (!fs.existsSync(logDir)) {
  fs.mkdirSync(logDir, { recursive: true });
}

// Define log format
const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.splat(),
  winston.format.json()
);

// Create logger instance
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: logFormat,
  defaultMeta: { service: 'smart-reconciliation' },
  transports: [
    // Write all logs with level 'error' and below to error.log
    new winston.transports.File({
      filename: path.join(logDir, 'error.log'),
      level: 'error',
      maxsize: 5242880, // 5MB
      maxFiles: 5
    }),
    
    // Write all logs with level 'info' and below to combined.log
    new winston.transports.File({
      filename: path.join(logDir, 'combined.log'),
      maxsize: 5242880, // 5MB
      maxFiles: 5
    }),
    
    // Console transport for development
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    })
  ]
});

// Add request logging middleware
logger.requestLogger = (req, res, next) => {
  const startTime = Date.now();
  
  // Log response when finished
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    
    const logData = {
      method: req.method,
      url: req.url,
      status: res.statusCode,
      duration: `${duration}ms`,
      ip: req.ip,
      userAgent: req.get('user-agent'),
      userId: req.user?._id
    };
    
    if (res.statusCode >= 400) {
      logger.error('Request failed', logData);
    } else {
      logger.info('Request completed', logData);
    }
  });
  
  next();
};

// Audit log helper
logger.audit = (action, userId, details, entityType, entityId) => {
  const auditLog = {
    action,
    userId,
    details,
    entityType,
    entityId,
    timestamp: new Date().toISOString()
  };
  
  logger.info('Audit log', auditLog);
  
  // In production, this would also write to a dedicated audit log
  const auditStream = fs.createWriteStream(
    path.join(logDir, 'audit.log'),
    { flags: 'a' }
  );
  
  auditStream.write(JSON.stringify(auditLog) + '\n');
  auditStream.end();
};

// Performance logging
logger.performance = (operation, duration, metadata = {}) => {
  logger.info('Performance metric', {
    operation,
    duration: `${duration}ms`,
    ...metadata
  });
};

// Error logging with context
logger.errorWithContext = (error, context = {}) => {
  logger.error('Error occurred', {
    error: error.message,
    stack: error.stack,
    ...context
  });
};

// Database query logging
logger.dbQuery = (operation, collection, duration, query = {}) => {
  if (process.env.LOG_DB_QUERIES === 'true') {
    logger.debug('Database query', {
      operation,
      collection,
      duration: `${duration}ms`,
      query: JSON.stringify(query)
    });
  }
};

// Security event logging
logger.security = (event, details, severity = 'medium') => {
  logger.warn('Security event', {
    event,
    details,
    severity,
    timestamp: new Date().toISOString(),
    ip: details.ip
  });
};

// Export logger
module.exports = logger;