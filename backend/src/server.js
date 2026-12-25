/**
 * Resilify AI - Express Server Entry Point (v2)
 * Socket.IO removed in favor of native HTTP Server-Sent Events (SSE).
 */
'use strict';

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const http = require('http');
const mongoose = require('mongoose');
const app = require('./app');
const { connectDB } = require('./config/db');
const { validateEnv } = require('./config/env');
const { getOllamaOpenAIBaseUrl, getConfiguredModel } = require('./services/localAiService');

validateEnv();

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
      console.log(`   MongoDB:     ${dbResult.connected ? `connected (${dbResult.host})` : `degraded (${dbResult.reason})`}`);
      console.log(`   Ollama API:  ${getOllamaOpenAIBaseUrl()}`);
      console.log(`   Model:       ${getConfiguredModel()}\n`);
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
