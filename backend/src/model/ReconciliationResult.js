const mongoose = require('mongoose');

const reconciliationResultSchema = new mongoose.Schema({
  // Source record (uploaded record)
  sourceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Record',
    required: true,
    index: true
  },
  
  // Target record (system record)
  targetId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Record',
    index: true
  },
  
  // Match details
  status: {
    type: String,
    enum: ['matched', 'partial', 'unmatched', 'duplicate'],
    required: true,
    index: true
  },
  
  confidence: {
    type: Number,
    min: 0,
    max: 100,
    default: 100,
    index: true
  },
  
  matchedFields: [String],
  
  variance: {
    amount: Number,
    date: Number,
    description: String
  },
  
  // Reconciliation job reference
  jobId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'UploadJob',
    required: true,
    index: true
  },
  
  // User who performed reconciliation
  reconciledBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  
  reconciledAt: {
    type: Date,
    default: Date.now,
    index: true
  },
  
  // Manual correction details
  corrected: {
    type: Boolean,
    default: false
  },
  
  correctionDetails: {
    correctedBy: mongoose.Schema.Types.ObjectId,
    correctedAt: Date,
    notes: String,
    changes: Map
  },
  
  // Audit trail
  auditLogId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AuditLog'
  },
  
  // Match metadata
  metadata: {
    algorithm: String,
    version: String,
    rulesApplied: [String],
    processingTime: Number,
    matchScore: Number,
    threshold: Number,
    isAutoMatch: Boolean
  },
  
  // Additional info
  notes: String,
  tags: [String]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Virtual for source record
reconciliationResultSchema.virtual('sourceRecord', {
  ref: 'Record',
  localField: 'sourceId',
  foreignField: '_id',
  justOne: true
});

// Virtual for target record
reconciliationResultSchema.virtual('targetRecord', {
  ref: 'Record',
  localField: 'targetId',
  foreignField: '_id',
  justOne: true
});

// Virtual for reconciled user
reconciliationResultSchema.virtual('reconciledUser', {
  ref: 'User',
  localField: 'reconciledBy',
  foreignField: '_id',
  justOne: true
});

// Virtual for formatted variance
reconciliationResultSchema.virtual('varianceFormatted').get(function() {
  if (!this.variance) return {};
  
  const formatted = {};
  if (this.variance.amount) {
    formatted.amount = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(this.variance.amount);
  }
  
  if (this.variance.date) {
    formatted.date = `${this.variance.date} days`;
  }
  
  if (this.variance.description) {
    formatted.description = this.variance.description;
  }
  
  return formatted;
});

// Pre-save middleware
reconciliationResultSchema.pre('save', function(next) {
  if (this.isModified('status') && this.status === 'matched') {
    this.confidence = 100;
  }
  next();
});

// Method to mark as corrected
reconciliationResultSchema.methods.markAsCorrected = function(userId, changes, notes) {
  this.corrected = true;
  this.correctionDetails = {
    correctedBy: userId,
    correctedAt: new Date(),
    notes: notes,
    changes: changes
  };
  return this.save();
};

// Static method for bulk status update
reconciliationResultSchema.statics.bulkUpdateStatus = function(ids, status, userId) {
  return this.updateMany(
    { _id: { $in: ids } },
    {
      $set: {
        status: status,
        reconciledBy: userId,
        reconciledAt: new Date()
      }
    }
  );
};

// Static method for statistics
reconciliationResultSchema.statics.getStats = function(jobId = null) {
  const matchStage = jobId ? { $match: { jobId: mongoose.Types.ObjectId(jobId) } } : { $match: {} };
  
  return this.aggregate([
    matchStage,
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        matched: { $sum: { $cond: [{ $eq: ['$status', 'matched'] }, 1, 0] } },
        partial: { $sum: { $cond: [{ $eq: ['$status', 'partial'] }, 1, 0] } },
        unmatched: { $sum: { $cond: [{ $eq: ['$status', 'unmatched'] }, 1, 0] } },
        duplicate: { $sum: { $cond: [{ $eq: ['$status', 'duplicate'] }, 1, 0] } },
        avgConfidence: { $avg: '$confidence' }
      }
    }
  ]);
};

// Indexes for performance
reconciliationResultSchema.index({ jobId: 1, status: 1 });
reconciliationResultSchema.index({ reconciledAt: -1 });
reconciliationResultSchema.index({ confidence: -1 });
reconciliationResultSchema.index({ sourceId: 1 }, { unique: true });
reconciliationResultSchema.index({ targetId: 1 });
reconciliationResultSchema.index({ 'metadata.rulesApplied': 1 });

const ReconciliationResult = mongoose.model('ReconciliationResult', reconciliationResultSchema);

module.exports = ReconciliationResult;