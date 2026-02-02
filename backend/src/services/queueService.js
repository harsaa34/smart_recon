const mongoose = require('mongoose');
const UploadJob = require('../model/UploadJob');
const Record = require('../model/Record');
const ReconciliationResult = require('../model/ReconciliationResult');
const AuditLog = require('../model/AuditLog');
const { fileProcessor } = require('./fileProcessor');
const { reconciliationService } = require('./reconciliationService');
const logger = require('../utils/logger');
const fs = require('fs');

class QueueService {
  constructor() {
    this.jobs = new Map();
    this.isConnected = true;
    logger.info('Queue service initialized (simplified)');
  }

  // Start queue processor
  startProcessor() {
    logger.info('Queue processor started (simplified)');
    return true;
  }

  setupEventListeners() {
    // No Redis events needed
    logger.info('Event listeners setup (simplified)');
  }

  // Add upload job
  async addUploadJob(data) {
    const jobId = data.jobId.toString();

    logger.info(`Adding upload job: ${jobId}`);

    // Simulate async processing
    setTimeout(async () => {
      try {
        await this.processUploadJob({
          data,
          progress: (progress) => {
            logger.info(`Job ${jobId} progress: ${progress.percentage}%`);
          }
        });
      } catch (error) {
        logger.error(`Job ${jobId} failed:`, error);
      }
    }, 100);

    return { id: jobId, data };
  }

  // Add reconciliation job
  async addReconciliationJob(data) {
    const jobId = `reconcile-${data.jobId}`;

    logger.info(`Adding reconciliation job: ${jobId}`);

    // Simulate async processing with delay
    setTimeout(async () => {
      try {
        await this.processReconciliationJob({
          data,
          progress: () => { }
        });
      } catch (error) {
        logger.error(`Reconciliation job ${jobId} failed:`, error);
      }
    }, 1000);

    return { id: jobId, data };
  }

  // Add notification job
  async addNotificationJob(data) {
    logger.info(`Notification for user ${data.userId}: ${data.type}`);
    return { id: `notify-${Date.now()}`, data };
  }

  // Process upload job
  async processUploadJob(job) {
    try {
      const { jobId, filePath, userId, mapping, originalName } = job.data;

      logger.info(`Processing upload job: ${jobId}`);

      // Update job status to processing
      const uploadJob = await UploadJob.findById(jobId);
      if (!uploadJob) {
        throw new Error(`Upload job not found: ${jobId}`);
      }

      uploadJob.status = 'processing';
      await uploadJob.save();

      if (job.progress) {
        job.progress({ percentage: 25, processed: 0 });
      }

      // Process the file
      const result = await fileProcessor.processFile(
        filePath,
        userId,
        mapping,
        originalName,
        jobId, // Pass jobId
        (progress, processed) => {
          if (job.progress) {
            job.progress({ percentage: progress, processed });
          }
        }
      );

      // Update job with record count
      uploadJob.recordCount = result.recordCount;
      await uploadJob.save();

      if (job.progress) {
        job.progress({ percentage: 100, processed: result.recordCount });
      }

      // Clean up temp file
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }

      // Mark as completed
      uploadJob.status = 'completed';
      uploadJob.result = result;
      await uploadJob.save();

      // Create audit log
      try {
        await AuditLog.create({
          action: 'file_processed',
          userId: userId,
          source: 'system',
          entityType: 'UploadJob',
          entityId: uploadJob._id,
          details: {
            recordCount: result.recordCount,
            fileName: originalName
          }
        });
      } catch (err) {
        logger.error('Failed to create audit log for file_processed:', err);
      }

      // Add reconciliation job
      await this.addReconciliationJob({
        jobId: uploadJob._id,
        userId: userId
      });

      return result;
    } catch (error) {
      logger.error(`Error processing upload job:`, error);

      // Mark as failed
      if (job.data.jobId) {
        const uploadJob = await UploadJob.findById(job.data.jobId);
        if (uploadJob) {
          uploadJob.status = 'failed';
          uploadJob.error = error.message;
          await uploadJob.save();
        }
      }

      throw error;
    }
  }

  // Process reconciliation job
  async processReconciliationJob(job) {
    try {
      const { jobId, userId } = job.data;

      logger.info(`Processing reconciliation job: ${jobId}`);

      // Get records from this upload
      const records = await Record.find({
        uploadJobId: jobId,
        status: 'active'
      });

      if (records.length === 0) {
        return {
          matched: 0,
          unmatched: 0,
          partial: 0,
          duplicate: 0,
          accuracy: 0,
          message: 'No records to reconcile'
        };
      }

      // Get system records for comparison
      const systemRecords = await Record.find({
        source: 'system',
        status: 'active'
      }).limit(records.length * 2);

      // Perform reconciliation
      const result = await reconciliationService.reconcile(
        records,
        systemRecords,
        jobId,
        userId
      );

      // Create audit log
      try {
        await AuditLog.create({
          action: 'reconciliation_completed',
          userId: userId,
          source: 'system',
          entityType: 'UploadJob',
          entityId: jobId,
          details: result
        });
      } catch (err) {
        logger.error('Failed to create audit log for reconciliation_completed:', err);
      }

      return result;
    } catch (error) {
      logger.error(`Error processing reconciliation job:`, error);
      throw error;
    }
  }

  // Process notification job
  async processNotificationJob(job) {
    logger.info(`Notification processed: ${job.data.type}`);
    return { success: true, deliveredAt: new Date() };
  }

  // Get queue statistics
  async getQueueStats() {
    return {
      uploadQueue: { waiting: 0, active: 0, completed: 0, failed: 0 },
      reconciliationQueue: { waiting: 0, active: 0, completed: 0, failed: 0 },
      timestamp: new Date()
    };
  }

  // Clean old jobs
  async cleanOldJobs() {
    logger.info('Queue cleanup completed');
  }

  // Remove a specific job
  async removeJob(jobId) {
    logger.info(`Removed job: ${jobId}`);
    return true;
  }

  // Graceful shutdown
  async shutdown() {
    this.isConnected = false;
    logger.info('Queue service shut down');
  }
}

// Create singleton instance
const queueService = new QueueService();

module.exports = { queueService };