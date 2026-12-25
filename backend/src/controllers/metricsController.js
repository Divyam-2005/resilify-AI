/**
 * Resilify AI - Metrics & Telemetry Controller (CommonJS, v2)
 * Serves aggregated MongoDB incident telemetry, stage latencies, sandbox pass rates,
 * 7-day resolution trends, and curated crash presets.
 */
'use strict';

const Incident = require('../models/Incident');
const { isDBConnected, isLocalStorageMode } = require('../config/db');
const localStore = require('../storage/localStore');
const { INCIDENT_PRESETS } = require('../data/presets');

/**
 * Builds a complete 7-day chronological trend array, zero-filling days without incidents.
 */
const buildSevenDayTrend = (dailyRows = []) => {
  const byDate = new Map(dailyRows.map((row) => [row._id, row]));
  const days = [];
  const now = new Date();

  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    const row = byDate.get(key);
    days.push({
      date: key,
      label,
      total: row ? row.total : 0,
      resolved: row ? row.resolved : 0,
      open: row ? row.open : 0,
    });
  }

  return days;
};

const buildEmptyMetricsPayload = (systemStatus = 'DEGRADED') => ({
  totalIncidents: 0,
  resolvedIncidents: 0,
  openIncidents: 0,
  investigatingIncidents: 0,
  ignoredIncidents: 0,
  resolutionRate: '0.0%',
  resolutionRateNumeric: 0,
  avgConfidenceScore: 0,
  avgPipelineLatencyMs: 0,
  sandboxVerifiedCount: 0,
  sandboxPassedCount: 0,
  sandboxVerificationRate: 0,
  avgStageLatencies: {
    parserMs: 0,
    rcaMs: 0,
    patchMs: 0,
    sandboxMs: 0,
    persistenceMs: 0,
    totalMs: 0,
  },
  bySeverity: {},
  byStatus: {},
  resolutionTrend: buildSevenDayTrend([]),
  topServices: [],
  modelBreakdown: [],
  systemStatus,
  timestamp: new Date().toISOString(),
});

/**
 * Shared MongoDB aggregation pipeline used for both fleet-wide and user-scoped telemetry.
 */
const aggregateTelemetry = async (matchFilter = {}) => {
  if (isLocalStorageMode()) {
    return localStore.aggregateTelemetry(matchFilter);
  }

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 6);
  sevenDaysAgo.setUTCHours(0, 0, 0, 0);

  const matchStage = Object.keys(matchFilter).length > 0 ? [{ $match: matchFilter }] : [];

  const [statusAgg, severityAgg, perfAgg, sandboxAgg, trendAgg, topServices, modelAgg] =
    await Promise.all([
      Incident.aggregate([...matchStage, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      Incident.aggregate([...matchStage, { $group: { _id: '$severity', count: { $sum: 1 } } }]),
      Incident.aggregate([
        ...matchStage,
        {
          $group: {
            _id: null,
            totalIncidents: { $sum: 1 },
            avgConfidence: { $avg: '$confidenceScore' },
            avgParserMs: { $avg: '$stageLatencies.parserMs' },
            avgRcaMs: { $avg: '$stageLatencies.rcaMs' },
            avgPatchMs: { $avg: '$stageLatencies.patchMs' },
            avgSandboxMs: { $avg: '$stageLatencies.sandboxMs' },
            avgPersistenceMs: { $avg: '$stageLatencies.persistenceMs' },
            avgTotalMs: { $avg: '$stageLatencies.totalMs' },
          },
        },
      ]),
      Incident.aggregate([
        ...matchStage,
        { $match: { 'verificationResult.exitCode': { $ne: null } } },
        {
          $group: {
            _id: null,
            verified: { $sum: 1 },
            passed: {
              $sum: { $cond: [{ $eq: ['$verificationResult.success', true] }, 1, 0] },
            },
          },
        },
      ]),
      Incident.aggregate([
        { $match: { ...matchFilter, createdAt: { $gte: sevenDaysAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            total: { $sum: 1 },
            resolved: { $sum: { $cond: [{ $eq: ['$status', 'RESOLVED'] }, 1, 0] } },
            open: { $sum: { $cond: [{ $eq: ['$status', 'OPEN'] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Incident.aggregate([
        ...matchStage,
        { $group: { _id: '$serviceName', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 },
      ]),
      Incident.aggregate([
        ...matchStage,
        { $match: { modelUsed: { $nin: [null, ''] } } },
        {
          $group: {
            _id: '$modelUsed',
            count: { $sum: 1 },
            avgLatencyMs: { $avg: '$stageLatencies.totalMs' },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 5 },
      ]),
    ]);

  const byStatus = Object.fromEntries(statusAgg.map((s) => [s._id, s.count]));
  const bySeverity = Object.fromEntries(severityAgg.map((s) => [s._id, s.count]));
  const perf = perfAgg[0] || {};
  const sandbox = sandboxAgg[0] || { verified: 0, passed: 0 };

  const totalIncidents = perf.totalIncidents || 0;
  const resolvedIncidents = byStatus.RESOLVED || 0;
  const openIncidents = byStatus.OPEN || 0;
  const investigatingIncidents = byStatus.INVESTIGATING || 0;
  const ignoredIncidents = byStatus.IGNORED || 0;

  const resolutionRateNumeric =
    totalIncidents > 0 ? Number(((resolvedIncidents / totalIncidents) * 100).toFixed(1)) : 0;
  const sandboxVerificationRate =
    sandbox.verified > 0 ? Math.round((sandbox.passed / sandbox.verified) * 100) : 0;

  return {
    totalIncidents,
    resolvedIncidents,
    openIncidents,
    investigatingIncidents,
    ignoredIncidents,
    resolutionRate: `${resolutionRateNumeric.toFixed(1)}%`,
    resolutionRateNumeric,
    avgConfidenceScore: Number((perf.avgConfidence || 0).toFixed(1)),
    avgPipelineLatencyMs: Math.round(perf.avgTotalMs || 0),
    sandboxVerifiedCount: sandbox.verified || 0,
    sandboxPassedCount: sandbox.passed || 0,
    sandboxVerificationRate,
    avgStageLatencies: {
      parserMs: Math.round(perf.avgParserMs || 0),
      rcaMs: Math.round(perf.avgRcaMs || 0),
      patchMs: Math.round(perf.avgPatchMs || 0),
      sandboxMs: Math.round(perf.avgSandboxMs || 0),
      persistenceMs: Math.round(perf.avgPersistenceMs || 0),
      totalMs: Math.round(perf.avgTotalMs || 0),
    },
    bySeverity,
    byStatus,
    resolutionTrend: buildSevenDayTrend(trendAgg),
    topServices: topServices.map((s) => ({ serviceName: s._id, count: s.count })),
    modelBreakdown: modelAgg.map((m) => ({
      model: m._id,
      count: m.count,
      avgLatencyMs: Math.round(m.avgLatencyMs || 0),
    })),
    systemStatus: 'HEALTHY',
    timestamp: new Date().toISOString(),
  };
};

/**
 * GET /api/metrics (Public aggregated telemetry)
 */
const getSystemMetrics = async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      return res.status(200).json({
        success: true,
        metrics: buildEmptyMetricsPayload('DEGRADED'),
      });
    }

    const metrics = await aggregateTelemetry({});
    return res.status(200).json({ success: true, metrics });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/metrics/summary (Authenticated per-user telemetry dashboard)
 */
const getUserMetricsSummary = async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      const empty = buildEmptyMetricsPayload('DEGRADED');
      return res.status(200).json({
        success: true,
        data: {
          total: 0,
          resolved: 0,
          resolutionRate: 0,
          ...empty,
        },
      });
    }

    const telemetry = await aggregateTelemetry({ userId: req.user._id });

    return res.status(200).json({
      success: true,
      data: {
        total: telemetry.totalIncidents,
        resolved: telemetry.resolvedIncidents,
        bySeverity: telemetry.bySeverity,
        byStatus: telemetry.byStatus,
        resolutionRate: Math.round(telemetry.resolutionRateNumeric),
        avgConfidenceScore: telemetry.avgConfidenceScore,
        avgPipelineLatencyMs: telemetry.avgPipelineLatencyMs,
        sandboxVerifiedCount: telemetry.sandboxVerifiedCount,
        sandboxPassedCount: telemetry.sandboxPassedCount,
        sandboxVerificationRate: telemetry.sandboxVerificationRate,
        avgStageLatencies: telemetry.avgStageLatencies,
        resolutionTrend: telemetry.resolutionTrend,
        topServices: telemetry.topServices,
        modelBreakdown: telemetry.modelBreakdown,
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
