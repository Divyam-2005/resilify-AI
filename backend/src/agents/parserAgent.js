/**
 * Resilify AI - Log Parser Agent (Stage 1, v2)
 *
 * Strategy:
 *   1. Call local Ollama via Zod-validated `generateStructuredJSON` (with 1 targeted repair retry).
 *   2. Fall back to deterministic rule-based parser if LLM is offline or output remains invalid.
 *
 * Fixes:
 *   - Preserves CRITICAL severity in fallback mode (no longer downgraded to HIGH).
 *   - Supports both parenthesized `at fn (path:line:col)` and bare `at path:line:col` stack frames.
 *   - Propagates AbortError immediately on cancellation.
 */
'use strict';

const {
  generateStructuredJSON,
  isAbortError,
  formatScrubbedProviderError,
} = require('../services/localAiService');
const { parserOutputSchema } = require('../validation/schemas');

const ERROR_PATTERNS = [
  {
    pattern: /ETIMEDOUT|MongooseServerSelectionError|MongoPoolClearedError|connection pool|connect ETIMEDOUT/i,
    type: 'DATABASE_TIMEOUT',
    severity: 'CRITICAL',
  },
  {
    pattern: /heap out of memory|CALL_AND_RETRY_LAST|OOM|JavaScript heap/i,
    type: 'MEMORY_LEAK',
    severity: 'FATAL',
  },
  {
    pattern: /TokenExpiredError|JsonWebTokenError|jwt expired|jwt malformed|Unauthorized/i,
    type: 'AUTH_FAILURE',
    severity: 'HIGH',
  },
  {
    pattern: /SyntaxError|unexpected token|ParseError|is not a function/i,
    type: 'SYNTAX_ERROR',
    severity: 'WARNING',
  },
  {
    pattern: /ECONNREFUSED|ENOTFOUND|socket hang up|ECONNRESET/i,
    type: 'NETWORK_DISRUPTION',
    severity: 'CRITICAL',
  },
  {
    pattern: /UnhandledPromiseRejection|uncaughtException|TypeError: Cannot|ConcurrencyError/i,
    type: 'UNHANDLED_EXCEPTION',
    severity: 'CRITICAL',
  },
];

// Preserves CRITICAL accurately instead of downgrading CRITICAL -> HIGH
const SEVERITY_MAP = {
  FATAL: 'CRITICAL',
  CRITICAL: 'CRITICAL',
  HIGH: 'HIGH',
  WARNING: 'MEDIUM',
  MEDIUM: 'MEDIUM',
  INFO: 'LOW',
  LOW: 'LOW',
};

/**
 * Extracts file path and line number from standard Node.js stack traces,
 * matching both `at fn (file:line:col)` and bare `at file:line:col`.
 */
const extractLocationFromStack = (rawLog) => {
  const parenthesized = rawLog.match(/at\s+[^\r\n(]+\s+\(([^():\r\n]+(?::[^():\r\n]+)?):(\d+):\d+\)/);
  if (parenthesized) {
    return {
      filePath: parenthesized[1].trim(),
      lineNumber: parseInt(parenthesized[2], 10) || 0,
    };
  }

  const bareFrame = rawLog.match(/at\s+(?:async\s+)?([^\s():\r\n]+(?::[^\s():\r\n]+)?):(\d+):\d+/);
  if (bareFrame) {
    return {
      filePath: bareFrame[1].trim(),
      lineNumber: parseInt(bareFrame[2], 10) || 0,
    };
  }

  return { filePath: 'unknown', lineNumber: 0 };
};

/**
 * Deterministic rule-based fallback parser (zero LLM dependency).
 */
const ruleBasedParse = (rawLog) => {
  const { filePath, lineNumber } = extractLocationFromStack(rawLog);

  for (const { pattern, type, severity } of ERROR_PATTERNS) {
    if (pattern.test(rawLog)) {
      const incidentSeverity = SEVERITY_MAP[severity] || 'MEDIUM';
      const firstLine = String(rawLog).trim().split(/\r?\n/)[0].slice(0, 140);
      return {
        errorType: type,
        severity: incidentSeverity,
        filePath,
        lineNumber,
        summary: `Rule-based detection (${type}): ${firstLine}`.slice(0, 200),
        usedFallback: true,
        modelUsed: 'rule-based-fallback',
        repaired: false,
      };
    }
  }

  return {
    errorType: 'UNHANDLED_EXCEPTION',
    severity: 'MEDIUM',
    filePath,
    lineNumber,
    summary: 'No known pattern matched; classified as unhandled exception.',
    usedFallback: true,
    modelUsed: 'rule-based-fallback',
    repaired: false,
  };
};

const PARSER_SCHEMA_HINT = `{
  "errorType": "SYNTAX_ERROR | DATABASE_TIMEOUT | MEMORY_LEAK | AUTH_FAILURE | NETWORK_DISRUPTION | UNHANDLED_EXCEPTION",
  "severity": "LOW | MEDIUM | HIGH | CRITICAL",
  "filePath": "string (file path from stack trace, or 'unknown')",
  "lineNumber": 0,
  "summary": "single sentence under 200 chars describing the error"
}`;

const PARSER_SYSTEM_PROMPT = `You are a senior SRE engineer and log analysis expert.
Analyze the provided stack trace or log output and return ONLY a valid JSON object matching this exact schema:

${PARSER_SCHEMA_HINT}

Rules:
- Respond with ONLY the JSON object. No explanations, no markdown fences, no preamble.
- severity CRITICAL = service/core flow down or fatal crash. HIGH = major feature broken. MEDIUM = degraded. LOW = minor warning.
- If multiple errors appear, classify the most severe one.`;

/**
 * Main Log Parser stage entry point.
 */
const parseLog = async (
  rawLog,
  { llmOnline = true, provider = 'ollama', model, override = null, signal } = {}
) => {
  let fallbackReason = null;

  if (llmOnline) {
    try {
      const { data, modelUsed, repaired } = await generateStructuredJSON({
        systemPrompt: PARSER_SYSTEM_PROMPT,
        userPrompt: `Analyze this crash log and return ONLY valid JSON:\n\n${rawLog.slice(0, 3000)}`,
        schema: parserOutputSchema,
        schemaHint: PARSER_SCHEMA_HINT,
        model,
        provider,
        override,
        maxTokens: provider === 'cloud' ? 512 : 256,
        temperature: 0.05,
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
      console.warn(`[ParserAgent] ${provider} LLM call failed (${fallbackReason}); using rule-based fallback.`);
    }
  } else {
    fallbackReason = 'LLM runtime unavailable; used deterministic rule-based parser.';
  }

  return {
    ...ruleBasedParse(rawLog),
    fallbackReason,
  };
};

module.exports = { parseLog, ruleBasedParse, extractLocationFromStack, SEVERITY_MAP };
