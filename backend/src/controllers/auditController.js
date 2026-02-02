const AuditLog = require('../model/AuditLog');
const User = require('../model/User');
const { AppError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');
const mongoose = require('mongoose');
const { Parser } = require('json2csv');

class AuditController {
  // Get audit logs
  async getLogs(req, res, next) {
    try {
      const {
        action,
        source,
        userId,
        entityType,
        entityId,
        startDate,
        endDate,
        search,
        page = 1,
        limit = 100,
        sortBy = 'timestamp',
        sortOrder = 'desc'
      } = req.query;

      const skip = (page - 1) * limit;
      
      // Build query
      const query = {};
      
      if (action && action !== 'all') {
        query.action = action;
      }
      
      if (source && source !== 'all') {
        query.source = source;
      }
      
      if (userId && userId !== 'all') {
        query.userId = new mongoose.Types.ObjectId(userId);
      }
      
      if (entityType && entityType !== 'all') {
        query.entityType = entityType;
      }
      
      if (entityId) {
        query.entityId = new mongoose.Types.ObjectId(entityId);
      }
      
      if (startDate || endDate) {
        query.timestamp = {};
        if (startDate) query.timestamp.$gte = new Date(startDate);
        if (endDate) query.timestamp.$lte = new Date(endDate);
      }
      
      if (search) {
        query.$or = [
          { 'details': { $regex: search, $options: 'i' } },
          { 'ipAddress': { $regex: search, $options: 'i' } },
          { 'userAgent': { $regex: search, $options: 'i' } }
        ];
      }

      // If not admin, only show user's own logs
      if (req.user.role !== 'admin') {
        query.$or = [
          { userId: req.user._id },
          { userId: null } // System logs
        ];
      }

      // Get logs with population
      const logs = await AuditLog.find(query)
        .populate('userId', 'name email role')
        .sort({ [sortBy]: sortOrder === 'desc' ? -1 : 1 })
        .skip(skip)
        .limit(parseInt(limit))
        .lean();

      const total = await AuditLog.countDocuments(query);

      res.json({
        success: true,
        logs,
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

  // Get audit statistics
  async getStats(req, res, next) {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      
      const lastWeek = new Date(today);
      lastWeek.setDate(lastWeek.getDate() - 7);

      const stats = await AuditLog.aggregate([
        {
          $facet: {
            // Overall stats
            overall: [
              { $count: 'count' }
            ],
            
            // Today's stats
            today: [
              { $match: { timestamp: { $gte: today } } },
              { $count: 'count' }
            ],
            
            // Yesterday's stats
            yesterday: [
              { $match: { timestamp: { $gte: yesterday, $lt: today } } },
              { $count: 'count' }
            ],
            
            // Last week stats
            lastWeek: [
              { $match: { timestamp: { $gte: lastWeek } } },
              { $count: 'count' }
            ],
            
            // By action type
            byAction: [
              { $group: { _id: '$action', count: { $sum: 1 } } },
              { $sort: { count: -1 } },
              { $limit: 10 }
            ],
            
            // By source
            bySource: [
              { $group: { _id: '$source', count: { $sum: 1 } } },
              { $sort: { count: -1 } }
            ],
            
            // By user
            byUser: [
              { $match: { userId: { $ne: null } } },
              {
                $group: {
                  _id: '$userId',
                  count: { $sum: 1 },
                  lastActivity: { $max: '$timestamp' }
                }
              },
              { $sort: { count: -1 } },
              { $limit: 10 }
            ],
            
            // Error logs
            errors: [
              { $match: { error: { $exists: true, $ne: null } } },
              { $count: 'count' }
            ]
          }
        }
      ]);

      // Get user details for top users
      const topUsers = await Promise.all(
        stats[0].byUser.map(async (userStat) => {
          const user = await User.findById(userStat._id).select('name email role');
          return {
            user: user || { name: 'Unknown', email: 'N/A', role: 'N/A' },
            count: userStat.count,
            lastActivity: userStat.lastActivity
          };
        })
      );

      const result = {
        overall: stats[0].overall[0]?.count || 0,
        today: stats[0].today[0]?.count || 0,
        yesterday: stats[0].yesterday[0]?.count || 0,
        lastWeek: stats[0].lastWeek[0]?.count || 0,
        byAction: stats[0].byAction,
        bySource: stats[0].bySource,
        topUsers,
        errors: stats[0].errors[0]?.count || 0,
        timestamp: new Date()
      };

      res.json({
        success: true,
        stats: result
      });
    } catch (error) {
      next(error);
    }
  }

  // Get users with audit activities
  async getUsers(req, res, next) {
    try {
      // Only admin can access this
      if (req.user.role !== 'admin') {
        throw new AppError('Not authorized', 403);
      }

      const users = await AuditLog.aggregate([
        { $match: { userId: { $ne: null } } },
        {
          $group: {
            _id: '$userId',
            lastActivity: { $max: '$timestamp' },
            firstActivity: { $min: '$timestamp' },
            actionCount: { $sum: 1 },
            actions: { $addToSet: '$action' }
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
            isActive: '$user.isActive',
            lastActivity: 1,
            firstActivity: 1,
            actionCount: 1,
            uniqueActions: { $size: '$actions' }
          }
        },
        { $sort: { lastActivity: -1 } }
      ]);

      res.json({
        success: true,
        users
      });
    } catch (error) {
      next(error);
    }
  }

  // Get recent activities
  async getRecent(req, res, next) {
    try {
      const { limit = 20 } = req.query;

      const query = {};
      
      // If not admin, only show user's own logs
      if (req.user.role !== 'admin') {
        query.$or = [
          { userId: req.user._id },
          { userId: null } // System logs
        ];
      }

      const logs = await AuditLog.find(query)
        .populate('userId', 'name email')
        .sort({ timestamp: -1 })
        .limit(parseInt(limit))
        .lean();

      res.json({
        success: true,
        logs
      });
    } catch (error) {
      next(error);
    }
  }

  // Get audit log by ID
  async getLogById(req, res, next) {
    try {
      const { logId } = req.params;

      const log = await AuditLog.findById(logId)
        .populate('userId', 'name email role');
      
      if (!log) {
        throw new AppError('Audit log not found', 404);
      }

      // Check permissions
      if (req.user.role !== 'admin' && log.userId && log.userId._id.toString() !== req.user._id.toString()) {
        throw new AppError('Not authorized to view this log', 403);
      }

      res.json({
        success: true,
        log
      });
    } catch (error) {
      next(error);
    }
  }

  // Get audit logs for specific record
  async getRecordLogs(req, res, next) {
    try {
      const { recordId } = req.params;
      const { limit = 50 } = req.query;

      const logs = await AuditLog.find({
        entityType: 'Record',
        entityId: recordId
      })
        .populate('userId', 'name email')
        .sort({ timestamp: -1 })
        .limit(parseInt(limit))
        .lean();

      res.json({
        success: true,
        logs
      });
    } catch (error) {
      next(error);
    }
  }

  // Export audit logs
  async exportLogs(req, res, next) {
    try {
      const { format = 'csv', ...filters } = req.query;

      // Build query from filters
      const query = this.buildExportQuery(filters, req.user);

      const logs = await AuditLog.find(query)
        .populate('userId', 'name email')
        .sort({ timestamp: -1 })
        .lean();

      const exportData = logs.map(log => ({
        Timestamp: new Date(log.timestamp).toISOString(),
        Action: log.action,
        Source: log.source,
        'User Name': log.userId?.name || 'System',
        'User Email': log.userId?.email || '',
        'Entity Type': log.entityType || '',
        'Entity ID': log.entityId || '',
        'IP Address': log.ipAddress || '',
        'User Agent': log.userAgent || '',
        Details: JSON.stringify(log.details || {}),
        Error: log.error ? JSON.stringify(log.error) : '',
        'Data Hash': log.dataHash,
        'Previous Hash': log.previousHash || '',
        'Response Time': log.responseTime || ''
      }));

      if (format === 'csv') {
        const parser = new Parser();
        const csv = parser.parse(exportData);
        
        res.header('Content-Type', 'text/csv');
        res.attachment(`audit_logs_${Date.now()}.csv`);
        res.send(csv);
      } else if (format === 'json') {
        res.json({
          success: true,
          logs: exportData,
          count: exportData.length,
          exportedAt: new Date()
        });
      } else {
        throw new AppError('Unsupported format', 400);
      }
    } catch (error) {
      next(error);
    }
  }

  // Verify audit log integrity
  async verifyIntegrity(req, res, next) {
    try {
      const { logId } = req.params;

      const log = await AuditLog.findById(logId);
      if (!log) {
        throw new AppError('Audit log not found', 404);
      }

      const isValid = log.verifyIntegrity();
      
      // Check chain integrity
      const previousLog = await AuditLog.findOne({
        timestamp: { $lt: log.timestamp }
      }).sort({ timestamp: -1 });

      const chainValid = !previousLog || log.previousHash === previousLog.dataHash;

      res.json({
        success: true,
        logId: log._id,
        isValid,
        chainValid,
        dataHash: log.dataHash,
        previousHash: log.previousHash,
        expectedPreviousHash: previousLog?.dataHash || 'genesis',
        verifiedAt: new Date()
      });
    } catch (error) {
      next(error);
    }
  }

  // Get system health metrics
  async getHealthMetrics(req, res, next) {
    try {
      // Only admin can access this
      if (req.user.role !== 'admin') {
        throw new AppError('Not authorized', 403);
      }

      const [
        logStats,
        recentErrors,
        dbStatus,
        memoryUsage,
        chainIntegrity
      ] = await Promise.all([
        this.getLogStats(),
        this.getRecentErrors(),
        this.checkDatabaseStatus(),
        this.getMemoryUsage(),
        AuditLog.verifyChainIntegrity()
      ]);

      res.json({
        success: true,
        logStats,
        recentErrors,
        database: dbStatus,
        memory: memoryUsage,
        chainIntegrity,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      next(error);
    }
  }

  // Get activity summary by date
  async getActivitySummary(req, res, next) {
    try {
      const { days = 30 } = req.query;

      const startDate = new Date();
      startDate.setDate(startDate.getDate() - parseInt(days));

      const summary = await AuditLog.aggregate([
        {
          $match: {
            timestamp: { $gte: startDate }
          }
        },
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m-%d', date: '$timestamp' }
            },
            count: { $sum: 1 },
            actions: {
              $push: {
                action: '$action',
                source: '$source'
              }
            },
            users: { $addToSet: '$userId' },
            avgResponseTime: { $avg: '$responseTime' }
          }
        },
        {
          $project: {
            date: '$_id',
            count: 1,
            uniqueUsers: { $size: '$users' },
            avgResponseTime: { $round: ['$avgResponseTime', 2] },
            topActions: {
              $slice: [
                {
                  $reduce: {
                    input: {
                      $map: {
                        input: '$actions',
                        as: 'action',
                        in: '$$action.action'
                      }
                    },
                    initialValue: [],
                    in: {
                      $concatArrays: [
                        '$$value',
                        [{ action: '$$this' }]
                      ]
                    }
                  }
                },
                5
              ]
            }
          }
        },
        { $sort: { date: 1 } }
      ]);

      res.json({
        success: true,
        summary,
        days: parseInt(days),
        startDate,
        endDate: new Date()
      });
    } catch (error) {
      next(error);
    }
  }

  // Create audit log (for system events)
  async createLog(req, res, next) {
    try {
      const { action, source = 'api', details, entityType, entityId } = req.body;

      const auditLog = new AuditLog({
        action,
        source,
        details,
        userId: req.user._id,
        entityType,
        entityId,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        timestamp: new Date()
      });

      await auditLog.save();

      res.status(201).json({
        success: true,
        message: 'Audit log created successfully',
        log: auditLog
      });
    } catch (error) {
      next(error);
    }
  }

  // Helper methods
  buildExportQuery(filters, user) {
    const query = {};
    
    if (filters.action && filters.action !== 'all') {
      query.action = filters.action;
    }
    
    if (filters.source && filters.source !== 'all') {
      query.source = filters.source;
    }
    
    if (filters.userId && filters.userId !== 'all') {
      query.userId = new mongoose.Types.ObjectId(filters.userId);
    }
    
    if (filters.entityType && filters.entityType !== 'all') {
      query.entityType = filters.entityType;
    }
    
    if (filters.startDate) {
      query.timestamp = { $gte: new Date(filters.startDate) };
    }
    
    if (filters.endDate) {
      query.timestamp = query.timestamp || {};
      query.timestamp.$lte = new Date(filters.endDate);
    }
    
    // If not admin, only export user's own logs
    if (user.role !== 'admin') {
      query.$or = [
        { userId: user._id },
        { userId: null }
      ];
    }
    
    return query;
  }

  async getLogStats() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    
    const [todayCount, yesterdayCount, totalCount] = await Promise.all([
      AuditLog.countDocuments({ timestamp: { $gte: today } }),
      AuditLog.countDocuments({ 
        timestamp: { $gte: yesterday, $lt: today } 
      }),
      AuditLog.countDocuments()
    ]);
    
    return {
      today: todayCount,
      yesterday: yesterdayCount,
      total: totalCount,
      growthRate: yesterdayCount > 0 
        ? ((todayCount - yesterdayCount) / yesterdayCount * 100).toFixed(2)
        : 0
    };
  }

  async getRecentErrors() {
    return AuditLog.find({
      error: { $exists: true, $ne: null }
    })
      .sort({ timestamp: -1 })
      .limit(10)
      .populate('userId', 'name email')
      .lean();
  }

  async checkDatabaseStatus() {
    try {
      const startTime = Date.now();
      await mongoose.connection.db.command({ ping: 1 });
      const latency = Date.now() - startTime;
      
      const collections = await mongoose.connection.db.listCollections().toArray();
      const auditLogsCount = await AuditLog.countDocuments();
      
      return {
        status: 'connected',
        latency: `${latency}ms`,
        collections: collections.length,
        auditLogsCount,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      return {
        status: 'disconnected',
        error: error.message,
        timestamp: new Date().toISOString()
      };
    }
  }

  getMemoryUsage() {
    const memory = process.memoryUsage();
    
    return {
      heapUsed: Math.round(memory.heapUsed / 1024 / 1024),
      heapTotal: Math.round(memory.heapTotal / 1024 / 1024),
      rss: Math.round(memory.rss / 1024 / 1024),
      external: Math.round(memory.external / 1024 / 1024),
      timestamp: new Date().toISOString()
    };
  }
}

module.exports = new AuditController();