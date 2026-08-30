/**
 * Resilify AI - Log Parser Agent (Phase 2 - Full Implementation)
 *
 * Strategy (spec §2.3 - Fallback Rule-Based Diagnostic Engine):
 *   1. Try LLM-powered classification (returns structured JSON)
 *   2. If LLM is offline OR response cannot be parsed → fall back to rule-based
 *
 * Output shape:
 *   { errorType, severity, filePath, lineNumber, summary, usedFallback }
 */

'use strict';

const { generateCompletion, extractJSON } = require('../services/localAiService');

// ─── Error pattern rules (fallback engine) ────────────────────────────────────
const ERROR_PATTERNS = [
  { pattern: /ETIMEDOUT|MongooseServerSelectionError|connect ETIMEDOUT/i,
    type: 'DATABASE_TIMEOUT',    severity: 'CRITICAL' },
  { pattern: /heap out of memory|CALL_AND_RETRY_LAST|OOM|JavaScript heap/i,
    type: 'MEMORY_LEAK',         severity: 'FATAL' },
  { pattern: /TokenExpiredError|JsonWebTokenError|jwt expired|jwt malformed/i,
    type: 'AUTH_FAILURE',        severity: 'HIGH' },
  { pattern: /SyntaxError|unexpected token|ParseError|is not a function/i,
    type: 'SYNTAX_ERROR',        severity: 'WARNING' },
  { pattern: /ECONNREFUSED|ENOTFOUND|socket hang up|ECONNRESET/i,
    type: 'NETWORK_DISRUPTION',  severity: 'CRITICAL' },
  { pattern: /UnhandledPromiseRejection|uncaughtException|TypeError: Cannot/i,
    type: 'UNHANDLED_EXCEPTION', severity: 'FATAL' },
];

// Maps error types to MongoDB severity field (spec §4)
const SEVERITY_MAP = {
  FATAL: 'CRITICAL',   // Map FATAL → CRITICAL for Incident schema enum
  CRITICAL: 'HIGH',
  HIGH: 'HIGH',
  WARNING: 'MEDIUM',
  INFO: 'LOW',
};

// ─── Rule-based fallback ──────────────────────────────────────────────────────

/**
 * ruleBasedParse
 * Deterministic pattern-matching parser. Zero LLM dependency.
 * @param {string} rawLog
 * @returns {object}
 */
const ruleBasedParse = (rawLog) => {
  for (const { pattern, type, severity } of ERROR_PATTERNS) {
    if (pattern.test(rawLog)) {
      const fileMatch = rawLog.match(/at\s+.+\s+\((.+?):(\d+):\d+\)/);
      const incidentSeverity = SEVERITY_MAP[severity] || 'MEDIUM';
      return {
        errorType: type,
        severity: incidentSeverity,
        filePath: fileMatch ? fileMatch[1] : 'unknown',
        lineNumber: fileMatch ? parseInt(fileMatch[2], 10) : 0,
        summary: `Rule-based detection: ${type} pattern matched.`,
        usedFallback: true,
      };
    }
  }
  // Default catch-all
  return {
    errorType: 'UNHANDLED_EXCEPTION',
    severity: 'MEDIUM',
    filePath: 'unknown',
    lineNumber: 0,
    summary: 'No known pattern matched. Classified as unhandled exception.',
    usedFallback: true,
  };
};

// ─── LLM-powered parser ───────────────────────────────────────────────────────

const PARSER_SYSTEM_PROMPT = `You are a senior SRE engineer and log analysis expert.
Analyze the provided stack trace or log output and return ONLY a valid JSON object.

Required JSON format:
{
  "errorType": "<one of: SYNTAX_ERROR | DATABASE_TIMEOUT | MEMORY_LEAK | AUTH_FAILURE | NETWORK_DISRUPTION | UNHANDLED_EXCEPTION>",
  "severity": "<one of: LOW | MEDIUM | HIGH | CRITICAL>",
  "filePath": "<extracted file path from stack trace, or 'unknown'>",
  "lineNumber": <line number as integer, or 0>,
  "summary": "<one sentence describing the specific error>"
}

Rules:
- Respond with ONLY the JSON object. No explanations, no markdown, no preamble.
- severity CRITICAL = service is down. HIGH = major feature broken. MEDIUM = degraded. LOW = warning.
- If multiple errors appear, classify the most severe one.`;

/**
 * parseLog
 * Main entry point. Tries LLM first, falls back to rule engine.
 *
 * @param {string}  rawLog      - Raw stack trace string
 * @param {boolean} llmOnline   - Whether LLM health check passed
 * @returns {Promise<object>}
 */
const parseLog = async (rawLog, llmOnline = true) => {
  if (llmOnline) {
    try {
      const response = await generateCompletion({
        systemPrompt: PARSER_SYSTEM_PROMPT,
        userPrompt: `Analyze this log:\n\n${rawLog.slice(0, 3000)}`, // Truncate to avoid token overflow
        maxTokens: 256,
        temperature: 0.05, // Near-zero for deterministic classification
      });

      const parsed = extractJSON(response);
      if (parsed && parsed.errorType && parsed.severity) {
        // Validate enum values
        const validTypes = ['SYNTAX_ERROR', 'DATABASE_TIMEOUT', 'MEMORY_LEAK', 'AUTH_FAILURE', 'NETWORK_DISRUPTION', 'UNHANDLED_EXCEPTION'];
        const validSeverities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
        if (validTypes.includes(parsed.errorType) && validSeverities.includes(parsed.severity)) {
          return {
            errorType: parsed.errorType,
            severity: parsed.severity,
            filePath: parsed.filePath || 'unknown',
            lineNumber: parseInt(parsed.lineNumber, 10) || 0,
            summary: parsed.summary || '',
            usedFallback: false,
          };
        }
      }
    } catch (err) {
      console.warn('[ParserAgent] LLM call failed, using rule-based fallback:', err.message);
    }
  }

  // Fallback path (spec §2.3)
  console.log('[ParserAgent] Using rule-based fallback parser.');
  return ruleBasedParse(rawLog);
};

module.exports = { parseLog, ruleBasedParse };
