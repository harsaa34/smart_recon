import api from '../hooks/useApi';
import { API_CONFIG } from './config';

export const reconciliationAPI = {
  // Get reconciliation results
  getResults: (params = {}) => {
    return api.get(API_CONFIG.ENDPOINTS.RECONCILIATION.GET_RESULTS, { params });
  },

  // Get reconciliation statistics
  getStats: (params = {}) => {
    return api.get('/reconciliation/stats', { params });
  },

  // Get record details
  getRecordDetails: (recordId) => {
    return api.get(`/reconciliation/record/${recordId}`);
  },

  // Get comparison data
  getComparison: (recordId) => {
    return api.get(`/reconciliation/compare/${recordId}`);
  },

  // Save manual correction
  saveCorrection: (recordId, data) => {
    return api.post(`/reconciliation/correct/${recordId}`, data);
  },

  // Get match rules
  getRules: () => {
    return api.get('/reconciliation/rules');
  },

  // Update match rules
  updateRules: (rules) => {
    return api.put('/reconciliation/rules', rules);
  },

  // Export results
  exportResults: (jobId, format = 'csv') => {
    return api.get(`/reconciliation/export/${jobId}`, {
      params: { format },
      responseType: 'blob'
    });
  },

  // Run reconciliation manually
  runReconciliation: (jobId) => {
    return api.post(`/reconciliation/run/${jobId}`);
  },

  // Get reconciliation summary for dashboard
  getSummary: (params = {}) => {
    return api.get('/reconciliation/summary', { params });
  },

  // Get chart data
  getChartData: (params = {}) => {
    return api.get('/reconciliation/chart-data', { params });
  },

  // Bulk actions
  bulkAction: (data) => {
    return api.post('/reconciliation/bulk-action', data);
  },

  // Get reconciliation jobs
  getJobs: (params = {}) => {
    return api.get('/reconciliation/jobs', { params });
  },

  // Get job details
  getJobDetails: (jobId) => {
    return api.get(`/reconciliation/job/${jobId}`);
  }
};

// Helper for formatting reconciliation data
export const formatReconciliationData = (data) => {
  return data.map(item => ({
    ...item,
    formattedAmount: item.amount ? 
      new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD'
      }).format(item.amount) : 'N/A',
    
    formattedDate: item.date ? 
      new Date(item.date).toLocaleDateString() : 'N/A',
    
    statusColor: getStatusColor(item.status),
    
    confidenceLevel: item.confidence >= 90 ? 'high' :
                    item.confidence >= 70 ? 'medium' : 'low'
  }));
};

const getStatusColor = (status) => {
  const colors = {
    matched: '#4caf50',
    partial: '#ff9800',
    unmatched: '#f44336',
    duplicate: '#2196f3'
  };
  return colors[status] || '#757575';
};

// WebSocket connection for real-time updates
export const createReconciliationSocket = (jobId) => {
  const socket = new WebSocket(`${process.env.REACT_APP_WS_URL || 'ws://localhost:5000'}/reconciliation/${jobId}`);
  
  return {
    socket,
    onMessage: (callback) => {
      socket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        callback(data);
      };
    },
    onError: (callback) => {
      socket.onerror = callback;
    },
    onClose: (callback) => {
      socket.onclose = callback;
    },
    close: () => socket.close()
  };
};

export default reconciliationAPI;