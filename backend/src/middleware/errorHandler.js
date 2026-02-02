const logger = require('../utils/logger');

// Custom Error Class
class AppError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
    this.status = `${statusCode}`.startsWith('4') ? 'fail' : 'error';
    this.isOperational = true;

    Error.captureStackTrace(this, this.constructor);
  }
}

// Handle specific MongoDB errors
const handleMongoError = (err) => {
  let error = { ...err };
  error.message = err.message;

  // Duplicate key error
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue)[0];
    const value = err.keyValue[field];
    const message = `Duplicate field value: ${value}. Please use another value.`;
    return new AppError(message, 400);
  }

  // Validation error
  if (err.name === 'ValidationError') {
    const errors = Object.values(err.errors).map(el => el.message);
    const message = `Invalid input data: ${errors.join('. ')}`;
    return new AppError(message, 400);
  }

  // Cast error (invalid ObjectId)
  if (err.name === 'CastError') {
    const message = `Invalid ${err.path}: ${err.value}`;
    return new AppError(message, 400);
  }

  return error;
};

// Handle JWT errors
const handleJWTError = () =>
  new AppError('Invalid token. Please log in again.', 401);

const handleJWTExpiredError = () =>
  new AppError('Your token has expired. Please log in again.', 401);

// Main error handler middleware
const errorHandler = (err, req, res, next) => {
  err.statusCode = err.statusCode || 500;
  err.status = err.status || 'error';

  // Log the error
  logger.error(`${err.statusCode} - ${err.message}`, {
    url: req.originalUrl,
    method: req.method,
    ip: req.ip,
    user: req.user?._id || 'anonymous',
    body: req.body,
    params: req.params,
    query: req.query,
    stack: err.stack,
    timestamp: new Date().toISOString()
  });

  // Handle specific errors
  let error = { ...err };
  error.message = err.message;

  if (error.name === 'MongoError') error = handleMongoError(error);
  if (error.name === 'JsonWebTokenError') error = handleJWTError();
  if (error.name === 'TokenExpiredError') error = handleJWTExpiredError();

  // Development mode: send detailed error
  if (process.env.NODE_ENV === 'development') {
    return res.status(error.statusCode).json({
      success: false,
      status: error.status,
      error: error,
      message: error.message,
      stack: error.stack
    });
  }

  // Production mode
  if (error.isOperational) {
    // Operational, trusted error: send message to client
    return res.status(error.statusCode).json({
      success: false,
      status: error.status,
      message: error.message
    });
  }

  // Programming or other unknown error: don't leak error details
  console.error('ERROR 💥', error);
  
  return res.status(500).json({
    success: false,
    status: 'error',
    message: 'Something went wrong!'
  });
};

// Async error wrapper (for async controller methods)
const catchAsync = (fn) => {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
};

// 404 Not Found handler
const notFoundHandler = (req, res, next) => {
  next(new AppError(`Cannot find ${req.originalUrl} on this server.`, 404));
};

// Export everything
module.exports = {
  errorHandler,
  AppError,
  catchAsync,
  notFoundHandler
};