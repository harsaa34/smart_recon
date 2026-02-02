const express = require('express');
const router = express.Router();
const reconciliationController = require('../controllers/reconciliationController');

// Get overall reconciliation summary (public)
router.get('/summary', reconciliationController.getOverallSummary);

// Get reconciliation statistics (public)
router.get('/stats', reconciliationController.getStats);

// Get chart data (public)
router.get('/chart-data', reconciliationController.getChartData);

// Get all reconciliation results
router.get('/', reconciliationController.getReconciliationResults);

// Start reconciliation between two uploads
router.post('/start', reconciliationController.startReconciliation);

// Get reconciliation results
router.get('/results/:jobId', reconciliationController.getReconciliationResults);

// Get reconciliation summary
router.get('/summary/:jobId', reconciliationController.getReconciliationSummary);

// Get match suggestions for a record
router.get('/suggestions/:recordId', reconciliationController.getMatchSuggestions);

// Manual correction
router.post('/manual-match', reconciliationController.manualMatch);

// Get audit timeline for a record
router.get('/audit/:recordId', reconciliationController.getAuditTimeline);

// Update reconciliation status
router.put('/status/:resultId', reconciliationController.updateReconciliationStatus);

module.exports = router;