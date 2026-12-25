/**
 * Resilify AI - Centralized Error Handler Middleware
 * Returns consistent { error: { code, message, details } } payloads.
 */
'use strict';

const AppError = require('../utils/AppError');

const scrubSecrets = (value) =>
  String(value || '')
    .replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, 'Bearer [REDACTED]')
    .replace(/\b(?:gsk|sk-or-v1|sk-proj|sk|AIza)[A-Za-z0-9_\-]{8,}\b/g, '[REDACTED_KEY]');

/**
 * 404 handler for unmatched routes.
 */
const notFound = (req, res, next) => {
  next(
    new AppError(
      `Route not found: ${req.method} ${req.originalUrl}`,
      404,
      'ROUTE_NOT_FOUND',
      { method: req.method, path: req.originalUrl }
    )
  );
};

/**
 * Global Express error handler (4 parameters required by Express).
 */
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  // If SSE or chunked headers have already been flushed, delegate to Express default handler
  if (res.headersSent) {
    return next(err);
  }

  // Operational AppError
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: scrubSecrets(err.message),
        details: err.details ?? null,
      },
    });
  }

  // Zod validation error
  if (err && err.name === 'ZodError' && Array.isArray(err.issues)) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
          code: issue.code,
        })),
      },
    });
  }

  // Malformed JSON request body
  if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400))) {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON in request body.',
        details: null,
      },
    });
  }

  // Mongoose schema validation error
  if (err && err.name === 'ValidationError' && err.errors) {
    return res.status(400).json({
      error: {
        code: 'DB_VALIDATION_ERROR',
        message: 'Database validation failed.',
        details: Object.values(err.errors).map((e) => ({
          field: e.path,
          message: e.message,
        })),
      },
    });
  }

  // Mongoose invalid ObjectId CastError
  if (err && err.name === 'CastError') {
    return res.status(400).json({
      error: {
        code: 'INVALID_ID',
        message: `Invalid identifier for field '${err.path}'.`,
        details: { field: err.path, value: err.value },
      },
    });
  }

  // MongoDB duplicate key error
  if (err && err.code === 11000) {
    const field = err.keyValue ? Object.keys(err.keyValue)[0] : 'resource';
    return res.status(409).json({
      error: {
        code: 'DUPLICATE_RESOURCE',
        message: `A record with that ${field} already exists.`,
        details: { field },
      },
    });
  }

  // JWT authentication errors
  if (err && err.name === 'JsonWebTokenError') {
    return res.status(401).json({
      error: {
        code: 'INVALID_TOKEN',
        message: 'Invalid authentication token.',
        details: null,
      },
    });
  }

  if (err && err.name === 'TokenExpiredError') {
    return res.status(401).json({
      error: {
        code: 'TOKEN_EXPIRED',
        message: 'Authentication token has expired. Please log in again.',
        details: null,
      },
    });
  }

  // Client abort error
  if (err && err.name === 'AbortError') {
    return res.status(499).json({
      error: {
        code: 'REQUEST_ABORTED',
        message: err.message || 'Request was aborted.',
        details: null,
      },
    });
  }

  const statusCode =
    err && Number.isInteger(err.statusCode) && err.statusCode >= 400
      ? err.statusCode
      : res.statusCode && res.statusCode >= 400
        ? res.statusCode
        : 500;

  return res.status(statusCode).json({
    error: {
      code: (err && err.code) || 'INTERNAL_SERVER_ERROR',
      message: scrubSecrets((err && err.message) || 'Internal server error.'),
      details:
        process.env.NODE_ENV === 'development' && err && err.stack
          ? { stack: scrubSecrets(err.stack) }
          : null,
    },
  });
};

module.exports = { notFound, errorHandler };
