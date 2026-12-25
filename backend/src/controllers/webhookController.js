/**
 * Resilify AI - Webhook Controller (v2)
 * Hardened secret verification (timingSafeEqual), AbortController wiring,
 * and zero Socket.IO dependency.
 */
'use strict';

const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { isLocalStorageMode } = require('../config/db');
const localStore = require('../storage/localStore');
const { runPipeline } = require('../services/incidentService');
const { createAbortError } = require('../services/localAiService');

const secretsEqual = (expected, provided) => {
  if (typeof expected !== 'string' || typeof provided !== 'string') return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

/**
 * POST /api/webhooks - Ingest external alert/crash payload
 */
const processWebhook = async (req, res, next) => {
  const controller = new AbortController();
  const onDisconnect = () => {
    if (!res.writableEnded && !controller.signal.aborted) {
      controller.abort(createAbortError('Webhook caller disconnected'));
    }
  };
  req.on('aborted', onDisconnect);
  res.on('close', onDisconnect);

  try {
    const expectedSecret = process.env.WEBHOOK_SECRET;
    if (expectedSecret) {
      const providedSecret =
        req.headers['x-webhook-secret'] ||
        req.query.secret ||
        (req.body && req.body.secret);

      if (!providedSecret || !secretsEqual(expectedSecret, String(providedSecret))) {
        return next(
          new AppError('Unauthorized — invalid or missing webhook secret.', 401, 'WEBHOOK_UNAUTHORIZED')
        );
      }
    }

    const body = req.body || {};
    const serviceName = String(
      body.serviceName ||
        body.service ||
        body.app ||
        body.appName ||
        body.application ||
        body.microservice ||
        ''
    ).trim();

    const rawLog =
      body.rawLog ||
      body.log ||
      body.stack ||
      body.stackTrace ||
      body.stack_trace ||
      body.message ||
      body.error ||
      (typeof req.body === 'string' ? req.body : '');

    if (!rawLog || String(rawLog).trim().length < 5) {
      return next(
        new AppError(
          'Could not extract a valid raw log or stack trace from webhook payload.',
          400,
          'VALIDATION_ERROR',
          { field: 'rawLog' }
        )
      );
    }

    if (!serviceName) {
      return next(
        new AppError(
          'Could not extract microservice name from webhook payload.',
          400,
          'VALIDATION_ERROR',
          { field: 'serviceName' }
        )
      );
    }

    const reqUserId = body.userId || req.query.userId || req.headers['x-user-id'];
    let user = null;

    if (reqUserId) {
      if (!mongoose.Types.ObjectId.isValid(String(reqUserId))) {
        return next(new AppError('Invalid userId supplied to webhook.', 400, 'INVALID_ID'));
      }
      user = isLocalStorageMode()
        ? await localStore.findUserById(reqUserId)
        : await User.findById(reqUserId);
      if (!user) {
        return next(new AppError('Specified webhook userId does not exist.', 404, 'USER_NOT_FOUND'));
      }
    } else {
      user = isLocalStorageMode() ? await localStore.findFirstUser() : await User.findOne();
    }

    if (!user) {
      return next(
        new AppError(
          'No developer account exists in the database. Register a user first.',
          503,
          'NO_OWNER_USER'
        )
      );
    }

    const incident = await runPipeline({
      rawLog: String(rawLog),
      serviceName,
      userId: user._id,
      model: typeof body.model === 'string' ? body.model : undefined,
      demoMode: Boolean(body.demoMode),
      runSandbox: body.runSandbox !== false,
      signal: controller.signal,
    });

    return res.status(201).json({
      success: true,
      message: 'Webhook ingested and AI diagnostics completed.',
      data: incident,
    });
  } catch (error) {
    return next(error);
  } finally {
    req.off('aborted', onDisconnect);
    res.off('close', onDisconnect);
  }
};

module.exports = { processWebhook };
