/**
 * Resilify AI - System Health & Dynamic Ollama Discovery Controller
 * GET /api/system/health
 */
'use strict';

const { getMongoHealth } = require('../config/db');
const { discoverOllama } = require('../services/localAiService');
const { getActiveRunCount } = require('../services/pipelineRegistry');

const getSystemHealth = async (req, res, next) => {
  try {
    const [mongodb, ollama] = await Promise.all([
      getMongoHealth(2000),
      discoverOllama(2500),
    ]);

    const status = mongodb.connected && ollama.connected ? 'ok' : 'degraded';

    return res.status(200).json({
      status,
      service: 'Resilify AI Backend',
      version: '2.0.0',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      activePipelines: getActiveRunCount(),
      mongodb,
      ollama,
    });
  } catch (err) {
    return next(err);
  }
};

module.exports = { getSystemHealth };
