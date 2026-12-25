/**
 * Resilify AI Desktop — Local Same-Origin Express + Next.js Static Host
 *
 * Boots the existing `backend/` Express API directly on `127.0.0.1:0` (OS-assigned free port)
 * and serves the packaged Next.js desktop export (`bundle/web`) from the exact same local
 * origin so SSE streaming, dynamic `/incidents/[id]` navigation, and API calls work with
 * zero CORS setup and zero external MongoDB or Node.js prerequisites.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const ensurePersistedJwtSecret = (userDataDir) => {
  fs.mkdirSync(userDataDir, { recursive: true });
  const secretPath = path.join(userDataDir, 'jwt.secret');

  try {
    const existing = fs.readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= 32) {
      return existing;
    }
  } catch {
    // Generate below
  }

  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretPath, secret, { encoding: 'utf8', mode: 0o600 });
  return secret;
};

const resolveHtmlFile = (webDir, reqPath) => {
  const cleanPath = String(reqPath || '/').split('?')[0].replace(/\/+$/, '') || '/';

  if (cleanPath === '/') {
    const indexFile = path.join(webDir, 'index.html');
    return fs.existsSync(indexFile) ? indexFile : null;
  }

  // Dynamic Next.js route: /incidents/<24-hex-id> -> incidents/[id].html
  if (/^\/incidents\/[^/]+$/i.test(cleanPath)) {
    const dynamicHtml = path.join(webDir, 'incidents', '[id].html');
    if (fs.existsSync(dynamicHtml)) return dynamicHtml;
    const dynamicDirIndex = path.join(webDir, 'incidents', '[id]', 'index.html');
    if (fs.existsSync(dynamicDirIndex)) return dynamicDirIndex;
  }

  const relative = cleanPath.replace(/^\/+/, '');
  // Guard against directory traversal
  const normalized = path.normalize(relative);
  if (normalized.startsWith('..') || path.isAbsolute(normalized)) {
    return null;
  }

  const directHtml = path.join(webDir, `${normalized}.html`);
  if (fs.existsSync(directHtml)) return directHtml;

  const nestedIndex = path.join(webDir, normalized, 'index.html');
  if (fs.existsSync(nestedIndex)) return nestedIndex;

  return null;
};

const startDesktopServer = async ({ userDataDir, backendDir, webDir }) => {
  const jwtSecret = ensurePersistedJwtSecret(userDataDir);

  // Configure zero-config local desktop runtime before loading backend modules
  process.env.NODE_ENV = 'production';
  process.env.RESILIFY_STORAGE_MODE = 'local';
  process.env.RESILIFY_DATA_DIR = userDataDir;
  process.env.JWT_SECRET = jwtSecret;
  process.env.LLM_PROVIDER = process.env.LLM_PROVIDER || 'auto';
  delete process.env.VERCEL;
  delete process.env.MONGODB_URI;
  delete process.env.MONGO_URI;
  if (process.versions && process.versions.electron) {
    process.env.RESILIFY_ELECTRON = '1';
  }

  // Load Express & Resilify backend cleanly from the bundled backend directory
  const express = require(path.join(backendDir, 'node_modules', 'express'));
  const { validateEnv } = require(path.join(backendDir, 'src', 'config', 'env'));
  const { connectDB } = require(path.join(backendDir, 'src', 'config', 'db'));
  const backendApp = require(path.join(backendDir, 'src', 'app'));

  validateEnv();
  await connectDB();

  const hostApp = express();
  hostApp.set('trust proxy', 1);

  // 1. Forward all `/api` requests straight to the existing Resilify Express backend
  hostApp.use((req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) {
      return backendApp(req, res, next);
    }
    return next();
  });

  // 2. Serve packaged Next.js static export assets on the exact same origin
  if (webDir && fs.existsSync(webDir)) {
    hostApp.use(
      express.static(webDir, {
        index: false,
        extensions: ['html'],
        maxAge: '1d',
      })
    );

    hostApp.get('*', (req, res, next) => {
      if (req.path === '/api' || req.path.startsWith('/api/')) {
        return next();
      }
      const targetHtml = resolveHtmlFile(webDir, req.path);
      if (targetHtml) {
        return res.sendFile(targetHtml);
      }
      const notFoundHtml = path.join(webDir, '404.html');
      if (fs.existsSync(notFoundHtml)) {
        return res.status(404).sendFile(notFoundHtml);
      }
      return res.status(404).send('Page not found');
    });
  } else {
    hostApp.use(backendApp);
  }

  const server = http.createServer(hostApp);
  // Preserve long-lived local Ollama SSE streams
  server.keepAliveTimeout = 120000;
  server.headersTimeout = 125000;

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });

  const address = server.address();
  const port = address.port;
  const origin = `http://127.0.0.1:${port}`;
  process.env.FRONTEND_URL = origin;
  process.env.ALLOWED_ORIGINS = `${origin},http://localhost:${port}`;

  const close = () =>
    new Promise((resolve) => {
      server.close(() => resolve());
      // Ensure keep-alive sockets don't block app exit
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
    });

  return { server, port, origin, userDataDir, close };
};

module.exports = { startDesktopServer, ensurePersistedJwtSecret, resolveHtmlFile };
