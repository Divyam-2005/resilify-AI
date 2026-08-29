/**
 * Resilify AI — Incident Mongoose Model
 * Schema: Section 4 of specs_Res.md
 */
const mongoose = require('mongoose');

const incidentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Incident title is required'],
      trim: true,
      maxlength: [200, 'Title must be at most 200 characters'],
    },
    serviceName: {
      type: String,
      required: [true, 'Service name is required'],
      trim: true,
      maxlength: [100, 'Service name must be at most 100 characters'],
    },
    severity: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
      required: true,
    },
    status: {
      type: String,
      enum: ['OPEN', 'INVESTIGATING', 'RESOLVED', 'IGNORED'],
      default: 'OPEN',
    },
    rawLog: {
      type: String,
      required: [true, 'Raw log input is required'],
    },
    parsedData: {
      errorType: {
        type: String,
        enum: [
          'SYNTAX_ERROR',
          'DATABASE_TIMEOUT',
          'MEMORY_LEAK',
          'AUTH_FAILURE',
          'NETWORK_DISRUPTION',
          'UNHANDLED_EXCEPTION',
        ],
      },
      filePath: String,
      lineNumber: Number,
    },
    rootCause: {
      type: String,
      default: '',
    },
    proposedPatch: {
      type: String,
      default: '',
    },
    originalCode: {
      type: String,
      default: '',
    },
    confidenceScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// ---- Indexes for common query patterns ----
incidentSchema.index({ userId: 1, createdAt: -1 });
incidentSchema.index({ userId: 1, status: 1 });
incidentSchema.index({ userId: 1, severity: 1 });

module.exports = mongoose.model('Incident', incidentSchema);
