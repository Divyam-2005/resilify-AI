/**
 * Resilify AI - Environment Configuration & Validation
 * Applies safe local Ollama defaults and enforces strict secrets in production.
 */
'use strict';

const crypto = require('crypto');

const DEFAULTS = {
  PORT: '5000',
  NODE_ENV: 'development',
  FRONTEND_URL: 'http://localhost:3000',
  JWT_EXPIRES_IN: '7d',
  LLM_BASE_URL: 'http://localhost:11434/v1',
  LLM_API_KEY: 'ollama',
  LLM_MODEL: 'qwen2.5-coder:1.5b-instruct-q4_K_M',
  LLM_FALLBACK_MODEL: 'llama3.2:1b-instruct-q4_K_M',
  LLM_TIMEOUT_MS: '90000',
  SANDBOX_TIMEOUT_MS: '10000',
  SANDBOX_MAX_OUTPUT_BYTES: '32768',
};

const validateEnv = () => {
  // Normalize common MONGO_URI alias to MONGODB_URI if set
  if (!process.env.MONGODB_URI && process.env.MONGO_URI) {
    process.env.MONGODB_URI = process.env.MONGO_URI;
  }

  for (const [key, value] of Object.entries(DEFAULTS)) {
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }

  const isProduction = process.env.NODE_ENV === 'production';
  const missingCritical = [];

  if (!process.env.MONGODB_URI) {
    missingCritical.push('MONGODB_URI');
  }
  if (!process.env.JWT_SECRET) {
    missingCritical.push('JWT_SECRET');
  }

  if (missingCritical.length > 0) {
    if (isProduction) {
      console.error(
        `\n❌ STARTUP ERROR: Missing required production environment variables:\n   ${missingCritical.join(', ')}\n`
      );
      process.exit(1);
    }

    console.warn(
      `\n⚠️  DEV MODE WARNING: Missing environment variables: ${missingCritical.join(', ')}.`
    );
    if (!process.env.JWT_SECRET) {
      process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
      console.warn('   → Generated ephemeral development JWT_SECRET for this session.');
    }
    if (!process.env.MONGODB_URI) {
      console.warn(
        '   → Running without MongoDB Atlas URI. Health endpoint will report degraded DB state; copy backend/.env.example to backend/.env for persistence.\n'
      );
    }
  }

  if (!process.env.WEBHOOK_SECRET) {
    console.warn('⚠️  WEBHOOK_SECRET is not set. Configure it in backend/.env to protect POST /api/webhooks.');
  }
};

module.exports = { validateEnv, DEFAULTS };
