/**
 * Resilify AI - Zod Validation Schemas
 * Covers incoming HTTP payloads and structured JSON outputs from AI pipeline stages.
 */
'use strict';

const { z } = require('zod');

const ERROR_TYPES = [
  'SYNTAX_ERROR',
  'DATABASE_TIMEOUT',
  'MEMORY_LEAK',
  'AUTH_FAILURE',
  'NETWORK_DISRUPTION',
  'UNHANDLED_EXCEPTION',
];

const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const STATUSES = ['OPEN', 'INVESTIGATING', 'RESOLVED', 'IGNORED'];

// ─── HTTP Request Schemas ─────────────────────────────────────────────────────

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60, 'Name must be at most 60 characters'),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters')
    .regex(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
      'Password must contain at least one uppercase letter, one lowercase letter, and one number'
    ),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

const analyzeIncidentSchema = z.object({
  rawLog: z
    .string()
    .trim()
    .min(5, 'Raw log input must be at least 5 characters')
    .max(100000, 'Raw log input exceeds 100KB limit'),
  serviceName: z
    .string()
    .trim()
    .min(1, 'Service name is required')
    .max(100, 'Service name must be at most 100 characters'),
  model: z.string().trim().min(1).max(120).optional(),
  demoMode: z.boolean().optional().default(false),
  runSandbox: z.boolean().optional().default(true),
});

const updateStatusSchema = z.object({
  status: z.enum(STATUSES, {
    errorMap: () => ({ message: `Status must be one of: ${STATUSES.join(', ')}` }),
  }),
});

const verifyPatchSchema = z.object({
  command: z
    .string()
    .trim()
    .min(1, 'Command cannot be empty')
    .max(200, 'Command exceeds maximum length')
    .optional(),
});

const incidentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  severity: z.enum(SEVERITIES).optional(),
  status: z.enum(STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
});

const objectIdParamSchema = z.object({
  id: z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid incident ID format'),
});

// ─── AI Agent Structured JSON Output Schemas ──────────────────────────────────

const parserOutputSchema = z.object({
  errorType: z.enum(ERROR_TYPES),
  severity: z.enum(SEVERITIES),
  filePath: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : 'unknown')),
  lineNumber: z.coerce
    .number()
    .finite()
    .catch(0)
    .transform((n) => Math.max(0, Math.round(n))),
  summary: z
    .string()
    .trim()
    .min(3, 'Summary must not be empty')
    .transform((s) => (s.length > 200 ? `${s.slice(0, 197)}...` : s)),
});

const rcaOutputSchema = z.object({
  rootCause: z.string().trim().min(5, 'rootCause must explain the failure').max(1500),
  affectedFunction: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : 'unknown')),
  confidenceScore: z.coerce
    .number()
    .finite()
    .transform((n) => Math.min(100, Math.max(0, Math.round(n)))),
  fixHint: z
    .string()
    .trim()
    .max(500)
    .optional()
    .default(''),
});

const patchOutputSchema = z.object({
  originalCode: z.string().trim().min(1, 'originalCode cannot be empty').max(12000),
  proposedPatch: z.string().trim().min(1, 'proposedPatch cannot be empty').max(12000),
  verificationCommands: z
    .array(z.string().trim().min(1).max(200))
    .min(1)
    .max(5)
    .optional()
    .default(['sandbox:verify']),
});

module.exports = {
  ERROR_TYPES,
  SEVERITIES,
  STATUSES,
  registerSchema,
  loginSchema,
  analyzeIncidentSchema,
  updateStatusSchema,
  verifyPatchSchema,
  incidentListQuerySchema,
  objectIdParamSchema,
  parserOutputSchema,
  rcaOutputSchema,
  patchOutputSchema,
};
