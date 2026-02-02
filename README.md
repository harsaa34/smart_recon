# Smart Reconciliation & Audit System

A full-stack MERN application for uploading transaction data, reconciling it against system records, identifying mismatches/duplicates, and maintaining a complete audit trail.

## Table of Contents

1. [Architecture](#architecture)
2. [Features](#features)
3. [Tech Stack](#tech-stack)
4. [Installation](#installation)
5. [Configuration](#configuration)
6. [Running the Application](#running-the-application)
7. [API Documentation](#api-documentation)
8. [Database Schema](#database-schema)
9. [Reconciliation Logic](#reconciliation-logic)
10. [Audit Trail System](#audit-trail-system)
11. [WebSocket Events](#websocket-events)
12. [Role-Based Access Control](#role-based-access-control)
13. [File Format Requirements](#file-format-requirements)
14. [Sample Data](#sample-data)
15. [Assumptions & Trade-offs](#assumptions--trade-offs)
16. [Limitations](#limitations)
17. [Future Enhancements](#future-enhancements)

## Architecture

### High-Level Overview

```
┌─────────────────────────┐
│   React Frontend        │
│  (Dashboard, Upload)    │
└────────────┬────────────┘
             │ HTTP + WebSocket
             ▼
┌─────────────────────────┐
│   Express.js Backend    │
│  (API + WebSocket)      │
└────────────┬────────────┘
             │
    ┌────────┴────────┐
    ▼                 ▼
┌─────────┐     ┌──────────┐
│ MongoDB │     │ Redis    │
│ (Data)  │     │ (Queue)  │
└─────────┘     └──────────┘
```

### Backend Services Architecture

- **File Processor Service**: Handles asynchronous CSV/Excel file parsing and validation
- **Reconciliation Service**: Implements matching algorithms (exact, partial, duplicate detection)
- **Queue Service**: Manages asynchronous job processing
- **Audit Service**: Tracks all changes and operations
- **WebSocket Service**: Real-time updates for upload/reconciliation progress

### Database Architecture

Five main collections:
- **Users**: User authentication and role management
- **UploadJobs**: Metadata about uploaded files and their processing status
- **Records**: Individual transaction records (both uploaded and system)
- **ReconciliationResults**: Matching results between uploaded and system records
- **AuditLogs**: Immutable audit trail of all actions

### Indexes

Optimized indexes on frequently queried fields:
- `Records.transactionId` (unique within upload job)
- `Records.referenceNumber`
- `Records.uploadJobId`
- `ReconciliationResults.jobId`
- `ReconciliationResults.status`
- `AuditLogs.userId`, `entityType`, `entityId`

## Features

### Frontend Features

✅ **Reconciliation Dashboard**
- Summary cards: Total, Matched, Unmatched, Duplicate records, Accuracy %
- Bar/Donut charts for reconciliation status distribution
- Dynamic filters: Date range, Status, Uploaded by
- Real-time updates via WebSocket

✅ **File Upload & Column Mapping**
- Support for CSV and Excel files (up to 50,000 records)
- Live preview of first 20 rows
- Column mapping interface with mandatory fields validation
- Mapping correction without re-upload

✅ **Reconciliation View**
- Side-by-side comparison: System vs Uploaded record
- Visual status indicators: Matched, Partially Matched, Not Matched, Duplicate
- Highlighting of mismatched fields
- Manual record correction with audit logging

✅ **Audit Timeline**
- Visual timeline showing record change history
- Displays: Who changed it, What changed, When
- Chronological sequence of events

### Backend Features

✅ **Asynchronous File Processing**
- Non-blocking file parsing using streams
- Batch processing (1000 records per batch)
- Real-time progress updates via WebSocket
- Support for files up to 50,000 records

✅ **Intelligent Reconciliation Logic**
- **Exact Match**: TransactionID + Amount must match exactly
- **Partial Match**: ReferenceNumber matches with ±2% amount variance
- **Duplicate Detection**: Same TransactionID appears multiple times
- **Unmatched**: No match found
- Configurable matching rules (see `src/config/matchingRules.json`)

✅ **Idempotency & Data Consistency**
- File hash-based duplicate detection
- Same file uploaded multiple times returns existing results
- Prevents data duplication

✅ **Complete Audit Trail**
- All actions logged with: User, Timestamp, Action, Old/New values
- Immutable audit records (append-only)
- Captures: File uploads, Reconciliation, Corrections, User actions

✅ **Role-Based Access Control**
- **Admin**: Full system access, user management
- **Analyst**: Upload, reconcile, manual corrections
- **Viewer**: Read-only access to results
- Enforced at both API and UI levels

## Tech Stack

### Frontend
- **React**: UI framework
- **Vite**: Build tool
- **Axios**: HTTP client
- **Socket.io Client**: Real-time communication
- **React Query**: Data fetching & caching
- **Recharts**: Data visualization

### Backend
- **Node.js**: JavaScript runtime
- **Express.js**: Web framework
- **MongoDB**: Document database
- **Mongoose**: ODM for MongoDB
- **Socket.io**: WebSocket library
- **Bull**: Job queue (with Redis backend)
- **JWT**: Authentication tokens
- **Multer**: File upload handling

### Tools
- **Docker**: Containerization (optional)
- **Postman**: API testing
- **Git**: Version control

## Installation

### Prerequisites
- Node.js >= 16.0.0
- MongoDB >= 5.0
- Redis >= 6.0 (optional, for advanced queue processing)
- npm or yarn

### Backend Setup

```bash
cd backend

# Install dependencies
npm install

# Create .env file
cp .env.example .env

# Update .env with your configuration
# MONGODB_URI, JWT_SECRET, etc.

# Start MongoDB (if local)
mongod

# Run database migrations/seed (optional)
npm run seed
```

### Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Create .env.local file (if needed)
echo "VITE_API_URL=http://localhost:5000" > .env.local

# Build for production
npm run build
```

## Configuration

### Backend Environment Variables (.env)

```env
# Server
PORT=5000
NODE_ENV=development

# Database
MONGODB_URI=mongodb://localhost:27017/smart_reconciliation

# JWT
JWT_SECRET=your-super-secret-key
JWT_EXPIRE=7d

# Frontend
FRONTEND_URL=http://localhost:3000

# File Upload
MAX_FILE_SIZE=52428800  # 50MB in bytes
UPLOAD_DIR=./uploads

# Reconciliation
MATCHING_RULES_CONFIG=./src/config/matchingRules.json
AMOUNT_VARIANCE_TOLERANCE=0.02  # ±2%
```

### Matching Rules Configuration

Edit `backend/src/config/matchingRules.json` to modify:
- Field matching criteria
- Amount variance tolerance (default: ±2%)
- Date variance tolerance (default: 1 day)
- Mandatory vs optional fields

## Running the Application

### Development Mode

```bash
# Terminal 1: Backend
cd backend
npm run dev

# Terminal 2: Frontend
cd frontend
npm run dev

# Access at http://localhost:3000
```

### Production Mode

```bash
# Backend
cd backend
npm start

# Frontend (build first)
cd frontend
npm run build
npm run build  # Serves dist folder
```

### Docker (Optional)

```bash
# Build and run with Docker Compose
docker-compose up -d

# Access at http://localhost:3000
```

## API Documentation

Complete Swagger/OpenAPI specification available at: `backend/src/assets/api-docs.json`

### Key Endpoints

#### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login and get JWT token
- `POST /api/auth/logout` - Logout

#### Upload
- `POST /api/upload` - Upload file
- `GET /api/upload/job/:jobId` - Get upload status
- `GET /api/upload/job/:jobId/preview` - Get file preview
- `PUT /api/upload/job/:jobId/mapping` - Update column mapping
- `GET /api/upload/history` - Get upload history
- `GET /api/upload/stats` - Get upload statistics

#### Reconciliation
- `POST /api/reconciliation` - Start reconciliation
- `GET /api/reconciliation` - Get reconciliation results
- `GET /api/reconciliation/:resultId` - Get single result
- `GET /api/reconciliation/stats/summary` - Get summary statistics

#### Audit
- `GET /api/audit` - Get audit logs (with filtering)
- `GET /api/audit/:entityId` - Get entity audit trail
- `GET /api/audit/timeline/:entityId` - Get timeline view

#### Users
- `GET /api/users` - List all users (Admin only)
- `POST /api/users` - Create user (Admin only)
- `GET /api/users/:userId` - Get user details
- `PUT /api/users/:userId` - Update user (Admin only)
- `DELETE /api/users/:userId` - Delete user (Admin only)

## Database Schema

### Users Collection

```javascript
{
  _id: ObjectId,
  name: String (required),
  email: String (required, unique),
  password: String (hashed, required),
  role: String (enum: ['admin', 'analyst', 'viewer']),
  isActive: Boolean,
  lastLogin: Date,
  loginAttempts: Number,
  lockUntil: Date,
  createdAt: Date,
  updatedAt: Date,
  indexes: [email, isActive]
}
```

### UploadJobs Collection

```javascript
{
  _id: ObjectId,
  originalName: String,
  filePath: String,
  fileSize: Number,
  fileHash: String (unique),
  userId: ObjectId (ref: User),
  mapping: Map<String, String>,
  status: String (enum: ['pending', 'processing', 'completed', 'failed']),
  progress: Number (0-100),
  recordCount: Number,
  processedCount: Number,
  errorCount: Number,
  errorDetails: [String],
  createdAt: Date,
  updatedAt: Date,
  completedAt: Date,
  indexes: [fileHash, userId, status, createdAt]
}
```

### Records Collection

```javascript
{
  _id: ObjectId,
  transactionId: String (required, indexed),
  amount: Number (required),
  referenceNumber: String (indexed),
  date: Date (required),
  description: String,
  currency: String,
  accountNumber: String,
  customerName: String,
  source: String (enum: ['upload', 'system', 'manual']),
  uploadJobId: ObjectId (ref: UploadJob, indexed),
  uploadedBy: ObjectId (ref: User),
  systemRecordId: ObjectId (ref: Record, for matched records),
  createdAt: Date,
  updatedAt: Date,
  indexes: [transactionId, referenceNumber, uploadJobId, uploadedBy]
}
```

### ReconciliationResults Collection

```javascript
{
  _id: ObjectId,
  sourceId: ObjectId (ref: Record, indexed),
  targetId: ObjectId (ref: Record),
  status: String (enum: ['matched', 'partial', 'unmatched', 'duplicate']),
  confidence: Number (0-100),
  matchedFields: [String],
  variance: {
    amount: Number,
    date: Number,
    description: String
  },
  jobId: ObjectId (ref: UploadJob, indexed),
  reconciledBy: ObjectId (ref: User),
  reconciledAt: Date,
  manualCorrection: Boolean,
  correctionDetails: String,
  createdAt: Date,
  updatedAt: Date,
  indexes: [sourceId, jobId, status, confidence]
}
```

### AuditLogs Collection

```javascript
{
  _id: ObjectId,
  action: String (required, enum of actions),
  userId: ObjectId (ref: User, indexed),
  source: String (enum: ['api', 'ui', 'system', 'batch']),
  entityType: String (indexed),
  entityId: ObjectId (indexed),
  oldValue: Object,
  newValue: Object,
  details: Object,
  ipAddress: String,
  userAgent: String,
  timestamp: Date (indexed),
  isImmutable: Boolean (default: true),
  indexes: [userId, entityType, entityId, timestamp, action]
}
```

## Reconciliation Logic

### Matching Algorithm

1. **Exact Match (Priority 1)**
   - Condition: `transactionId === transactionId AND amount === amount`
   - Confidence: 100%
   - Result: Status = "matched"

2. **Partial Match (Priority 2)**
   - Condition: `referenceNumber === referenceNumber AND amount variance ≤ ±2%`
   - Confidence: Calculated based on matching fields
   - Result: Status = "partial"
   - Variance recorded: `|amount1 - amount2| / amount1 ≤ 0.02`

3. **Duplicate Detection (Priority 3)**
   - Condition: `transactionId appears more than once`
   - Confidence: 0% (requires manual review)
   - Result: Status = "duplicate"

4. **Unmatched (Priority 4)**
   - Condition: Record doesn't match any above criteria
   - Confidence: 0%
   - Result: Status = "unmatched"

### Processing Flow

```
File Upload
    ↓
[Hash Check - Idempotency]
    ↓
[File Parse & Validation]
    ↓
[Record Insertion with status 'draft']
    ↓
[Reconciliation Start]
    ↓
[Exact Match Pass]
    ↓
[Partial Match Pass]
    ↓
[Duplicate Detection Pass]
    ↓
[Mark Unmatched]
    ↓
[Update Reconciliation Results]
    ↓
[Generate Dashboard Summary]
    ↓
[Complete]
```

## Audit Trail System

### Immutability

- Audit logs are append-only (cannot be modified or deleted)
- Each log entry includes:
  - **Timestamp**: When the action occurred
  - **UserId**: Who performed the action
  - **Action**: What action was performed
  - **EntityType & EntityId**: What entity was affected
  - **OldValue & NewValue**: Before/after state
  - **Source**: API, UI, System, or Batch
  - **IPAddress & UserAgent**: Request metadata

### Captured Actions

- `user_login`, `user_logout`
- `file_upload`, `file_processed`
- `reconciliation_started`, `reconciliation_completed`
- `record_created`, `record_updated`, `record_deleted`
- `manual_correction`
- `mapping_updated`
- `system_error`, `auth_failed`

### Example Audit Log Entry

```json
{
  "_id": "ObjectId",
  "action": "record_updated",
  "userId": "ObjectId",
  "source": "api",
  "entityType": "ReconciliationResult",
  "entityId": "ObjectId",
  "oldValue": {
    "status": "unmatched",
    "confidence": 0
  },
  "newValue": {
    "status": "partial",
    "confidence": 85,
    "manualCorrection": true
  },
  "details": {
    "reason": "Manual correction by analyst"
  },
  "ipAddress": "192.168.1.1",
  "userAgent": "Mozilla/5.0...",
  "timestamp": "2024-01-20T10:30:45.000Z"
}
```

## WebSocket Events

### Client to Server

```javascript
// Subscribe to upload progress
socket.emit('uploadJob:subscribe', jobId);

// Subscribe to audit logs
socket.emit('audit:subscribe', { entityId: recordId });

// Unsubscribe from audit logs
socket.emit('audit:unsubscribe', { entityId: recordId });
```

### Server to Client

```javascript
// Upload progress update
socket.on('upload:progress', (data) => {
  // data: { jobId, progress: 0-100, processedCount, totalCount }
});

// Reconciliation progress
socket.on('reconciliation:progress', (data) => {
  // data: { jobId, progress: 0-100, processedCount }
});

// Upload job status change
socket.on('uploadJob:status', (data) => {
  // data: { jobId, status, timestamp }
});

// Reconciliation complete
socket.on('reconciliation:complete', (data) => {
  // data: { jobId, results, timestamp }
});

// New audit log
socket.on('audit:new', (auditLog) => {
  // auditLog: complete audit log object
});
```

## Role-Based Access Control

### Permissions Matrix

| Action | Admin | Analyst | Viewer |
|--------|-------|---------|--------|
| View Dashboard | ✅ | ✅ | ✅ |
| Upload Files | ✅ | ✅ | ❌ |
| Map Columns | ✅ | ✅ | ❌ |
| View Reconciliation | ✅ | ✅ | ✅ |
| Correct Records | ✅ | ✅ | ❌ |
| View Audit Logs | ✅ | ✅ | ✅ |
| Manage Users | ✅ | ❌ | ❌ |
| Change Roles | ✅ | ❌ | ❌ |
| System Settings | ✅ | ❌ | ❌ |

### Implementation

- Frontend: Protected routes using context + guards
- Backend: Middleware checks `req.user.role` against required roles
- Database: Queries filtered by user permissions

## File Format Requirements

### Supported Formats
- CSV (.csv)
- Excel (.xlsx, .xls)

### Mandatory Columns
- `transactionId` - Unique transaction identifier
- `amount` - Transaction amount (numeric)
- `referenceNumber` - Reference for matching
- `date` - Transaction date (YYYY-MM-DD)

### Optional Columns
- `description` - Transaction description
- `currency` - Currency code (default: USD)
- `accountNumber` - Account identifier
- `customerName` - Customer name

### File Size Limit
- Maximum 50 MB
- Maximum 50,000 records

### Example CSV Format

```csv
transactionId,amount,referenceNumber,date,description
TXN001,1500.00,REF001,2024-01-15,Payment received
TXN002,2500.50,REF002,2024-01-16,Invoice payment
```

## Sample Data

Sample CSV files are provided in `backend/src/assets/`:

- **sample-transactions.csv**: 20 sample uploaded transactions
- **system-records.csv**: 20 sample system records for reconciliation

Use these files to test the upload and reconciliation features.

## Assumptions & Trade-offs

### Assumptions

1. **File Format**: All files are well-formed CSV/Excel with consistent schemas
2. **Data Validation**: Basic validation on mandatory fields; detailed validation on mapping
3. **Concurrency**: Multiple uploads can happen simultaneously; queue handles sequencing
4. **Storage**: Uploaded files stored locally; scaling would use S3 or cloud storage
5. **Redis Optional**: Queue service works without Redis for development
6. **Single Server**: No distributed processing; suitable for up to 1M records

### Trade-offs

1. **Queue Implementation**
   - **Choice**: Built-in queue service with fallback (no Redis required)
   - **Trade-off**: Less resilient than Redis-backed queues but simpler setup

2. **Audit Logs**
   - **Choice**: MongoDB collection (append-only)
   - **Trade-off**: Less efficient than specialized audit databases but sufficient for auditing

3. **File Storage**
   - **Choice**: Local file system
   - **Trade-off**: Not suitable for distributed systems; use S3/cloud for production

4. **Matching Algorithm**
   - **Choice**: In-memory matching with nested loops
   - **Trade-off**: O(n²) complexity; suitable for <50K records; needs optimization for larger datasets

5. **Real-time Updates**
   - **Choice**: WebSocket for progress
   - **Trade-off**: Requires persistent connection; alternative is polling

## Limitations

### Current Limitations

1. **Single File Upload**: One file at a time; queue processes sequentially
2. **Memory Constraints**: Large file processing may consume significant memory
3. **No Distributed Processing**: All processing on single server
4. **Limited Matching Rules**: Only 4 basic matching types; extensible but not dynamic
5. **No Horizontal Scaling**: Database indexes needed for multi-server setup
6. **Manual Corrections**: Not version-controlled; overwrites previous state
7. **No Data Export**: Results not easily exportable to CSV/Excel
8. **Single Database**: No read replicas for reporting

### Future Enhancements

1. **Distributed Processing**
   - Implement Kafka/Bull with Redis for true scalability
   - Add worker processes for heavy lifting

2. **Advanced Reconciliation**
   - Machine learning-based fuzzy matching
   - Custom rule engine
   - Weighted field matching

3. **Data Export**
   - Export results to CSV/Excel
   - Generate reconciliation reports
   - PDF compliance reports

4. **Monitoring & Analytics**
   - Metrics dashboard
   - Performance monitoring
   - Data quality metrics

5. **Integration Capabilities**
   - API webhooks for external systems
   - File ingestion from SFTP/S3
   - Scheduled batch reconciliation

6. **UI Enhancements**
   - Bulk corrections interface
   - Advanced filtering & search
   - Data quality dashboards
   - Custom report builder

## Support & Contributions

For issues, questions, or contributions, please contact the development team or open an issue in the repository.

---

**Version**: 1.0.0  
**Last Updated**: February 2024  
**License**: MIT
