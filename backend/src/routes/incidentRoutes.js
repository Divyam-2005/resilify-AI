/**
 * Resilify AI - Incident Routes (v2)
 * Uses Zod validation middleware, SSE streaming, cancellation, and public crash presets.
 */
'use strict';

const express = require('express');
const {
  getIncidentPresets,
  getIncidents,
  analyzeIncident,
  streamAnalyzeIncident,
  cancelIncidentPipeline,
  getIncidentById,
  updateIncidentStatus,
  deleteIncident,
  verifyIncidentPatch,
} = require('../controllers/incidentController');
const { protect } = require('../middleware/auth');
const { ensureDBConnection } = require('../config/db');
const { validate } = require('../middleware/validate');
const {
  analyzeIncidentSchema,
  updateStatusSchema,
  verifyPatchSchema,
  incidentListQuerySchema,
  objectIdParamSchema,
} = require('../validation/schemas');

const router = express.Router();

// Public endpoint: 3 realistic crash log presets (Null Pointer, DB Pool Exhaustion, Async Race Condition)
router.get('/presets', getIncidentPresets);

// All routes below require cached MongoDB connection (Vercel cold start safety) + JWT auth
router.use(ensureDBConnection({ required: true }), protect);

router.get('/', validate(incidentListQuerySchema, 'query'), getIncidents);
router.post('/analyze', validate(analyzeIncidentSchema, 'body'), analyzeIncident);
router.post('/analyze/stream', validate(analyzeIncidentSchema, 'body'), streamAnalyzeIncident);
router.post('/:id/cancel', validate(objectIdParamSchema, 'params'), cancelIncidentPipeline);
router.get('/:id', validate(objectIdParamSchema, 'params'), getIncidentById);
router.patch(
  '/:id/status',
  validate(objectIdParamSchema, 'params'),
  validate(updateStatusSchema, 'body'),
  updateIncidentStatus
);
router.delete('/:id', validate(objectIdParamSchema, 'params'), deleteIncident);
router.post(
  '/:id/verify',
  validate(objectIdParamSchema, 'params'),
  validate(verifyPatchSchema, 'body'),
  verifyIncidentPatch
);

module.exports = router;
