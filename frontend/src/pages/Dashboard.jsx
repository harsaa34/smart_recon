import React, { useState, useEffect, useCallback } from 'react';
import {
  Grid,
  Paper,
  Typography,
  Box,
  CircularProgress,
  Card,
  CardContent,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  TextField,
  Button,
  IconButton,
  Chip,
  Divider,
  Alert
} from '@mui/material';
import {
  TrendingUp,
  FilterList,
  Refresh,
  Download,
  CalendarToday
} from '@mui/icons-material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import axios from 'axios';
import ReconciliationChart from '../components/charts/ReconciliationChart';
import SummaryCard from '../components/common/SummaryCard';
import { reconciliationAPI } from '../api/reconciliation.api';

const Dashboard = () => {
  const [stats, setStats] = useState({
    totalRecords: 0,
    matchedRecords: 0,
    unmatchedRecords: 0,
    duplicateRecords: 0,
    accuracyPercentage: 0,
    recentUploads: 0
  });

  const [chartData, setChartData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    dateRange: 'last7days',
    status: 'all',
    uploadedBy: 'all'
  });

  // Fix: Initialize as empty array
  const [users, setUsers] = useState([]);

  const [dateRange, setDateRange] = useState({
    startDate: null,
    endDate: null
  });

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      // Fetch real data from API
      const summaryRes = await reconciliationAPI.getSummary();
      const statsRes = await reconciliationAPI.getStats();

      // Transform API response into dashboard stats
      const summary = summaryRes || {};
      const stats_data = statsRes || {};

      setStats({
        totalRecords: summary.totalRecords || 0,
        matchedRecords: summary.matchedRecords || 0,
        unmatchedRecords: summary.unmatchedRecords || 0,
        duplicateRecords: summary.duplicateRecords || 0,
        accuracyPercentage: summary.accuracy || 0,
        recentUploads: summary.recentUploads || 0
      });

      // Generate chart data from stats
      const chartDataArray = Array.isArray(stats_data) ? stats_data :
        stats_data.data ? stats_data.data :
          stats_data.daily || [];

      if (chartDataArray.length > 0) {
        setChartData(chartDataArray.slice(-7)); // Last 7 days
      } else {
        setChartData([]); // No data available
      }

      // Fetch users - for now use empty array as no dedicated users API
      setUsers([]);

    } catch (err) {
      console.error('Error fetching dashboard data:', err);
      setError('Failed to load dashboard data');

      // Set default empty state
      setStats({
        totalRecords: 0,
        matchedRecords: 0,
        unmatchedRecords: 0,
        duplicateRecords: 0,
        accuracyPercentage: 0,
        recentUploads: 0
      });
      setChartData([]);
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const handleFilterChange = (field, value) => {
    setFilters(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const handleDateRangeChange = (field, date) => {
    setDateRange(prev => ({
      ...prev,
      [field]: date
    }));
  };

  const applyFilters = () => {
    fetchDashboardData();
  };

  const resetFilters = () => {
    setFilters({
      dateRange: 'last7days',
      status: 'all',
      uploadedBy: 'all'
    });
    setDateRange({
      startDate: null,
      endDate: null
    });
  };

  const exportDashboardData = async () => {
    try {
      // In production, use real API
      // const response = await axios.get('/api/dashboard/export', {...});

      // For demo: Create CSV content
      const csvContent = [
        ['Date', 'Matched', 'Unmatched', 'Partial', 'Duplicate', 'Total', 'Accuracy'],
        ...chartData.map(row => [
          row.date,
          row.matched,
          row.unmatched,
          row.partial,
          row.duplicate,
          row.total,
          `${row.accuracy}%`
        ])
      ].map(row => row.join(',')).join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `reconciliation_dashboard_${Date.now()}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();

      setError(''); // Clear any previous errors
    } catch (err) {
      setError('Failed to export data');
    }
  };

  if (loading && !stats.totalRecords) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns}>
      <Box sx={{ flexGrow: 1, p: 3 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
          <Typography variant="h4" component="h1">
            Reconciliation Dashboard
          </Typography>

          <Box>
            <Button
              variant="outlined"
              startIcon={<Download />}
              onClick={exportDashboardData}
              sx={{ mr: 2 }}
            >
              Export
            </Button>
            <IconButton onClick={fetchDashboardData}>
              <Refresh />
            </IconButton>
          </Box>
        </Box>

        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}

        {/* Filters Section */}
        <Paper sx={{ p: 3, mb: 4 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
            <FilterList sx={{ mr: 1, color: 'primary.main' }} />
            <Typography variant="h6">Filters</Typography>
          </Box>

          <Grid container spacing={2} alignItems="center">
            <Grid size={{ xs: 12, md: 3 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Date Range</InputLabel>
                <Select
                  value={filters.dateRange}
                  label="Date Range"
                  onChange={(e) => handleFilterChange('dateRange', e.target.value)}
                >
                  <MenuItem value="today">Today</MenuItem>
                  <MenuItem value="yesterday">Yesterday</MenuItem>
                  <MenuItem value="last7days">Last 7 Days</MenuItem>
                  <MenuItem value="last30days">Last 30 Days</MenuItem>
                  <MenuItem value="thisMonth">This Month</MenuItem>
                  <MenuItem value="custom">Custom Range</MenuItem>
                </Select>
              </FormControl>
            </Grid>

            {filters.dateRange === 'custom' && (
              <>
                <Grid size={{ xs: 12, md: 2 }}>
                  <DatePicker
                    label="Start Date"
                    value={dateRange.startDate}
                    onChange={(date) => handleDateRangeChange('startDate', date)}
                    renderInput={(params) => <TextField {...params} fullWidth size="small" />}
                  />
                </Grid>
                <Grid size={{ xs: 12, md: 2 }}>
                  <DatePicker
                    label="End Date"
                    value={dateRange.endDate}
                    onChange={(date) => handleDateRangeChange('endDate', date)}
                    renderInput={(params) => <TextField {...params} fullWidth size="small" />}
                  />
                </Grid>
              </>
            )}

            <Grid size={{ xs: 12, md: 2 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Status</InputLabel>
                <Select
                  value={filters.status}
                  label="Status"
                  onChange={(e) => handleFilterChange('status', e.target.value)}
                >
                  <MenuItem value="all">All Status</MenuItem>
                  <MenuItem value="matched">Matched</MenuItem>
                  <MenuItem value="unmatched">Unmatched</MenuItem>
                  <MenuItem value="partial">Partially Matched</MenuItem>
                  <MenuItem value="duplicate">Duplicate</MenuItem>
                </Select>
              </FormControl>
            </Grid>

            <Grid item xs={12} md={2}>
              <FormControl fullWidth size="small">
                <InputLabel>Uploaded By</InputLabel>
                <Select
                  value={filters.uploadedBy}
                  label="Uploaded By"
                  onChange={(e) => handleFilterChange('uploadedBy', e.target.value)}
                >
                  <MenuItem value="all">All Users</MenuItem>
                  {/* FIX: Check if users is array before mapping */}
                  {Array.isArray(users) && users.map(user => (
                    <MenuItem key={user.id} value={user.id}>
                      {user.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>

            <Grid size={{ xs: 12, md: 2 }}>
              <Button
                variant="contained"
                onClick={applyFilters}
                fullWidth
              >
                Apply Filters
              </Button>
            </Grid>
          </Grid>
        </Paper>

        {/* Summary Cards */}
        <Grid container spacing={3} sx={{ mb: 4 }}>
          <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
            <SummaryCard
              title="Total Records"
              value={stats.totalRecords.toLocaleString()}
              icon="📊"
              color="#1976d2"
              trend={stats.recentUploads > 0 ? `+${stats.recentUploads} recent` : null}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
            <SummaryCard
              title="Matched"
              value={stats.matchedRecords.toLocaleString()}
              icon="✅"
              color="#2e7d32"
              subtitle={`${((stats.matchedRecords / stats.totalRecords) * 100 || 0).toFixed(1)}%`}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
            <SummaryCard
              title="Unmatched"
              value={stats.unmatchedRecords.toLocaleString()}
              icon="⚠️"
              color="#ed6c02"
              subtitle={`${((stats.unmatchedRecords / stats.totalRecords) * 100 || 0).toFixed(1)}%`}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
            <SummaryCard
              title="Duplicate"
              value={stats.duplicateRecords.toLocaleString()}
              icon="🔄"
              color="#9c27b0"
              subtitle={`${((stats.duplicateRecords / stats.totalRecords) * 100 || 0).toFixed(1)}%`}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
            <SummaryCard
              title="Accuracy"
              value={`${stats.accuracyPercentage.toFixed(1)}%`}
              icon="🎯"
              color="#0288d1"
              trend={stats.accuracyPercentage > 80 ? "High" : "Needs attention"}
            />
          </Grid>
        </Grid>

        {/* Chart Section */}
        <Grid container spacing={3}>
          <Grid item xs={12} md={8}>
            <Paper sx={{ p: 3, height: 400 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
                <Typography variant="h6">
                  Reconciliation Overview
                </Typography>
                <Chip
                  label="Real-time"
                  color="success"
                  size="small"
                  icon={<TrendingUp />}
                />
              </Box>
              <ReconciliationChart data={chartData} />
            </Paper>
          </Grid>

          <Grid item xs={12} md={4}>
            <Paper sx={{ p: 3, height: 400 }}>
              <Typography variant="h6" gutterBottom>
                Recent Activity
              </Typography>
              <Divider sx={{ mb: 2 }} />

              <Box sx={{ overflow: 'auto', maxHeight: 320 }}>
                {/* Recent activity list would go here */}
                <Typography variant="body2" color="textSecondary" align="center" sx={{ py: 4 }}>
                  Recent reconciliation activities will appear here
                </Typography>
              </Box>
            </Paper>
          </Grid>
        </Grid>

        {/* Status Breakdown */}
        <Paper sx={{ p: 3, mt: 3 }}>
          <Typography variant="h6" gutterBottom>
            Status Breakdown
          </Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={6} md={3}>
              <Card variant="outlined">
                <CardContent sx={{ textAlign: 'center' }}>
                  <Typography variant="h4" color="success.main">
                    {((stats.matchedRecords / stats.totalRecords) * 100 || 0).toFixed(1)}%
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Perfect Matches
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <Card variant="outlined">
                <CardContent sx={{ textAlign: 'center' }}>
                  <Typography variant="h4" color="warning.main">
                    {(((stats.unmatchedRecords + stats.duplicateRecords) / stats.totalRecords) * 100 || 0).toFixed(1)}%
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Requires Attention
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <Card variant="outlined">
                <CardContent sx={{ textAlign: 'center' }}>
                  <Typography variant="h4" color="info.main">
                    {stats.recentUploads}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Recent Uploads
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <Card variant="outlined">
                <CardContent sx={{ textAlign: 'center' }}>
                  <Typography variant="h4" color="primary.main">
                    {new Date().toLocaleDateString()}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Last Updated
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
          </Grid>
        </Paper>
      </Box>
    </LocalizationProvider>
  );
};

export default Dashboard;