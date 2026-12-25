/**
 * Resilify AI - System Health, Dual-Mode Discovery & BYOK Cloud Key Verification
 * GET  /api/system/health
 * POST /api/system/verify-cloud
 */
'use strict';

const {
  connectDB,
  isDBConnected,
  getMongoHealth,
  getStorageMode,
  isLocalStorageMode,
} = require('../config/db');
const {
  resolveAiProvider,
  verifyCloudCredentials,
  CLOUD_PROVIDER_PRESETS,
  createAbortError,
} = require('../services/localAiService');
const { getActiveRunCount } = require('../services/pipelineRegistry');
const AppError = require('../utils/AppError');

const getSystemHealth = async (req, res, next) => {
  try {
    if (!isLocalStorageMode() && !isDBConnected() && (process.env.MONGODB_URI || process.env.MONGO_URI)) {
      await connectDB();
    }

    const [mongodb, aiRuntime] = await Promise.all([
      getMongoHealth(2000),
      resolveAiProvider({ timeoutMs: 1500 }),
    ]);

    const storageMode = mongodb.mode || getStorageMode();
    const aiLive = aiRuntime.mode === 'ollama' || aiRuntime.mode === 'cloud';
    const status = mongodb.connected && aiLive ? 'ok' : 'degraded';

    return res.status(200).json({
      status,
      service: 'Resilify AI Backend',
      version: '2.0.0',
      environment: process.env.NODE_ENV || 'development',
      vercel: Boolean(process.env.VERCEL),
      desktop: Boolean(process.env.RESILIFY_ELECTRON === '1' || process.versions?.electron),
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      activePipelines: getActiveRunCount(),
      runtime: {
        mode: aiRuntime.mode,
        providerLabel: aiRuntime.providerLabel,
        activeModel: aiRuntime.activeModel,
        configuredProvider: aiRuntime.configuredProvider,
      },
      storage: {
        mode: storageMode,
        connected: Boolean(mongodb.connected),
        label: storageMode === 'local-file' ? 'Local Workspace' : 'MongoDB',
        state: mongodb.state,
        latencyMs: mongodb.latencyMs ?? null,
        ...(storageMode === 'local-file'
          ? { dataDir: mongodb.dataDir || null }
          : { host: mongodb.host || null, database: mongodb.database || null }),
      },
      mongodb,
      ollama: aiRuntime.ollama,
      cloud: {
        configured: aiRuntime.cloud.configured,
        providerLabel: aiRuntime.cloud.providerLabel,
        baseUrl: aiRuntime.cloud.baseUrl,
        model: aiRuntime.cloud.model,
        presets: Object.values(CLOUD_PROVIDER_PRESETS).map(({ id, label, defaultModel }) => ({
          id,
          label,
          defaultModel,
        })),
      },
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/system/verify-cloud
 * Verifies a user-supplied BYOK API key against the hardcoded HTTPS allowlist.
 * Never logs, persists, or echoes the raw key.
 */
const verifyCloudKey = async (req, res, next) => {
  const controller = new AbortController();
  const onDisconnect = () => {
    if (!res.writableEnded && !controller.signal.aborted) {
      controller.abort(createAbortError('Client disconnected during cloud verification'));
    }
  };
  req.on('aborted', onDisconnect);
  res.on('close', onDisconnect);

  try {
    const preset = String(req.headers['x-llm-preset'] || req.body?.preset || '').trim();
    const model = String(req.headers['x-llm-model'] || req.body?.model || '').trim();
    const apiKey = String(req.headers['x-llm-api-key'] || '').trim();

    if (!preset) {
      return next(new AppError('Provider preset is required.', 400, 'INVALID_PROVIDER_PRESET'));
    }
    if (!apiKey) {
      return next(
        new AppError('x-llm-api-key header is required for cloud verification.', 400, 'MISSING_API_KEY')
      );
    }

    const result = await verifyCloudCredentials({
      presetName: preset,
      model,
      apiKey,
      signal: controller.signal,
    });

    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  } finally {
    req.off('aborted', onDisconnect);
    res.off('close', onDisconnect);
  }
};

module.exports = { getSystemHealth, verifyCloudKey };
