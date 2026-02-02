const { reconciliationService } = require('../services/reconciliationService');
const UploadJob = require('../model/UploadJob');
const Record = require('../model/Record');
const ReconciliationResult = require('../model/ReconciliationResult');
const AuditLog = require('../model/AuditLog');
const logger = require('../utils/logger');

class ReconciliationController {
  // Start reconciliation between two uploads
  async startReconciliation(req, res) {
    try {
      const { sourceJobId, targetJobId } = req.body;
      // Use system user ID for non-authenticated operations
      const userId = req.user?._id || '000000000000000000000000';

      // Validation
      if (!sourceJobId || !targetJobId) {
        return res.status(400).json({
          success: false,
          message: 'Both sourceJobId and targetJobId are required'
        });
      }

      if (sourceJobId === targetJobId) {
        return res.status(400).json({
          success: false,
          message: 'Source and target cannot be the same job'
        });
      }

      // Get upload jobs
      const sourceJob = await UploadJob.findById(sourceJobId);
      const targetJob = await UploadJob.findById(targetJobId);

      if (!sourceJob || !targetJob) {
        return res.status(404).json({
          success: false,
          message: 'One or both upload jobs not found'
        });
      }

      // Get records from both jobs
      const sourceRecords = await Record.find({ uploadJobId: sourceJobId });
      const targetRecords = await Record.find({ uploadJobId: targetJobId });

      if (sourceRecords.length === 0 || targetRecords.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'No records found in one or both uploads'
        });
      }

      logger.info(`Starting reconciliation: ${sourceJobId} vs ${targetJobId}`);

      // Create reconciliation job
      const reconciliationJob = new ReconciliationResult({
        sourceJobId,
        targetJobId,
        startedBy: userId,
        startedAt: new Date(),
        status: 'processing'
      });

      await reconciliationJob.save();

      // Start reconciliation in background
      reconciliationService.reconcile(sourceRecords, targetRecords, reconciliationJob._id, userId)
        .then(async (summary) => {
          reconciliationJob.status = 'completed';
          reconciliationJob.summary = summary;
          reconciliationJob.completedAt = new Date();
          await reconciliationJob.save();
        })
        .catch(async (error) => {
          reconciliationJob.status = 'failed';
          reconciliationJob.error = error.message;
          await reconciliationJob.save();
        });

      res.json({
        success: true,
        message: 'Reconciliation started',
        jobId: reconciliationJob._id,
        status: 'processing'
      });

    } catch (error) {
      logger.error('Start reconciliation error:', error);
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  }

  // Get overall reconciliation summary
  async getOverallSummary(req, res) {
    try {
      const allResults = await ReconciliationResult.find();
      const uploadJobs = await UploadJob.find().sort({ createdAt: -1 }).limit(7);

      const summary = {
        total: allResults.length,
        matched: allResults.filter(r => r.status === 'matched').length,
        partial: allResults.filter(r => r.status === 'partial').length,
        unmatched: allResults.filter(r => r.status === 'unmatched').length,
        duplicate: allResults.filter(r => r.status === 'duplicate').length,
        accuracy: 0,
        recentUploads: uploadJobs.length,
        totalRecords: allResults.length,
        matchedRecords: allResults.filter(r => r.status === 'matched').length,
        unmatchedRecords: allResults.filter(r => r.status === 'unmatched').length,
        duplicateRecords: allResults.filter(r => r.status === 'duplicate').length
      };

      if (summary.total > 0) {
        summary.accuracy = Math.round(
          ((summary.matched + (summary.partial * 0.7)) / summary.total) * 100
        );
      }

      res.json({
        success: true,
        ...summary
      });

    } catch (error) {
      logger.error('Get overall summary error:', error);
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  }

  // Get reconciliation statistics
  async getStats(req, res) {
    try {
      const allResults = await ReconciliationResult.find();
      const uploadJobs = await UploadJob.find().sort({ createdAt: -1 });

      // Generate daily statistics for the last 30 days
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const dailyStats = {};
      for (let i = 0; i < 30; i++) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        const dateStr = date.toISOString().split('T')[0];
        dailyStats[dateStr] = {
          date: dateStr,
          matched: 0,
          unmatched: 0,
          partial: 0,
          duplicate: 0,
          total: 0
        };
      }

      // Group results by date
      allResults.forEach(result => {
        const dateStr = result.createdAt ? result.createdAt.toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
        if (dailyStats[dateStr]) {
          dailyStats[dateStr].matched += result.status === 'matched' ? 1 : 0;
          dailyStats[dateStr].unmatched += result.status === 'unmatched' ? 1 : 0;
          dailyStats[dateStr].partial += result.status === 'partial' ? 1 : 0;
          dailyStats[dateStr].duplicate += result.status === 'duplicate' ? 1 : 0;
          dailyStats[dateStr].total += 1;
        }
      });

      const data = Object.values(dailyStats).reverse();

      res.json({
        success: true,
        data
      });

    } catch (error) {
      logger.error('Get statistics error:', error);
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  }

  // Get chart data for dashboard
  async getChartData(req, res) {
    try {
      const allResults = await ReconciliationResult.find();

      // Generate last 7 days of data
      const chartData = [];
      for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        const dateStr = date.toISOString().split('T')[0];

        const dayResults = allResults.filter(r => {
          const rDate = r.createdAt ? r.createdAt.toISOString().split('T')[0] : '';
          return rDate === dateStr;
        });

        chartData.push({
          date: dateStr,
          matched: dayResults.filter(r => r.status === 'matched').length,
          unmatched: dayResults.filter(r => r.status === 'unmatched').length,
          partial: dayResults.filter(r => r.status === 'partial').length,
          duplicate: dayResults.filter(r => r.status === 'duplicate').length,
          total: dayResults.length
        });
      }

      res.json({
        success: true,
        data: chartData
      });

    } catch (error) {
      logger.error('Get chart data error:', error);
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  }

  // Get reconciliation results
  async getReconciliationResults(req, res) {
    try {
      const { jobId } = req.params;
      const { page = 1, limit = 50, status } = req.query;

      const query = {};
      if (jobId) {
        query.reconciliationJobId = jobId;
      }
      if (status) query.status = status;

      const results = await ReconciliationResult.find(query)
        .populate('sourceId', 'transactionId amount referenceNumber date')
        .populate('targetId', 'transactionId amount referenceNumber date')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(parseInt(limit));

      const total = await ReconciliationResult.countDocuments(query);

      res.json({
        success: true,
        results,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / limit)
        }
      });

    } catch (error) {
      logger.error('Get reconciliation results error:', error);
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  }

  // Get reconciliation summary for a specific job
  async getReconciliationSummary(req, res) {
    try {
      const { jobId } = req.params;
      const reconciliationJob = await ReconciliationResult.findById(jobId);

      if (!reconciliationJob) {
        return res.status(404).json({
          success: false,
          message: 'Reconciliation job not found'
        });
      }

      if (reconciliationJob.status === 'completed' && reconciliationJob.summary) {
        return res.json({
          success: true,
          summary: reconciliationJob.summary
        });
      }

      const results = await ReconciliationResult.find({ reconciliationJobId: jobId });
      const summary = {
        total: results.length,
        matched: results.filter(r => r.status === 'matched').length,
        partial: results.filter(r => r.status === 'partial').length,
        unmatched: results.filter(r => r.status === 'unmatched').length,
        duplicate: results.filter(r => r.status === 'duplicate').length,
        accuracy: 0
      };

      if (summary.total > 0) {
        summary.accuracy = Math.round(
          ((summary.matched + (summary.partial * 0.7)) / summary.total) * 100
        );
      }

      res.json({
        success: true,
        summary
      });

    } catch (error) {
      logger.error('Get reconciliation summary error:', error);
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  }

  // Get match suggestions for a record
  async getMatchSuggestions(req, res) {
    try {
      const { recordId } = req.params;
      const record = await Record.findById(recordId);

      if (!record) {
        return res.status(404).json({
          success: false,
          message: 'Record not found'
        });
      }

      const suggestions = await reconciliationService.getMatchSuggestions(recordId, 5);

      res.json({
        success: true,
        suggestions
      });

    } catch (error) {
      logger.error('Get match suggestions error:', error);
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  }

  // Manual match
  async manualMatch(req, res) {
    try {
      const { sourceId, targetId, confidence = 100, notes } = req.body;
      const userId = req.user?._id || '000000000000000000000000';

      if (!sourceId || !targetId) {
        return res.status(400).json({
          success: false,
          message: 'Both sourceId and targetId are required'
        });
      }

      const result = await reconciliationService.manualMatch(sourceId, targetId, userId, confidence, notes);

      res.json({
        success: true,
        ...result
      });

    } catch (error) {
      logger.error('Manual match error:', error);
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  }

  // Get audit timeline for a record
  async getAuditTimeline(req, res) {
    try {
      const { recordId } = req.params;
      const auditLogs = await AuditLog.find({ entityId: recordId })
        .sort({ timestamp: -1 })
        .populate('userId', 'name email')
        .limit(50);

      res.json({
        success: true,
        auditLogs
      });

    } catch (error) {
      logger.error('Get audit timeline error:', error);
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  }

  // Update reconciliation status
  async updateReconciliationStatus(req, res) {
    try {
      const { resultId } = req.params;
      const { status, notes } = req.body;
      const userId = req.user?._id || '000000000000000000000000';

      if (!status || !['matched', 'unmatched', 'review', 'rejected'].includes(status)) {
        return res.status(400).json({
          success: false,
          message: 'Valid status is required'
        });
      }

      const result = await ReconciliationResult.findById(resultId);
      if (!result) {
        return res.status(404).json({
          success: false,
          message: 'Result not found'
        });
      }

      const oldStatus = result.status;
      result.status = status;
      if (notes) result.notes = notes;
      result.updatedBy = userId;
      result.updatedAt = new Date();

      await result.save();

      await AuditLog.create({
        action: 'status_update',
        userId,
        source: 'manual',
        entityType: 'ReconciliationResult',
        entityId: resultId,
        details: { oldStatus, newStatus: status, notes },
        timestamp: new Date()
      });

      res.json({
        success: true,
        message: 'Status updated successfully'
      });

    } catch (error) {
      logger.error('Update status error:', error);
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  }
}

module.exports = new ReconciliationController();
