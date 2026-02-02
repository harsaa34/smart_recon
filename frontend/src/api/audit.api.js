import api from '../hooks/useApi';
import { API_CONFIG } from './config';

export const auditAPI = {
  // Get audit logs with filtering
  getLogs: (params = {}) => {
    return api.get(API_CONFIG.ENDPOINTS.AUDIT.GET_LOGS, { params });
  },

  // Get audit statistics
  getStats: () => {
    return api.get(API_CONFIG.ENDPOINTS.AUDIT.BASE + '/stats');
  },

  // Get list of users with audit activities
  getUsers: () => {
    return api.get(API_CONFIG.ENDPOINTS.AUDIT.BASE + '/users');
  },

  // Get recent activities
  getRecent: (params = {}) => {
    return api.get(API_CONFIG.ENDPOINTS.AUDIT.BASE + '/recent', { params });
  },

  // Get audit log by ID
  getLogById: (logId) => {
    return api.get(API_CONFIG.ENDPOINTS.AUDIT.BASE + `/${logId}`);
  },

  // Get audit logs for specific record
  getRecordLogs: (recordId) => {
    return api.get(`/audit/record/${recordId}`);
  },

  // Export audit logs
  exportLogs: (params = {}) => {
    return api.get('/audit/export', {
      params,
      responseType: 'blob'
    });
  },

  // Verify audit log integrity
  verifyIntegrity: (logId) => {
    return api.get(`/audit/verify/${logId}`);
  },

  // Get system health metrics
  getHealthMetrics: () => {
    return api.get('/audit/health');
  },

  // Get activity summary by date
  getActivitySummary: (params = {}) => {
    return api.get('/audit/summary', { params });
  }
};

// Helper for formatting audit data
export const formatAuditData = (data) => {
  return data.map(log => ({
    ...log,
    formattedTimestamp: new Date(log.timestamp).toLocaleString(),
    
    actionColor: getActionColor(log.action),
    sourceColor: getSourceColor(log.source),
    
    isRecent: isRecent(log.timestamp),
    hasChanges: !!log.details?.oldValues
  }));
};

const getActionColor = (action) => {
  const colors = {
    upload: '#2196f3',
    reconciliation_completed: '#4caf50',
    manual_correction: '#ff9800',
    record_created: '#00bcd4',
    record_updated: '#009688',
    record_deleted: '#f44336',
    user_login: '#9c27b0',
    user_action: '#673ab7',
    mapping_updated: '#ff5722',
    system_event: '#795548'
  };
  return colors[action] || '#757575';
};

const getSourceColor = (source) => {
  const colors = {
    api: '#2196f3',
    ui: '#4caf50',
    system: '#ff9800',
    batch_process: '#9c27b0',
    manual_correction: '#f44336'
  };
  return colors[source] || '#757575';
};

const isRecent = (timestamp) => {
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  return new Date(timestamp) > oneHourAgo;
};

// WebSocket for real-time audit updates
export const createAuditSocket = () => {
  const socket = new WebSocket(`${process.env.REACT_APP_WS_URL || 'ws://localhost:5000'}/audit`);
  
  return {
    socket,
    
    // Subscribe to audit events
    subscribe: (callback) => {
      socket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        callback(data);
      };
    },
    
    // Subscribe to specific event types
    subscribeTo: (eventTypes, callback) => {
      socket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (eventTypes.includes(data.type)) {
          callback(data);
        }
      };
    },
    
    // Send command
    sendCommand: (command, data) => {
      socket.send(JSON.stringify({ command, data }));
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

// Audit log visualization utilities
export const auditVisualization = {
  // Generate timeline data
  generateTimelineData: (logs) => {
    return logs.map(log => ({
      id: log._id,
      title: log.action.replace(/_/g, ' '),
      time: new Date(log.timestamp),
      content: log.details ? JSON.stringify(log.details) : '',
      user: log.userId?.name || 'System',
      color: getActionColor(log.action),
      icon: log.action === 'manual_correction' ? 'edit' :
            log.action === 'upload' ? 'upload' :
            log.action === 'reconciliation_completed' ? 'check' : 'default'
    }));
  },
  
  // Generate activity heatmap data
  generateActivityHeatmap: (logs) => {
    const heatmap = {};
    
    logs.forEach(log => {
      const date = new Date(log.timestamp).toISOString().split('T')[0];
      const hour = new Date(log.timestamp).getHours();
      
      if (!heatmap[date]) {
        heatmap[date] = Array(24).fill(0);
      }
      
      heatmap[date][hour]++;
    });
    
    return heatmap;
  },
  
  // Generate user activity summary
  generateUserActivitySummary: (logs) => {
    const summary = {};
    
    logs.forEach(log => {
      const userId = log.userId?._id || 'system';
      const userName = log.userId?.name || 'System';
      
      if (!summary[userId]) {
        summary[userId] = {
          name: userName,
          totalActions: 0,
          actions: {},
          lastActivity: new Date(log.timestamp)
        };
      }
      
      summary[userId].totalActions++;
      summary[userId].actions[log.action] = (summary[userId].actions[log.action] || 0) + 1;
      
      if (new Date(log.timestamp) > summary[userId].lastActivity) {
        summary[userId].lastActivity = new Date(log.timestamp);
      }
    });
    
    return Object.values(summary);
  }
};

export default auditAPI;