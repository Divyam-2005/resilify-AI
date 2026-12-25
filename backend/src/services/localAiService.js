/**
 * Resilify AI - Dual-Mode AI Service (v2 — Local Ollama + OpenAI-Compatible Cloud LLM)
 *
 * Provider resolution (`LLM_PROVIDER=auto | ollama | cloud`):
 *   1. When running locally (`!process.env.VERCEL`) and Ollama responds to `/api/tags`,
 *      use Local Ollama with full model selection + `LLM_FALLBACK_MODEL` failover.
 *   2. Otherwise, if `LLM_API_KEY` is configured, use the OpenAI-compatible Cloud LLM
 *      (`LLM_API_BASE_URL`, default `https://api.groq.com/openai/v1`, default model
 *      `llama-3.3-70b-versatile`) with Zod validation & single JSON-repair retry.
 *   3. Otherwise, resolve cleanly to `demo` mode so visitors always get a working
 *      4-stage SSE + isolated sandbox experience.
 */
'use strict';

const OpenAI = require('openai');

const DEFAULT_OLLAMA_BASE_URL = 'http://localhost:11434/v1';
const DEFAULT_OLLAMA_MODEL = 'qwen2.5-coder:1.5b-instruct-q4_K_M';
const DEFAULT_OLLAMA_FALLBACK_MODEL = 'llama3.2:1b-instruct-q4_K_M';
const DEFAULT_OLLAMA_API_KEY = 'ollama';

const DEFAULT_CLOUD_BASE_URL = 'https://api.groq.com/openai/v1';
const DEFAULT_CLOUD_MODEL = 'llama-3.3-70b-versatile';

const _clients = new Map();

const sanitizeModelName = (name) => {
  if (!name || typeof name !== 'string') return '';
  return name.replace(/[\u2010-\u2015\u2212]/g, '-').trim();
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

const getCloudApiBaseUrl = () => {
  const raw = (process.env.LLM_API_BASE_URL || DEFAULT_CLOUD_BASE_URL).trim();
  return raw.replace(/\/+$/, '');
};

const hasCloudApiKey = () => {
  const raw = String(process.env.LLM_API_KEY || '').trim();
  if (!raw) return false;
  const lower = raw.toLowerCase();
  if (lower === 'ollama' || lower.includes('replace_me') || lower === 'your_api_key_here') {
    return false;
  }
  return true;
};

const getCloudModel = () =>
  sanitizeModelName(process.env.LLM_MODEL) || DEFAULT_CLOUD_MODEL;

const inferCloudProviderLabel = (baseUrl = getCloudApiBaseUrl()) => {
  const lower = String(baseUrl || '').toLowerCase();
  if (lower.includes('groq.com')) return 'Groq Cloud';
  if (lower.includes('openrouter.ai')) return 'OpenRouter';
  if (lower.includes('generativelanguage.googleapis.com')) return 'Gemini OpenAI API';
  if (lower.includes('api.openai.com')) return 'OpenAI';
  return 'Cloud LLM';
};

const getCloudInfo = (requestedModel) => {
  const baseUrl = getCloudApiBaseUrl();
  const model = sanitizeModelName(requestedModel) || getCloudModel();
  return {
    configured: hasCloudApiKey(),
    providerLabel: inferCloudProviderLabel(baseUrl),
    baseUrl,
    model,
  };
};

/**
 * Builds deduplicated ordered list of models to try for the chosen provider.
 */
const getModelChain = (requestedModel, provider = 'ollama') => {
  if (provider === 'cloud') {
    const primary = sanitizeModelName(requestedModel) || getCloudModel();
    return [primary];
  }

  const primary = sanitizeModelName(requestedModel) || getConfiguredModel();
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

const getClient = (provider = 'ollama') => {
  const isCloud = provider === 'cloud';
  const baseURL = isCloud ? getCloudApiBaseUrl() : getOllamaOpenAIBaseUrl();
  const apiKey = isCloud ? String(process.env.LLM_API_KEY || '').trim() : DEFAULT_OLLAMA_API_KEY;
  const timeout = parseInt(process.env.LLM_TIMEOUT_MS, 10) || (isCloud ? 45000 : 90000);
  const cacheKey = `${provider}|${baseURL}|${apiKey.slice(0, 8)}|${timeout}`;

  if (!_clients.has(cacheKey)) {
    _clients.set(
      cacheKey,
      new OpenAI({
        baseURL,
        apiKey,
        timeout,
        maxRetries: 0,
      })
    );
  }

  return _clients.get(cacheKey);
};

/**
 * Combines an optional external AbortSignal with a local timeout AbortController.
 */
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
 * Resolves the active AI provider mode (`ollama` | `cloud` | `demo`)
 * according to `LLM_PROVIDER` (`auto` | `ollama` | `cloud`) and runtime environment.
 */
const resolveAiProvider = async ({ requestedModel, timeoutMs = 1500, signal } = {}) => {
  const configuredProvider = getConfiguredProviderMode();
  const isVercel = Boolean(process.env.VERCEL);
  const cloud = getCloudInfo(requestedModel);

  // Only probe Ollama when running locally and provider is 'auto' or 'ollama'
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
        error: isVercel ? 'Skipped on Vercel serverless runtime.' : 'Disabled by LLM_PROVIDER=cloud.',
      };

  // 1. Explicit Ollama mode
  if (configuredProvider === 'ollama') {
    if (ollama.connected) {
      const discoveredFirst = ollama.models[0]?.name;
      return {
        mode: 'ollama',
        providerLabel: 'Local Ollama',
        activeModel: sanitizeModelName(requestedModel) || discoveredFirst || ollama.configuredModel,
        configuredProvider,
        isVercel,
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
      ollama,
      cloud,
    };
  }

  // 2. Explicit Cloud mode
  if (configuredProvider === 'cloud') {
    if (cloud.configured) {
      return {
        mode: 'cloud',
        providerLabel: cloud.providerLabel,
        activeModel: cloud.model,
        configuredProvider,
        isVercel,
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
      ollama,
      cloud,
    };
  }

  // 3. Auto mode: Local Ollama (when local & reachable) -> Cloud LLM (when key set) -> Demo fallback
  if (!isVercel && ollama.connected) {
    const discoveredFirst = ollama.models[0]?.name;
    return {
      mode: 'ollama',
      providerLabel: 'Local Ollama',
      activeModel: sanitizeModelName(requestedModel) || discoveredFirst || ollama.configuredModel,
      configuredProvider,
      isVercel,
      ollama,
      cloud,
    };
  }

  if (cloud.configured) {
    return {
      mode: 'cloud',
      providerLabel: cloud.providerLabel,
      activeModel: cloud.model,
      configuredProvider,
      isVercel,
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
    ollama,
    cloud,
  };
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

// ─── Non-Streaming Completion (Dual-Mode + Failover + Abort) ──────────────────

const generateCompletion = async ({
  systemPrompt,
  userPrompt,
  model,
  provider = 'ollama',
  maxTokens = 512,
  temperature = 0.1,
  jsonMode = false,
  signal,
}) => {
  if (signal && signal.aborted) {
    throw createAbortError(signal.reason);
  }

  const ai = getClient(provider);
  const candidates = getModelChain(model, provider);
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

      // If a cloud OpenAI-compatible proxy rejects `response_format`, retry once without it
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
          lastError = retryErr;
        }
      } else {
        lastError = err;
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
  maxTokens = 512,
  temperature = 0.1,
  signal,
}) => {
  const initial = await generateCompletion({
    systemPrompt,
    userPrompt,
    model,
    provider,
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

// ─── Streaming Completion (Delta-Only, Dual-Mode, Failover & Abort) ───────────

const streamCompletion = async ({
  systemPrompt,
  userPrompt,
  model,
  provider = 'ollama',
  maxTokens = 1024,
  temperature = 0.2,
  onDelta,
  signal,
}) => {
  if (signal && signal.aborted) {
    throw createAbortError(signal.reason);
  }

  const ai = getClient(provider);
  const candidates = getModelChain(model, provider);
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
      lastError = err;
      if (!emittedAny && i < candidates.length - 1) {
        console.warn(
          `[AiService] Stream model '${chosenModel}' failed (${err.message}); falling back to '${candidates[i + 1]}'.`
        );
        continue;
      }
      throw err;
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
  checkLLMHealth,
  generateCompletion,
  generateStructuredJSON,
  repairJSONWithModel,
  streamCompletion,
  extractJSON,
  isAbortError,
  createAbortError,
};
