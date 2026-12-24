/**
 * Resilify AI - Express App Configuration (v2)
 * Configures security headers, CORS, body parsing, routes, and centralized error handling.
 */
'use strict';

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const authRoutes = require('./routes/authRoutes');
const incidentRoutes = require('./routes/incidentRoutes');
const metricRoutes = require('./routes/metricRoutes');
const webhookRoutes = require('./routes/webhookRoutes');
const systemRoutes = require('./routes/systemRoutes');
const { isDBConnected } = require('./config/db');
const AppError = require('./utils/AppError');
const { errorHandler, notFound } = require('./middleware/errorHandler');

const app = express();

// ─── Security Headers ─────────────────────────────────────────────────────────
app.use(helmet());

// ─── CORS (supports single FRONTEND_URL or comma-separated ALLOWED_ORIGINS) ──
const parseAllowedOrigins = () => {
  const configured = process.env.ALLOWED_ORIGINS || process.env.FRONTEND_URL || 'http://localhost:3000';
  return configured
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

app.use(
  cors({
    origin: (origin, callback) => {
      const allowedOrigins = parseAllowedOrigins();
      // Allow non-browser / server-to-server requests with no Origin header
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(
        new AppError(`CORS policy violation: origin '${origin}' is not allowed.`, 403, 'CORS_FORBIDDEN')
      );
    },
    credentials: true,
    exposedHeaders: ['X-Incident-Id'],
  })
);

// ─── HTTP Request Logging ─────────────────────────────────────────────────────
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
} else if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('combined'));
}

// ─── Body Parsers ─────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ─── Lightweight Health Probe (use /api/system/health for MongoDB + Ollama) ──
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: isDBConnected() ? 'ok' : 'degraded',
    service: 'Resilify AI Backend',
    version: '2.0.0',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
  });
});

// ─── API Routes ───────────────────────────────────────────────────────────────
app.use('/api/system', systemRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/incidents', incidentRoutes);
app.use('/api/metrics', metricRoutes);
app.use('/api/webhooks', webhookRoutes);

// ─── 404 & Centralized Error Handler ──────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

module.exports = app;
