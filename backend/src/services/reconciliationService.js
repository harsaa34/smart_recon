const ReconciliationResult = require('../model/ReconciliationResult');
const Record = require('../model/Record');
const AuditLog = require('../model/AuditLog');
const logger = require('../utils/logger');

class ReconciliationService {
  constructor() {
    this.rules = {
      // Based on requirements: "Matching rules must be configurable, not hardcoded"
      // For now, we'll keep them as constants but in a separate object for easy modification
      exactMatch: {
        fields: ['transactionId', 'amount']
      },
      partialMatch: {
        fields: ['referenceNumber', 'date', 'amount'],
        amountTolerance: 0.02, // ±2% as per requirements
        dateTolerance: 86400000 // 24 hours
      }
    };
  }

  async reconcile(sourceRecords, targetRecords, jobId, userId) {
    try {
      logger.info(`Reconciling ${sourceRecords.length} records for job ${jobId}`);
      
      const results = [];
      
      // 1. Exact Match: Transaction ID + Amount (requirement)
      const exactMatches = this.findExactMatches(sourceRecords, targetRecords);
      results.push(...exactMatches);
      
      // 2. Partial Match: Reference Number with amount variance ±2% (requirement)
      const remainingSource = sourceRecords.filter(s => 
        !exactMatches.find(m => m.sourceId.toString() === s._id.toString())
      );
      const remainingTarget = targetRecords.filter(t => 
        !exactMatches.find(m => m.targetId?.toString() === t._id.toString())
      );
      
      const partialMatches = this.findPartialMatches(remainingSource, remainingTarget);
      results.push(...partialMatches);
      
      // 3. Duplicate: Same Transaction ID occurs more than once (requirement)
      const duplicates = this.findDuplicates(sourceRecords);
      results.push(...duplicates);
      
      // 4. Unmatched: No match found (requirement)
      const matchedSourceIds = results.map(r => r.sourceId.toString());
      const unmatched = sourceRecords
        .filter(s => !matchedSourceIds.includes(s._id.toString()))
        .map(s => ({
          sourceId: s._id,
          status: 'unmatched',
          confidence: 0,
          matchedFields: [],
          variance: {}
        }));
      results.push(...unmatched);
      
      // Save results
      await this.saveResults(results, jobId, userId);
      
      // Create audit log
      await AuditLog.create({
        action: 'reconciliation_completed',
        userId,
        source: 'system',
        entityType: 'UploadJob',
        entityId: jobId,
        details: this.createSummary(results),
        timestamp: new Date()
      });
      
      return this.createSummary(results);
    } catch (error) {
      logger.error('Reconciliation error:', error);
      throw error;
    }
  }

  findExactMatches(sourceRecords, targetRecords) {
    const results = [];
    
    for (const source of sourceRecords) {
      for (const target of targetRecords) {
        if (this.isExactMatch(source, target)) {
          results.push({
            sourceId: source._id,
            targetId: target._id,
            status: 'matched',
            confidence: 100,
            matchedFields: this.rules.exactMatch.fields,
            variance: {}
          });
          break;
        }
      }
    }
    
    return results;
  }

  findPartialMatches(sourceRecords, targetRecords) {
    const results = [];
    
    for (const source of sourceRecords) {
      let bestMatch = null;
      let bestScore = 0;
      
      for (const target of targetRecords) {
        const matchResult = this.calculatePartialMatch(source, target);
        
        if (matchResult.score > bestScore && matchResult.score >= 70) {
          bestScore = matchResult.score;
          bestMatch = { target, ...matchResult };
        }
      }
      
      if (bestMatch && bestMatch.target) {
        results.push({
          sourceId: source._id,
          targetId: bestMatch.target._id,
          status: 'partial',
          confidence: Math.round(bestMatch.score),
          matchedFields: bestMatch.matchedFields,
          variance: bestMatch.variance
        });
      }
    }
    
    return results;
  }

  findDuplicates(records) {
    const results = [];
    const seen = new Map();
    
    for (const record of records) {
      const key = `${record.transactionId}-${record.amount}`;
      
      if (seen.has(key)) {
        results.push({
          sourceId: record._id,
          status: 'duplicate',
          confidence: 100,
          matchedFields: ['transactionId', 'amount'],
          variance: {},
          duplicateOf: seen.get(key)
        });
      } else {
        seen.set(key, record._id);
      }
    }
    
    return results;
  }

  isExactMatch(source, target) {
    // Transaction ID + Amount match (requirement)
    return source.transactionId === target.transactionId && 
           Math.abs(source.amount - target.amount) <= 0.01; // Allow small floating point difference
  }

  calculatePartialMatch(source, target) {
    let score = 0;
    const matchedFields = [];
    const variance = {};
    
    // Reference Number match (requirement)
    if (source.referenceNumber && target.referenceNumber && 
        source.referenceNumber === target.referenceNumber) {
      score += 40;
      matchedFields.push('referenceNumber');
    }
    
    // Amount within ±2% (requirement)
    if (source.amount && target.amount) {
      const amountDiff = Math.abs(source.amount - target.amount);
      const maxDiff = source.amount * this.rules.partialMatch.amountTolerance;
      
      if (amountDiff <= maxDiff) {
        score += 30;
        matchedFields.push('amount');
        variance.amount = amountDiff;
      }
    }
    
    // Date proximity
    if (source.date && target.date) {
      const sourceDate = new Date(source.date);
      const targetDate = new Date(target.date);
      const dateDiff = Math.abs(sourceDate.getTime() - targetDate.getTime());
      
      if (dateDiff <= this.rules.partialMatch.dateTolerance) {
        score += 30;
        matchedFields.push('date');
        variance.date = dateDiff;
      }
    }
    
    return {
      score,
      matchedFields,
      variance
    };
  }

  async saveResults(results, jobId, userId) {
    const reconciliationResults = results.map(result => ({
      ...result,
      jobId,
      reconciledBy: userId,
      reconciledAt: new Date()
    }));
    
    await ReconciliationResult.insertMany(reconciliationResults);
    
    // Update record status
    for (const result of results) {
      await Record.findByIdAndUpdate(result.sourceId, {
        reconciliationStatus: result.status,
        reconciliationId: result._id
      });
    }
  }

  createSummary(results) {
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
    
    return summary;
  }

  // For manual corrections (requirement: "Allow manual correction of records")
  async manualCorrection(recordId, updates, userId, reason) {
    const record = await Record.findById(recordId);
    if (!record) throw new Error('Record not found');
    
    const oldValues = {
      amount: record.amount,
      referenceNumber: record.referenceNumber,
      date: record.date
    };
    
    // Apply updates
    Object.assign(record, updates);
    await record.save();
    
    // Create audit log (requirement: "Audit Trail")
    await AuditLog.create({
      action: 'manual_correction',
      userId,
      source: 'ui',
      entityType: 'Record',
      entityId: recordId,
      details: {
        oldValues,
        newValues: updates,
        reason
      },
      timestamp: new Date()
    });
    
    return record;
  }
}

module.exports = { reconciliationService: new ReconciliationService() };