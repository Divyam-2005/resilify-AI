/**
 * Resilify AI — Log Parser Agent (Phase 1 Stub)
 * Phase 2: Implements full rule-based + LLM log classification.
 *
 * Categorizes errors into types and assigns severity levels.
 * Error Types:  SYNTAX_ERROR | DATABASE_TIMEOUT | MEMORY_LEAK | AUTH_FAILURE | NETWORK_DISRUPTION | UNHANDLED_EXCEPTION
 * Severities:   INFO | WARNING | CRITICAL | FATAL
 */

const ERROR_PATTERNS = [
  { pattern: /ETIMEDOUT|MongooseServerSelectionError|connect ETIMEDOUT/i,  type: 'DATABASE_TIMEOUT',    severity: 'CRITICAL' },
  { pattern: /heap out of memory|CALL_AND_RETRY_LAST|OOM/i,                type: 'MEMORY_LEAK',         severity: 'FATAL'    },
  { pattern: /TokenExpiredError|JsonWebTokenError|jwt expired/i,            type: 'AUTH_FAILURE',        severity: 'HIGH'     },
  { pattern: /SyntaxError|unexpected token|ParseError/i,                   type: 'SYNTAX_ERROR',        severity: 'WARNING'  },
  { pattern: /ECONNREFUSED|ENOTFOUND|socket hang up/i,                     type: 'NETWORK_DISRUPTION',  severity: 'CRITICAL' },
  { pattern: /UnhandledPromiseRejection|uncaughtException/i,               type: 'UNHANDLED_EXCEPTION', severity: 'FATAL'    },
];

/**
 * parseLog - Synchronous rule-based parser.
 * Used as the fallback when the LLM is offline (spec section 2.3).
 *
 * @param {string} rawLog - Raw stack trace string
 * @returns {{ errorType, severity, filePath, lineNumber, matchedPattern }}
 */
const parseLog = (rawLog) => {
  for (const { pattern, type, severity } of ERROR_PATTERNS) {
    if (pattern.test(rawLog)) {
      const fileMatch = rawLog.match(/at .+ \((.+):(\d+):\d+\)/);
      return {
        errorType: type,
        severity,
        filePath: fileMatch ? fileMatch[1] : 'unknown',
        lineNumber: fileMatch ? parseInt(fileMatch[2], 10) : 0,
        matchedPattern: pattern.toString(),
      };
    }
  }

  return {
    errorType: 'UNHANDLED_EXCEPTION',
    severity: 'WARNING',
    filePath: 'unknown',
    lineNumber: 0,
    matchedPattern: null,
  };
};

module.exports = { parseLog };
