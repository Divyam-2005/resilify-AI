/**
 * Resilify AI - Incident Routes
 */
const express = require('express');
const { body } = require('express-validator');
const {
  getIncidents,
  analyzeIncident,
  getIncidentById,
  updateIncidentStatus,
  deleteIncident,
  verifyIncidentPatch,
} = require('../controllers/incidentController');
const { protect } = require('../middleware/auth');

const router = express.Router();

// All incident routes require authentication
router.use(protect);

// ---- Analyze log (core AI pipeline) ----
const analyzeValidators = [
  body('rawLog').trim().notEmpty().withMessage('Raw log input is required'),
  body('serviceName').trim().notEmpty().withMessage('Service name is required'),
];

router.get('/', getIncidents);
router.post('/analyze', analyzeValidators, analyzeIncident);
router.get('/:id', getIncidentById);
router.patch('/:id/status', updateIncidentStatus);
router.delete('/:id', deleteIncident);
router.post('/:id/verify', verifyIncidentPatch);

module.exports = router;
