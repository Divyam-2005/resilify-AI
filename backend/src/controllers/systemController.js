/**
 * Resilify AI - System Health & Dual-Mode AI Discovery Controller
 * GET /api/system/health
 */
'use strict';

const { connectDB, isDBConnected, getMongoHealth } = require('../config/db');
const { resolveAiProvider } = require('../services/localAiService');
const { getActiveRunCount } = require('../services/pipelineRegistry');

const getSystemHealth = async (req, res, next) => {
  try {
    // On cold Vercel invocations, lazily establish cached Atlas connection before probing
    if (!isDBConnected() && (process.env.MONGODB_URI || process.env.MONGO_URI)) {
      await connectDB();
    }

    const [mongodb, aiRuntime] = await Promise.all([
      getMongoHealth(2000),
      resolveAiProvider({ timeoutMs: 1500 }),
    ]);

    const aiLive = aiRuntime.mode === 'ollama' || aiRuntime.mode === 'cloud';
    const status = mongodb.connected && aiLive ? 'ok' : 'degraded';

    return res.status(200).json({
      status,
      service: 'Resilify AI Backend',
      version: '2.0.0',
      environment: process.env.NODE_ENV || 'development',
      vercel: Boolean(process.env.VERCEL),
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      activePipelines: getActiveRunCount(),
      runtime: {
        mode: aiRuntime.mode,
        providerLabel: aiRuntime.providerLabel,
        activeModel: aiRuntime.activeModel,
        configuredProvider: aiRuntime.configuredProvider,
      },
      mongodb,
      ollama: aiRuntime.ollama,
      cloud: aiRuntime.cloud,
    });
  } catch (err) {
    return next(err);
  }
};

module.exports = { getSystemHealth };
