/**
 * Resilify AI - System Health, Discovery & Rate-Limited Cloud Key Verification Routes
 */
'use strict';

const express = require('express');
const { getSystemHealth, verifyCloudKey } = require('../controllers/systemController');
const AppError = require('../utils/AppError');

const router = express.Router();

// Lightweight sliding-window IP rate limiter for POST /api/system/verify-cloud
const VERIFY_WINDOW_MS = 60 * 1000;
const VERIFY_MAX_REQUESTS = 15;
const verifyAttempts = new Map();

const verifyCloudRateLimit = (req, res, next) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = (verifyAttempts.get(ip) || []).filter((ts) => now - ts < VERIFY_WINDOW_MS);

  if (recent.length >= VERIFY_MAX_REQUESTS) {
    return next(
      new AppError(
        'Too many cloud key verification attempts. Please wait a minute and try again.',
        429,
        'RATE_LIMIT_EXCEEDED'
      )
    );
  }

  recent.push(now);
  verifyAttempts.set(ip, recent);

  // Opportunistic cleanup so memory stays bounded across long-running servers
  if (verifyAttempts.size > 500) {
    for (const [k, list] of verifyAttempts.entries()) {
      if (list.every((ts) => now - ts >= VERIFY_WINDOW_MS)) {
        verifyAttempts.delete(k);
      }
    }
  }

  return next();
};

// GET /api/system/health
router.get('/health', getSystemHealth);

// POST /api/system/verify-cloud (rate-limited BYOK verification)
router.post('/verify-cloud', verifyCloudRateLimit, verifyCloudKey);

module.exports = router;
