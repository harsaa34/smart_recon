const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');
const XLSX = require('xlsx');
const mongoose = require('mongoose');
const Record = require('../model/Record');
const logger = require('../utils/logger');

class FileProcessor {
  constructor() {
    this.batchSize = 1000;
    this.maxFileSize = 50 * 1024 * 1024; // 50MB
  }

  async processFile(filePath, userId, mapping, originalName, jobId, progressCallback) {
    try {
      logger.info(`Processing file: ${originalName} for job ${jobId}`);

      const startTime = Date.now();
      const fileExt = path.extname(filePath).toLowerCase();
      let records = [];
      let processedCount = 0;
      let totalRecords = 0;

      // Read file based on extension
      if (fileExt === '.csv') {
        records = await this.processCSV(filePath, mapping);
      } else if (['.xls', '.xlsx', '.ods'].includes(fileExt)) {
        records = await this.processExcel(filePath, mapping);
      } else {
        throw new Error(`Unsupported file format: ${fileExt}`);
      }

      totalRecords = records.length;

      if (totalRecords === 0) {
        throw new Error('No valid records found in file');
      }

      if (totalRecords > 50000) {
        throw new Error(`File contains ${totalRecords} records. Maximum allowed is 50,000.`);
      }

      // Process records in batches
      const batches = this.chunkArray(records, this.batchSize);

      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        await this.processBatch(batch, userId, originalName, jobId);

        processedCount += batch.length;
        const progress = Math.round((processedCount / totalRecords) * 100);

        // Update progress
        if (progressCallback) {
          progressCallback(progress, processedCount);
        }

        logger.info(`Processed batch ${i + 1}/${batches.length}: ${processedCount}/${totalRecords} records`);
      }

      // Validate mandatory fields
      const validationErrors = this.validateRecords(records, mapping);
      if (validationErrors.length > 0) {
        logger.warn(`Validation errors found: ${validationErrors.length}`);
      }

      return {
        success: true,
        recordCount: totalRecords,
        processedCount,
        validationErrors,
        duration: Date.now() - startTime,
        message: `Successfully processed ${totalRecords} records`
      };

    } catch (error) {
      logger.error('File processing error:', error);
      throw error;
    }
  }

  async processCSV(filePath, mapping) {
    return new Promise((resolve, reject) => {
      const records = [];
      let rowIndex = 0;

      fs.createReadStream(filePath)
        .pipe(csv())
        .on('data', (row) => {
          rowIndex++;
          const mappedRecord = this.mapRecord(row, mapping, rowIndex);
          if (mappedRecord) {
            records.push(mappedRecord);
          }
        })
        .on('end', () => {
          resolve(records);
        })
        .on('error', (error) => {
          reject(error);
        });
    });
  }

  async processExcel(filePath, mapping) {
    const workbook = XLSX.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const data = XLSX.utils.sheet_to_json(worksheet);

    const records = data.map((row, index) =>
      this.mapRecord(row, mapping, index + 1)
    ).filter(record => record !== null);

    return records;
  }

  mapRecord(row, mapping, rowIndex) {
    try {
      // Create record object with mapped fields
      const record = {
        rawData: row,
        metadata: {
          rowIndex,
          fileName: 'uploaded_file',
          validationErrors: []
        }
      };

      // Apply mapping
      Object.entries(mapping).forEach(([header, field]) => {
        if (field && row[header] !== undefined) {
          const value = this.normalizeValue(field, row[header]);
          if (value !== null) {
            record[field] = value;
          }
        }
      });

      // Check mandatory fields
      const mandatoryFields = ['transactionId', 'amount', 'date'];
      const missingFields = mandatoryFields.filter(field => !record[field]);

      if (missingFields.length > 0) {
        record.metadata.validationErrors.push(
          `Missing mandatory fields: ${missingFields.join(', ')}`
        );
        return null; // Skip record if mandatory fields are missing
      }

      // Generate transaction ID if not provided
      if (!record.transactionId) {
        record.transactionId = `TEMP-${Date.now()}-${rowIndex}`;
      }

      return record;
    } catch (error) {
      logger.error(`Error mapping row ${rowIndex}:`, error);
      return null;
    }
  }

  normalizeValue(field, value) {
    if (value === undefined || value === null || value === '') {
      return null;
    }

    try {
      switch (field) {
        case 'amount':
          // Remove currency symbols and commas
          const num = parseFloat(value.toString().replace(/[^0-9.-]/g, ''));
          return isNaN(num) ? null : parseFloat(num.toFixed(2));

        case 'date':
          const date = new Date(value);
          return isNaN(date.getTime()) ? null : date;

        case 'transactionId':
        case 'referenceNumber':
        case 'description':
        case 'currency':
        case 'accountNumber':
        case 'customerName':
          return value.toString().trim();

        default:
          return value;
      }
    } catch (error) {
      logger.error(`Error normalizing field ${field} with value ${value}:`, error);
      return null;
    }
  }

  async processBatch(batch, userId, fileName, jobId) {
    const session = await mongoose.startSession();

    try {
      await session.withTransaction(async () => {
        const recordsToInsert = batch.map(recordData => ({
          ...recordData,
          uploadJobId: jobId,
          uploadedBy: userId,
          source: 'upload',
          status: 'active',
          reconciliationStatus: 'pending',
          metadata: {
            ...recordData.metadata,
            fileName,
            processedAt: new Date()
          }
        }));

        // Insert batch
        await Record.insertMany(recordsToInsert, { session });
      });
    } catch (error) {
      logger.error('Error processing batch:', error);
      throw error;
    } finally {
      await session.endSession();
    }
  }

  validateRecords(records, mapping) {
    const errors = [];

    records.forEach((record, index) => {
      // Check for duplicates in this batch
      const duplicateIndex = records.findIndex((r, i) =>
        i !== index &&
        r.transactionId === record.transactionId
      );

      if (duplicateIndex !== -1) {
        errors.push({
          row: record.metadata.rowIndex,
          field: 'transactionId',
          error: `Duplicate transaction ID: ${record.transactionId}`
        });
      }

      // Validate amount
      if (record.amount !== undefined) {
        if (record.amount <= 0) {
          errors.push({
            row: record.metadata.rowIndex,
            field: 'amount',
            error: 'Amount must be greater than 0'
          });
        }

        if (record.amount > 1000000000) { // 1 billion
          errors.push({
            row: record.metadata.rowIndex,
            field: 'amount',
            error: 'Amount exceeds maximum limit'
          });
        }
      }

      // Validate date
      if (record.date !== undefined) {
        const date = new Date(record.date);
        const now = new Date();
        const oneYearAgo = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());

        if (date > now) {
          errors.push({
            row: record.metadata.rowIndex,
            field: 'date',
            error: 'Date cannot be in the future'
          });
        }

        if (date < oneYearAgo) {
          errors.push({
            row: record.metadata.rowIndex,
            field: 'date',
            error: 'Date is too old (more than 1 year)'
          });
        }
      }
    });

    return errors;
  }

  chunkArray(array, chunkSize) {
    const chunks = [];
    for (let i = 0; i < array.length; i += chunkSize) {
      chunks.push(array.slice(i, i + chunkSize));
    }
    return chunks;
  }

  // Extract headers from file
  async extractHeaders(filePath, limit = 10) {
    const fileExt = path.extname(filePath).toLowerCase();

    if (fileExt === '.csv') {
      return new Promise((resolve, reject) => {
        const headers = new Set();
        let count = 0;

        fs.createReadStream(filePath)
          .pipe(csv())
          .on('headers', (csvHeaders) => {
            csvHeaders.forEach(header => headers.add(header));
          })
          .on('data', () => {
            count++;
            if (count >= limit) {
              this.destroy();
            }
          })
          .on('end', () => {
            resolve(Array.from(headers));
          })
          .on('error', reject);
      });
    } else {
      const workbook = XLSX.readFile(filePath);
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const range = XLSX.utils.decode_range(worksheet['!ref']);

      const headers = [];
      for (let C = range.s.c; C <= range.e.c && C < limit; C++) {
        const cell = worksheet[XLSX.utils.encode_cell({ r: 0, c: C })];
        headers.push(cell ? cell.v : `Column${C + 1}`);
      }

      return headers;
    }
  }

  // Validate file before processing
  async validateFile(filePath) {
    try {
      const stats = fs.statSync(filePath);

      if (stats.size > this.maxFileSize) {
        throw new Error(`File size (${stats.size} bytes) exceeds limit (${this.maxFileSize} bytes)`);
      }

      const fileExt = path.extname(filePath).toLowerCase();
      const allowedExtensions = ['.csv', '.xls', '.xlsx', '.ods'];

      if (!allowedExtensions.includes(fileExt)) {
        throw new Error(`Unsupported file extension: ${fileExt}`);
      }

      // Try to read file to ensure it's valid
      if (fileExt === '.csv') {
        await this.validateCSV(filePath);
      } else {
        await this.validateExcel(filePath);
      }

      return {
        valid: true,
        size: stats.size,
        extension: fileExt
      };
    } catch (error) {
      return {
        valid: false,
        error: error.message
      };
    }
  }

  async validateCSV(filePath) {
    return new Promise((resolve, reject) => {
      let hasData = false;

      fs.createReadStream(filePath)
        .pipe(csv())
        .on('data', () => {
          hasData = true;
          this.destroy(); // Stop reading after first row
        })
        .on('end', () => {
          if (!hasData) {
            reject(new Error('CSV file appears to be empty'));
          } else {
            resolve();
          }
        })
        .on('error', reject);
    });
  }

  async validateExcel(filePath) {
    try {
      const workbook = XLSX.readFile(filePath);
      if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
        throw new Error('Excel file has no sheets');
      }

      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const data = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

      if (data.length <= 1) { // Only headers or empty
        throw new Error('Excel file appears to be empty');
      }
    } catch (error) {
      throw new Error(`Invalid Excel file: ${error.message}`);
    }
  }
}

// Create singleton instance
const fileProcessor = new FileProcessor();

module.exports = { fileProcessor };