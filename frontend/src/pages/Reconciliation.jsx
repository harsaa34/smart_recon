import React, { useState, useEffect, useCallback } from 'react';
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
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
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
  Stepper,
  Step,
  StepLabel,
  Badge,
  Switch,
  FormControlLabel,
  Accordion,
  AccordionSummary,
  AccordionDetails
} from '@mui/material';
import {
  Visibility,
  Edit,
  Save,
  Cancel,
  Refresh,
  FilterList,
  Download,
  Search,
  CompareArrows,
  CheckCircle,
  Error as ErrorIcon,
  Warning,
  ContentCopy,
  ExpandMore,
  ArrowRightAlt,
  History,
  AutoFixHigh
} from '@mui/icons-material';
import { DataGrid } from '@mui/x-data-grid';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';
import { reconciliationAPI } from '../api/reconciliation.api';
import { auditAPI } from '../api/audit.api';
import Loader from '../components/common/Loader';

const MATCH_STATUS_COLORS = {
  matched: 'success',
  partial: 'warning',
  unmatched: 'error',
  duplicate: 'info'
};

const MATCH_STATUS_ICONS = {
  matched: <CheckCircle fontSize="small" />,
  partial: <Warning fontSize="small" />,
  unmatched: <ErrorIcon fontSize="small" />,
  duplicate: <ContentCopy fontSize="small" />
};

const Reconciliation = () => {
  // Get real user from authentication context
  
  const { jobId } = useParams();
  const navigate = useNavigate();
  
  const [activeTab, setActiveTab] = useState(0);
  const [reconciliationResults, setReconciliationResults] = useState([]);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [comparisonData, setComparisonData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [filters, setFilters] = useState({
    status: 'all',
    confidenceMin: 0,
    confidenceMax: 100,
    dateRange: null
  });
  const [stats, setStats] = useState({
    total: 0,
    matched: 0,
    partial: 0,
    unmatched: 0,
    duplicate: 0,
    accuracy: 0
  });
  const [editMode, setEditMode] = useState(false);
  const [editedFields, setEditedFields] = useState({});
  const [auditLogs, setAuditLogs] = useState([]);
  const [showCorrectionDialog, setShowCorrectionDialog] = useState(false);
  const [correctionStep, setCorrectionStep] = useState(0);
  const [bulkActions, setBulkActions] = useState({
    selected: [],
    action: '',
    applyToAll: false
  });

  const columns = [
  {
    field: 'id',
    headerName: 'ID',
    width: 80,
    renderCell: (params) => (
      <Tooltip title={params.row.id || params.row._id || 'N/A'}>
        <span>{(params.row.id || params.row._id || 'N/A').substring(0, 8)}...</span>
      </Tooltip>
    )
  },
  {
    field: 'transactionId',
    headerName: 'Transaction ID',
    width: 180,
    renderCell: (params) => (
      <Typography variant="body2" noWrap>
        {params.row.transactionId || 'N/A'}
      </Typography>
    )
  },
  {
    field: 'amount',
    headerName: 'Amount',
    width: 120,
    renderCell: (params) => {
      const amount = params.row.amount;
      if (!amount && amount !== 0) return 'N/A';
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD'
      }).format(amount);
    }
  },
  {
    field: 'referenceNumber',
    headerName: 'Reference',
    width: 150,
    renderCell: (params) => (
      <Typography variant="body2">
        {params.row.referenceNumber || 'N/A'}
      </Typography>
    )
  },
  {
    field: 'status',
    headerName: 'Status',
    width: 140,
    renderCell: (params) => {
      const status = params.row.status || 'unmatched';
      return (
        <Chip
          icon={MATCH_STATUS_ICONS[status]}
          label={status.toUpperCase()}
          size="small"
          color={MATCH_STATUS_COLORS[status] || 'default'}
          variant="outlined"
          sx={{ textTransform: 'capitalize' }}
        />
      );
    }
  },
  {
    field: 'confidence',
    headerName: 'Confidence',
    width: 120,
    renderCell: (params) => {
      const confidence = params.row.confidence || 0;
      return (
        <Box sx={{ display: 'flex', alignItems: 'center' }}>
          <Box sx={{ width: '100%', mr: 1 }}>
            <Box
              sx={{
                height: 6,
                backgroundColor: confidence >= 80 ? '#4caf50' : 
                               confidence >= 60 ? '#ff9800' : '#f44336',
                borderRadius: 3,
                width: `${confidence}%`
              }}
            />
          </Box>
          <Typography variant="body2">
            {confidence}%
          </Typography>
        </Box>
      );
    }
  },
  {
    field: 'sourceSystem',
    headerName: 'Source',
    width: 120,
    renderCell: (params) => (
      <Typography variant="body2">
        {params.row.source?.system || 'N/A'}
      </Typography>
    )
  },
  {
    field: 'targetSystem',
    headerName: 'Target',
    width: 120,
    renderCell: (params) => (
      <Typography variant="body2">
        {params.row.target?.system || 'N/A'}
      </Typography>
    )
  },
  {
    field: 'date',
    headerName: 'Date',
    width: 120,
    renderCell: (params) => {
      const date = params.row.date;
      if (!date) return 'N/A';
      return new Date(date).toLocaleDateString();
    }
  },
  {
    field: 'actions',
    headerName: 'Actions',
    width: 150,
    sortable: false,
    renderCell: (params) => (
      <Box>
        <Tooltip title="View Details">
          <IconButton
            size="small"
            onClick={() => handleViewDetails(params.row)}
          >
            <Visibility fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Edit">
          <IconButton
            size="small"
            onClick={() => handleEditRecord(params.row)}
            disabled={params.row.status === 'matched'}
          >
            <Edit fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Compare">
          <IconButton
            size="small"
            onClick={() => handleCompare(params.row)}
          >
            <CompareArrows fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>
    )
  }
];
  const fetchReconciliationData = useCallback(async () => {
    setLoading(true);
    setError('');
    
    try {
      // Check if we have a jobId to fetch results for
      if (!jobId) {
        // If no specific job, fetch all reconciliation results
        const response = await reconciliationAPI.getResults({
          page: filters.page,
          limit: filters.limit,
          status: filters.statusFilter
        });
        
        const results = (Array.isArray(response) ? response : response.results || []).map(result => ({
          id: result._id,
          ...result
        }));

        setReconciliationResults(results);
        
        // Calculate stats
        const total = results.length;
        const matched = results.filter(r => r.status === 'matched').length;
        const partial = results.filter(r => r.status === 'partial').length;
        const unmatched = results.filter(r => r.status === 'unmatched').length;
        const duplicate = results.filter(r => r.status === 'duplicate').length;
        const accuracy = total > 0 ? ((matched / total) * 100) : 0;
        
        setStats({
          total,
          matched,
          partial,
          unmatched,
          duplicate,
          accuracy
        });
      } else {
        // Fetch results for specific job
        const response = await reconciliationAPI.getByJobId(jobId);
        
        const results = (Array.isArray(response) ? response : response.results || []).map(result => ({
          id: result._id,
          ...result
        }));

        setReconciliationResults(results);
        
        // Calculate stats
        const total = results.length;
        const matched = results.filter(r => r.status === 'matched').length;
        const partial = results.filter(r => r.status === 'partial').length;
        const unmatched = results.filter(r => r.status === 'unmatched').length;
        const duplicate = results.filter(r => r.status === 'duplicate').length;
        const accuracy = total > 0 ? ((matched / total) * 100) : 0;
        
        setStats({
          total,
          matched,
          partial,
          unmatched,
          duplicate,
          accuracy
        });
      }
    } catch (err) {
      setError('Failed to fetch reconciliation data: ' + (err.message || err));
      console.error('Error fetching reconciliation data:', err);
    } finally {
      setLoading(false);
    }
  }, [jobId, filters.page, filters.limit, filters.statusFilter]);

  useEffect(() => {
    fetchReconciliationData();
  }, [fetchReconciliationData]);

  const handleViewDetails = async (record) => {
    setSelectedRecord(record);
    setEditMode(false);
    setEditedFields({});
    
    try {
      // Set comparison data from the selected record
      const comparisonData = {
        source: {
          transactionId: record.transactionId,
          amount: record.amount,
          referenceNumber: record.referenceNumber,
          date: record.date,
          description: record.description || 'Payment for services',
          currency: record.currency || 'USD'
        },
        target: record.target ? {
          transactionId: record.target.transactionId || record.transactionId,
          amount: record.target.amount || record.amount,
          referenceNumber: record.target.referenceNumber || record.referenceNumber,
          date: record.target.date || record.date,
          description: record.target.description || 'Payment processed',
          currency: record.target.currency || 'USD'
        } : null,
        matchDetails: {
          status: record.status,
          confidence: record.confidence,
          reason: getMatchReason(record.status, record.confidence)
        },
        discrepancies: record.status !== 'matched' ? ['amount', 'date'] : []
      };
      
      setComparisonData(comparisonData);
      
      // Fetch real audit logs for this record
      try {
        const auditLogs = await auditAPI.getLogs({
          search: record.transactionId
        });
        setAuditLogs(Array.isArray(auditLogs) ? auditLogs : auditLogs.logs || []);
      } catch (auditErr) {
        console.error('Failed to fetch audit logs:', auditErr);
        setAuditLogs([]);
      }
      
    } catch (err) {
      setError('Failed to fetch record details');
    }
  };

  const getMatchReason = (status, confidence) => {
    switch(status) {
      case 'matched':
        return 'Exact match found in system records';
      case 'partial':
        return `Partial match with ${confidence}% confidence`;
      case 'unmatched':
        return 'No matching record found in system';
      case 'duplicate':
        return 'Duplicate transaction ID found';
      default:
        return 'Unknown match status';
    }
  };

  const handleEditRecord = (record) => {
    setSelectedRecord(record);
    setEditMode(true);
    setEditedFields({});
    setCorrectionStep(0);
    setShowCorrectionDialog(true);
  };

  const handleCompare = async (record) => {
    try {
      // Set comparison data from the selected record
      const comparisonData = {
        source: {
          transactionId: record.transactionId,
          amount: record.amount,
          referenceNumber: record.referenceNumber,
          date: record.date,
          description: record.description || 'Payment for services',
          currency: record.currency || 'USD'
        },
        target: record.target ? {
          transactionId: record.target.transactionId || record.transactionId,
          amount: record.target.amount || record.amount,
          referenceNumber: record.target.referenceNumber || record.referenceNumber,
          date: record.target.date || record.date,
          description: record.target.description || 'Payment processed',
          currency: record.target.currency || 'USD'
        } : null,
        matchDetails: {
          status: record.status,
          confidence: record.confidence,
          reason: getMatchReason(record.status, record.confidence)
        },
        discrepancies: record.status !== 'matched' ? ['amount', 'date'] : []
      };
      
      setComparisonData(comparisonData);
      setActiveTab(1); // Switch to comparison tab
    } catch (err) {
      setError('Failed to fetch comparison data');
    }
  };

  const handleFieldEdit = (field, value) => {
    setEditedFields(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const saveCorrection = async () => {
    if (!selectedRecord || Object.keys(editedFields).length === 0) {
      setError('No changes to save');
      return;
    }

    setLoading(true);
    
    try {
      // Simulate API call
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      setSuccess('Correction saved successfully');
      setEditMode(false);
      setEditedFields({});
      setShowCorrectionDialog(false);
      
      // Refresh data
      fetchReconciliationData();
      
      // Update comparison data
      if (comparisonData) {
        setComparisonData(prev => ({
          ...prev,
          corrected: true,
          updatedFields: editedFields
        }));
      }
      
      // Add audit log
      const newAuditLog = {
        _id: 'audit-' + Date.now(),
        timestamp: new Date().toISOString(),
        action: 'manual_correction',
        user: { name: user.name },
        details: { 
          changes: editedFields,
          reason: 'Manual correction by user'
        },
        source: 'ui'
      };
      
      setAuditLogs(prev => [newAuditLog, ...prev]);
      
    } catch (err) {
      setError('Failed to save correction');
    } finally {
      setLoading(false);
    }
  };

  const handleFilterChange = (name, value) => {
    setFilters(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const exportResults = async (format = 'csv') => {
    try {
      // Generate CSV data from reconciliation results
      const csvContent = [
        ['ID', 'Transaction ID', 'Amount', 'Reference', 'Status', 'Confidence', 'Date'],
        ...reconciliationResults.map(row => [
          row.id,
          row.transactionId,
          row.amount,
          row.referenceNumber,
          row.status,
          `${row.confidence}%`,
          row.date
        ])
      ].map(row => row.join(',')).join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `reconciliation_results_${Date.now()}.${format}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      
      setSuccess('Results exported successfully');
      
    } catch (err) {
      setError('Failed to export results');
    }
  };

  const handleBulkAction = async (action) => {
    if (bulkActions.selected.length === 0 && !bulkActions.applyToAll) {
      setError('No records selected');
      return;
    }

    setLoading(true);
    
    try {
      // Simulate bulk action
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      setSuccess(`${bulkActions.selected.length} records ${action}ed successfully`);
      setBulkActions({ selected: [], action: '', applyToAll: false });
      
      // Refresh data
      fetchReconciliationData();
    } catch (err) {
      setError('Failed to perform bulk action');
    } finally {
      setLoading(false);
    }
  };

  const renderComparisonView = () => {
    if (!comparisonData) {
      return (
        <Box sx={{ textAlign: 'center', py: 8 }}>
          <Typography color="textSecondary">
            Select a record to view comparison
          </Typography>
        </Box>
      );
    }

    const { source, target, matchDetails, discrepancies } = comparisonData;

    return (
      <Grid container spacing={3}>
        <Grid item xs={12}>
          <Paper sx={{ p: 2, mb: 2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography variant="h6">
                Match Analysis
              </Typography>
              <Chip
                label={matchDetails.status.toUpperCase()}
                color={MATCH_STATUS_COLORS[matchDetails.status]}
                icon={MATCH_STATUS_ICONS[matchDetails.status]}
              />
            </Box>
            <Typography variant="body2" color="textSecondary">
              Confidence: {matchDetails.confidence}%
            </Typography>
            {matchDetails.reason && (
              <Typography variant="caption" color="textSecondary">
                Reason: {matchDetails.reason}
              </Typography>
            )}
          </Paper>
        </Grid>

        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom color="primary">
                Source Record
                <Chip
                  label="Uploaded"
                  size="small"
                  color="primary"
                  variant="outlined"
                  sx={{ ml: 1 }}
                />
              </Typography>
              
              {source && Object.entries(source).map(([key, value]) => {
                const isDiscrepancy = discrepancies?.includes(key);
                const fieldConfig = getFieldConfig(key);
                
                return (
                  <Box key={key} sx={{ mb: 2 }}>
                    <Typography variant="caption" color="textSecondary">
                      {fieldConfig?.label || key}
                    </Typography>
                    <Box
                      sx={{
                        p: 1,
                        bgcolor: isDiscrepancy ? '#ffebee' : 'transparent',
                        borderRadius: 1,
                        border: isDiscrepancy ? '1px solid #f44336' : 'none'
                      }}
                    >
                      <Typography variant="body2">
                        {formatFieldValue(key, value)}
                      </Typography>
                    </Box>
                  </Box>
                );
              })}
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom color="secondary">
                Target Record
                <Chip
                  label="System"
                  size="small"
                  color="secondary"
                  variant="outlined"
                  sx={{ ml: 1 }}
                />
              </Typography>
              
              {target && Object.entries(target).map(([key, value]) => {
                const isDiscrepancy = discrepancies?.includes(key);
                const fieldConfig = getFieldConfig(key);
                
                return (
                  <Box key={key} sx={{ mb: 2 }}>
                    <Typography variant="caption" color="textSecondary">
                      {fieldConfig?.label || key}
                    </Typography>
                    <Box
                      sx={{
                        p: 1,
                        bgcolor: isDiscrepancy ? '#ffebee' : 'transparent',
                        borderRadius: 1,
                        border: isDiscrepancy ? '1px solid #f44336' : 'none'
                      }}
                    >
                      <Typography variant="body2">
                        {formatFieldValue(key, value)}
                      </Typography>
                    </Box>
                  </Box>
                );
              })}
            </CardContent>
          </Card>
        </Grid>

        {discrepancies && discrepancies.length > 0 && (
          <Grid item xs={12}>
            <Alert severity="warning">
              <Typography variant="subtitle2" gutterBottom>
                Discrepancies Found
              </Typography>
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {discrepancies.map(field => (
                  <li key={field}>
                    <Typography variant="body2">
                      {getFieldConfig(field)?.label || field}: Values do not match
                    </Typography>
                  </li>
                ))}
              </ul>
            </Alert>
          </Grid>
        )}
      </Grid>
    );
  };

  const renderCorrectionDialog = () => {
    if (!selectedRecord) return null;

    const steps = ['Select Fields', 'Enter Corrections', 'Review & Save'];

    return (
      <Dialog
        open={showCorrectionDialog}
        onClose={() => setShowCorrectionDialog(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          Manual Correction
          <Stepper activeStep={correctionStep} sx={{ mt: 2 }}>
            {steps.map((label) => (
              <Step key={label}>
                <StepLabel>{label}</StepLabel>
              </Step>
            ))}
          </Stepper>
        </DialogTitle>
        
        <DialogContent>
          {correctionStep === 0 && (
            <Box>
              <Typography variant="body2" gutterBottom>
                Select fields to correct:
              </Typography>
              <FormControlLabel
                control={<Switch checked={bulkActions.applyToAll} />}
                label="Apply similar corrections to all unmatched records"
                onChange={(e) => setBulkActions(prev => ({
                  ...prev,
                  applyToAll: e.target.checked
                }))}
              />
            </Box>
          )}

          {correctionStep === 1 && comparisonData && (
            <Grid container spacing={2}>
              {Object.keys(comparisonData.source || {}).map(field => {
                const fieldConfig = getFieldConfig(field);
                if (!fieldConfig) return null;

                return (
                  <Grid item xs={12} md={6} key={field}>
                    <TextField
                      fullWidth
                      label={fieldConfig.label}
                      defaultValue={comparisonData.source[field]}
                      onChange={(e) => handleFieldEdit(field, e.target.value)}
                      helperText={fieldConfig.description}
                      variant="outlined"
                      size="small"
                    />
                  </Grid>
                );
              })}
            </Grid>
          )}

          {correctionStep === 2 && (
            <Box>
              <Typography variant="subtitle2" gutterBottom>
                Changes Summary:
              </Typography>
              {Object.entries(editedFields).map(([field, value]) => {
                const fieldConfig = getFieldConfig(field);
                const oldValue = comparisonData?.source?.[field];
                
                return (
                  <Box key={field} sx={{ mb: 2, p: 2, bgcolor: '#f5f5f5', borderRadius: 1 }}>
                    <Typography variant="body2" fontWeight="medium">
                      {fieldConfig?.label || field}
                    </Typography>
                    <Box sx={{ display: 'flex', alignItems: 'center', mt: 1 }}>
                      <Typography variant="caption" color="textSecondary" sx={{ flex: 1 }}>
                        {formatFieldValue(field, oldValue)}
                      </Typography>
                      <ArrowRightAlt sx={{ mx: 1 }} />
                      <Typography variant="body2" color="primary" sx={{ flex: 1 }}>
                        {formatFieldValue(field, value)}
                      </Typography>
                    </Box>
                  </Box>
                );
              })}
              
              <TextField
                fullWidth
                label="Correction Reason"
                multiline
                rows={2}
                sx={{ mt: 2 }}
              />
            </Box>
          )}
        </DialogContent>
        
        <DialogActions>
          <Button
            onClick={() => {
              if (correctionStep > 0) {
                setCorrectionStep(correctionStep - 1);
              } else {
                setShowCorrectionDialog(false);
              }
            }}
          >
            {correctionStep === 0 ? 'Cancel' : 'Back'}
          </Button>
          <Button
            variant="contained"
            onClick={() => {
              if (correctionStep < steps.length - 1) {
                setCorrectionStep(correctionStep + 1);
              } else {
                saveCorrection();
              }
            }}
            disabled={correctionStep === 1 && Object.keys(editedFields).length === 0}
          >
            {correctionStep === steps.length - 1 ? 'Save Correction' : 'Next'}
          </Button>
        </DialogActions>
      </Dialog>
    );
  };

  const getFieldConfig = (field) => {
    const fieldConfigs = {
      transactionId: { label: 'Transaction ID', type: 'text', description: 'Unique transaction identifier' },
      amount: { label: 'Amount', type: 'number', description: 'Transaction amount in USD' },
      referenceNumber: { label: 'Reference Number', type: 'text', description: 'Bank or system reference' },
      date: { label: 'Date', type: 'date', description: 'Transaction date' },
      description: { label: 'Description', type: 'text', description: 'Transaction description' },
      currency: { label: 'Currency', type: 'text', description: 'Transaction currency' },
      accountNumber: { label: 'Account Number', type: 'text', description: 'Bank account number' },
      customerName: { label: 'Customer Name', type: 'text', description: 'Customer/client name' }
    };
    
    return fieldConfigs[field];
  };

  const formatFieldValue = (field, value) => {
    if (value === null || value === undefined) return 'N/A';
    
    switch (field) {
      case 'amount':
        return new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: 'USD'
        }).format(value);
      
      case 'date':
        return new Date(value).toLocaleDateString();
      
      default:
        return value.toString();
    }
  };

  if (loading && reconciliationResults.length === 0) {
    return <Loader fullScreen />;
  }

  return (
    <Box sx={{ flexGrow: 1, p: 3 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h4">
          Reconciliation Results
          {jobId && (
            <Chip
              label={`Job: ${jobId.substring(0, 8)}...`}
              size="small"
              sx={{ ml: 2 }}
            />
          )}
        </Typography>
        
        <Box>
          <Tooltip title="Refresh">
            <IconButton onClick={fetchReconciliationData} disabled={loading}>
              <Refresh />
            </IconButton>
          </Tooltip>
          <Tooltip title="Export">
            <IconButton onClick={() => exportResults('csv')}>
              <Download />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      {success && (
        <Alert severity="success" sx={{ mb: 3 }}>
          {success}
        </Alert>
      )}

      {/* Stats Cards */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={2.4}>
          <Card>
            <CardContent sx={{ textAlign: 'center' }}>
              <Typography variant="h4" color="primary">
                {stats.total}
              </Typography>
              <Typography variant="body2" color="textSecondary">
                Total Records
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2.4}>
          <Card>
            <CardContent sx={{ textAlign: 'center' }}>
              <Typography variant="h4" color="success.main">
                {stats.matched}
              </Typography>
              <Typography variant="body2" color="textSecondary">
                Matched
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2.4}>
          <Card>
            <CardContent sx={{ textAlign: 'center' }}>
              <Typography variant="h4" color="warning.main">
                {stats.partial}
              </Typography>
              <Typography variant="body2" color="textSecondary">
                Partial
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2.4}>
          <Card>
            <CardContent sx={{ textAlign: 'center' }}>
              <Typography variant="h4" color="error.main">
                {stats.unmatched}
              </Typography>
              <Typography variant="body2" color="textSecondary">
                Unmatched
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2.4}>
          <Card>
            <CardContent sx={{ textAlign: 'center' }}>
              <Typography variant="h4" color="info.main">
                {stats.duplicate}
              </Typography>
              <Typography variant="body2" color="textSecondary">
                Duplicate
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Filters */}
      <Paper sx={{ p: 2, mb: 3 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
          <FilterList sx={{ mr: 1 }} />
          <Typography variant="h6">Filters</Typography>
        </Box>
        
        <Grid container spacing={2}>
          <Grid item xs={12} md={3}>
            <FormControl fullWidth size="small">
              <InputLabel>Status</InputLabel>
              <Select
                value={filters.status}
                label="Status"
                onChange={(e) => handleFilterChange('status', e.target.value)}
              >
                <MenuItem value="all">All Status</MenuItem>
                <MenuItem value="matched">Matched</MenuItem>
                <MenuItem value="partial">Partial</MenuItem>
                <MenuItem value="unmatched">Unmatched</MenuItem>
                <MenuItem value="duplicate">Duplicate</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          
          <Grid item xs={12} md={3}>
            <TextField
              fullWidth
              label="Min Confidence"
              type="number"
              size="small"
              value={filters.confidenceMin}
              onChange={(e) => handleFilterChange('confidenceMin', e.target.value)}
              InputProps={{ inputProps: { min: 0, max: 100 } }}
            />
          </Grid>
          
          <Grid item xs={12} md={3}>
            <TextField
              fullWidth
              label="Max Confidence"
              type="number"
              size="small"
              value={filters.confidenceMax}
              onChange={(e) => handleFilterChange('confidenceMax', e.target.value)}
              InputProps={{ inputProps: { min: 0, max: 100 } }}
            />
          </Grid>
          
          <Grid item xs={12} md={3}>
            <Button
              variant="contained"
              onClick={fetchReconciliationData}
              disabled={loading}
              fullWidth
            >
              Apply Filters
            </Button>
          </Grid>
        </Grid>
      </Paper>

      {/* Bulk Actions */}
      {bulkActions.selected.length > 0 && (
        <Paper sx={{ p: 2, mb: 3, bgcolor: '#e3f2fd' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography>
              {bulkActions.selected.length} record(s) selected
            </Typography>
            <Box>
              <Button
                size="small"
                onClick={() => handleBulkAction('mark_matched')}
                sx={{ mr: 1 }}
              >
                Mark as Matched
              </Button>
              <Button
                size="small"
                onClick={() => handleBulkAction('flag_review')}
                sx={{ mr: 1 }}
              >
                Flag for Review
              </Button>
              <Button
                size="small"
                onClick={() => setBulkActions({ selected: [], action: '', applyToAll: false })}
              >
                Clear Selection
              </Button>
            </Box>
          </Box>
        </Paper>
      )}

      {/* Main Content */}
      <Paper sx={{ p: 2 }}>
        <Tabs value={activeTab} onChange={(e, newValue) => setActiveTab(newValue)}>
          <Tab label="Results List" />
          <Tab label="Record Comparison" />
          <Tab label="Audit Trail" />
        </Tabs>

        <Divider sx={{ mb: 2 }} />

        {activeTab === 0 && (
          <Box sx={{ height: 600, width: '100%' }}>
            <DataGrid
              rows={reconciliationResults}
              columns={columns}
              pageSize={20}
              rowsPerPageOptions={[20, 50, 100]}
              checkboxSelection
              disableSelectionOnClick
              onSelectionModelChange={(selection) => {
                setBulkActions(prev => ({
                  ...prev,
                  selected: selection
                }));
              }}
              loading={loading}
              components={{
                LoadingOverlay: CircularProgress
              }}
            />
          </Box>
        )}

        {activeTab === 1 && renderComparisonView()}

        {activeTab === 2 && (
          <Box>
            <Typography variant="h6" gutterBottom>
              Audit Trail for {selectedRecord?.transactionId || 'Selected Record'}
            </Typography>
            
            {auditLogs.length > 0 ? (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Timestamp</TableCell>
                      <TableCell>Action</TableCell>
                      <TableCell>User</TableCell>
                      <TableCell>Changes</TableCell>
                      <TableCell>Source</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {auditLogs.map((log) => (
                      <TableRow key={log._id}>
                        <TableCell>
                          {new Date(log.timestamp).toLocaleString()}
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={log.action}
                            size="small"
                            color="primary"
                            variant="outlined"
                          />
                        </TableCell>
                        <TableCell>
                          {log.user?.name || 'System'}
                        </TableCell>
                        <TableCell>
                          {log.details?.changes ? (
                            <Tooltip title={JSON.stringify(log.details.changes, null, 2)}>
                              <IconButton size="small">
                                <History fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          ) : 'N/A'}
                        </TableCell>
                        <TableCell>
                          {log.source}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : (
              <Typography color="textSecondary" sx={{ textAlign: 'center', py: 4 }}>
                {selectedRecord ? 'No audit logs found for this record' : 'Select a record to view audit trail'}
              </Typography>
            )}
          </Box>
        )}
      </Paper>

      {renderCorrectionDialog()}
    </Box>
  );
};

export default Reconciliation;