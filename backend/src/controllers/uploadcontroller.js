const UploadJob = require('../model/UploadJob');
const Record = require('../model/Record');
const AuditLog = require('../model/AuditLog');
const { queueService } = require('../services/queueService');
const { fileProcessor } = require('../services/fileProcessor');
const { generateFileHash, parseFilePreview } = require('../middleware/upload');
const { AppError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');
const fs = require('fs');
const path = require('path');

class UploadController {
  // Upload file
  async uploadFile(req, res, next) {
    try {
      if (!req.file) {
        throw new AppError('No file uploaded', 400);
      }

      const { mapping, idempotencyKey } = req.body;
      // Use a system user ID for non-authenticated uploads
      const userId = req.user?._id || '000000000000000000000000';

      // Generate file hash
      const fileHash = await generateFileHash(req.file.path);

      // Check for existing job with same hash (idempotency)
      const existingJob = await UploadJob.findOne({
        fileHash,
        userId,
        status: { $in: ['pending', 'processing', 'completed'] }
      });

      if (existingJob) {
        // Clean up uploaded file
        fs.unlinkSync(req.file.path);

        return res.json({
          success: true,
          message: 'File already uploaded and processing',
          job: existingJob
        });
      }

      // Parse file to get headers and preview
      const preview = await parseFilePreview(req.file.path, 10);
      const headers = preview.length > 0 ? Object.keys(preview[0]) : [];

      // Create upload job
      const uploadJob = new UploadJob({
        originalName: req.file.originalname,
        filePath: req.file.path,
        fileSize: req.file.size,
        fileHash,
        userId,
        mapping: typeof mapping === 'string' ? JSON.parse(mapping) : (mapping || {}),
        idempotencyKey,
        metadata: {
          headers,
          rowCount: 0 // Will be updated during processing
        }
      });

      await uploadJob.save();

      // Add to processing queue
      const job = await queueService.addUploadJob({
        jobId: uploadJob._id,
        filePath: req.file.path,
        userId,
        mapping: uploadJob.mapping,
        originalName: uploadJob.originalName
      });

      uploadJob.queueJobId = job.id;
      await uploadJob.save();

      // Create audit log (soft fail)
      try {
        await AuditLog.create({
          action: 'file_upload',
          userId,
          source: 'api',
          entityType: 'UploadJob',
          entityId: uploadJob._id,
          details: {
            fileName: uploadJob.originalName,
            fileSize: uploadJob.fileSize,
            fileHash
          },
          ipAddress: req.ip,
          userAgent: req.get('user-agent')
        });
      } catch (auditError) {
        logger.error('Failed to create audit log:', auditError);
      }

      res.status(202).json({
        success: true,
        message: 'File uploaded successfully. Processing started.',
        job: uploadJob
      });
    } catch (error) {
      // Clean up uploaded file on error
      if (req.file?.path && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      logger.error('Upload file error:', error);
      next(error);
    }
  }

  // Get upload job status
  async getJobStatus(req, res, next) {
    try {
      const { jobId } = req.params;

      const job = await UploadJob.findById(jobId)
        .populate('userId', 'name email');

      if (!job) {
        throw new AppError('Upload job not found', 404);
      }

      // No permission checks in non-authenticated mode
      res.json({
        success: true,
        job
      });
    } catch (error) {
      next(error);
    }
  }

  // Get upload history
  async getUploadHistory(req, res, next) {
    try {
      const {
        page = 1,
        limit = 20,
        status,
        startDate,
        endDate
      } = req.query;

      const skip = (page - 1) * limit;

      // Build query - get all uploads in non-authenticated mode
      const query = {};

      if (status && status !== 'all') {
        query.status = status;
      }

      if (startDate || endDate) {
        query.createdAt = {};
        if (startDate) query.createdAt.$gte = new Date(startDate);
        if (endDate) query.createdAt.$lte = new Date(endDate);
      }

      const jobs = await UploadJob.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .populate('userId', 'name email');

      const total = await UploadJob.countDocuments(query);

      res.json({
        success: true,
        jobs,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / limit)
        }
      });
    } catch (error) {
      next(error);
    }
  }

  // Get file preview for re-mapping
  async getFilePreview(req, res, next) {
    try {
      const { jobId } = req.params;

      const job = await UploadJob.findById(jobId);
      if (!job) {
        throw new AppError('Upload job not found', 404);
      }

      // Check permissions
      // No permission checks in non-authenticated mode
      if (!fs.existsSync(job.filePath)) {
        throw new AppError('File not found', 404);
      }

      // Parse file preview
      const preview = await parseFilePreview(job.filePath, 20);
      const headers = preview.length > 0 ? Object.keys(preview[0]) : [];

      res.json({
        success: true,
        headers,
        preview,
        mapping: job.mapping || {}
      });
    } catch (error) {
      next(error);
    }
  }

  // Update mapping for existing upload
  async updateMapping(req, res, next) {
    try {
      const { jobId } = req.params;
      const { mapping } = req.body;

      const job = await UploadJob.findById(jobId);
      if (!job) {
        throw new AppError('Upload job not found', 404);
      }

      // No permission checks in non-authenticated mode

      // Check if job can be updated
      if (job.status !== 'pending') {
        throw new AppError('Cannot update mapping for job that is already processing', 400);
      }

      // Update mapping
      job.mapping = mapping;
      await job.save();

      // Create audit log
      await AuditLog.create({
        action: 'mapping_updated',
        userId: req.user?._id || '000000000000000000000000',
        source: 'api',
        entityType: 'UploadJob',
        entityId: job._id,
        details: {
          newMapping: mapping
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json({
        success: true,
        message: 'Mapping updated successfully',
        job
      });
    } catch (error) {
      next(error);
    }
  }

  // Cancel upload job
  async cancelJob(req, res, next) {
    try {
      const { jobId } = req.params;

      const job = await UploadJob.findById(jobId);
      if (!job) {
        throw new AppError('Upload job not found', 404);
      }

      // No permission checks in non-authenticated mode

      // Check if job can be cancelled
      if (!['pending', 'processing'].includes(job.status)) {
        throw new AppError(`Cannot cancel job with status: ${job.status}`, 400);
      }

      // Update job status
      job.status = 'cancelled';
      await job.save();

      // Remove from queue if processing
      if (job.queueJobId) {
        await queueService.removeJob(job.queueJobId);
      }

      // Clean up file
      if (fs.existsSync(job.filePath)) {
        fs.unlinkSync(job.filePath);
      }

      // Create audit log
      await AuditLog.create({
        action: 'upload_cancelled',
        userId: req.user._id,
        source: 'api',
        entityType: 'UploadJob',
        entityId: job._id,
        details: {
          status: job.status
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json({
        success: true,
        message: 'Upload job cancelled successfully',
        job
      });
    } catch (error) {
      next(error);
    }
  }

  // Retry failed upload
  async retryJob(req, res, next) {
    try {
      const { jobId } = req.params;

      const job = await UploadJob.findById(jobId);
      if (!job) {
        throw new AppError('Upload job not found', 404);
      }

      // Check permissions
      if (job.userId.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
        throw new AppError('Not authorized to retry this job', 403);
      }

      // Check if job can be retried
      if (job.status !== 'failed') {
        throw new AppError(`Cannot retry job with status: ${job.status}`, 400);
      }

      if (!fs.existsSync(job.filePath)) {
        throw new AppError('Original file not found', 404);
      }

      // Reset job status
      job.status = 'pending';
      job.progress = 0;
      job.processedCount = 0;
      job.error = null;
      await job.save();

      // Add to processing queue
      const queueJob = await queueService.addUploadJob({
        jobId: job._id,
        filePath: job.filePath,
        userId: job.userId,
        mapping: job.mapping,
        originalName: job.originalName
      });

      job.queueJobId = queueJob.id;
      await job.save();

      // Create audit log
      await AuditLog.create({
        action: 'upload_retried',
        userId: req.user._id,
        source: 'api',
        entityType: 'UploadJob',
        entityId: job._id,
        details: {
          previousStatus: 'failed',
          newStatus: 'pending'
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      });

      res.json({
        success: true,
        message: 'Upload job queued for retry',
        job
      });
    } catch (error) {
      next(error);
    }
  }

  // Get upload statistics
  async getUploadStats(req, res, next) {
    try {
      const stats = await UploadJob.aggregate([
        {
          $match: {
            userId: req.user._id,
            createdAt: {
              $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) // Last 30 days
            }
          }
        },
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m-%d', date: '$createdAt' }
            },
            total: { $sum: 1 },
            completed: {
              $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] }
            },
            failed: {
              $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] }
            },
            totalRecords: { $sum: '$recordCount' },
            totalSize: { $sum: '$fileSize' }
          }
        },
        { $sort: { _id: 1 } }
      ]);

      // Overall statistics
      const overallStats = await UploadJob.aggregate([
        {
          $match: { userId: req.user._id }
        },
        {
          $group: {
            _id: null,
            totalJobs: { $sum: 1 },
            completedJobs: {
              $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] }
            },
            pendingJobs: {
              $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] }
            },
            processingJobs: {
              $sum: { $cond: [{ $eq: ['$status', 'processing'] }, 1, 0] }
            },
            failedJobs: {
              $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] }
            },
            totalRecords: { $sum: '$recordCount' },
            totalSize: { $sum: '$fileSize' }
          }
        }
      ]);

      res.json({
        success: true,
        dailyStats: stats,
        overallStats: overallStats[0] || {
          totalJobs: 0,
          completedJobs: 0,
          pendingJobs: 0,
          processingJobs: 0,
          failedJobs: 0,
          totalRecords: 0,
          totalSize: 0
        }
      });
    } catch (error) {
      next(error);
    }
  }

  // Get list of uploaders (for admin)
  async getUploaders(req, res, next) {
    try {
      // Only admin can access this
      if (req.user.role !== 'admin') {
        throw new AppError('Not authorized', 403);
      }

      const uploaders = await UploadJob.aggregate([
        {
          $group: {
            _id: '$userId',
            lastUpload: { $max: '$createdAt' },
            uploadCount: { $sum: 1 },
            totalRecords: { $sum: '$recordCount' }
          }
        },
        {
          $lookup: {
            from: 'users',
            localField: '_id',
            foreignField: '_id',
            as: 'user'
          }
        },
        { $unwind: '$user' },
        {
          $project: {
            _id: 1,
            name: '$user.name',
            email: '$user.email',
            role: '$user.role',
            lastUpload: 1,
            uploadCount: 1,
            totalRecords: 1
          }
        },
        { $sort: { lastUpload: -1 } }
      ]);

      res.json({
        success: true,
        uploaders
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new UploadController();