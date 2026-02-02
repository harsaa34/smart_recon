const express = require('express');
const router = express.Router();
const uploadController = require('../controllers/uploadcontroller');
const { upload, handleUploadErrors } = require('../middleware/upload');
const idempotency = require('../middleware/idempotency');

// Upload file (public, no authentication required)
router.post(
  '/',
  idempotency,
  upload.single('file'), // upload is the multer instance
  handleUploadErrors, // Handle any upload errors
  uploadController.uploadFile
);

// Get upload job status
router.get('/job/:jobId', uploadController.getJobStatus);

// Get file preview
router.get(
  '/job/:jobId/preview',
  uploadController.getFilePreview
);

// Update mapping
router.put(
  '/job/:jobId/mapping',
  uploadController.updateMapping
);

// Cancel job
router.post(
  '/job/:jobId/cancel',
  uploadController.cancelJob
);

// Get upload history
router.get('/history', uploadController.getUploadHistory);

// Get upload statistics
router.get('/stats', uploadController.getUploadStats);

module.exports = router;