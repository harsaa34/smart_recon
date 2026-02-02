const express = require('express');
const router = express.Router();
const auditController = require('../controllers/auditController');

// Get audit logs with filters (public)
router.get('/', auditController.getLogs);

// Get audit statistics
router.get('/stats', auditController.getStats);

// Get audit log by ID
router.get('/:logId', auditController.getLogById);

// Get audit logs for specific record
router.get('/record/:recordId', auditController.getRecordLogs);

// Get users with audit activities
router.get('/users', auditController.getUsers);

// Export audit logs
router.post('/export', auditController.exportLogs);

// Verify audit log integrity
router.get('/verify/:logId', auditController.verifyIntegrity);

module.exports = router;