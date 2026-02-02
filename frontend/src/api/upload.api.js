import api from '../hooks/useApi';
import { API_CONFIG } from './config';

export const uploadAPI = {
  // Upload file with progress tracking
  uploadFile: (formData, onUploadProgress) => {
    // Don't set Content-Type header - axios will auto-detect FormData and set multipart/form-data with boundary
    return api.post(API_CONFIG.ENDPOINTS.UPLOAD.UPLOAD_FILE, formData, {
      onUploadProgress,
    });
  },

  // Get upload job status
  getJobStatus: (jobId) => {
    return api.get(`/upload/job/${jobId}`);
  },

  // Get user's upload history
  getUploadHistory: (params = {}) => {
    return api.get('/upload/history', { params });
  },

  // Get list of uploaders for filter
  getUploaders: () => {
    return api.get('/upload/uploaders');
  },

  // Cancel a processing job
  cancelJob: (jobId) => {
    return api.post(`/upload/job/${jobId}/cancel`);
  },

  // Get file preview (for re-mapping)
  getFilePreview: (jobId) => {
    return api.get(`/upload/job/${jobId}/preview`);
  },

  // Update mapping for existing upload
  updateMapping: (jobId, mapping) => {
    return api.put(`/upload/job/${jobId}/mapping`, { mapping });
  },

  // Retry failed upload
  retryUpload: (jobId) => {
    return api.post(`/upload/job/${jobId}/retry`);
  },

  // Download reconciliation template
  downloadTemplate: () => {
    return api.get('/upload/template', {
      responseType: 'blob',
    });
  },
};

// Helper function for file hash calculation
export const calculateFileHash = async (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = async (e) => {
      try {
        const buffer = e.target.result;
        const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
        resolve(hashHex);
      } catch (err) {
        reject(err);
      }
    };

    reader.onerror = reject;
    reader.readAsArrayBuffer(file.slice(0, 65536)); // First 64KB for hash
  });
};

// Helper function for chunked upload (for large files)
export const uploadInChunks = async (file, chunkSize = 5 * 1024 * 1024) => {
  const totalChunks = Math.ceil(file.size / chunkSize);
  const fileHash = await calculateFileHash(file);
  const results = [];

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    const start = chunkIndex * chunkSize;
    const end = Math.min(start + chunkSize, file.size);
    const chunk = file.slice(start, end);

    const formData = new FormData();
    formData.append('chunk', chunk);
    formData.append('chunkIndex', chunkIndex);
    formData.append('totalChunks', totalChunks);
    formData.append('fileHash', fileHash);
    formData.append('originalName', file.name);
    formData.append('chunkSize', chunkSize);

    try {
      const response = await api.post('/upload/chunk', formData);
      results.push(response.data);

      // Emit progress event
      const progressEvent = new CustomEvent('upload-progress', {
        detail: {
          chunkIndex,
          totalChunks,
          progress: Math.round(((chunkIndex + 1) / totalChunks) * 100)
        }
      });
      window.dispatchEvent(progressEvent);
    } catch (error) {
      throw new Error(`Failed to upload chunk ${chunkIndex}: ${error.message}`);
    }
  }

  // Finalize upload
  const finalizeResponse = await api.post('/upload/finalize', {
    fileHash,
    originalName: file.name,
    totalChunks
  });

  return finalizeResponse.data;
};

export default uploadAPI;