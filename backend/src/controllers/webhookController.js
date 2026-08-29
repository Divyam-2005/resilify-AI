/**
 * Resilify AI — Webhook Controller (Phase 4)
 * Ingests external crash/alert payloads, extracts service & stack,
 * triggers 4-stage AI diagnostics, and returns persistent results.
 */
const User = require('../models/User');
const { runPipeline } = require('../services/incidentService');

/**
 * POST /api/webhooks — Ingest external alert/crash payload
 */
const processWebhook = async (req, res, next) => {
  try {
    // 1. Security Check: Validate webhook secret if defined in .env
    const expectedSecret = process.env.WEBHOOK_SECRET;
    if (expectedSecret) {
      const providedSecret =
        req.headers['x-webhook-secret'] ||
        req.query.secret ||
        req.body.secret;

      if (!providedSecret || providedSecret !== expectedSecret) {
        return res.status(401).json({
          success: false,
          message: 'Unauthorized — invalid or missing webhook secret.',
        });
      }
    } else {
      console.warn(
        '[WebhookController] Warning: WEBHOOK_SECRET is not configured in .env. Webhook is publicly accessible.'
      );
    }

    // 2. Payload Extraction: Flexibly extract microservice name and log/stack trace
    const serviceName =
      req.body.serviceName ||
      req.body.service ||
      req.body.app ||
      req.body.appName ||
      req.body.application ||
      req.body.microservice;

    const rawLog =
      req.body.rawLog ||
      req.body.log ||
      req.body.stack ||
      req.body.stackTrace ||
      req.body.stack_trace ||
      req.body.message ||
      req.body.error ||
      (typeof req.body === 'string' ? req.body : null);

    // Validate presence of required data
    if (!rawLog) {
      return res.status(400).json({
        success: false,
        message: 'Bad Request — could not extract raw log or stack trace from payload.',
      });
    }

    if (!serviceName) {
      return res.status(400).json({
        success: false,
        message: 'Bad Request — could not extract microservice name from payload.',
      });
    }

    // 3. User Association: Incidents require a valid userId (MongoDB ForeignKey)
    const reqUserId = req.body.userId || req.query.userId || req.headers['x-user-id'];
    let user = null;

    if (reqUserId) {
      try {
        user = await User.findById(reqUserId);
      } catch (err) {
        // Continue and try fallback
      }
    }

    if (!user) {
      // Fallback: find the first developer or admin user in the database
      user = await User.findOne();
    }

    if (!user) {
      return res.status(500).json({
        success: false,
        message: 'Server Error — no developer account exists in the database. Please register a user first.',
      });
    }

    // 4. Diagnostic Pipeline: Trigger the 4-stage AI diagnostic engine
    console.log(`[WebhookController] Ingesting alert for ${serviceName}. Resolving user ${user.email}.`);
    
    // Optional socket room for streaming updates if the client connected beforehand
    const socketRoom = req.headers['x-socket-room'] || req.body.socketRoom || req.query.socketRoom;

    const incident = await runPipeline({
      rawLog,
      serviceName,
      userId: user._id,
      tempRoom: socketRoom,
    });

    // 5. Response
    res.status(201).json({
      success: true,
      message: 'Ingestion and AI diagnostics completed successfully.',
      data: incident,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  processWebhook,
};
