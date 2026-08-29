/**
 * Resilify AI — Express App Configuration
 * Configures all middleware, routes, and error handlers.
 */
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const authRoutes = require('./routes/authRoutes');
const incidentRoutes = require('./routes/incidentRoutes');
const metricRoutes = require('./routes/metricRoutes');
const webhookRoutes = require('./routes/webhookRoutes');
const { errorHandler, notFound } = require('./middleware/errorHandler');

const app = express();

// ---- Security: Helmet sets secure HTTP headers ----
app.use(helmet());

// ---- CORS: Only allow the configured frontend origin ----
const allowedOrigins = [
  process.env.FRONTEND_URL || 'http://localhost:3000',
];
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g., mobile apps, Postman in dev)
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS policy violation: origin ${origin} not allowed`));
      }
    },
    credentials: true,
  })
);

// ---- HTTP Request Logging ----
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
} else {
  app.use(morgan('combined'));
}

// ---- Body Parsers ----
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ---- Health Check ----
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'operational',
    service: 'Resilify AI Backend',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV,
  });
});

// ---- Routes ----
app.use('/api/auth', authRoutes);
app.use('/api/incidents', incidentRoutes);
app.use('/api/metrics', metricRoutes);
app.use('/api/webhooks', webhookRoutes);

// ---- 404 Handler ----
app.use(notFound);

// ---- Global Error Handler ----
app.use(errorHandler);

module.exports = app;
