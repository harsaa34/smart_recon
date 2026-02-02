import { useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { API_CONFIG } from '../api/config';

/**
 * Custom hook for WebSocket connection and event handling
 * @param {string} token - JWT authentication token
 * @param {Object} eventHandlers - Object with event names and handler functions
 * @returns {Object} Socket instance and utility methods
 */
export const useWebSocket = (token, eventHandlers = {}) => {
  const socketRef = useRef(null);
  const isConnectingRef = useRef(false);

  // Connect to WebSocket
  const connect = useCallback(() => {
    if (socketRef.current?.connected || isConnectingRef.current) {
      return;
    }

    if (!token) {
      console.warn('No token provided for WebSocket connection');
      return;
    }

    isConnectingRef.current = true;

    socketRef.current = io(API_CONFIG.WS_URL, {
      auth: {
        token
      },
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: 5
    });

    // Connection successful
    socketRef.current.on('connect', () => {
      console.log('WebSocket connected:', socketRef.current.id);
      isConnectingRef.current = false;
    });

    // Connection error
    socketRef.current.on('connect_error', (error) => {
      console.error('WebSocket connection error:', error);
    });

    // Disconnect
    socketRef.current.on('disconnect', () => {
      console.log('WebSocket disconnected');
    });

    // Setup custom event handlers
    Object.entries(eventHandlers).forEach(([event, handler]) => {
      if (typeof handler === 'function') {
        socketRef.current.on(event, handler);
      }
    });
  }, [token, eventHandlers]);

  // Disconnect from WebSocket
  const disconnect = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
  }, []);

  // Emit event
  const emit = useCallback((event, data) => {
    if (socketRef.current?.connected) {
      socketRef.current.emit(event, data);
    }
  }, []);

  // Subscribe to event
  const on = useCallback((event, handler) => {
    if (socketRef.current) {
      socketRef.current.on(event, handler);
    }
  }, []);

  // Unsubscribe from event
  const off = useCallback((event) => {
    if (socketRef.current) {
      socketRef.current.off(event);
    }
  }, []);

  // Subscribe to upload progress
  const subscribeToUploadProgress = useCallback((jobId) => {
    emit('uploadJob:subscribe', jobId);
  }, [emit]);

  // Subscribe to reconciliation progress
  const subscribeToReconciliation = useCallback((jobId) => {
    emit('uploadJob:subscribe', jobId);
  }, [emit]);

  // Subscribe to audit logs
  const subscribeToAuditLogs = useCallback((entityId = 'all') => {
    emit('audit:subscribe', { entityId });
  }, [emit]);

  // Unsubscribe from audit logs
  const unsubscribeFromAuditLogs = useCallback((entityId = 'all') => {
    emit('audit:unsubscribe', { entityId });
  }, [emit]);

  // Auto-connect and cleanup on mount/unmount
  useEffect(() => {
    connect();

    return () => {
      disconnect();
    };
  }, [connect, disconnect]);

  return {
    socket: socketRef.current,
    connect,
    disconnect,
    emit,
    on,
    off,
    isConnected: socketRef.current?.connected || false,
    subscribeToUploadProgress,
    subscribeToReconciliation,
    subscribeToAuditLogs,
    unsubscribeFromAuditLogs
  };
};

export default useWebSocket;
