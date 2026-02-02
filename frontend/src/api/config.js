// API Configuration
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const WS_URL = import.meta.env.VITE_WS_URL || 'http://localhost:5000';

export const API_CONFIG = {
  BASE_URL: API_URL,
  WS_URL: WS_URL,
  TIMEOUT: 30000,
  ENDPOINTS: {
    // Health check
    HEALTH: '/health',
    
    // Auth
    AUTH: {
      REGISTER: '/auth/register',
      LOGIN: '/auth/login',
      LOGOUT: '/auth/logout',
      REFRESH: '/auth/refresh',
      PROFILE: '/auth/profile',
      VERIFY: '/auth/verify'
    },
    // Upload
    UPLOAD: {
      BASE: '/upload',
      UPLOAD_FILE: '/upload',
      JOB_STATUS: (jobId) => `/upload/job/${jobId}`,
      FILE_PREVIEW: (jobId) => `/upload/job/${jobId}/preview`,
      UPDATE_MAPPING: (jobId) => `/upload/job/${jobId}/mapping`,
      CANCEL_JOB: (jobId) => `/upload/job/${jobId}/cancel`,
      HISTORY: '/upload/history',
      STATS: '/upload/stats'
    },
    // Reconciliation
    RECONCILIATION: {
      BASE: '/reconciliation',
      START: '/reconciliation',
      GET_RESULTS: '/reconciliation',
      GET_BY_ID: (id) => `/reconciliation/${id}`,
      SUMMARY: '/reconciliation/stats/summary',
      GET_BY_JOB: (jobId) => `/reconciliation?jobId=${jobId}`
    },
    // Audit
    AUDIT: {
      BASE: '/audit',
      GET_LOGS: '/audit',
      GET_BY_ENTITY: (entityId) => `/audit/${entityId}`,
      GET_TIMELINE: (entityId) => `/audit/timeline/${entityId}`
    },
    // Users
    USERS: {
      BASE: '/users',
      LIST: '/users',
      CREATE: '/users',
      GET_BY_ID: (userId) => `/users/${userId}`,
      UPDATE: (userId) => `/users/${userId}`,
      DELETE: (userId) => `/users/${userId}`
    }
  }
};

export default API_CONFIG;
