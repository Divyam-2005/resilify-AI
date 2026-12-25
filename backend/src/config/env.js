/**
 * Resilify AI - Environment Configuration & Validation (v2 — Local + Vercel)
 * Applies safe defaults, supports MONGO_URI alias, and avoids hard exits on Vercel.
 */
'use strict';

const crypto = require('crypto');

const DEFAULTS = {
  PORT: '5000',
  NODE_ENV: 'development',
  FRONTEND_URL: 'http://localhost:3000',
  JWT_EXPIRES_IN: '7d',
  LLM_PROVIDER: 'auto',
  OLLAMA_BASE_URL: 'http://localhost:11434/v1',
  LLM_API_BASE_URL: 'https://api.groq.com/openai/v1',
  LLM_FALLBACK_MODEL: 'llama3.2:1b-instruct-q4_K_M',
  LLM_TIMEOUT_MS: '90000',
  SANDBOX_TIMEOUT_MS: '10000',
  SANDBOX_MAX_OUTPUT_BYTES: '32768',
};

let validated = false;

const validateEnv = () => {
  if (validated) return;
  validated = true;

  // Normalize common MONGO_URI alias to MONGODB_URI if set
  if (!process.env.MONGODB_URI && process.env.MONGO_URI) {
    process.env.MONGODB_URI = process.env.MONGO_URI;
  }

  // Backward compatibility: preserve legacy LLM_BASE_URL as OLLAMA_BASE_URL when local
  if (!process.env.OLLAMA_BASE_URL && process.env.LLM_BASE_URL) {
    process.env.OLLAMA_BASE_URL = process.env.LLM_BASE_URL;
  }

  for (const [key, value] of Object.entries(DEFAULTS)) {
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }

  const isVercel = Boolean(process.env.VERCEL);
  const isProduction = process.env.NODE_ENV === 'production';
  const explicitMode = String(process.env.RESILIFY_STORAGE_MODE || '').trim().toLowerCase();
  const usingLocalStorage =
    explicitMode === 'local' ||
    explicitMode === 'local-file' ||
    (!isVercel && explicitMode !== 'mongodb' && !process.env.MONGODB_URI);

  const missingCritical = [];

  if (!process.env.MONGODB_URI && !usingLocalStorage) {
    missingCritical.push('MONGODB_URI');
  }
  if (!process.env.JWT_SECRET) {
    missingCritical.push('JWT_SECRET');
  }

  if (missingCritical.length > 0) {
    // Fail fast on standalone production servers (except Vercel & local-file desktop mode)
    if (isProduction && !isVercel && !usingLocalStorage) {
      console.error(
        `\n❌ STARTUP ERROR: Missing required production environment variables:\n   ${missingCritical.join(', ')}\n`
      );
      process.exit(1);
    }

    if (process.env.NODE_ENV !== 'test') {
      console.warn(
        `\n⚠️  ENV WARNING: Missing environment variables: ${missingCritical.join(', ')}.`
      );
    }
    if (!process.env.JWT_SECRET) {
      process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
      if (process.env.NODE_ENV !== 'test') {
        console.warn('   → Generated ephemeral JWT_SECRET for this session.');
      }
    }
    if (!process.env.MONGODB_URI && !usingLocalStorage && process.env.NODE_ENV !== 'test') {
      console.warn(
        '   → Running without MONGODB_URI. Health endpoint will report degraded DB state until configured.\n'
      );
    }
  }

  if (!process.env.WEBHOOK_SECRET && !isVercel && process.env.NODE_ENV !== 'test') {
    console.warn('⚠️  WEBHOOK_SECRET is not set. Configure it in backend/.env to protect POST /api/webhooks.');
  }
};

module.exports = { validateEnv, DEFAULTS };
