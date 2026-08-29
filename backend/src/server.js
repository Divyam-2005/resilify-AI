/**
 * Resilify AI — Express Server Entry Point
 * Phase 1: Core server setup with MongoDB, Socket.IO, security middleware
 */
require('dotenv').config();
const http = require('http');
const app = require('./app');
const { connectDB } = require('./config/db');
const { initSocket } = require('./config/socket');
const { validateEnv } = require('./config/env');

// ---- Validate required environment variables on startup ----
validateEnv();

const PORT = process.env.PORT || 5000;

// ---- Create HTTP server (required for Socket.IO) ----
const server = http.createServer(app);

// ---- Initialize Socket.IO ----
initSocket(server);

// ---- Connect to MongoDB Atlas, then start server ----
connectDB()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`\n🚀 Resilify AI Backend running on port ${PORT}`);
      console.log(`   Mode:        ${process.env.NODE_ENV}`);
      console.log(`   LLM Target:  ${process.env.LLM_BASE_URL}`);
      console.log(`   Model:       ${process.env.LLM_MODEL}\n`);
    });
  })
  .catch((err) => {
    console.error('❌ Failed to connect to MongoDB. Server not started.', err);
    process.exit(1);
  });

// ---- Graceful shutdown ----
process.on('SIGTERM', () => {
  console.log('SIGTERM received. Shutting down gracefully...');
  server.close(() => {
    console.log('HTTP server closed.');
    process.exit(0);
  });
});
