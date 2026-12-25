/**
 * Resilify AI - Express App Configuration (v2 — Local + Vercel Serverless)
 * Configures trust proxy, normalized CORS, cached DB connection middleware,
 * routes, and centralized error handling.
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
const { isDBConnected, ensureDBConnection } = require('./config/db');
const AppError = require('./utils/AppError');
const { errorHandler, notFound } = require('./middleware/errorHandler');

const app = express();

// Trust Vercel / reverse-proxy headers (X-Forwarded-For, X-Forwarded-Proto)
app.set('trust proxy', 1);

// ─── Security Headers ─────────────────────────────────────────────────────────
app.use(helmet());

// ─── Normalized CORS (strips trailing slashes, supports comma-separated origins) ──
const normalizeOrigin = (value) => String(value || '').trim().replace(/\/+$/, '');

const parseAllowedOrigins = () => {
  const raw = [process.env.ALLOWED_ORIGINS, process.env.FRONTEND_URL]
    .filter(Boolean)
    .join(',');
  const list = raw
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);

  if (list.length === 0) {
    list.push('http://localhost:3000', 'http://127.0.0.1:3000');
  }
  return Array.from(new Set(list));
};

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const normalized = normalizeOrigin(origin);
      const allowedOrigins = parseAllowedOrigins();
      if (allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }
      return callback(
        new AppError(`CORS policy violation: origin '${origin}' is not allowed.`, 403, 'CORS_FORBIDDEN')
      );
    },
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept',
      'x-webhook-secret',
      'x-user-id',
      'x-llm-provider',
      'x-llm-preset',
      'x-llm-model',
      'x-llm-api-key',
    ],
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

// ─── Root & Lightweight Health Probe ──────────────────────────────────────────
app.get('/', (req, res) => {
  res.status(200).json({
    service: 'Resilify AI Backend',
    version: '2.0.0',
    health: '/api/system/health',
  });
});

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: isDBConnected() ? 'ok' : 'degraded',
    service: 'Resilify AI Backend',
    version: '2.0.0',
    vercel: Boolean(process.env.VERCEL),
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
  });
});

// ─── API Routes (with serverless DB connection assurance) ─────────────────────
app.use('/api/system', systemRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/incidents', incidentRoutes);
app.use('/api/metrics', ensureDBConnection({ required: false }), metricRoutes);
app.use('/api/webhooks', ensureDBConnection({ required: true }), webhookRoutes);

// ─── 404 & Centralized Error Handler ──────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

module.exports = app;
