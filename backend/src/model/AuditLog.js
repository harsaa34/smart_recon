const mongoose = require('mongoose');
const crypto = require('crypto');

const auditLogSchema = new mongoose.Schema({
  action: {
    type: String,
    required: true,
    enum: [
      'user_login',
      'user_logout',
      'user_created',
      'user_updated',
      'user_deleted',
      'file_upload',
      'file_processed',
      'reconciliation_started',
      'reconciliation_completed',
      'record_created',
      'record_updated',
      'record_deleted',
      'manual_correction',
      'mapping_updated',
      'settings_updated',
      'password_changed',
      'role_changed',
      'system_error',
      'api_call'
    ]
  },
  
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    index: true
  },
  
  source: {
    type: String,
    required: true,
    enum: ['api', 'ui', 'system', 'batch', 'manual'],
    index: true
  },
  
  entityType: {
    type: String,
    enum: ['User', 'UploadJob', 'Record', 'ReconciliationResult', 'System'],
    index: true
  },
  
  entityId: {
    type: mongoose.Schema.Types.ObjectId,
    index: true
  },
  
  details: {
    type: Map,
    of: mongoose.Schema.Types.Mixed,
    required: true
  },
  
  ipAddress: {
    type: String,
    index: true
  },
  
  userAgent: String,
  
  timestamp: {
    type: Date,
    default: Date.now,
    immutable: true,
    index: true
  },
  
  // Data integrity
  dataHash: {
    type: String,
    required: true,
    immutable: true
  },
  
  previousHash: {
    type: String,
    index: true
  },
  
  // Performance metrics
  responseTime: Number,
  
  // Error information
  error: {
    message: String,
    stack: String,
    code: String
  },
  
  // Additional metadata
  metadata: {
    sessionId: String,
    requestId: String,
    endpoint: String,
    method: String,
    statusCode: Number
  }
}, {
  timestamps: false,
  strict: 'throw'
});

// Pre-save hook to generate data hash
auditLogSchema.pre('save', function(next) {
  if (this.isNew) {
    // Generate hash from action, userId, source, details, and timestamp
    const hashContent = {
      action: this.action,
      userId: this.userId ? this.userId.toString() : null,
      source: this.source,
      details: this.details,
      timestamp: this.timestamp.getTime(),
      entityType: this.entityType,
      entityId: this.entityId ? this.entityId.toString() : null
    };
    
    const hashString = JSON.stringify(hashContent, (key, value) => {
      if (value instanceof Map) {
        return Object.fromEntries(value);
      }
      return value;
    });
    
    this.dataHash = crypto
      .createHash('sha256')
      .update(hashString)
      .digest('hex');
    
    // Get previous hash for chain integrity
    if (!this.previousHash) {
      this.getPreviousHash().then(prevHash => {
        this.previousHash = prevHash;
        next();
      }).catch(next);
    } else {
      next();
    }
  } else {
    // Prevent updates
    next(new Error('Audit logs are immutable'));
  }
});

// Method to get previous hash
auditLogSchema.methods.getPreviousHash = async function() {
  const previousLog = await this.constructor.findOne(
    {},
    { dataHash: 1 },
    { sort: { timestamp: -1 } }
  );
  
  return previousLog ? previousLog.dataHash : 'genesis';
};

// Method to verify integrity
auditLogSchema.methods.verifyIntegrity = function() {
  const hashContent = {
    action: this.action,
    userId: this.userId ? this.userId.toString() : null,
    source: this.source,
    details: this.details,
    timestamp: this.timestamp.getTime(),
    entityType: this.entityType,
    entityId: this.entityId ? this.entityId.toString() : null
  };
  
  const hashString = JSON.stringify(hashContent, (key, value) => {
    if (value instanceof Map) {
      return Object.fromEntries(value);
    }
    return value;
  });
  
  const computedHash = crypto
    .createHash('sha256')
    .update(hashString)
    .digest('hex');
    
  return computedHash === this.dataHash;
};

// Static method to verify chain integrity
auditLogSchema.statics.verifyChainIntegrity = async function() {
  const logs = await this.find({})
    .sort({ timestamp: 1 })
    .select('dataHash previousHash _id timestamp action');
  
  let previousHash = 'genesis';
  const invalidLogs = [];
  
  for (const log of logs) {
    if (log.previousHash !== previousHash) {
      invalidLogs.push({
        logId: log._id,
        timestamp: log.timestamp,
        action: log.action,
        expectedPreviousHash: previousHash,
        actualPreviousHash: log.previousHash
      });
    }
    
    if (!log.verifyIntegrity()) {
      invalidLogs.push({
        logId: log._id,
        timestamp: log.timestamp,
        action: log.action,
        issue: 'Data hash mismatch'
      });
    }
    
    previousHash = log.dataHash;
  }
  
  return {
    totalLogs: logs.length,
    validLogs: logs.length - invalidLogs.length,
    invalidLogs: invalidLogs,
    chainBroken: invalidLogs.length > 0
  };
};

// Prevent updates and deletes
auditLogSchema.pre(['updateOne', 'findOneAndUpdate', 'deleteOne', 'findOneAndDelete'], function(next) {
  next(new Error('Audit logs are immutable and cannot be modified or deleted'));
});

// Indexes
auditLogSchema.index({ action: 1, timestamp: -1 });
auditLogSchema.index({ userId: 1, timestamp: -1 });
auditLogSchema.index({ source: 1, timestamp: -1 });
auditLogSchema.index({ entityType: 1, entityId: 1 });
auditLogSchema.index({ timestamp: -1 });
auditLogSchema.index({ 'metadata.endpoint': 1 });
auditLogSchema.index({ ipAddress: 1, timestamp: -1 });

const AuditLog = mongoose.model('AuditLog', auditLogSchema);

module.exports = AuditLog;