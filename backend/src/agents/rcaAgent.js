/**
 * Resilify AI - Root Cause Analysis (RCA) Agent (Phase 2 - Full Implementation)
 *
 * Analyzes stack trace frames against parsed error data to identify:
 *   - The exact file, function, and line number of the failure
 *   - The underlying code-level cause
 *   - A confidence score (0-100%)
 *
 * Strategy:
 *   1. Build a structured prompt from parsedData + raw log
 *   2. Call LLM for deep analysis
 *   3. Fall back to rule-based heuristic if LLM fails
 */

'use strict';

const { generateCompletion, extractJSON } = require('../services/localAiService');

// ─── Rule-based fallback RCA ──────────────────────────────────────────────────

const FALLBACK_CAUSES = {
  DATABASE_TIMEOUT:    'MongoDB Atlas connection timed out. Possible causes: Atlas cluster is paused, IP whitelist mismatch, or incorrect MONGODB_URI credentials.',
  MEMORY_LEAK:         'Node.js process exhausted heap memory. Possible causes: accumulating event listeners, uncleared intervals/timers, or large in-memory caches.',
  AUTH_FAILURE:        'JWT validation failed. Possible causes: expired token, mismatched JWT_SECRET between signing and verification, or token transmitted incorrectly in Authorization header.',
  SYNTAX_ERROR:        'JavaScript syntax or runtime type error detected. Possible causes: undefined variable access, incorrect destructuring, or missing async/await.',
  NETWORK_DISRUPTION:  'Network connectivity failure. Possible causes: target service is down, DNS resolution failure, or firewall blocking the connection.',
  UNHANDLED_EXCEPTION: 'An unhandled promise rejection or uncaught exception crashed the process. The root cause requires inspecting the specific error message and stack frames.',
};

const ruleBasedRCA = (parsedData, rawLog) => {
  const cause = FALLBACK_CAUSES[parsedData.errorType] || 'Unable to determine root cause automatically.';
  // Extract first meaningful stack frame
  const frameMatch = rawLog.match(/at\s+(\S+)\s+\((.+?):(\d+):\d+\)/);
  const functionName = frameMatch ? frameMatch[1] : 'unknown';

  return {
    rootCause: cause,
    affectedFunction: functionName,
    confidenceScore: 42, // Rule-based = lower confidence
    usedFallback: true,
  };
};

// ─── LLM-powered RCA ─────────────────────────────────────────────────────────

const buildRCASystemPrompt = () => `You are an expert Node.js / Express SRE engineer performing root cause analysis.
Given a parsed error classification and the raw stack trace, identify the precise root cause.
Return ONLY a valid JSON object with no surrounding text:

{
  "rootCause": "<2-4 sentence explanation of exactly why this error occurred and what code path triggered it>",
  "affectedFunction": "<function or module name where the failure originated>",
  "confidenceScore": <integer 0-100 representing how certain you are>,
  "fixHint": "<one-line actionable hint for the developer>"
}

Guidelines:
- Be specific about file paths, function names, and configuration issues from the stack trace.
- confidenceScore: 85-100 = definitive cause identified. 60-84 = likely cause. Below 60 = uncertain.
- Keep rootCause under 300 characters.`;

/**
 * analyzeRootCause
 * Main entry point. Uses LLM with rule-based fallback.
 *
 * @param {object}  parsedData  - Output from parserAgent.parseLog()
 * @param {string}  rawLog      - Original raw stack trace
 * @param {boolean} llmOnline   - Whether LLM health check passed
 * @returns {Promise<object>}
 */
const analyzeRootCause = async (parsedData, rawLog, llmOnline = true) => {
  if (llmOnline) {
    try {
      const userPrompt = `Error Classification:
- Error Type: ${parsedData.errorType}
- Severity: ${parsedData.severity}
- File: ${parsedData.filePath}:${parsedData.lineNumber}
- Summary: ${parsedData.summary}

Raw Stack Trace:
${rawLog.slice(0, 2500)}

Perform root cause analysis and return JSON.`;

      const response = await generateCompletion({
        systemPrompt: buildRCASystemPrompt(),
        userPrompt,
        maxTokens: 400,
        temperature: 0.1,
      });

      const parsed = extractJSON(response);
      if (parsed && parsed.rootCause && typeof parsed.confidenceScore === 'number') {
        return {
          rootCause: parsed.rootCause,
          affectedFunction: parsed.affectedFunction || 'unknown',
          confidenceScore: Math.min(100, Math.max(0, parsed.confidenceScore)),
          fixHint: parsed.fixHint || '',
          usedFallback: false,
        };
      }
    } catch (err) {
      console.warn('[RCAAgent] LLM call failed, using rule-based fallback:', err.message);
    }
  }

  console.log('[RCAAgent] Using rule-based fallback RCA.');
  return ruleBasedRCA(parsedData, rawLog);
};

module.exports = { analyzeRootCause };
