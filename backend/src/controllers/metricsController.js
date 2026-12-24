/**
 * Resilify AI - Metrics & Telemetry Controller (CommonJS, v2)
 * Serves aggregated MongoDB incident telemetry and curated presets.
 */
'use strict';

const Incident = require('../models/Incident');
const { isDBConnected } = require('../config/db');
const { INCIDENT_PRESETS } = require('../data/presets');

/**
 * GET /api/metrics (Public aggregated telemetry)
 */
const getSystemMetrics = async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      return res.status(200).json({
        success: true,
        metrics: {
          totalIncidents: 0,
          resolvedIncidents: 0,
          openIncidents: 0,
          investigatingIncidents: 0,
          ignoredIncidents: 0,
          resolutionRate: '0.0%',
          avgConfidenceScore: 0,
          avgPipelineLatencyMs: 0,
          bySeverity: {},
          systemStatus: 'DEGRADED',
          timestamp: new Date().toISOString(),
        },
      });
    }

    const [statusAgg, severityAgg, perfAgg] = await Promise.all([
      Incident.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Incident.aggregate([{ $group: { _id: '$severity', count: { $sum: 1 } } }]),
      Incident.aggregate([
        {
          $group: {
            _id: null,
            totalIncidents: { $sum: 1 },
            avgConfidence: { $avg: '$confidenceScore' },
            avgPipelineLatencyMs: { $avg: '$stageLatencies.totalMs' },
          },
        },
      ]),
    ]);

    const statusCounts = Object.fromEntries(statusAgg.map((s) => [s._id, s.count]));
    const bySeverity = Object.fromEntries(severityAgg.map((s) => [s._id, s.count]));
    const summary = perfAgg[0] || {
      totalIncidents: 0,
      avgConfidence: 0,
      avgPipelineLatencyMs: 0,
    };

    const totalIncidents = summary.totalIncidents || 0;
    const resolvedIncidents = statusCounts.RESOLVED || 0;
    const openIncidents = statusCounts.OPEN || 0;
    const investigatingIncidents = statusCounts.INVESTIGATING || 0;
    const ignoredIncidents = statusCounts.IGNORED || 0;

    const resolutionRatePct =
      totalIncidents > 0 ? ((resolvedIncidents / totalIncidents) * 100).toFixed(1) : '0.0';

    return res.status(200).json({
      success: true,
      metrics: {
        totalIncidents,
        resolvedIncidents,
        openIncidents,
        investigatingIncidents,
        ignoredIncidents,
        resolutionRate: `${resolutionRatePct}%`,
        avgConfidenceScore: Number((summary.avgConfidence || 0).toFixed(2)),
        avgPipelineLatencyMs: Math.round(summary.avgPipelineLatencyMs || 0),
        bySeverity,
        systemStatus: 'HEALTHY',
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/metrics/summary (Authenticated per-user dashboard metrics)
 */
const getUserMetricsSummary = async (req, res, next) => {
  try {
    const userId = req.user._id;

    const [total, bySeverity, byStatus, perfStats, topServices] = await Promise.all([
      Incident.countDocuments({ userId }),
      Incident.aggregate([
        { $match: { userId } },
        { $group: { _id: '$severity', count: { $sum: 1 } } },
      ]),
      Incident.aggregate([
        { $match: { userId } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      Incident.aggregate([
        { $match: { userId } },
        {
          $group: {
            _id: null,
            avgConfidence: { $avg: '$confidenceScore' },
            avgLatencyMs: { $avg: '$stageLatencies.totalMs' },
          },
        },
      ]),
      Incident.aggregate([
        { $match: { userId } },
        { $group: { _id: '$serviceName', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 },
      ]),
    ]);

    const statusMap = Object.fromEntries(byStatus.map((s) => [s._id, s.count]));
    const resolved = statusMap.RESOLVED || 0;
    const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 0;
    const perf = perfStats[0] || {};

    return res.status(200).json({
      success: true,
      data: {
        total,
        bySeverity: Object.fromEntries(bySeverity.map((s) => [s._id, s.count])),
        byStatus: statusMap,
        resolutionRate,
        avgConfidenceScore: Number((perf.avgConfidence || 0).toFixed(1)),
        avgPipelineLatencyMs: Math.round(perf.avgLatencyMs || 0),
        topServices: topServices.map((s) => ({ serviceName: s._id, count: s.count })),
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/metrics/presets
 */
const getPresets = (req, res) => {
  return res.status(200).json({
    success: true,
    data: INCIDENT_PRESETS,
  });
};

module.exports = {
  getSystemMetrics,
  getUserMetricsSummary,
  getPresets,
};
