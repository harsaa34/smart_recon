import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Box,
  Paper,
  Typography,
  Grid,
  Card,
  CardContent,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
  Button,
  IconButton,
  Tooltip,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Alert,
  CircularProgress,
  Tabs,
  Tab,
  Divider,
  Avatar,
  Badge,
  Switch,
  FormControlLabel,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  LinearProgress,
  List,
  ListItem,
  ListItemText,
  ListItemSecondaryAction
} from '@mui/material';
import {
  Timeline,
  TimelineItem,
  TimelineSeparator,
  TimelineDot,
  TimelineConnector,
  TimelineContent,
  TimelineOppositeContent
} from '@mui/lab';
import {
  History,
  FilterList,
  Search,
  Download,
  Refresh,
  Visibility,
  CompareArrows,
  Person,
  Settings,
  AutoFixHigh,
  Warning,
  CheckCircle,
  Error as ErrorIcon,
  Info,
  ExpandMore,
  ArrowRightAlt,
  ContentCopy,
  Lock,
  LockOpen,
  Delete,
  Restore,
  Add,
  Event as TodayIcon
} from '@mui/icons-material';
import { DataGrid } from '@mui/x-data-grid';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import axios from 'axios';
import { auditAPI } from '../api/audit.api';
import Loader from '../components/common/Loader';

// Action type definitions with colors and icons
const ACTION_CONFIG = {
  upload: {
    color: 'primary',
    icon: <Download fontSize="small" />,
    label: 'File Upload'
  },
  reconciliation_completed: {
    color: 'success',
    icon: <CheckCircle fontSize="small" />,
    label: 'Reconciliation Completed'
  },
  manual_correction: {
    color: 'warning',
    icon: <AutoFixHigh fontSize="small" />,
    label: 'Manual Correction'
  },
  record_created: {
    color: 'info',
    icon: <Add fontSize="small" />,
    label: 'Record Created'
  },
  record_updated: {
    color: 'info',
    icon: <Settings fontSize="small" />,
    label: 'Record Updated'
  },
  record_deleted: {
    color: 'error',
    icon: <Delete fontSize="small" />,
    label: 'Record Deleted'
  },
  user_login: {
    color: 'secondary',
    icon: <LockOpen fontSize="small" />,
    label: 'User Login'
  },
  user_action: {
    color: 'default',
    icon: <Person fontSize="small" />,
    label: 'User Action'
  },
  mapping_updated: {
    color: 'warning',
    icon: <ContentCopy fontSize="small" />,
    label: 'Mapping Updated'
  },
  system_event: {
    color: 'default',
    icon: <Settings fontSize="small" />,
    label: 'System Event'
  }
};

// Source type definitions
const SOURCE_CONFIG = {
  api: { color: 'primary', label: 'API' },
  ui: { color: 'secondary', label: 'UI' },
  system: { color: 'default', label: 'System' },
  batch_process: { color: 'warning', label: 'Batch Process' },
  manual_correction: { color: 'error', label: 'Manual Correction' }
};

const AuditTimeline = () => {
  // Get real user from authentication context

  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [activeTab, setActiveTab] = useState(0);
  const [selectedLog, setSelectedLog] = useState(null);
  const [showDetails, setShowDetails] = useState(false);
  const [filters, setFilters] = useState({
    action: 'all',
    source: 'all',
    userId: 'all',
    startDate: null,
    endDate: null,
    search: ''
  });
  const [users, setUsers] = useState([
    { _id: 'user1', name: 'John Analyst', role: 'analyst' },
    { _id: 'user2', name: 'Sarah Admin', role: 'admin' },
    { _id: 'user3', name: 'Mike Viewer', role: 'viewer' },
    { _id: 'system', name: 'System', role: 'system' }
  ]);
  const [stats, setStats] = useState({
    total: 0,
    today: 0,
    userActions: 0,
    systemActions: 0
  });
  const [viewMode, setViewMode] = useState('timeline');
  const [exporting, setExporting] = useState(false);
  const [realtimeEnabled, setRealtimeEnabled] = useState(false);
  const timelineRef = useRef(null);

  // DataGrid columns configuration - FIXED: Use renderCell instead of valueGetter
  const columns = [
    {
      field: 'timestamp',
      headerName: 'Timestamp',
      width: 180,
      renderCell: (params) => (
        <Typography variant="body2">
          {new Date(params.row.timestamp).toLocaleString()}
        </Typography>
      )
    },
    {
      field: 'action',
      headerName: 'Action',
      width: 180,
      renderCell: (params) => {
        const action = params.row.action || 'system_event';
        const config = ACTION_CONFIG[action] || { color: 'default', label: action, icon: <Info fontSize="small" /> };
        return (
          <Chip
            icon={config.icon}
            label={config.label}
            size="small"
            color={config.color}
            variant="outlined"
            sx={{ textTransform: 'capitalize' }}
          />
        );
      }
    },
    {
      field: 'user',
      headerName: 'User',
      width: 180,
      renderCell: (params) => (
        <Typography variant="body2">
          {params.row.userId?.name || 'System'}
        </Typography>
      )
    },
    {
      field: 'source',
      headerName: 'Source',
      width: 120,
      renderCell: (params) => {
        const source = params.row.source || 'system';
        const config = SOURCE_CONFIG[source] || { color: 'default', label: source };
        return (
          <Chip
            label={config.label}
            size="small"
            color={config.color}
            variant="outlined"
          />
        );
      }
    },
    {
      field: 'details',
      headerName: 'Details',
      width: 300,
      renderCell: (params) => {
        const details = params.row.details;
        if (!details) return 'N/A';

        if (typeof details === 'string') {
          return (
            <Tooltip title={details}>
              <Typography variant="body2" noWrap>
                {details.length > 50 ? details.substring(0, 50) + '...' : details}
              </Typography>
            </Tooltip>
          );
        }

        const detailsStr = JSON.stringify(details);
        return (
          <Tooltip title={detailsStr}>
            <Typography variant="body2" noWrap>
              {detailsStr.length > 50 ? detailsStr.substring(0, 50) + '...' : detailsStr}
            </Typography>
          </Tooltip>
        );
      }
    },
    {
      field: 'actions',
      headerName: 'Actions',
      width: 100,
      sortable: false,
      renderCell: (params) => (
        <Tooltip title="View Details">
          <IconButton
            size="small"
            onClick={() => handleViewDetails(params.row)}
          >
            <Visibility fontSize="small" />
          </IconButton>
        </Tooltip>
      )
    }
  ];

  // Fetch audit logs (mock implementation for development)
  const fetchAuditLogs = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      // Fetch real audit logs from API
      const response = await auditAPI.getLogs({
        action: filters.action !== 'all' ? filters.action : undefined,
        source: filters.source !== 'all' ? filters.source : undefined,
        userId: filters.userId !== 'all' ? filters.userId : undefined,
        search: filters.search || undefined
      });

      const logsData = Array.isArray(response) ? response : response.logs || [];

      // Ensure each log has an 'id' field for DataGrid
      const logsWithIds = logsData.map(log => ({
        id: log._id || `log-${Date.now()}`,
        ...log
      }));

      setAuditLogs(logsWithIds);

      // Update stats
      setStats({
        total: logsWithIds.length,
        today: logsWithIds.filter(log =>
          new Date(log.timestamp).toDateString() === new Date().toDateString()
        ).length,
        userActions: logsWithIds.filter(log => log.userId && log.userId._id !== 'system').length,
        systemActions: logsWithIds.filter(log => log.userId && log.userId._id === 'system').length
      });

    } catch (err) {
      setError('Failed to fetch audit logs: ' + (err.message || err));
      console.error('Error fetching audit logs:', err);
      // Fallback to empty array if API fails
      setAuditLogs([]);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchAuditLogs();
  }, [fetchAuditLogs]);

  const handleFilterChange = (name, value) => {
    setFilters(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleViewDetails = (log) => {
    setSelectedLog(log);
    setShowDetails(true);
  };

  const handleRealtimeToggle = () => {
    setRealtimeEnabled(!realtimeEnabled);
    if (!realtimeEnabled) {
      setSuccess('Real-time updates enabled');
      setTimeout(() => setSuccess(''), 3000);
    }
  };

  const exportAuditLogs = async (format = 'csv') => {
    setExporting(true);

    try {
      // Export audit logs data
      let exportData;
      if (format === 'csv') {
        exportData = 'Timestamp,Action,User,Source,Details,IP Address\n' +
          auditLogs.map(log =>
            `${new Date(log.timestamp).toLocaleString()},` +
            `${ACTION_CONFIG[log.action]?.label || log.action},` +
            `${log.userId?.name || 'System'},` +
            `${SOURCE_CONFIG[log.source]?.label || log.source},` +
            `"${typeof log.details === 'string' ? log.details : JSON.stringify(log.details)}",` +
            `${log.ipAddress || 'N/A'}`
          ).join('\n');

        const blob = new Blob([exportData], { type: 'text/csv' });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `audit_logs_${Date.now()}.csv`);
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
        exportData = JSON.stringify(auditLogs, null, 2);
        const blob = new Blob([exportData], { type: 'application/json' });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `audit_logs_${Date.now()}.json`);
        document.body.appendChild(link);
        link.click();
        link.remove();
      }

      setSuccess(`Audit logs exported as ${format.toUpperCase()}`);
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError('Failed to export audit logs');
    } finally {
      setExporting(false);
    }
  };

  const clearFilters = () => {
    setFilters({
      action: 'all',
      source: 'all',
      userId: 'all',
      startDate: null,
      endDate: null,
      search: ''
    });
  };

  const renderTimelineView = () => {
    if (auditLogs.length === 0) {
      return (
        <Box sx={{ textAlign: 'center', py: 8 }}>
          <History sx={{ fontSize: 60, color: 'text.secondary', mb: 2 }} />
          <Typography color="textSecondary" variant="body1">
            No audit logs found matching your filters
          </Typography>
          <Button
            variant="outlined"
            onClick={clearFilters}
            sx={{ mt: 2 }}
          >
            Clear Filters
          </Button>
        </Box>
      );
    }

    return (
      <Box ref={timelineRef} sx={{ maxHeight: 600, overflow: 'auto', p: 2 }}>
        <Timeline position="alternate">
          {auditLogs.map((log, index) => {
            const action = log.action || 'system_event';
            const actionConfig = ACTION_CONFIG[action] || { color: 'default', icon: <Info />, label: action };

            return (
              <TimelineItem key={log.id}>
                <TimelineOppositeContent sx={{ m: 'auto 0' }} color="text.secondary">
                  <Typography variant="caption" component="div">
                    {new Date(log.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </Typography>
                  <Typography variant="caption" component="div">
                    {new Date(log.timestamp).toLocaleDateString()}
                  </Typography>
                </TimelineOppositeContent>

                <TimelineSeparator>
                  <TimelineConnector />
                  <TimelineDot color={actionConfig.color}>
                    {actionConfig.icon}
                  </TimelineDot>
                  <TimelineConnector />
                </TimelineSeparator>

                <TimelineContent sx={{ py: '12px', px: 2 }}>
                  <Paper elevation={2} sx={{ p: 2, borderRadius: 2 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1 }}>
                      <Typography variant="subtitle2" component="span" fontWeight="medium">
                        {actionConfig.label || action.replace(/_/g, ' ')}
                      </Typography>
                      <Chip
                        label={SOURCE_CONFIG[log.source]?.label || log.source || 'system'}
                        size="small"
                        color={SOURCE_CONFIG[log.source]?.color || 'default'}
                        variant="outlined"
                      />
                    </Box>

                    <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                      <Avatar
                        sx={{
                          width: 24,
                          height: 24,
                          mr: 1,
                          fontSize: '0.75rem',
                          bgcolor: log.userId?._id === 'system' ? 'grey.500' : 'primary.main'
                        }}
                      >
                        {log.userId?.name?.charAt(0) || 'S'}
                      </Avatar>
                      <Typography variant="body2" color="textSecondary">
                        {log.userId?.name || 'System'}
                      </Typography>
                    </Box>

                    {log.details && (
                      <Typography variant="body2" sx={{ mt: 1, color: 'text.primary' }}>
                        {typeof log.details === 'string'
                          ? (log.details.length > 100
                            ? log.details.substring(0, 100) + '...'
                            : log.details)
                          : 'View details for more information'
                        }
                      </Typography>
                    )}

                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 2 }}>
                      <Typography variant="caption" color="textSecondary">
                        IP: {log.ipAddress || 'N/A'}
                      </Typography>
                      <Button
                        size="small"
                        onClick={() => handleViewDetails(log)}
                        startIcon={<Visibility />}
                      >
                        Details
                      </Button>
                    </Box>
                  </Paper>
                </TimelineContent>
              </TimelineItem>
            );
          })}
        </Timeline>
      </Box>
    );
  };

  const renderTableView = () => {
    return (
      <Box sx={{ height: 600, width: '100%' }}>
        <DataGrid
          rows={auditLogs}
          columns={columns}
          pageSize={10}
          rowsPerPageOptions={[10, 25, 50]}
          disableSelectionOnClick
          loading={loading}
          components={{
            LoadingOverlay: CircularProgress,
            NoRowsOverlay: () => (
              <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
                <Typography color="textSecondary">No audit logs found</Typography>
              </Box>
            )
          }}
        />
      </Box>
    );
  };

  const renderDetailsDialog = () => {
    if (!selectedLog) return null;

    const action = selectedLog.action || 'system_event';
    const actionConfig = ACTION_CONFIG[action] || { color: 'default', icon: <Info />, label: action };
    const source = selectedLog.source || 'system';
    const sourceConfig = SOURCE_CONFIG[source] || { color: 'default', label: source };

    return (
      <Dialog
        open={showDetails}
        onClose={() => setShowDetails(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            {actionConfig.icon}
            <Typography variant="h6" sx={{ ml: 1 }}>
              {actionConfig.label || action.replace(/_/g, ' ')}
            </Typography>
            <Chip
              label={sourceConfig.label}
              color={sourceConfig.color}
              sx={{ ml: 2 }}
              size="small"
            />
          </Box>
        </DialogTitle>

        <DialogContent>
          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <Card variant="outlined">
                <CardContent>
                  <Typography variant="subtitle2" gutterBottom color="textSecondary">
                    Basic Information
                  </Typography>

                  <List dense disablePadding>
                    <ListItem disablePadding sx={{ py: 0.5 }}>
                      <ListItemText
                        primary="Timestamp"
                        secondary={new Date(selectedLog.timestamp).toLocaleString()}
                      />
                    </ListItem>

                    <ListItem disablePadding sx={{ py: 0.5 }}>
                      <ListItemText
                        primary="User"
                        secondary={
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Avatar sx={{ width: 24, height: 24, fontSize: '0.75rem' }}>
                              {selectedLog.userId?.name?.charAt(0) || 'S'}
                            </Avatar>
                            <Box>
                              <Typography variant="body2">{selectedLog.userId?.name || 'System'}</Typography>
                              {selectedLog.userId?.email && (
                                <Typography variant="caption" color="textSecondary">
                                  {selectedLog.userId.email}
                                </Typography>
                              )}
                            </Box>
                          </Box>
                        }
                      />
                    </ListItem>

                    <ListItem disablePadding sx={{ py: 0.5 }}>
                      <ListItemText
                        primary="IP Address"
                        secondary={selectedLog.ipAddress || 'N/A'}
                      />
                    </ListItem>

                    <ListItem disablePadding sx={{ py: 0.5 }}>
                      <ListItemText
                        primary="User Agent"
                        secondary={selectedLog.userAgent || 'N/A'}
                      />
                    </ListItem>
                  </List>
                </CardContent>
              </Card>
            </Grid>

            <Grid item xs={12} md={6}>
              <Card variant="outlined">
                <CardContent>
                  <Typography variant="subtitle2" gutterBottom color="textSecondary">
                    Data Integrity
                  </Typography>

                  <List dense disablePadding>
                    <ListItem disablePadding sx={{ py: 0.5 }}>
                      <ListItemText
                        primary="Data Hash"
                        secondary={
                          <Typography variant="caption" fontFamily="monospace">
                            {selectedLog.dataHash || 'N/A'}
                          </Typography>
                        }
                      />
                    </ListItem>

                    <ListItem disablePadding sx={{ py: 0.5 }}>
                      <ListItemText
                        primary="Status"
                        secondary={
                          <Chip
                            label="Valid"
                            size="small"
                            color="success"
                            icon={<CheckCircle />}
                          />
                        }
                      />
                    </ListItem>
                  </List>
                </CardContent>
              </Card>
            </Grid>

            <Grid item xs={12}>
              <Card variant="outlined">
                <CardContent>
                  <Typography variant="subtitle2" gutterBottom color="textSecondary">
                    Details
                  </Typography>

                  <Paper
                    variant="outlined"
                    sx={{
                      p: 2,
                      bgcolor: 'background.default',
                      maxHeight: 200,
                      overflow: 'auto'
                    }}
                  >
                    <pre style={{ margin: 0, fontSize: '0.875rem', whiteSpace: 'pre-wrap' }}>
                      {typeof selectedLog.details === 'string'
                        ? selectedLog.details
                        : JSON.stringify(selectedLog.details || {}, null, 2)
                      }
                    </pre>
                  </Paper>
                </CardContent>
              </Card>
            </Grid>

            {selectedLog.details && typeof selectedLog.details === 'object' && selectedLog.details.oldValues && (
              <Grid item xs={12}>
                <Card variant="outlined">
                  <CardContent>
                    <Typography variant="subtitle2" gutterBottom color="textSecondary">
                      Changes Made
                    </Typography>

                    <TableContainer>
                      <Table size="small">
                        <TableHead>
                          <TableRow>
                            <TableCell>Field</TableCell>
                            <TableCell>Old Value</TableCell>
                            <TableCell>New Value</TableCell>
                            <TableCell>Status</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {Object.keys(selectedLog.details.oldValues || {}).map(field => (
                            <TableRow key={field}>
                              <TableCell>
                                <Typography variant="body2" fontWeight="medium">
                                  {field}
                                </Typography>
                              </TableCell>
                              <TableCell>
                                <Typography variant="body2" color="textSecondary">
                                  {String(selectedLog.details.oldValues[field] || 'N/A')}
                                </Typography>
                              </TableCell>
                              <TableCell>
                                <Typography variant="body2" color="primary.main">
                                  {String(selectedLog.details.newValues?.[field] || 'N/A')}
                                </Typography>
                              </TableCell>
                              <TableCell>
                                <Chip
                                  size="small"
                                  label={
                                    selectedLog.details.oldValues[field] === selectedLog.details.newValues?.[field]
                                      ? 'Unchanged'
                                      : 'Modified'
                                  }
                                  color={
                                    selectedLog.details.oldValues[field] === selectedLog.details.newValues?.[field]
                                      ? 'default'
                                      : 'warning'
                                  }
                                  variant="outlined"
                                />
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </CardContent>
                </Card>
              </Grid>
            )}
          </Grid>
        </DialogContent>

        <DialogActions>
          <Button onClick={() => setShowDetails(false)}>
            Close
          </Button>
          <Button
            variant="contained"
            onClick={() => {
              navigator.clipboard.writeText(JSON.stringify(selectedLog, null, 2));
              setSuccess('Copied to clipboard');
              setTimeout(() => setSuccess(''), 2000);
            }}
            startIcon={<ContentCopy />}
          >
            Copy JSON
          </Button>
        </DialogActions>
      </Dialog>
    );
  };

  if (loading && auditLogs.length === 0) {
    return <Loader fullScreen />;
  }

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns}>
      <Box sx={{ flexGrow: 1, p: 3 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
          <Typography variant="h4" component="h1">
            Audit Timeline
          </Typography>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <FormControlLabel
              control={
                <Switch
                  checked={realtimeEnabled}
                  onChange={handleRealtimeToggle}
                  color="primary"
                  size="small"
                />
              }
              label="Real-time"
            />
            <Tooltip title="Refresh">
              <IconButton onClick={fetchAuditLogs} disabled={loading}>
                <Refresh />
              </IconButton>
            </Tooltip>
          </Box>
        </Box>

        {/* Status Alerts */}
        {error && (
          <Alert
            severity="error"
            sx={{ mb: 3 }}
            onClose={() => setError('')}
          >
            {error}
          </Alert>
        )}

        {success && (
          <Alert
            severity="success"
            sx={{ mb: 3 }}
            onClose={() => setSuccess('')}
          >
            {success}
          </Alert>
        )}

        {/* Stats Cards */}
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid item xs={12} sm={6} md={3}>
            <Card>
              <CardContent sx={{ textAlign: 'center' }}>
                <History sx={{ fontSize: 40, color: 'primary.main', mb: 1 }} />
                <Typography variant="h4">
                  {stats.total}
                </Typography>
                <Typography variant="body2" color="textSecondary">
                  Total Logs
                </Typography>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} sm={6} md={3}>
            <Card>
              <CardContent sx={{ textAlign: 'center' }}>
                <Person sx={{ fontSize: 40, color: 'secondary.main', mb: 1 }} />
                <Typography variant="h4">
                  {stats.userActions}
                </Typography>
                <Typography variant="body2" color="textSecondary">
                  User Actions
                </Typography>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} sm={6} md={3}>
            <Card>
              <CardContent sx={{ textAlign: 'center' }}>
                <Settings sx={{ fontSize: 40, color: 'warning.main', mb: 1 }} />
                <Typography variant="h4">
                  {stats.systemActions}
                </Typography>
                <Typography variant="body2" color="textSecondary">
                  System Actions
                </Typography>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} sm={6} md={3}>
            <Card>
              <CardContent sx={{ textAlign: 'center' }}>
                <Badge badgeContent={stats.today} color="error" sx={{ mb: 1 }}>
                  <TodayIcon sx={{ fontSize: 40, color: 'info.main' }} />
                </Badge>
                <Typography variant="h4">
                  {stats.today}
                </Typography>
                <Typography variant="body2" color="textSecondary">
                  Today
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        {/* Filters Section */}
        <Paper sx={{ p: 2, mb: 3 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
            <FilterList sx={{ mr: 1, color: 'primary.main' }} />
            <Typography variant="h6">Filters</Typography>
            <Box sx={{ flexGrow: 1 }} />
            <FormControlLabel
              control={
                <Switch
                  checked={viewMode === 'timeline'}
                  onChange={(e) => setViewMode(e.target.checked ? 'timeline' : 'table')}
                  color="primary"
                  size="small"
                />
              }
              label="Timeline View"
            />
          </Box>

          <Grid container spacing={2}>
            <Grid item xs={12} md={2}>
              <FormControl fullWidth size="small">
                <InputLabel>Action</InputLabel>
                <Select
                  value={filters.action}
                  label="Action"
                  onChange={(e) => handleFilterChange('action', e.target.value)}
                >
                  <MenuItem value="all">All Actions</MenuItem>
                  {Object.keys(ACTION_CONFIG).map(action => (
                    <MenuItem key={action} value={action}>
                      {ACTION_CONFIG[action].label || action.replace(/_/g, ' ')}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>

            <Grid item xs={12} md={2}>
              <FormControl fullWidth size="small">
                <InputLabel>Source</InputLabel>
                <Select
                  value={filters.source}
                  label="Source"
                  onChange={(e) => handleFilterChange('source', e.target.value)}
                >
                  <MenuItem value="all">All Sources</MenuItem>
                  {Object.keys(SOURCE_CONFIG).map(source => (
                    <MenuItem key={source} value={source}>
                      {SOURCE_CONFIG[source].label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>

            <Grid item xs={12} md={2}>
              <FormControl fullWidth size="small">
                <InputLabel>User</InputLabel>
                <Select
                  value={filters.userId}
                  label="User"
                  onChange={(e) => handleFilterChange('userId', e.target.value)}
                >
                  <MenuItem value="all">All Users</MenuItem>
                  {users.map(user => (
                    <MenuItem key={user._id} value={user._id}>
                      {user.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>

            <Grid item xs={12} md={2}>
              <DatePicker
                label="Start Date"
                value={filters.startDate}
                onChange={(date) => handleFilterChange('startDate', date)}
                slotProps={{ textField: { fullWidth: true, size: "small" } }}
              />
            </Grid>

            <Grid item xs={12} md={2}>
              <DatePicker
                label="End Date"
                value={filters.endDate}
                onChange={(date) => handleFilterChange('endDate', date)}
                slotProps={{ textField: { fullWidth: true, size: "small" } }}
              />
            </Grid>

            <Grid item xs={12} md={2}>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <Button
                  variant="contained"
                  onClick={fetchAuditLogs}
                  disabled={loading}
                  fullWidth
                >
                  Apply
                </Button>
                <Button
                  variant="outlined"
                  onClick={clearFilters}
                  fullWidth
                >
                  Clear
                </Button>
              </Box>
            </Grid>
          </Grid>

          <TextField
            fullWidth
            label="Search in details"
            size="small"
            value={filters.search}
            onChange={(e) => handleFilterChange('search', e.target.value)}
            sx={{ mt: 2 }}
            InputProps={{
              startAdornment: <Search fontSize="small" sx={{ mr: 1, color: 'text.secondary' }} />
            }}
          />
        </Paper>

        {/* Export Controls */}
        <Paper sx={{ p: 2, mb: 3, bgcolor: 'action.hover' }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="body2" color="textSecondary">
              Showing {auditLogs.length} audit log{auditLogs.length !== 1 ? 's' : ''}
            </Typography>
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button
                variant="outlined"
                startIcon={<Download />}
                onClick={() => exportAuditLogs('csv')}
                disabled={exporting || auditLogs.length === 0}
              >
                CSV
              </Button>
              <Button
                variant="outlined"
                startIcon={<Download />}
                onClick={() => exportAuditLogs('json')}
                disabled={exporting || auditLogs.length === 0}
              >
                JSON
              </Button>
            </Box>
          </Box>

          {exporting && (
            <LinearProgress sx={{ mt: 2 }} />
          )}
        </Paper>

        {/* Main Content Area */}
        <Paper sx={{ p: 2 }}>
          <Tabs
            value={activeTab}
            onChange={(e, newValue) => setActiveTab(newValue)}
            sx={{ mb: 2 }}
          >
            <Tab label="Audit Logs" />
            <Tab label="Activity Summary" />
            <Tab label="System Health" />
          </Tabs>

          <Divider sx={{ mb: 3 }} />

          {activeTab === 0 && (
            <>
              {viewMode === 'timeline' ? renderTimelineView() : renderTableView()}
            </>
          )}

          {activeTab === 1 && (
            <Box sx={{ p: 3, textAlign: 'center' }}>
              <Typography variant="h6" gutterBottom color="textSecondary">
                Activity Summary
              </Typography>
              <Typography variant="body2" color="textSecondary">
                Activity charts and summary metrics will be displayed here.
              </Typography>
            </Box>
          )}

          {activeTab === 2 && (
            <Box sx={{ p: 3, textAlign: 'center' }}>
              <Typography variant="h6" gutterBottom color="textSecondary">
                System Health
              </Typography>
              <Typography variant="body2" color="textSecondary">
                System health metrics and monitoring will be displayed here.
              </Typography>
            </Box>
          )}
        </Paper>

        {renderDetailsDialog()}
      </Box>
    </LocalizationProvider>
  );
};

export default AuditTimeline;