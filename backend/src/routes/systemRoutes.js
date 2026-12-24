/**
 * Resilify AI - System Health & Discovery Routes
 */
'use strict';

const express = require('express');
const { getSystemHealth } = require('../controllers/systemController');

const router = express.Router();

// GET /api/system/health
router.get('/health', getSystemHealth);

module.exports = router;
