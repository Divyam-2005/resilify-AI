/**
 * Resilify AI - Zod Request Validation Middleware
 * Validates req.body, req.query, or req.params and forwards structured ZodErrors.
 */
'use strict';

const AppError = require('../utils/AppError');

/**
 * @param {import('zod').ZodSchema} schema
 * @param {'body'|'query'|'params'} [target='body']
 */
const validate = (schema, target = 'body') => (req, res, next) => {
  const source = req[target] || {};
  const result = schema.safeParse(source);

  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
      code: issue.code,
    }));

    return next(
      new AppError('Request validation failed.', 400, 'VALIDATION_ERROR', details)
    );
  }

  req[target] = result.data;
  return next();
};

module.exports = { validate };
