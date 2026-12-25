/**
 * Resilify AI - Root Cause Analysis (RCA) Agent (Stage 2, v2)
 *
 * Uses Zod-validated structured JSON output with single targeted JSON-repair retry,
 * AbortSignal cancellation, and error-specific deterministic fallbacks.
 */
'use strict';

const {
  generateStructuredJSON,
  isAbortError,
  formatScrubbedProviderError,
} = require('../services/localAiService');
const { rcaOutputSchema } = require('../validation/schemas');

const FALLBACK_RCA_MAP = {
  DATABASE_TIMEOUT: {
    rootCause:
      'Database connection pool exhausted or server selection timed out. Likely causes: saturated maxPoolSize under load, missing query indexes/maxTimeMS, paused cluster, or network timeout.',
    fixHint: 'Bound queries with limit() + maxTimeMS(), tune maxPoolSize, and guard against overlapping background batches.',
  },
  MEMORY_LEAK: {
    rootCause:
      'Node.js process exhausted V8 heap memory. Likely causes: unbounded in-memory caches, unclosed streams/cursors, or accumulating event listeners.',
    fixHint: 'Replace unbounded caches with bounded LRU stores and ensure streams/listeners are disposed in finally blocks.',
  },
  AUTH_FAILURE: {
    rootCause:
      'JWT verification failed due to an expired token, invalid signature, or malformed Authorization header.',
    fixHint: 'Handle TokenExpiredError gracefully with refresh-token flow and verify JWT_SECRET consistency across services.',
  },
  SYNTAX_ERROR: {
    rootCause:
      'JavaScript syntax or runtime type error occurred during execution, likely from invalid invocation or malformed module syntax.',
    fixHint: 'Validate symbol imports/types and verify the affected module with `node --check` before deploying.',
  },
  NETWORK_DISRUPTION: {
    rootCause:
      'Upstream TCP/HTTP connectivity failed (connection refused, DNS error, or premature socket reset).',
    fixHint: 'Add bounded retry with exponential backoff, explicit request timeouts, and circuit-breaker error handling.',
  },
  UNHANDLED_EXCEPTION: {
    rootCause:
      'An unhandled exception or rejected promise terminated the request path due to missing null/boundary checks or concurrent state mutation.',
    fixHint: 'Add defensive input validation, optional chaining guards, and explicit async error boundaries.',
  },
};

const extractFunctionName = (rawLog) => {
  const fnMatch = rawLog.match(/at\s+(?:async\s+)?([^\s(]+)\s+\(/);
  if (fnMatch) return fnMatch[1];
  return 'unknown';
};

const ruleBasedRCA = (parsedData, rawLog) => {
  const fallback = FALLBACK_RCA_MAP[parsedData.errorType] || {
    rootCause: 'Unable to determine root cause automatically; inspect the top application stack frame.',
    fixHint: 'Inspect inputs and state transitions at the failing line.',
  };

  return {
    rootCause: fallback.rootCause,
    affectedFunction: extractFunctionName(rawLog),
    confidenceScore: 48,
    fixHint: fallback.fixHint,
    usedFallback: true,
    modelUsed: 'rule-based-fallback',
    repaired: false,
  };
};

const RCA_SCHEMA_HINT = `{
  "rootCause": "2-4 sentence explanation of exactly why this error occurred and what code path triggered it",
  "affectedFunction": "function or method name where the failure originated",
  "confidenceScore": 85,
  "fixHint": "one-line actionable remediation hint for the developer"
}`;

const RCA_SYSTEM_PROMPT = `You are an expert Node.js / Express SRE engineer performing root cause analysis.
Given a parsed error classification and the raw stack trace, identify the precise root cause.
Return ONLY a valid JSON object matching this exact schema:

${RCA_SCHEMA_HINT}

Guidelines:
- Respond with ONLY the JSON object. No explanations, no markdown fences, no preamble.
- Be specific about file paths, function names, and state/configuration issues from the stack trace.
- confidenceScore: 85-100 = definitive cause identified. 60-84 = likely cause. Below 60 = uncertain.`;

/**
 * Main Root Cause Analysis stage entry point.
 */
const analyzeRootCause = async (
  parsedData,
  rawLog,
  { llmOnline = true, provider = 'ollama', model, override = null, signal } = {}
) => {
  let fallbackReason = null;

  if (llmOnline) {
    try {
      const userPrompt = `Error Classification:
- Error Type: ${parsedData.errorType}
- Severity: ${parsedData.severity}
- File: ${parsedData.filePath}:${parsedData.lineNumber}
- Summary: ${parsedData.summary}

Raw Stack Trace:
${rawLog.slice(0, 2500)}

Perform root cause analysis and return ONLY valid JSON.`;

      const { data, modelUsed, repaired } = await generateStructuredJSON({
        systemPrompt: RCA_SYSTEM_PROMPT,
        userPrompt,
        schema: rcaOutputSchema,
        schemaHint: RCA_SCHEMA_HINT,
        model,
        provider,
        override,
        maxTokens: provider === 'cloud' ? 768 : 450,
        temperature: 0.1,
        signal,
      });

      return {
        ...data,
        usedFallback: false,
        modelUsed,
        repaired,
        fallbackReason: null,
      };
    } catch (err) {
      if (isAbortError(err, signal)) throw err;
      fallbackReason = formatScrubbedProviderError(err, override?.apiKey);
      console.warn(`[RCAAgent] ${provider} LLM call failed (${fallbackReason}); using rule-based fallback.`);
    }
  } else {
    fallbackReason = 'LLM runtime unavailable; used deterministic root cause fallback.';
  }

  return {
    ...ruleBasedRCA(parsedData, rawLog),
    fallbackReason,
  };
};

module.exports = { analyzeRootCause, ruleBasedRCA };
