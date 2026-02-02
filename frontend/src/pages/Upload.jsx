import React, { useState, useCallback, useRef } from 'react';
import {
  Box,
  Paper,
  Typography,
  Stepper,
  Step,
  StepLabel,
  Button,
  Alert,
  CircularProgress,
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
  IconButton,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  TextField,
  LinearProgress
} from '@mui/material';
import {
  Upload as UploadIcon,
  Preview,
  CheckCircle,
  Error as ErrorIcon,
  HourglassEmpty,
  Replay,
  Info,
  Close,
  Download
} from '@mui/icons-material';
import { useDropzone } from 'react-dropzone';
import * as XLSX from 'xlsx';
import Papa from 'papaparse';
import axios from 'axios';
import { uploadAPI } from '../api/upload.api';
import { useAuth } from '../context/AuthContext';

const MANDATORY_FIELDS = [
  'transactionId',
  'amount',
  'referenceNumber',
  'date'
];

const FIELD_DESCRIPTIONS = {
  transactionId: {
    label: 'Transaction ID',
    description: 'Unique identifier for the transaction',
    example: 'TXN-12345'
  },
  amount: {
    label: 'Amount',
    description: 'Transaction amount (numeric)',
    example: '1500.50'
  },
  referenceNumber: {
    label: 'Reference Number',
    description: 'Bank or system reference number',
    example: 'REF-67890'
  },
  date: {
    label: 'Date',
    description: 'Transaction date (YYYY-MM-DD)',
    example: '2024-01-15'
  },
  description: {
    label: 'Description',
    description: 'Transaction description',
    example: 'Payment for services'
  },
  currency: {
    label: 'Currency',
    description: 'Transaction currency',
    example: 'USD'
  },
  accountNumber: {
    label: 'Account Number',
    description: 'Bank account number',
    example: '1234567890'
  },
  customerName: {
    label: 'Customer Name',
    description: 'Customer/Client name',
    example: 'John Doe'
  }
};

const steps = ['Upload File', 'Map Columns', 'Preview & Submit'];

const Upload = () => {
  // Get real user from authentication context
  const { user } = useAuth();

  const [activeStep, setActiveStep] = useState(0);
  const [file, setFile] = useState(null);
  const [rawData, setRawData] = useState([]);
  const [headers, setHeaders] = useState([]);
  const [mapping, setMapping] = useState({});
  const [previewData, setPreviewData] = useState([]);
  const [uploadJob, setUploadJob] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [progress, setProgress] = useState(0);
  const fileInputRef = useRef(null);

  const onDrop = useCallback((acceptedFiles) => {
    if (acceptedFiles.length > 0) {
      handleFileSelect(acceptedFiles[0]);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'text/csv': ['.csv'],
      'application/vnd.ms-excel': ['.xls'],
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx']
    },
    maxFiles: 1,
    disabled: loading
  });

  const handleFileSelect = async (selectedFile) => {
    setLoading(true);
    setError('');
    setFile(selectedFile);

    try {
      const data = await parseFile(selectedFile);
      if (data.length === 0) {
        throw new Error('File appears to be empty or invalid');
      }

      setRawData(data);
      setHeaders(Object.keys(data[0]));
      setActiveStep(1);

      // Auto-map headers based on field names
      const autoMapping = {};
      Object.keys(data[0]).forEach(header => {
        const headerLower = header.toLowerCase();
        Object.keys(FIELD_DESCRIPTIONS).forEach(field => {
          if (headerLower.includes(field.toLowerCase()) ||
            headerLower.includes(FIELD_DESCRIPTIONS[field].label.toLowerCase())) {
            autoMapping[header] = field;
          }
        });
      });
      setMapping(autoMapping);

    } catch (err) {
      setError(`Failed to parse file: ${err.message}`);
      setFile(null);
    } finally {
      setLoading(false);
    }
  };

  const parseFile = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = (e) => {
        try {
          const data = e.target.result;

          if (file.name.endsWith('.csv')) {
            Papa.parse(data, {
              header: true,
              skipEmptyLines: true,
              complete: (results) => {
                if (results.errors.length > 0) {
                  reject(new Error(results.errors[0].message));
                } else {
                  resolve(results.data);
                }
              },
              error: (error) => reject(error)
            });
          } else {
            // Excel file
            const workbook = XLSX.read(data, { type: 'binary' });
            const sheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[sheetName];
            const jsonData = XLSX.utils.sheet_to_json(worksheet);
            resolve(jsonData);
          }
        } catch (err) {
          reject(err);
        }
      };

      reader.onerror = () => reject(new Error('Failed to read file'));

      if (file.name.endsWith('.csv')) {
        reader.readAsText(file);
      } else {
        reader.readAsBinaryString(file);
      }
    });
  };

  const handleMappingChange = (header, field) => {
    setMapping(prev => ({
      ...prev,
      [header]: field
    }));
  };

  const generatePreview = () => {
    const mappedData = rawData.slice(0, 20).map(row => {
      const mappedRow = {};
      Object.keys(mapping).forEach(header => {
        if (mapping[header]) {
          mappedRow[mapping[header]] = row[header];
        }
      });
      return mappedRow;
    });

    setPreviewData(mappedData);
    setActiveStep(2);
  };

  const validateMapping = (notify = false) => {
    const missingFields = MANDATORY_FIELDS.filter(field =>
      !Object.values(mapping).includes(field)
    );

    if (missingFields.length > 0) {
      if (notify) {
        setError(`Missing mandatory fields: ${missingFields.map(f => FIELD_DESCRIPTIONS[f].label).join(', ')}`);
      }
      return false;
    }

    return true;
  };

  const testDirectUpload = async () => {
    console.log('=== TEST DIRECT UPLOAD STARTED ===');
    setLoading(true);
    setError('');

    try {
      // Create a minimal test file
      const testData = 'Transaction ID,Amount,Reference Number,Date\nTXN-001,1000,REF-001,2024-01-01';
      const blob = new Blob([testData], { type: 'text/csv' });
      const testFile = new File([blob], 'test.csv', { type: 'text/csv' });

      console.log('Test file created:', testFile.name, testFile.size, 'bytes');

      const formData = new FormData();
      formData.append('file', testFile);
      formData.append('mapping', JSON.stringify({
        'Transaction ID': 'transactionId',
        'Amount': 'amount',
        'Reference Number': 'referenceNumber',
        'Date': 'date'
      }));
      formData.append('records', JSON.stringify([{
        'Transaction ID': 'TXN-001',
        'Amount': '1000',
        'Reference Number': 'REF-001',
        'Date': '2024-01-01'
      }]));

      console.log('Making test API call to /api/upload...');
      const response = await uploadAPI.uploadFile(formData);
      console.log('TEST SUCCESS! Response:', response);
      setSuccess('✅ TEST UPLOAD WORKED! Backend is responding.');

    } catch (err) {
      console.error('TEST FAILED:', err);
      console.error('Status:', err.response?.status);
      console.error('Data:', err.response?.data);
      setError(`❌ Test failed: ${err.response?.data?.message || err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!validateMapping(true)) return;

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      console.log('=== Upload Submit Started ===');
      console.log('File:', file);
      console.log('Mapping:', mapping);
      console.log('Raw data rows:', rawData.length);
      console.log('User:', user);

      // Prepare form data with mapped records
      const formData = new FormData();
      formData.append('file', file);
      formData.append('mapping', JSON.stringify(mapping));
      formData.append('records', JSON.stringify(rawData));

      console.log('FormData prepared with file:', file.name, 'size:', file.size);

      // Upload file with progress tracking
      console.log('Starting upload API call...');
      const response = await uploadAPI.uploadFile(formData, (progressEvent) => {
        console.log('Progress:', progressEvent.loaded, '/', progressEvent.total);
        const percentCompleted = Math.round(
          (progressEvent.loaded * 100) / progressEvent.total
        );
        setProgress(percentCompleted);
      });

      console.log('Upload response:', response);

      // Handle response
      const responseData = response.data || response;

      // If the response has a 'job' property (standard API format), use that
      const jobInfo = responseData.job || responseData;

      setUploadJob({
        _id: jobInfo._id || jobInfo.jobId || jobInfo.id,
        status: jobInfo.status || 'processing',
        originalName: file.name,
        recordCount: rawData.length,
        createdAt: new Date(),
        result: jobInfo.result
      });

      setSuccess('File uploaded successfully! Processing in progress...');
      setProgress(100);
      setLoading(false);
      console.log('=== Upload Submit Completed ===');

    } catch (err) {
      console.error('=== Upload Error ===');
      console.error('Error:', err);
      console.error('Error message:', err.message);
      console.error('Response status:', err.response?.status);
      console.error('Response data:', err.response?.data);
      console.error('Response headers:', err.response?.headers);

      setError(
        err.response?.data?.message ||
        err.message ||
        'Upload failed. Please try again.'
      );
      setProgress(0);
      setLoading(false);
    }
  };

  // Poll for job status updates
  React.useEffect(() => {
    let intervalId;

    // Check if we need to poll (job exists and is not final)
    if (uploadJob && (uploadJob.status === 'processing' || uploadJob.status === 'pending')) {
      intervalId = setInterval(async () => {
        try {
          const jobId = uploadJob._id || uploadJob.id;
          // Only log occasionally to avoid console spam, or use a debug flag

          const response = await uploadAPI.getJobStatus(jobId);
          const updatedJob = response.data || response;

          if (updatedJob.status !== uploadJob.status) {
            console.log('Job status updated:', updatedJob.status);
            setUploadJob(prev => ({
              ...prev,
              ...updatedJob
            }));

            if (updatedJob.status === 'completed') {
              setSuccess('Processing completed successfully!');
            } else if (updatedJob.status === 'failed') {
              setError(`Processing failed: ${updatedJob.error || 'Unknown error'}`);
            }
          }
        } catch (err) {
          console.error('Error polling job status:', err);
        }
      }, 2000); // Poll every 2 seconds
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [uploadJob]);

  const downloadTemplate = () => {
    const templateData = [
      {
        'Transaction ID': 'TXN-12345',
        'Amount': '1500.50',
        'Reference Number': 'REF-67890',
        'Date': '2024-01-15',
        'Description': 'Payment for services',
        'Currency': 'USD',
        'Account Number': '1234567890',
        'Customer Name': 'John Doe'
      }
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template');
    XLSX.writeFile(wb, 'reconciliation_template.xlsx');
  };

  const renderStepContent = () => {
    switch (activeStep) {
      case 0:
        return (
          <Paper
            {...getRootProps()}
            sx={{
              p: 8,
              textAlign: 'center',
              border: '2px dashed',
              borderColor: isDragActive ? 'primary.main' : 'grey.300',
              backgroundColor: isDragActive ? 'action.hover' : 'background.paper',
              cursor: loading ? 'default' : 'pointer',
              transition: 'all 0.2s',
              '&:hover': {
                borderColor: loading ? 'grey.300' : 'primary.main',
                backgroundColor: loading ? 'background.paper' : 'action.hover'
              }
            }}
          >
            <input {...getInputProps()} />
            <UploadIcon sx={{ fontSize: 60, color: 'primary.main', mb: 2 }} />
            <Typography variant="h6" gutterBottom>
              {isDragActive ? 'Drop the file here' : 'Drag & drop your file here'}
            </Typography>
            <Typography variant="body2" color="textSecondary" gutterBottom>
              or click to browse
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Supports CSV, XLS, XLSX (Max 50MB)
            </Typography>

            <Button
              variant="outlined"
              startIcon={<Download />}
              onClick={(e) => {
                e.stopPropagation();
                downloadTemplate();
              }}
              sx={{ mt: 3 }}
            >
              Download Template
            </Button>
          </Paper>
        );

      case 1:
        return (
          <Paper sx={{ p: 3 }}>
            <Typography variant="h6" gutterBottom>
              Map Columns to Fields
            </Typography>
            <Typography variant="body2" color="textSecondary" paragraph>
              Match your file columns to the required fields. Mandatory fields are marked with *
            </Typography>

            <Grid container spacing={3}>
              <Grid item xs={12} md={8}>
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>File Column</TableCell>
                        <TableCell>Sample Value</TableCell>
                        <TableCell>Map To Field *</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {headers.map((header) => (
                        <TableRow key={header}>
                          <TableCell>
                            <Typography fontWeight="medium">
                              {header}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2" color="textSecondary">
                              {(rawData[0]?.[header] != null ? String(rawData[0][header]) : '').substring(0, 30) || 'N/A'}
                              {(rawData[0]?.[header] != null ? String(rawData[0][header]) : '').length > 30 ? '...' : ''}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <FormControl fullWidth size="small">
                              <Select
                                value={mapping[header] || ''}
                                onChange={(e) => handleMappingChange(header, e.target.value)}
                              >
                                <MenuItem value="">
                                  <em>Select field...</em>
                                </MenuItem>
                                {Object.entries(FIELD_DESCRIPTIONS).map(([key, field]) => (
                                  <MenuItem key={key} value={key}>
                                    {field.label}
                                    {MANDATORY_FIELDS.includes(key) && ' *'}
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Grid>

              <Grid item xs={12} md={4}>
                <Card>
                  <CardContent>
                    <Typography variant="h6" gutterBottom>
                      Field Descriptions
                    </Typography>
                    {Object.entries(FIELD_DESCRIPTIONS).map(([key, field]) => (
                      <Box key={key} sx={{ mb: 2 }}>
                        <Typography variant="subtitle2">
                          {field.label}
                          {MANDATORY_FIELDS.includes(key) && (
                            <Chip label="Required" size="small" color="primary" sx={{ ml: 1 }} />
                          )}
                        </Typography>
                        <Typography variant="body2" color="textSecondary">
                          {field.description}
                        </Typography>
                        <Typography variant="caption" color="textSecondary">
                          Example: {field.example}
                        </Typography>
                      </Box>
                    ))}
                  </CardContent>
                </Card>
              </Grid>
            </Grid>

            <Box sx={{ mt: 3, display: 'flex', justifyContent: 'space-between' }}>
              <Button onClick={() => setActiveStep(0)}>
                Back
              </Button>
              <Button
                variant="contained"
                onClick={generatePreview}
                disabled={!validateMapping()}
              >
                Preview Data
              </Button>
            </Box>
          </Paper>
        );

      case 2:
        return (
          <Paper sx={{ p: 3 }}>
            <Typography variant="h6" gutterBottom>
              Preview & Submit
            </Typography>
            <Typography variant="body2" color="textSecondary" paragraph>
              Previewing first 20 rows. Check if data looks correct before submitting.
            </Typography>

            <TableContainer sx={{ maxHeight: 400, mb: 3 }}>
              <Table stickyHeader size="small">
                <TableHead>
                  <TableRow>
                    {Object.keys(FIELD_DESCRIPTIONS).map(field => {
                      if (previewData[0]?.[field] !== undefined) {
                        return (
                          <TableCell key={field}>
                            {FIELD_DESCRIPTIONS[field].label}
                            {MANDATORY_FIELDS.includes(field) && ' *'}
                          </TableCell>
                        );
                      }
                      return null;
                    }).filter(Boolean)}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {previewData.map((row, index) => (
                    <TableRow key={index}>
                      {Object.keys(FIELD_DESCRIPTIONS).map(field => {
                        if (row[field] !== undefined) {
                          return (
                            <TableCell key={field}>
                              <Tooltip title={row[field]?.toString() || ''}>
                                <span>
                                  {(row[field] != null ? String(row[field]) : '').substring(0, 30)}
                                  {(row[field] != null ? String(row[field]) : '').length > 30 ? '...' : ''}
                                </span>
                              </Tooltip>
                            </TableCell>
                          );
                        }
                        return null;
                      }).filter(Boolean)}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>

            <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 3 }}>
              <Button onClick={() => setActiveStep(1)}>
                Back to Mapping
              </Button>
              <Button
                variant="contained"
                color="primary"
                onClick={handleSubmit}
                disabled={loading}
                startIcon={loading ? <CircularProgress size={20} /> : <UploadIcon />}
              >
                {loading ? 'Uploading...' : 'Submit for Processing'}
              </Button>
            </Box>

            {loading && (
              <Box sx={{ mt: 2 }}>
                <LinearProgress
                  variant="determinate"
                  value={progress}
                  sx={{ mb: 1 }}
                />
                <Typography variant="caption" color="textSecondary">
                  Uploading: {progress}%
                </Typography>
              </Box>
            )}
          </Paper>
        );

      default:
        return null;
    }
  };

  const getJobStatusIcon = (status) => {
    switch (status) {
      case 'pending':
        return <HourglassEmpty color="disabled" />;
      case 'processing':
        return <CircularProgress size={20} />;
      case 'completed':
        return <CheckCircle color="success" />;
      case 'failed':
        return <ErrorIcon color="error" />;
      default:
        return <Info color="info" />;
    }
  };

  const renderJobStatus = () => {
    if (!uploadJob) return null;

    return (
      <Paper sx={{ p: 3, mt: 3 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
          <Typography variant="h6" sx={{ flexGrow: 1 }}>
            Upload Status: {uploadJob.status.toUpperCase()}
          </Typography>
          {getJobStatusIcon(uploadJob.status)}
        </Box>

        <Grid container spacing={2}>
          <Grid item xs={6} md={3}>
            <Typography variant="caption" color="textSecondary">
              File
            </Typography>
            <Typography variant="body2">
              {uploadJob.originalName}
            </Typography>
          </Grid>
          <Grid item xs={6} md={3}>
            <Typography variant="caption" color="textSecondary">
              Records
            </Typography>
            <Typography variant="body2">
              {uploadJob.recordCount}
            </Typography>
          </Grid>
          <Grid item xs={6} md={3}>
            <Typography variant="caption" color="textSecondary">
              Started
            </Typography>
            <Typography variant="body2">
              {new Date(uploadJob.createdAt).toLocaleTimeString()}
            </Typography>
          </Grid>
        </Grid>

        {uploadJob.result && (
          <Alert severity="success" sx={{ mt: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Box>
                Processing completed successfully!
                <br />
                {uploadJob.result.matched} matched, {uploadJob.result.unmatched} unmatched,
                {uploadJob.result.partial} partial matches, {uploadJob.result.duplicate} duplicates
              </Box>
              <Button
                variant="outlined"
                size="small"
                color="secondary"
                href="/"
                sx={{ ml: 2, bgcolor: 'white' }}
              >
                Go to Dashboard
              </Button>
            </Box>
          </Alert>
        )}
      </Paper>
    );
  };

  return (
    <Box sx={{ flexGrow: 1, p: 3 }}>
      <Typography variant="h4" gutterBottom>
        File Upload & Reconciliation
      </Typography>

      {error && (
        <Alert
          severity="error"
          sx={{ mb: 3 }}
          action={
            <IconButton
              size="small"
              onClick={() => setError('')}
            >
              <Close fontSize="small" />
            </IconButton>
          }
        >
          {error}
        </Alert>
      )}

      {success && (
        <Alert
          severity="success"
          sx={{ mb: 3 }}
          action={
            <IconButton
              size="small"
              onClick={() => setSuccess('')}
            >
              <Close fontSize="small" />
            </IconButton>
          }
        >
          {success}
        </Alert>
      )}

      <Box sx={{ mb: 3, p: 2, bgcolor: '#f5f5f5', border: '2px dashed #ccc', borderRadius: 1 }}>
        <Typography variant="subtitle2" color="textSecondary" gutterBottom>
          🔧 DEBUG TEST BUTTON
        </Typography>
        <Button
          variant="outlined"
          color="secondary"
          onClick={testDirectUpload}
          disabled={loading}
        >
          Test Direct Upload
        </Button>
        <Typography variant="caption" color="textSecondary" sx={{ ml: 2, display: 'inline-block' }}>
          Click this to test if API is working at all
        </Typography>
      </Box>

      <Stepper activeStep={activeStep} sx={{ mb: 4 }}>
        {steps.map((label) => (
          <Step key={label}>
            <StepLabel>{label}</StepLabel>
          </Step>
        ))}
      </Stepper>

      {renderStepContent()}
      {renderJobStatus()}
    </Box>
  );
};

export default Upload;