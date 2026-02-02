import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from 'recharts';

const ReconciliationChart = ({ data }) => {
  // If no data, show empty state
  if (!data || data.length === 0) {
    return (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', color: '#666' }}>
          No chart data available
          <div style={{ fontSize: '12px', marginTop: '8px' }}>
            Upload data to see reconciliation trends
          </div>
        </div>
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={data}
        margin={{
          top: 20,
          right: 30,
          left: 20,
          bottom: 5,
        }}
      >
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis 
          dataKey="date" 
          angle={-45}
          textAnchor="end"
          height={60}
          tick={{ fontSize: 12 }}
        />
        <YAxis />
        <Tooltip />
        <Legend />
        <Bar dataKey="matched" fill="#4caf50" name="Matched" />
        <Bar dataKey="unmatched" fill="#f44336" name="Unmatched" />
        <Bar dataKey="partial" fill="#ff9800" name="Partially Matched" />
        <Bar dataKey="duplicate" fill="#2196f3" name="Duplicate" />
      </BarChart>
    </ResponsiveContainer>
  );
};

export default ReconciliationChart;