const mongoose = require('mongoose');

const uploadJobSchema = new mongoose.Schema({
  originalName: {
    type: String,
    required: true
  },
  
  filePath: {
    type: String,
    required: true
  },
  
  fileSize: {
    type: Number,
    required: true
  },
  
  fileHash: {
    type: String,
    required: true,
    index: true
  },
  
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  
  mapping: {
    type: Map,
    of: String,
    default: {}
  },
  
  status: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'failed', 'cancelled'],
    default: 'pending',
    index: true
  },
  
  progress: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  
  recordCount: {
    type: Number,
    default: 0
  },
  
  processedCount: {
    type: Number,
    default: 0
  },
  
  error: {
    type: String
  },
  
  result: {
    matched: { type: Number, default: 0 },
    unmatched: { type: Number, default: 0 },
    partial: { type: Number, default: 0 },
    duplicate: { type: Number, default: 0 },
    accuracy: { type: Number, default: 0 }
  },
  
  queueJobId: {
    type: String
  },
  
  idempotencyKey: {
    type: String,
    index: true
  },
  
  metadata: {
    headers: [String],
    rowCount: Number,
    processedAt: Date,
    duration: Number
  }
}, {
  timestamps: true
});

// Virtual for formatted status
uploadJobSchema.virtual('statusFormatted').get(function() {
  return this.status.charAt(0).toUpperCase() + this.status.slice(1);
});

// Virtual for duration
uploadJobSchema.virtual('durationFormatted').get(function() {
  if (!this.metadata?.processedAt || !this.createdAt) return 'N/A';
  
  const duration = this.metadata.processedAt - this.createdAt;
  const seconds = Math.floor(duration / 1000);
  
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours}h ${minutes}m`;
});

// Method to update progress
uploadJobSchema.methods.updateProgress = function(progress, processedCount) {
  this.progress = progress;
  this.processedCount = processedCount;
  return this.save();
};

// Method to mark as completed
uploadJobSchema.methods.markCompleted = function(result) {
  this.status = 'completed';
  this.progress = 100;
  this.result = result;
  this.metadata.processedAt = new Date();
  this.metadata.duration = this.metadata.processedAt - this.createdAt;
  return this.save();
};

// Method to mark as failed
uploadJobSchema.methods.markFailed = function(error) {
  this.status = 'failed';
  this.error = error.message || error;
  return this.save();
};

// Static method to find by idempotency key
uploadJobSchema.statics.findByIdempotencyKey = function(key, userId) {
  return this.findOne({
    idempotencyKey: key,
    userId: userId,
    createdAt: { $gt: new Date(Date.now() - 24 * 60 * 60 * 1000) } // Last 24 hours
  });
};

// Indexes
uploadJobSchema.index({ userId: 1, status: 1 });
uploadJobSchema.index({ createdAt: -1 });
uploadJobSchema.index({ 'metadata.processedAt': -1 });
uploadJobSchema.index({ fileHash: 1, userId: 1 });

const UploadJob = mongoose.model('UploadJob', uploadJobSchema);

module.exports = UploadJob;