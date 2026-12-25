/**
 * Resilify AI - Patch Synthesis Agent (Stage 3, v2)
 *
 * Streams incremental token deltas via `onDelta` (for SSE `llm:token`),
 * validates structured JSON output with Zod (`patchOutputSchema`),
 * runs 1 targeted JSON-repair retry if malformed, and falls back to
 * error-type-aware syntactically valid JS patches when Ollama is offline.
 */
'use strict';

const {
  streamCompletion,
  repairJSONWithModel,
  extractJSON,
  isAbortError,
  formatScrubbedProviderError,
} = require('../services/localAiService');
const { patchOutputSchema } = require('../validation/schemas');

const PATCH_SCHEMA_HINT = `{
  "originalCode": "short snippet of the failing JavaScript code",
  "proposedPatch": "clean, syntactically valid JavaScript code fixing the root cause",
  "verificationCommands": ["sandbox:verify", "node --check"]
}`;

const PATCH_SYSTEM_PROMPT = `You are a world-class SRE agent and backend Node.js engineer.
Analyze the root cause and stack trace, then synthesize a clean, syntactically valid JavaScript patch.
You MUST output ONLY a valid JSON object matching this exact schema:

${PATCH_SCHEMA_HINT}

Rules:
- Respond with ONLY the JSON object. No markdown fences around the JSON, no preamble or outro.
- Both originalCode and proposedPatch must be valid JavaScript snippets (escape newlines as \\n inside JSON strings).
- verificationCommands must be a non-empty array of short verification commands (prefer "sandbox:verify" and "node --check").`;

const stripCodeFences = (code) => {
  if (!code || typeof code !== 'string') return '';
  return code
    .replace(/^```[a-zA-Z0-9_-]*\r?\n?/, '')
    .replace(/\r?\n?```$/, '')
    .trim();
};

/**
 * Legacy block-tag fallback extractor in case a small quantized model emits
 * [ORIGINAL_CODE] / [PROPOSED_PATCH] / [VERIFICATION] instead of JSON.
 */
const parseLegacyTagBlocks = (text) => {
  if (!text || !/\[ORIGINAL_CODE\]/i.test(text) || !/\[PROPOSED_PATCH\]/i.test(text)) {
    return null;
  }

  const originalMatch = text.match(/\[ORIGINAL_CODE\]\s*([\s\S]*?)(?=\[PROPOSED_PATCH\]|$)/i);
  const patchMatch = text.match(/\[PROPOSED_PATCH\]\s*([\s\S]*?)(?=\[VERIFICATION\]|$)/i);
  const verificationMatch = text.match(/\[VERIFICATION\]\s*([\s\S]*)$/i);

  const originalCode = stripCodeFences(originalMatch ? originalMatch[1] : '');
  const proposedPatch = stripCodeFences(patchMatch ? patchMatch[1] : '');
  const verificationRaw = verificationMatch ? verificationMatch[1].trim() : '';

  const verificationCommands = verificationRaw
    .split(/\r?\n/)
    .map((line) => line.replace(/^(\/\/|#|\$)\s*/, '').trim())
    .filter((line) => line.length > 0);

  return {
    originalCode,
    proposedPatch,
    verificationCommands: verificationCommands.length > 0 ? verificationCommands : ['sandbox:verify'],
  };
};

const normalizePatchPayload = (parsed) => ({
  originalCode: stripCodeFences(parsed.originalCode),
  proposedPatch: stripCodeFences(parsed.proposedPatch),
  verificationCommands: (parsed.verificationCommands || ['sandbox:verify'])
    .map((cmd) => cmd.replace(/^(\/\/|#|\$)\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 5),
});

/**
 * Contextual, syntactically valid fallback patches per error type.
 */
const ruleBasedPatch = (parsedData = {}, rcaResult = {}) => {
  const errorType = parsedData.errorType || 'UNHANDLED_EXCEPTION';

  const FALLBACK_SNIPPETS = {
    DATABASE_TIMEOUT: {
      originalCode: `async function queryRecords(Model, filter) {
  return Model.find(filter).exec();
}`,
      proposedPatch: `async function queryRecords(Model, filter, { limit = 50, maxTimeMs = 3000 } = {}) {
  const boundedLimit = Math.min(Math.max(1, Number(limit) || 50), 200);
  return Model.find(filter)
    .limit(boundedLimit)
    .maxTimeMS(maxTimeMs)
    .lean()
    .exec();
}`,
    },
    AUTH_FAILURE: {
      originalCode: `function verifyRequestToken(jwt, authHeader, secret) {
  const token = authHeader.split(' ')[1];
  return jwt.verify(token, secret);
}`,
      proposedPatch: `function verifyRequestToken(jwt, authHeader, secret) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('AUTH_MISSING_TOKEN: Bearer token is required');
  }
  const token = authHeader.slice(7).trim();
  if (!token || !secret) {
    throw new Error('AUTH_INVALID_CONFIG: Token and JWT secret are required');
  }
  return jwt.verify(token, secret);
}`,
    },
    MEMORY_LEAK: {
      originalCode: `const cache = new Map();
function cacheResult(key, value) {
  cache.set(key, value);
  return value;
}`,
      proposedPatch: `const MAX_CACHE_ENTRIES = 500;
const cache = new Map();
function cacheResult(key, value) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }
  cache.set(key, value);
  return value;
}`,
    },
    NETWORK_DISRUPTION: {
      originalCode: `async function fetchUpstream(url) {
  const res = await fetch(url);
  return res.json();
}`,
      proposedPatch: `async function fetchUpstream(url, { timeoutMs = 5000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(\`UPSTREAM_HTTP_ERROR: status \${res.status}\`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}`,
    },
  };

  const selected = FALLBACK_SNIPPETS[errorType] || {
    originalCode: `async function executeHandler(input, service) {
  // Failing path: ${String(rcaResult.affectedFunction || 'handler').replace(/\r?\n/g, ' ')}
  return service.process(input.payload.id);
}`,
    proposedPatch: `async function executeHandler(input, service) {
  const id = input?.payload?.id;
  if (!id) {
    throw new Error('VALIDATION_ERROR: input.payload.id is required');
  }
  return service.process(id);
}`,
  };

  return {
    originalCode: selected.originalCode,
    proposedPatch: selected.proposedPatch,
    verificationCommands: ['sandbox:verify', 'node --check'],
    usedFallback: true,
    modelUsed: 'rule-based-fallback',
    repaired: false,
  };
};

/**
 * Main Patch Synthesis stage entry point.
 */
const synthesizePatch = async ({
  parsedData,
  rcaResult,
  rawLog,
  llmOnline = true,
  provider = 'ollama',
  model,
  override = null,
  onDelta,
  signal,
}) => {
  let fallbackReason = null;

  if (llmOnline) {
    try {
      const userPrompt = `Error Type: ${parsedData?.errorType || 'UNHANDLED_EXCEPTION'}
File: ${parsedData?.filePath || 'unknown'}:${parsedData?.lineNumber || 0}
Root Cause: ${rcaResult.rootCause}
Affected Function: ${rcaResult.affectedFunction}
Fix Hint: ${rcaResult.fixHint || 'Add defensive validation and safe error handling'}

Raw Stack Trace:
${rawLog.slice(0, 1500)}

Synthesize originalCode, proposedPatch, and verificationCommands as strict JSON.`;

      const cloudMaxTokens = provider === 'cloud' ? 1536 : 1024;
      const streamed = await streamCompletion({
        systemPrompt: PATCH_SYSTEM_PROMPT,
        userPrompt,
        model,
        provider,
        override,
        maxTokens: cloudMaxTokens,
        temperature: 0.2,
        jsonMode: provider === 'cloud',
        onDelta,
        signal,
      });

      // 1. Validate primary JSON (or legacy tag-block format) against Zod schema
      const candidateObj = extractJSON(streamed.text) || parseLegacyTagBlocks(streamed.text);
      const firstCheck = candidateObj ? patchOutputSchema.safeParse(normalizePatchPayload(candidateObj)) : null;

      if (firstCheck && firstCheck.success) {
        return {
          ...firstCheck.data,
          usedFallback: false,
          modelUsed: streamed.modelUsed,
          repaired: false,
          fallbackReason: null,
        };
      }

      // 2. Single targeted JSON-repair retry
      const issueSummary = firstCheck
        ? firstCheck.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`).join('; ')
        : 'Streamed output did not contain a valid JSON patch object.';

      console.warn(`[PatchAgent] Structured patch validation failed (${issueSummary}); running single targeted repair retry.`);

      const repairedResp = await repairJSONWithModel({
        invalidText: streamed.text,
        validationErrors: issueSummary,
        schemaHint: PATCH_SCHEMA_HINT,
        model: streamed.modelUsed,
        provider,
        override,
        maxTokens: cloudMaxTokens,
        signal,
      });

      const repairedObj = extractJSON(repairedResp.text) || parseLegacyTagBlocks(repairedResp.text);
      const secondCheck = repairedObj ? patchOutputSchema.safeParse(normalizePatchPayload(repairedObj)) : null;

      if (secondCheck && secondCheck.success) {
        return {
          ...secondCheck.data,
          usedFallback: false,
          modelUsed: repairedResp.modelUsed,
          repaired: true,
          fallbackReason: null,
        };
      }

      const secondSummary = secondCheck
        ? secondCheck.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`).join('; ')
        : 'Repaired output did not contain a valid JSON patch object.';
      fallbackReason = `Patch JSON schema validation failed after repair retry: ${secondSummary}`.slice(0, 240);
      console.warn(`[PatchAgent] ${fallbackReason}; using fallback patch.`);
    } catch (err) {
      if (isAbortError(err, signal)) throw err;
      fallbackReason = formatScrubbedProviderError(err, override?.apiKey);
      console.warn(`[PatchAgent] ${provider} LLM streaming failed (${fallbackReason}); using rule-based fallback.`);
    }
  } else {
    fallbackReason = 'LLM runtime unavailable; used deterministic patch template.';
  }

  return {
    ...ruleBasedPatch(parsedData, rcaResult),
    fallbackReason,
  };
};

module.exports = { synthesizePatch, ruleBasedPatch, parseLegacyTagBlocks, stripCodeFences };
