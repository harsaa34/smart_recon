const crypto = require('crypto');
const UploadJob = require('../model/UploadJob');
const logger = require('../utils/logger');

/**
 * Idempotency middleware to prevent duplicate file processing
 * Required by assignment: "Uploading the same file multiple times must not duplicate records"
 */
const idempotency = async (req, res, next) => {
  // Only apply to POST upload routes
  if (req.method !== 'POST' || !req.path.includes('/upload')) {
    return next();
  }

  try {
    // Skip if no file or user
    if (!req.file || !req.user) {
      return next();
    }

    const userId = req.user._id;
    const filename = req.file.originalname;
    const fileBuffer = req.file.buffer;
    
    // Generate file hash (SHA-256 of file content)
    const fileHash = crypto
      .createHash('sha256')
      .update(fileBuffer)
      .digest('hex');
    
    // Generate unique idempotency key
    const idempotencyKey = crypto
      .createHash('sha256')
      .update(`${fileHash}:${filename}:${userId}`)
      .digest('hex');
    
    // Check if same file was already uploaded by this user
    const existingJob = await UploadJob.findOne({
      idempotencyKey,
      uploadedBy: userId,
      status: { $in: ['completed', 'processing'] }
    });
    
    if (existingJob) {
      logger.info(`Duplicate file detected: ${filename} by user ${userId}`);
      
      return res.status(409).json({
        success: false,
        message: 'This file has already been uploaded',
        data: {
          jobId: existingJob._id,
          status: existingJob.status,
          uploadedAt: existingJob.createdAt
        }
      });
    }
    
    // Attach idempotency key to request for later use
    req.idempotencyKey = idempotencyKey;
    req.fileHash = fileHash;
    
    logger.info(`Idempotency check passed for file: ${filename}`);
    next();
    
  } catch (error) {
    logger.error('Idempotency middleware error:', error);
    // Don't block upload if idempotency check fails
    next();
  }
};

module.exports = idempotency;