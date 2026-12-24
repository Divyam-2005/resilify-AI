/**
 * Resilify AI - Metrics & Presets Routes (v2)
 * Cleanly wired to CommonJS metricsController.
 */
'use strict';

const express = require('express');
const {
  getSystemMetrics,
  getUserMetricsSummary,
  getPresets,
} = require('../controllers/metricsController');
const { protect } = require('../middleware/auth');

const router = express.Router();

// Public telemetry
router.get('/', getSystemMetrics);

// Protected user summary & presets
router.get('/summary', protect, getUserMetricsSummary);
router.get('/presets', protect, getPresets);

module.exports = router;
