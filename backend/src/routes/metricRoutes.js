/**
 * Resilify AI - Metrics & Presets Routes
 */
const express = require('express');
const Incident = require('../models/Incident');
const { protect } = require('../middleware/auth');

const router = express.Router();

/**
 * GET /api/metrics (PUBLIC TELEMETRY)
 * Accessible without JWT so health monitors & browser checks can read it.
 */
router.get('/', async (req, res, next) => {
  try {
    const totalIncidents = await Incident.countDocuments();
    const resolvedIncidents = await Incident.countDocuments({ status: 'RESOLVED' });
    const openIncidents = await Incident.countDocuments({ status: 'OPEN' });
    const investigatingIncidents = await Incident.countDocuments({ status: 'INVESTIGATING' });

    const resolutionRate = totalIncidents > 0
      ? ((resolvedIncidents / totalIncidents) * 100).toFixed(1)
      : 0;

    const confidenceStats = await Incident.aggregate([
      { $match: { confidenceScore: { $ne: null } } },
      { $group: { _id: null, avgConfidence: { $avg: '$confidenceScore' } } }
    ]);

    const avgConfidence = confidenceStats.length > 0
      ? confidenceStats[0].avgConfidence.toFixed(2)
      : 0;

    return res.status(200).json({
      success: true,
      metrics: {
        totalIncidents,
        resolvedIncidents,
        openIncidents,
        investigatingIncidents,
        resolutionRate: `${resolutionRate}%`,
        avgConfidenceScore: Number(avgConfidence),
        systemStatus: 'HEALTHY',
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    next(error);
  }
});

// All routes declared below this line will require JWT authentication
router.use(protect);

/**
 * GET /api/metrics/summary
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
 * GET /api/presets
 */
router.get('/presets', async (req, res) => {
  const presets = [
    {
      id: 'mongo-timeout',
      label: 'MongoDB ETIMEDOUT',
      serviceName: 'user-service',
      log: `MongooseServerSelectionError: connect ETIMEDOUT\n  at new MongooseServerSelectionError (node_modules/mongoose/lib/error/serverSelection.js:24:11)`,
    },
    {
      id: 'jwt-expired',
      label: 'JWT TokenExpiredError',
      serviceName: 'auth-service',
      log: `JsonWebTokenError: jwt expired\n  at /jwt/sign.js:89:21\n  at /app/src/middleware/auth.js:14:5`,
    },
    {
      id: 'unhandled-rejection',
      label: 'UnhandledPromiseRejection',
      serviceName: 'payment-service',
      log: `UnhandledPromiseRejectionWarning: TypeError: Cannot read properties of undefined (reading 'userId')`,
    },
    {
      id: 'memory-leak',
      label: 'Memory Heap OOM',
      serviceName: 'analytics-service',
      log: `FATAL ERROR: CALL_AND_RETRY_LAST Allocation failed - JavaScript heap out of memory`,
    },
  ];

  res.status(200).json({ success: true, data: presets });
});

module.exports = router;