/**
 * Resilify AI - Webhook Routes (Phase 4)
 * Defines the public-facing endpoint for external alert/crash ingestion.
 */
const express = require('express');
const { processWebhook } = require('../controllers/webhookController');

const router = express.Router();

// ---- Ingest external alert/crash log ----
// POST /api/webhooks
router.post('/', processWebhook);

module.exports = router;
