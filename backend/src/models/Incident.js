/**
 * Resilify AI - Incident Mongoose Model (v2)
 * Persists full 4-stage AI diagnostic output, latencies, model provenance, and sandbox verification results.
 */
'use strict';

const mongoose = require('mongoose');

const verificationResultSchema = new mongoose.Schema(
  {
    success: { type: Boolean, required: true },
    command: { type: String, required: true, trim: true },
    mode: {
      type: String,
      enum: ['sandbox-syntax', 'sandbox-assertions', 'allowlisted-command', 'demo-simulation'],
      default: 'sandbox-assertions',
    },
    exitCode: { type: Number, required: true },
    stdout: { type: String, default: '' },
    stderr: { type: String, default: '' },
    durationMs: { type: Number, default: 0 },
    duration: { type: String, default: '0ms' },
    truncated: { type: Boolean, default: false },
    assertions: {
      passed: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
      total: { type: Number, default: 0 },
    },
    message: { type: String, default: '' },
    verifiedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const stageLatenciesSchema = new mongoose.Schema(
  {
    llmCheckMs: { type: Number, default: 0 },
    parserMs: { type: Number, default: 0 },
    rcaMs: { type: Number, default: 0 },
    patchMs: { type: Number, default: 0 },
    sandboxMs: { type: Number, default: 0 },
    persistenceMs: { type: Number, default: 0 },
    totalMs: { type: Number, default: 0 },
  },
  { _id: false }
);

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
    pipelineStatus: {
      type: String,
      enum: ['PENDING', 'RUNNING', 'COMPLETED', 'CANCELLED', 'FAILED'],
      default: 'COMPLETED',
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
      filePath: { type: String, default: 'unknown' },
      lineNumber: { type: Number, default: 0 },
    },
    rootCause: {
      type: String,
      default: '',
    },
    affectedFunction: {
      type: String,
      default: '',
    },
    fixHint: {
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
    verificationCommands: {
      type: [String],
      default: [],
    },
    verificationResult: {
      type: verificationResultSchema,
      default: null,
    },
    confidenceScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    modelUsed: {
      type: String,
      default: '',
      trim: true,
    },
    usedFallback: {
      type: Boolean,
      default: false,
    },
    demoMode: {
      type: Boolean,
      default: false,
    },
    stageLatencies: {
      type: stageLatenciesSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
  }
);

// ─── Indexes for Query Performance ────────────────────────────────────────────
incidentSchema.index({ userId: 1, createdAt: -1 });
incidentSchema.index({ userId: 1, status: 1 });
incidentSchema.index({ userId: 1, severity: 1 });
incidentSchema.index({ status: 1, createdAt: -1 });
incidentSchema.index({ serviceName: 1 });

module.exports = mongoose.model('Incident', incidentSchema);
