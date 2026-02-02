const mongoose = require('mongoose');

const recordSchema = new mongoose.Schema({
  // Transaction details
  transactionId: {
    type: String,
    required: true,
    index: true
  },

  amount: {
    type: Number,
    required: true,
    index: true
  },

  referenceNumber: {
    type: String,
    index: true
  },

  date: {
    type: Date,
    required: true,
    index: true
  },

  // Additional fields
  description: String,
  currency: {
    type: String,
    default: 'USD'
  },
  accountNumber: String,
  customerName: String,

  // Source information
  source: {
    type: String,
    enum: ['upload', 'system', 'manual'],
    default: 'upload'
  },

  uploadJobId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'UploadJob',
    index: true
  },

  uploadJobId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'UploadJob',
    index: true
  },

  uploadedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },

  // System record reference (for reconciliation)
  systemRecordId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Record'
  },

  // Status
  status: {
    type: String,
    enum: ['active', 'archived', 'deleted'],
    default: 'active',
    index: true
  },

  // Reconciliation status
  reconciliationStatus: {
    type: String,
    enum: ['pending', 'matched', 'unmatched', 'partial', 'duplicate'],
    default: 'pending',
    index: true
  },

  reconciliationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ReconciliationResult'
  },

  // Raw data from upload
  rawData: {
    type: Map,
    of: mongoose.Schema.Types.Mixed
  },

  // Audit trail
  lastModifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },

  lastModifiedAt: {
    type: Date
  },

  version: {
    type: Number,
    default: 1
  },

  // Metadata
  metadata: {
    fileName: String,
    rowIndex: Number,
    checksum: String,
    validationErrors: [String],
    tags: [String]
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Virtual for formatted amount
recordSchema.virtual('amountFormatted').get(function () {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: this.currency || 'USD'
  }).format(this.amount);
});

// Virtual for formatted date
recordSchema.virtual('dateFormatted').get(function () {
  return this.date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
});

// Virtual for reconciliation match
recordSchema.virtual('reconciliationMatch', {
  ref: 'ReconciliationResult',
  localField: '_id',
  foreignField: 'sourceId',
  justOne: true
});

// Pre-save middleware
recordSchema.pre('save', function (next) {
  if (this.isModified()) {
    this.lastModifiedAt = new Date();
    this.version += 1;
  }
  next();
});

// Method to mark as reconciled
recordSchema.methods.markAsReconciled = function (status, reconciliationId) {
  this.reconciliationStatus = status;
  this.reconciliationId = reconciliationId;
  return this.save();
};

// Static method to find duplicates
recordSchema.statics.findDuplicates = function (criteria, excludeId = null) {
  const query = { ...criteria, _id: { $ne: excludeId } };
  return this.find(query);
};

// Static method for bulk update
recordSchema.statics.bulkUpdateStatus = function (ids, status, userId) {
  return this.updateMany(
    { _id: { $in: ids } },
    {
      $set: {
        reconciliationStatus: status,
        lastModifiedBy: userId,
        lastModifiedAt: new Date()
      }
    }
  );
};

// Indexes for performance
recordSchema.index({ transactionId: 1, uploadJobId: 1 }, { unique: true });
recordSchema.index({ uploadedBy: 1, createdAt: -1 });
recordSchema.index({ reconciliationStatus: 1 });
recordSchema.index({ date: 1 });
recordSchema.index({ amount: 1 });
recordSchema.index({ referenceNumber: 1 });
recordSchema.index({ 'metadata.tags': 1 });

const Record = mongoose.model('Record', recordSchema);

module.exports = Record;