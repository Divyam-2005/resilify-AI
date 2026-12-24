/**
 * Resilify AI - Local Ollama AI Service (v2)
 *
 * Strictly targets local Ollama (OpenAI-compatible /v1 + native /api/tags discovery).
 * - Zero cloud/Groq fallback defaults.
 * - Honors requested `model` with automatic failover to `LLM_FALLBACK_MODEL`.
 * - Streams incremental token deltas only (fixes O(n^2) accumulated string bug).
 * - Supports AbortSignal cancellation and Zod-validated JSON with 1 targeted repair retry.
 */
'use strict';

const OpenAI = require('openai');

const DEFAULT_OLLAMA_BASE_URL = 'http://localhost:11434/v1';
const DEFAULT_OLLAMA_MODEL = 'qwen2.5-coder:1.5b-instruct-q4_K_M';
const DEFAULT_OLLAMA_FALLBACK_MODEL = 'llama3.2:1b-instruct-q4_K_M';
const DEFAULT_OLLAMA_API_KEY = 'ollama';

let _client = null;
let _clientKey = '';

const sanitizeModelName = (name) => {
  if (!name || typeof name !== 'string') return '';
  return name.replace(/[\u2010-\u2015\u2212]/g, '-').trim();
};

const getOllamaOpenAIBaseUrl = () => {
  const raw = (process.env.LLM_BASE_URL || DEFAULT_OLLAMA_BASE_URL).trim();
  return raw.replace(/\/+$/, '');
};

const getOllamaNativeBaseUrl = () => {
  const openaiUrl = getOllamaOpenAIBaseUrl();
  return openaiUrl.replace(/\/v1$/i, '');
};

const getConfiguredModel = () =>
  sanitizeModelName(process.env.LLM_MODEL) || DEFAULT_OLLAMA_MODEL;

const getFallbackModel = () =>
  sanitizeModelName(process.env.LLM_FALLBACK_MODEL) || DEFAULT_OLLAMA_FALLBACK_MODEL;

/**
 * Builds deduplicated ordered list of models to try:
 *   1. Explicitly requested model (or configured LLM_MODEL)
 *   2. LLM_FALLBACK_MODEL (if distinct)
 */
const getModelChain = (requestedModel) => {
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

const getClient = () => {
  const baseURL = getOllamaOpenAIBaseUrl();
  const apiKey = process.env.LLM_API_KEY || DEFAULT_OLLAMA_API_KEY;
  const timeout = parseInt(process.env.LLM_TIMEOUT_MS, 10) || 90000;
  const cacheKey = `${baseURL}|${apiKey}|${timeout}`;

  if (!_client || _clientKey !== cacheKey) {
    _client = new OpenAI({
      baseURL,
      apiKey,
      timeout,
      maxRetries: 0,
    });
    _clientKey = cacheKey;
  }

  return _client;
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

/**
 * Queries Ollama's native `/api/tags` endpoint with a short timeout.
 * @param {number} [timeoutMs=2500]
 * @param {AbortSignal} [externalSignal]
 */
const discoverOllama = async (timeoutMs = 2500, externalSignal) => {
  const nativeBaseUrl = getOllamaNativeBaseUrl();
  const tagsUrl = `${nativeBaseUrl}/api/tags`;
  const configuredModel = getConfiguredModel();
  const fallbackModel = getFallbackModel();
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
      error: err.name === 'AbortError' ? `Ollama health probe timed out after ${timeoutMs}ms` : err.message,
    };
  } finally {
    cleanup();
  }
};

/**
 * Quick boolean health check for local Ollama availability.
 */
const checkLLMHealth = async (signal) => {
  const discovery = await discoverOllama(2500, signal);
  return discovery.connected;
};

// ─── JSON Extraction Helper ───────────────────────────────────────────────────

/**
 * Extracts the first balanced top-level JSON object from an LLM text response,
 * stripping optional markdown code fences.
 */
const extractJSON = (text) => {
  if (!text || typeof text !== 'string') return null;

  const cleaned = text
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();

  // Direct parse first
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

// ─── Non-Streaming Completion (with Model Failover & Abort) ───────────────────

const generateCompletion = async ({
  systemPrompt,
  userPrompt,
  model,
  maxTokens = 512,
  temperature = 0.1,
  signal,
}) => {
  if (signal && signal.aborted) {
    throw createAbortError(signal.reason);
  }

  const ai = getClient();
  const candidates = getModelChain(model);
  let lastError = null;

  for (let i = 0; i < candidates.length; i += 1) {
    const chosenModel = candidates[i];
    if (signal && signal.aborted) {
      throw createAbortError(signal.reason);
    }

    try {
      const response = await ai.chat.completions.create(
        {
          model: chosenModel,
          temperature,
          max_tokens: maxTokens,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        },
        signal ? { signal } : undefined
      );

      const text = response.choices?.[0]?.message?.content || '';
      return { text, modelUsed: chosenModel };
    } catch (err) {
      if (isAbortError(err, signal)) {
        throw createAbortError(signal?.reason || err.message);
      }
      lastError = err;
      if (i < candidates.length - 1) {
        console.warn(
          `[LocalAiService] Model '${chosenModel}' failed (${err.message}); falling back to '${candidates[i + 1]}'.`
        );
      }
    }
  }

  throw lastError || new Error('All configured Ollama models failed.');
};

// ─── Zod-Validated Structured JSON + Single Targeted Repair Retry ─────────────

const repairJSONWithModel = async ({
  invalidText,
  validationErrors,
  schemaHint,
  model,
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
    maxTokens,
    temperature: 0.0,
    signal,
  });
};

/**
 * Generates JSON from Ollama, validates against a Zod schema, and executes at most
 * one targeted JSON-repair retry if parsing or validation fails.
 */
const generateStructuredJSON = async ({
  systemPrompt,
  userPrompt,
  schema,
  schemaHint,
  model,
  maxTokens = 512,
  temperature = 0.1,
  signal,
}) => {
  const initial = await generateCompletion({
    systemPrompt,
    userPrompt,
    model,
    maxTokens,
    temperature,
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

  console.warn(`[LocalAiService] Structured JSON validation failed (${issueSummary}); running single targeted repair retry.`);

  const repairedResp = await repairJSONWithModel({
    invalidText: initial.text,
    validationErrors: issueSummary,
    schemaHint,
    model: initial.modelUsed,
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

// ─── Streaming Completion (Delta-Only, Model Failover & Abort) ────────────────

/**
 * Streams completion tokens from Ollama.
 * Emits incremental token deltas ONLY via `onDelta(delta)` (never O(n^2) accumulated strings).
 */
const streamCompletion = async ({
  systemPrompt,
  userPrompt,
  model,
  maxTokens = 1024,
  temperature = 0.2,
  onDelta,
  signal,
}) => {
  if (signal && signal.aborted) {
    throw createAbortError(signal.reason);
  }

  const ai = getClient();
  const candidates = getModelChain(model);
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
      // Only fall back to secondary model if we haven't already streamed partial tokens
      if (!emittedAny && i < candidates.length - 1) {
        console.warn(
          `[LocalAiService] Stream model '${chosenModel}' failed (${err.message}); falling back to '${candidates[i + 1]}'.`
        );
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error('All configured Ollama streaming models failed.');
};

module.exports = {
  DEFAULT_OLLAMA_BASE_URL,
  DEFAULT_OLLAMA_MODEL,
  DEFAULT_OLLAMA_FALLBACK_MODEL,
  getClient,
  getOllamaOpenAIBaseUrl,
  getOllamaNativeBaseUrl,
  getConfiguredModel,
  getFallbackModel,
  getModelChain,
  discoverOllama,
  checkLLMHealth,
  generateCompletion,
  generateStructuredJSON,
  repairJSONWithModel,
  streamCompletion,
  extractJSON,
  isAbortError,
  createAbortError,
};
