/**
 * Resilify AI - Dual-Mode AI Service (v2 — Local Ollama + Cloud LLM + Secure Per-Request BYOK)
 *
 * Security & Architecture Guarantees:
 * - Hardcoded server-side HTTPS preset allowlist (`groq`, `openai`, `openrouter`, `gemini`)
 *   prevents SSRF — untrusted base URLs from headers/body are NEVER accepted.
 * - Per-request BYOK API keys (`x-llm-api-key`) live strictly in memory for the lifetime
 *   of a single request, never cached in shared client pools, never logged, never persisted.
 * - All upstream error messages are scrubbed before surfacing to error handlers or SSE.
 */
'use strict';

const OpenAI = require('openai');
const AppError = require('../utils/AppError');

const DEFAULT_OLLAMA_BASE_URL = 'http://localhost:11434/v1';
const DEFAULT_OLLAMA_MODEL = 'qwen2.5-coder:1.5b-instruct-q4_K_M';
const DEFAULT_OLLAMA_FALLBACK_MODEL = 'llama3.2:1b-instruct-q4_K_M';
const DEFAULT_OLLAMA_API_KEY = 'ollama';

const DEFAULT_CLOUD_BASE_URL = 'https://api.groq.com/openai/v1';
const DEFAULT_CLOUD_MODEL = 'llama-3.3-70b-versatile';

/**
 * Hardcoded HTTPS provider allowlist for BYOK requests (prevents SSRF).
 */
const CLOUD_PROVIDER_PRESETS = Object.freeze({
  groq: Object.freeze({
    id: 'groq',
    label: 'Groq Cloud',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
  }),
  openai: Object.freeze({
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
  }),
  openrouter: Object.freeze({
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct',
  }),
  gemini: Object.freeze({
    id: 'gemini',
    label: 'Gemini OpenAI API',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
  }),
});

const ALLOWED_PRESET_IDS = Object.freeze(Object.keys(CLOUD_PROVIDER_PRESETS));

// Shared client pool ONLY for server-configured env clients (NEVER caches per-request BYOK keys)
const _serverClients = new Map();

const sanitizeModelName = (name) => {
  if (!name || typeof name !== 'string') return '';
  return name.replace(/[\u2010-\u2015\u2212]/g, '-').trim().slice(0, 120);
};

/**
 * Scrubs any raw API keys or Bearer tokens from error strings before logging/returning.
 */
const sanitizeSecretText = (text, rawKey) => {
  let out = String(text || '');
  if (rawKey && typeof rawKey === 'string' && rawKey.length >= 6) {
    out = out.split(rawKey).join('[REDACTED_KEY]');
  }
  return out
    .replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, 'Bearer [REDACTED]')
    .replace(/\b(?:gsk|sk-or-v1|sk-proj|sk|AIza)[A-Za-z0-9_\-]{8,}\b/g, '[REDACTED_KEY]');
};

/**
 * Resolves a cloud preset name strictly against CLOUD_PROVIDER_PRESETS (SSRF-safe).
 */
const resolveCloudPreset = (presetName) => {
  const key = String(presetName || '').trim().toLowerCase();
  const preset = CLOUD_PROVIDER_PRESETS[key];
  if (!preset) {
    throw new AppError(
      `Unsupported cloud provider preset. Allowed presets: ${ALLOWED_PRESET_IDS.join(', ')}.`,
      400,
      'INVALID_PROVIDER_PRESET',
      { allowedPresets: ALLOWED_PRESET_IDS }
    );
  }
  return preset;
};

/**
 * Extracts and strictly validates optional per-request BYOK override headers.
 * Never reads API keys from query strings.
 */
const extractByokOverride = (req) => {
  const headers = (req && req.headers) || {};
  const rawProvider = String(headers['x-llm-provider'] || '').trim().toLowerCase();
  const rawPreset = String(headers['x-llm-preset'] || '').trim().toLowerCase();
  const rawModel = sanitizeModelName(headers['x-llm-model']);
  const rawApiKey = String(headers['x-llm-api-key'] || '').trim();

  let provider = null;
  if (rawProvider) {
    if (rawProvider === 'local' || rawProvider === 'ollama') {
      provider = 'ollama';
    } else if (rawProvider === 'cloud') {
      provider = 'cloud';
    } else if (rawProvider === 'auto') {
      provider = 'auto';
    } else {
      throw new AppError(
        `Invalid x-llm-provider header '${rawProvider}'. Expected local, ollama, cloud, or auto.`,
        400,
        'INVALID_LLM_PROVIDER'
      );
    }
  }

  let preset = null;
  if (rawPreset) {
    preset = resolveCloudPreset(rawPreset);
  }

  // Validate key format sanity (no whitespace/control characters)
  if (rawApiKey && /[\r\n\s]/.test(rawApiKey)) {
    throw new AppError('Invalid x-llm-api-key header format.', 400, 'INVALID_API_KEY_FORMAT');
  }

  if (!provider && !preset && !rawModel && !rawApiKey) {
    return null;
  }

  return {
    provider,
    preset,
    model: rawModel || null,
    apiKey: rawApiKey || null,
  };
};

const getConfiguredProviderMode = () => {
  const mode = String(process.env.LLM_PROVIDER || 'auto').trim().toLowerCase();
  if (mode === 'ollama' || mode === 'cloud' || mode === 'auto') return mode;
  return 'auto';
};

// ─── Local Ollama Config Helpers ──────────────────────────────────────────────

const getOllamaOpenAIBaseUrl = () => {
  const raw = (
    process.env.OLLAMA_BASE_URL ||
    process.env.LLM_BASE_URL ||
    DEFAULT_OLLAMA_BASE_URL
  ).trim();
  return raw.replace(/\/+$/, '');
};

const getOllamaNativeBaseUrl = () => getOllamaOpenAIBaseUrl().replace(/\/v1$/i, '');

const getConfiguredModel = () =>
  sanitizeModelName(process.env.OLLAMA_MODEL) ||
  (getConfiguredProviderMode() === 'ollama' ? sanitizeModelName(process.env.LLM_MODEL) : '') ||
  DEFAULT_OLLAMA_MODEL;

const getFallbackModel = () =>
  sanitizeModelName(process.env.LLM_FALLBACK_MODEL) || DEFAULT_OLLAMA_FALLBACK_MODEL;

// ─── Cloud OpenAI-Compatible Config Helpers ───────────────────────────────────

const getCloudApiBaseUrl = (override) => {
  if (override?.preset?.baseUrl) {
    return override.preset.baseUrl;
  }
  const raw = (process.env.LLM_API_BASE_URL || DEFAULT_CLOUD_BASE_URL).trim();
  return raw.replace(/\/+$/, '');
};

const hasServerCloudApiKey = () => {
  const raw = String(process.env.LLM_API_KEY || '').trim();
  if (!raw) return false;
  const lower = raw.toLowerCase();
  if (lower === 'ollama' || lower.includes('replace_me') || lower === 'your_api_key_here') {
    return false;
  }
  return true;
};

const hasCloudApiKey = (override) => Boolean(override?.apiKey) || hasServerCloudApiKey();

const getCloudModel = (override) =>
  sanitizeModelName(override?.model) ||
  override?.preset?.defaultModel ||
  sanitizeModelName(process.env.LLM_MODEL) ||
  DEFAULT_CLOUD_MODEL;

const inferCloudProviderLabel = (baseUrl = getCloudApiBaseUrl(), override) => {
  if (override?.preset?.label) return override.preset.label;
  const lower = String(baseUrl || '').toLowerCase();
  if (lower.includes('groq.com')) return 'Groq Cloud';
  if (lower.includes('openrouter.ai')) return 'OpenRouter';
  if (lower.includes('generativelanguage.googleapis.com')) return 'Gemini OpenAI API';
  if (lower.includes('api.openai.com')) return 'OpenAI';
  return 'Cloud LLM';
};

const getCloudInfo = (requestedModel, override) => {
  const baseUrl = getCloudApiBaseUrl(override);
  const model = sanitizeModelName(requestedModel) || getCloudModel(override);
  return {
    configured: hasCloudApiKey(override),
    byok: Boolean(override?.apiKey),
    providerLabel: inferCloudProviderLabel(baseUrl, override),
    baseUrl,
    model,
  };
};

const getModelChain = (requestedModel, provider = 'ollama', override = null) => {
  if (provider === 'cloud') {
    const primary = sanitizeModelName(requestedModel) || getCloudModel(override);
    return [primary];
  }

  const primary = sanitizeModelName(requestedModel) || sanitizeModelName(override?.model) || getConfiguredModel();
  const fallback = getFallbackModel();
  const chain = [primary];
  if (fallback && fallback !== primary) {
    chain.push(fallback);
  }
  return chain;
};

const isAbortError = (err, signal) => {
  if (signal && signal.aborted) return true;
  if (!err) return false;
  return (
    err.name === 'AbortError' ||
    err.name === 'APIUserAbortError' ||
    err.code === 'ABORT_ERR' ||
    /aborted/i.test(err.message || '')
  );
};

const createAbortError = (reason = 'Operation aborted') => {
  const err = new Error(typeof reason === 'string' ? reason : 'Operation aborted');
  err.name = 'AbortError';
  return err;
};

/**
 * Returns an OpenAI SDK client.
 * Per-request BYOK keys ALWAYS create an ephemeral uncached instance to guarantee isolation.
 */
const getClient = (provider = 'ollama', override = null) => {
  const isCloud = provider === 'cloud';
  const timeout = parseInt(process.env.LLM_TIMEOUT_MS, 10) || (isCloud ? 45000 : 90000);

  if (isCloud && override?.apiKey) {
    return new OpenAI({
      baseURL: getCloudApiBaseUrl(override),
      apiKey: override.apiKey,
      timeout,
      maxRetries: 0,
    });
  }

  const baseURL = isCloud ? getCloudApiBaseUrl(override) : getOllamaOpenAIBaseUrl();
  const apiKey = isCloud ? String(process.env.LLM_API_KEY || '').trim() : DEFAULT_OLLAMA_API_KEY;
  const cacheKey = `${provider}|${baseURL}|${timeout}|${Boolean(apiKey)}`;

  if (!_serverClients.has(cacheKey)) {
    _serverClients.set(
      cacheKey,
      new OpenAI({
        baseURL,
        apiKey,
        timeout,
        maxRetries: 0,
      })
    );
  }

  return _serverClients.get(cacheKey);
};

const createTimeoutSignal = (timeoutMs, externalSignal) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(createAbortError('Request timed out')), timeoutMs);

  const onExternalAbort = () => {
    clearTimeout(timer);
    controller.abort(externalSignal.reason || createAbortError('Request aborted by caller'));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const cleanup = () => {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  };

  return { signal: controller.signal, cleanup };
};

// ─── Dynamic Ollama Discovery (/api/tags) ─────────────────────────────────────

const discoverOllama = async (timeoutMs = 1500, externalSignal) => {
  const nativeBaseUrl = getOllamaNativeBaseUrl();
  const configuredModel = getConfiguredModel();
  const fallbackModel = getFallbackModel();

  if (process.env.VERCEL) {
    return {
      connected: false,
      baseUrl: nativeBaseUrl,
      configuredModel,
      fallbackModel,
      models: [],
      latencyMs: null,
      error: 'Local Ollama probe skipped on Vercel serverless runtime.',
    };
  }

  const tagsUrl = `${nativeBaseUrl}/api/tags`;
  const start = Date.now();
  const { signal, cleanup } = createTimeoutSignal(timeoutMs, externalSignal);

  try {
    const response = await fetch(tagsUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!response.ok) {
      return {
        connected: false,
        baseUrl: nativeBaseUrl,
        configuredModel,
        fallbackModel,
        models: [],
        latencyMs: Date.now() - start,
        error: `Ollama returned HTTP ${response.status}`,
      };
    }

    const payload = await response.json();
    const rawModels = Array.isArray(payload.models) ? payload.models : [];
    const models = rawModels.map((m) => ({
      name: m.name || m.model,
      size: m.size ?? null,
      parameterSize: m.details?.parameter_size || null,
      quantization: m.details?.quantization_level || null,
      modifiedAt: m.modified_at || null,
    }));

    return {
      connected: true,
      baseUrl: nativeBaseUrl,
      configuredModel,
      fallbackModel,
      models,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    if (externalSignal && externalSignal.aborted) {
      throw createAbortError(externalSignal.reason);
    }
    return {
      connected: false,
      baseUrl: nativeBaseUrl,
      configuredModel,
      fallbackModel,
      models: [],
      latencyMs: Date.now() - start,
      error:
        err.name === 'AbortError'
          ? `Ollama health probe timed out after ${timeoutMs}ms`
          : err.message,
    };
  } finally {
    cleanup();
  }
};

/**
 * Resolves the active AI runtime (`ollama` | `cloud` | `demo`), honoring optional
 * per-request BYOK overrides without mutating global server state.
 */
const resolveAiProvider = async ({
  requestedModel,
  timeoutMs = 1500,
  override = null,
  signal,
} = {}) => {
  const configuredProvider = override?.provider || getConfiguredProviderMode();
  const isVercel = Boolean(process.env.VERCEL);
  const effectiveModelReq = requestedModel || override?.model || null;
  const cloud = getCloudInfo(effectiveModelReq, override);

  const shouldProbeOllama = !isVercel && configuredProvider !== 'cloud';
  const ollama = shouldProbeOllama
    ? await discoverOllama(timeoutMs, signal)
    : {
        connected: false,
        baseUrl: getOllamaNativeBaseUrl(),
        configuredModel: getConfiguredModel(),
        fallbackModel: getFallbackModel(),
        models: [],
        latencyMs: null,
        error: isVercel ? 'Skipped on Vercel serverless runtime.' : 'Disabled by cloud provider mode.',
      };

  // 1. Explicit Ollama / Local mode
  if (configuredProvider === 'ollama') {
    if (ollama.connected) {
      const discoveredFirst = ollama.models[0]?.name;
      return {
        mode: 'ollama',
        providerLabel: 'Local Ollama',
        activeModel: sanitizeModelName(effectiveModelReq) || discoveredFirst || ollama.configuredModel,
        configuredProvider,
        isVercel,
        byok: false,
        ollama,
        cloud,
      };
    }
    return {
      mode: 'demo',
      providerLabel: 'Demo Simulator',
      activeModel: 'demo-simulator',
      configuredProvider,
      isVercel,
      byok: false,
      ollama,
      cloud,
    };
  }

  // 2. Explicit Cloud mode (BYOK header key OR server env key)
  if (configuredProvider === 'cloud') {
    if (cloud.configured) {
      return {
        mode: 'cloud',
        providerLabel: cloud.byok ? `${cloud.providerLabel} (BYOK)` : cloud.providerLabel,
        activeModel: cloud.model,
        configuredProvider,
        isVercel,
        byok: cloud.byok,
        ollama,
        cloud,
      };
    }
    return {
      mode: 'demo',
      providerLabel: 'Demo Simulator',
      activeModel: 'demo-simulator',
      configuredProvider,
      isVercel,
      byok: false,
      ollama,
      cloud,
    };
  }

  // 3. Auto mode: Local Ollama (when local & reachable) -> Cloud LLM -> Demo fallback
  if (!isVercel && ollama.connected) {
    const discoveredFirst = ollama.models[0]?.name;
    return {
      mode: 'ollama',
      providerLabel: 'Local Ollama',
      activeModel: sanitizeModelName(effectiveModelReq) || discoveredFirst || ollama.configuredModel,
      configuredProvider,
      isVercel,
      byok: false,
      ollama,
      cloud,
    };
  }

  if (cloud.configured) {
    return {
      mode: 'cloud',
      providerLabel: cloud.byok ? `${cloud.providerLabel} (BYOK)` : cloud.providerLabel,
      activeModel: cloud.model,
      configuredProvider,
      isVercel,
      byok: cloud.byok,
      ollama,
      cloud,
    };
  }

  return {
    mode: 'demo',
    providerLabel: 'Demo Simulator',
    activeModel: 'demo-simulator',
    configuredProvider,
    isVercel,
    byok: false,
    ollama,
    cloud,
  };
};

/**
 * Verifies a BYOK Cloud API key against the hardcoded preset's `/models` endpoint
 * (falling back to a 1-token chat completion check if `/models` isn't supported).
 * Never logs or returns the raw API key.
 */
const verifyCloudCredentials = async ({ presetName, model, apiKey, signal }) => {
  const preset = resolveCloudPreset(presetName);
  const chosenModel = sanitizeModelName(model) || preset.defaultModel;
  const trimmedKey = String(apiKey || '').trim();

  if (!trimmedKey || /[\r\n\s]/.test(trimmedKey)) {
    throw new AppError('A valid Cloud API key is required.', 400, 'INVALID_API_KEY_FORMAT');
  }

  const { signal: probeSignal, cleanup } = createTimeoutSignal(6500, signal);

  try {
    // 1. Lightweight /models GET probe (zero token cost)
    const modelsRes = await fetch(`${preset.baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${trimmedKey}`,
        Accept: 'application/json',
      },
      signal: probeSignal,
    });

    if (modelsRes.ok) {
      return {
        ok: true,
        preset: preset.id,
        providerLabel: preset.label,
        model: chosenModel,
      };
    }

    if (modelsRes.status === 401 || modelsRes.status === 403) {
      throw new AppError(
        `${preset.label} rejected the provided API key (HTTP ${modelsRes.status}).`,
        401,
        'INVALID_CLOUD_API_KEY'
      );
    }

    // 2. Some OpenAI-compatible endpoints restrict /models — fallback to 1-token probe
    if (modelsRes.status === 404 || modelsRes.status === 405) {
      const chatRes = await fetch(`${preset.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${trimmedKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: chosenModel,
          max_tokens: 1,
          temperature: 0,
          messages: [{ role: 'user', content: 'ok' }],
        }),
        signal: probeSignal,
      });

      if (chatRes.ok) {
        return {
          ok: true,
          preset: preset.id,
          providerLabel: preset.label,
          model: chosenModel,
        };
      }

      if (chatRes.status === 401 || chatRes.status === 403) {
        throw new AppError(
          `${preset.label} rejected the provided API key (HTTP ${chatRes.status}).`,
          401,
          'INVALID_CLOUD_API_KEY'
        );
      }

      throw new AppError(
        `${preset.label} verification failed with HTTP ${chatRes.status}.`,
        502,
        'CLOUD_PROVIDER_ERROR'
      );
    }

    throw new AppError(
      `${preset.label} returned HTTP ${modelsRes.status} during verification.`,
      502,
      'CLOUD_PROVIDER_ERROR'
    );
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (isAbortError(err, signal)) throw createAbortError('Cloud verification aborted');
    throw new AppError(
      `Unable to reach ${preset.label}: ${sanitizeSecretText(err.message, trimmedKey)}`,
      502,
      'CLOUD_PROVIDER_UNREACHABLE'
    );
  } finally {
    cleanup();
  }
};

const checkLLMHealth = async (signal) => {
  const resolved = await resolveAiProvider({ signal });
  return resolved.mode === 'ollama' || resolved.mode === 'cloud';
};

// ─── JSON Extraction Helper ───────────────────────────────────────────────────

const extractJSON = (text) => {
  if (!text || typeof text !== 'string') return null;

  const cleaned = text
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();

  try {
    const direct = JSON.parse(cleaned);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct;
    }
  } catch {
    // Fall through to balanced-brace scanner
  }

  const startIdx = cleaned.indexOf('{');
  if (startIdx === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = startIdx; i < cleaned.length; i += 1) {
    const ch = cleaned[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        const candidate = cleaned.slice(startIdx, i + 1);
        try {
          return JSON.parse(candidate);
        } catch {
          return null;
        }
      }
    }
  }

  return null;
};

// ─── Non-Streaming Completion (Dual-Mode + BYOK + Failover + Abort) ───────────

const generateCompletion = async ({
  systemPrompt,
  userPrompt,
  model,
  provider = 'ollama',
  override = null,
  maxTokens = 512,
  temperature = 0.1,
  jsonMode = false,
  signal,
}) => {
  if (signal && signal.aborted) {
    throw createAbortError(signal.reason);
  }

  const ai = getClient(provider, override);
  const candidates = getModelChain(model, provider, override);
  let lastError = null;

  for (let i = 0; i < candidates.length; i += 1) {
    const chosenModel = candidates[i];
    if (signal && signal.aborted) {
      throw createAbortError(signal.reason);
    }

    const requestBody = {
      model: chosenModel,
      temperature,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    };

    if (jsonMode && provider === 'cloud') {
      requestBody.response_format = { type: 'json_object' };
    }

    try {
      const response = await ai.chat.completions.create(
        requestBody,
        signal ? { signal } : undefined
      );

      const text = response.choices?.[0]?.message?.content || '';
      return { text, modelUsed: chosenModel };
    } catch (err) {
      if (isAbortError(err, signal)) {
        throw createAbortError(signal?.reason || err.message);
      }

      if (requestBody.response_format && err.status === 400) {
        try {
          delete requestBody.response_format;
          const retryRes = await ai.chat.completions.create(
            requestBody,
            signal ? { signal } : undefined
          );
          return { text: retryRes.choices?.[0]?.message?.content || '', modelUsed: chosenModel };
        } catch (retryErr) {
          if (isAbortError(retryErr, signal)) {
            throw createAbortError(signal?.reason || retryErr.message);
          }
          lastError = new Error(sanitizeSecretText(retryErr.message, override?.apiKey));
        }
      } else {
        lastError = new Error(sanitizeSecretText(err.message, override?.apiKey));
      }

      if (i < candidates.length - 1) {
        console.warn(
          `[AiService] Model '${chosenModel}' failed (${lastError.message}); falling back to '${candidates[i + 1]}'.`
        );
      }
    }
  }

  throw lastError || new Error(`All configured ${provider} models failed.`);
};

// ─── Zod-Validated Structured JSON + Single Targeted Repair Retry ─────────────

const repairJSONWithModel = async ({
  invalidText,
  validationErrors,
  schemaHint,
  model,
  provider = 'ollama',
  override = null,
  maxTokens,
  signal,
}) => {
  const repairSystemPrompt = `You are a strict JSON repair utility.
Fix the malformed JSON output below so it strictly matches the required schema.
Output ONLY a single valid JSON object. No markdown fences, no commentary.`;

  const repairUserPrompt = `Required Schema:
${schemaHint}

Validation Errors:
${validationErrors}

Malformed Output to Repair:
${String(invalidText || '').slice(0, 3000)}

Return ONLY the corrected JSON object.`;

  return generateCompletion({
    systemPrompt: repairSystemPrompt,
    userPrompt: repairUserPrompt,
    model,
    provider,
    override,
    maxTokens,
    temperature: 0.0,
    jsonMode: provider === 'cloud',
    signal,
  });
};

const generateStructuredJSON = async ({
  systemPrompt,
  userPrompt,
  schema,
  schemaHint,
  model,
  provider = 'ollama',
  override = null,
  maxTokens = 512,
  temperature = 0.1,
  signal,
}) => {
  const initial = await generateCompletion({
    systemPrompt,
    userPrompt,
    model,
    provider,
    override,
    maxTokens,
    temperature,
    jsonMode: provider === 'cloud',
    signal,
  });

  const firstObj = extractJSON(initial.text);
  const firstCheck = firstObj ? schema.safeParse(firstObj) : null;

  if (firstCheck && firstCheck.success) {
    return {
      data: firstCheck.data,
      modelUsed: initial.modelUsed,
      repaired: false,
    };
  }

  const issueSummary = firstCheck
    ? firstCheck.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`).join('; ')
    : 'Response did not contain a parseable JSON object.';

  console.warn(
    `[AiService] Structured JSON validation failed (${issueSummary}); running single targeted repair retry.`
  );

  const repairedResp = await repairJSONWithModel({
    invalidText: initial.text,
    validationErrors: issueSummary,
    schemaHint,
    model: initial.modelUsed,
    provider,
    override,
    maxTokens,
    signal,
  });

  const repairedObj = extractJSON(repairedResp.text);
  const secondCheck = repairedObj ? schema.safeParse(repairedObj) : null;

  if (secondCheck && secondCheck.success) {
    return {
      data: secondCheck.data,
      modelUsed: repairedResp.modelUsed,
      repaired: true,
    };
  }

  const retryIssues = secondCheck
    ? secondCheck.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`).join('; ')
    : 'Repaired response was still not valid JSON.';

  throw new Error(`Structured JSON validation failed after repair retry: ${retryIssues}`);
};

// ─── Streaming Completion (Delta-Only, Dual-Mode, BYOK, Failover & Abort) ─────

const streamCompletion = async ({
  systemPrompt,
  userPrompt,
  model,
  provider = 'ollama',
  override = null,
  maxTokens = 1024,
  temperature = 0.2,
  onDelta,
  signal,
}) => {
  if (signal && signal.aborted) {
    throw createAbortError(signal.reason);
  }

  const ai = getClient(provider, override);
  const candidates = getModelChain(model, provider, override);
  let lastError = null;

  for (let i = 0; i < candidates.length; i += 1) {
    const chosenModel = candidates[i];
    if (signal && signal.aborted) {
      throw createAbortError(signal.reason);
    }

    let emittedAny = false;
    let fullText = '';

    try {
      const stream = await ai.chat.completions.create(
        {
          model: chosenModel,
          temperature,
          max_tokens: maxTokens,
          stream: true,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        },
        signal ? { signal } : undefined
      );

      for await (const chunk of stream) {
        if (signal && signal.aborted) {
          throw createAbortError(signal.reason);
        }

        const delta = chunk.choices?.[0]?.delta?.content || '';
        if (!delta) continue;

        emittedAny = true;
        fullText += delta;

        if (typeof onDelta === 'function') {
          onDelta(delta);
        }
      }

      return { text: fullText, modelUsed: chosenModel };
    } catch (err) {
      if (isAbortError(err, signal)) {
        throw createAbortError(signal?.reason || err.message);
      }
      lastError = new Error(sanitizeSecretText(err.message, override?.apiKey));
      if (!emittedAny && i < candidates.length - 1) {
        console.warn(
          `[AiService] Stream model '${chosenModel}' failed (${lastError.message}); falling back to '${candidates[i + 1]}'.`
        );
        continue;
      }
      throw lastError;
    }
  }

  throw lastError || new Error(`All configured ${provider} streaming models failed.`);
};

module.exports = {
  DEFAULT_OLLAMA_BASE_URL,
  DEFAULT_OLLAMA_MODEL,
  DEFAULT_OLLAMA_FALLBACK_MODEL,
  DEFAULT_CLOUD_BASE_URL,
  DEFAULT_CLOUD_MODEL,
  CLOUD_PROVIDER_PRESETS,
  ALLOWED_PRESET_IDS,
  resolveCloudPreset,
  extractByokOverride,
  sanitizeSecretText,
  getClient,
  getConfiguredProviderMode,
  getOllamaOpenAIBaseUrl,
  getOllamaNativeBaseUrl,
  getCloudApiBaseUrl,
  getCloudModel,
  getCloudInfo,
  hasCloudApiKey,
  inferCloudProviderLabel,
  getConfiguredModel,
  getFallbackModel,
  getModelChain,
  discoverOllama,
  resolveAiProvider,
  verifyCloudCredentials,
  checkLLMHealth,
  generateCompletion,
  generateStructuredJSON,
  repairJSONWithModel,
  streamCompletion,
  extractJSON,
  isAbortError,
  createAbortError,
};
