/**
 * Resilify AI - Express Server Entry Point (v2 — Zero-Config Vercel + Local Dev)
 *
 * - Exports the Express `app` (`module.exports = app`) for Vercel auto-detection.
 * - Starts an HTTP listener ONLY when run directly locally (`require.main === module && !process.env.VERCEL`).
 */
'use strict';

const path = require('path');
if (process.env.NODE_ENV !== 'test') {
  require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
}

const http = require('http');
const mongoose = require('mongoose');
const app = require('./app');
const { connectDB } = require('./config/db');
const { validateEnv } = require('./config/env');
const {
  getConfiguredProviderMode,
  getOllamaOpenAIBaseUrl,
  getCloudApiBaseUrl,
  hasCloudApiKey,
  getConfiguredModel,
  getCloudModel,
} = require('./services/localAiService');

validateEnv();

if (require.main === module && !process.env.VERCEL) {
  const PORT = parseInt(process.env.PORT, 10) || 5000;
  const server = http.createServer(app);

  // Keep connections alive long enough for local CPU-bound SSE streams
  server.keepAliveTimeout = 120000;
  server.headersTimeout = 125000;

  connectDB()
    .then((dbResult) => {
      server.listen(PORT, () => {
        console.log(`\n🚀 Resilify AI Backend v2 running on port ${PORT}`);
        console.log(`   Mode:        ${process.env.NODE_ENV}`);
        console.log(`   Streaming:   Server-Sent Events (SSE)`);
        console.log(
          `   Storage:     ${
            dbResult.mode === 'local-file'
              ? `Local Workspace (${dbResult.dataDir})`
              : dbResult.connected
              ? `MongoDB connected (${dbResult.host})`
              : `MongoDB degraded (${dbResult.reason})`
          }`
        );
        console.log(`   AI Provider: ${getConfiguredProviderMode()}`);
        console.log(`   Ollama API:  ${getOllamaOpenAIBaseUrl()} (${getConfiguredModel()})`);
        console.log(
          `   Cloud LLM:   ${hasCloudApiKey() ? `${getCloudApiBaseUrl()} (${getCloudModel()})` : 'not configured (optional)'}\n`
        );
      });
    })
    .catch((err) => {
      console.error('❌ Failed to start Resilify AI Backend:', err);
      process.exit(1);
    });

  const shutdown = (signalName) => {
    console.log(`${signalName} received. Shutting down gracefully...`);
    server.close(async () => {
      try {
        await mongoose.connection.close();
      } catch {
        // ignore close errors during shutdown
      }
      console.log('HTTP server closed.');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

module.exports = app;
