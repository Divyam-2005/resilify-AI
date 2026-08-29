/**
 * Resilify AI — Metrics & Presets Routes
 */
const express = require('express');
const Incident = require('../models/Incident');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.use(protect);

/**
 * GET /api/metrics/summary
 * Returns aggregated incident statistics for the dashboard.
 */
router.get('/summary', async (req, res, next) => {
  try {
    const userId = req.user._id;

    const [total, bySeverity, byStatus, recentResolutionRate] = await Promise.all([
      Incident.countDocuments({ userId }),
      Incident.aggregate([
        { $match: { userId } },
        { $group: { _id: '$severity', count: { $sum: 1 } } },
      ]),
      Incident.aggregate([
        { $match: { userId } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      Incident.countDocuments({ userId, status: 'RESOLVED' }),
    ]);

    const resolutionRate = total > 0 ? Math.round((recentResolutionRate / total) * 100) : 0;

    res.status(200).json({
      success: true,
      data: {
        total,
        bySeverity: Object.fromEntries(bySeverity.map((s) => [s._id, s.count])),
        byStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.count])),
        resolutionRate,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/presets/logs
 * Returns sample stack traces for rapid testing / demos.
 */
router.get('/presets', async (req, res) => {
  const presets = [
    {
      id: 'mongo-timeout',
      label: 'MongoDB ETIMEDOUT',
      serviceName: 'user-service',
      log: `MongooseServerSelectionError: connect ETIMEDOUT\n  at new MongooseServerSelectionError (node_modules/mongoose/lib/error/serverSelection.js:22:11)\n  at Connection.openUri (node_modules/mongoose/lib/connection.js:825:32)\n  at /app/src/config/db.js:12:18`,
    },
    {
      id: 'jwt-expired',
      label: 'JWT TokenExpiredError',
      serviceName: 'auth-service',
      log: `JsonWebTokenError: TokenExpiredError: jwt expired\n  at /jwt/sign.js:89:21\n  at /app/src/middleware/auth.js:14:5\n  at Layer.handle [as handle_request] (express/lib/router/layer.js:95:5)`,
    },
    {
      id: 'unhandled-rejection',
      label: 'UnhandledPromiseRejection',
      serviceName: 'payment-service',
      log: `UnhandledPromiseRejectionWarning: TypeError: Cannot read properties of undefined (reading 'userId')\n  at processPayment (/app/src/services/paymentService.js:45:23)\n  at async PaymentController.charge (/app/src/controllers/paymentController.js:28:5)`,
    },
    {
      id: 'memory-leak',
      label: 'Memory Heap OOM',
      serviceName: 'analytics-service',
      log: `FATAL ERROR: CALL_AND_RETRY_LAST Allocation failed - JavaScript heap out of memory\nWriting V8 crash log to file: /app/v8.log\n<--- Last few GCs --->\n[3842:0x5c33740] 120389 ms: Mark-Sweep 1982.0 (2000.0) -> 1981.0 (2000.0) MB`,
    },
  ];

  res.status(200).json({ success: true, data: presets });
});

module.exports = router;
