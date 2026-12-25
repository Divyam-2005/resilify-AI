/**
 * Resilify AI - MongoDB Connection & Live Health Diagnostics (v2 — Vercel Promise Cache)
 * Caches Mongoose connection promises across serverless invocations so cold starts
 * never query Mongoose before Atlas connects.
 */
'use strict';

const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const localStore = require('../storage/localStore');

/**
 * Determines whether Resilify should use the zero-config pure-JS atomic JSON store.
 * - Explicit `RESILIFY_STORAGE_MODE=local` always activates local-file mode.
 * - Explicit `RESILIFY_STORAGE_MODE=mongodb` forces MongoDB mode.
 * - Outside Vercel, missing `MONGODB_URI` / `MONGO_URI` automatically activates local-file mode.
 * - Whenever `MONGODB_URI` is provided (including Vercel Atlas), MongoDB mode stays active.
 */
const isLocalStorageMode = () => {
  const mode = String(process.env.RESILIFY_STORAGE_MODE || '').trim().toLowerCase();
  if (mode === 'local' || mode === 'local-file') return true;
  if (mode === 'mongodb' || mode === 'mongo') return false;
  if (process.env.VERCEL) return false;
  return !(process.env.MONGODB_URI || process.env.MONGO_URI);
};

const getStorageMode = () => (isLocalStorageMode() ? 'local-file' : 'mongodb');

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

const dbCache =
  global.__resilifyMongooseCache ||
  (global.__resilifyMongooseCache = {
    promise: null,
    listenersRegistered: false,
    lastConnectError: null,
  });

const scrubUriSecrets = (msg) =>
  String(msg || '').replace(/mongodb(?:\+srv)?:\/\/[^\s"'`]+/gi, 'mongodb***://***@***');

const registerConnectionListeners = () => {
  if (dbCache.listenersRegistered) return;
  dbCache.listenersRegistered = true;

  mongoose.connection.on('disconnected', () => {
    dbCache.promise = null;
    console.warn('⚠️  MongoDB disconnected.');
  });

  mongoose.connection.on('error', (err) => {
    dbCache.lastConnectError = scrubUriSecrets(err.message);
    console.error('❌ MongoDB connection error:', dbCache.lastConnectError);
  });
};

const isDBConnected = () => {
  if (isLocalStorageMode()) return true;
  return mongoose.connection.readyState === 1;
};

/**
 * Connects to MongoDB with promise caching across cold Vercel invocations,
 * or initializes the zero-config local atomic JSON store when in local-file mode.
 * Returns { connected: boolean, mode: 'mongodb' | 'local-file', host?: string, reason?: string }.
 */
const connectDB = async () => {
  if (isLocalStorageMode()) {
    const info = await localStore.ensureReady();
    if (process.env.NODE_ENV !== 'test') {
      console.log(`✅ Local Workspace storage ready: ${info.dataDir}`);
    }
    return {
      connected: true,
      mode: 'local-file',
      host: info.dataDir,
      dataDir: info.dataDir,
    };
  }

  registerConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    dbCache.lastConnectError = null;
    return { connected: true, mode: 'mongodb', host: mongoose.connection.host };
  }

  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) {
    dbCache.lastConnectError = 'MONGODB_URI is not configured.';
    return { connected: false, mode: 'mongodb', reason: dbCache.lastConnectError };
  }

  if (!dbCache.promise) {
    dbCache.promise = mongoose
      .connect(uri, {
        maxPoolSize: process.env.VERCEL ? 5 : 10,
        serverSelectionTimeoutMS: 10000,
        socketTimeoutMS: 45000,
      })
      .then((conn) => {
        dbCache.lastConnectError = null;
        if (process.env.NODE_ENV !== 'test') {
          console.log(`✅ MongoDB connected: ${conn.connection.host}`);
        }
        return conn;
      })
      .catch((error) => {
        dbCache.promise = null;
        dbCache.lastConnectError = scrubUriSecrets(error.message);
        console.error('❌ MongoDB connection failed:', dbCache.lastConnectError);
        throw error;
      });
  }

  try {
    const conn = await dbCache.promise;
    return { connected: true, mode: 'mongodb', host: conn.connection.host };
  } catch (error) {
    if (process.env.NODE_ENV === 'production' && !process.env.VERCEL) {
      throw error;
    }
    return {
      connected: false,
      mode: 'mongodb',
      reason: dbCache.lastConnectError || scrubUriSecrets(error.message),
    };
  }
};

/**
 * Express middleware that awaits cached MongoDB connection on incoming requests
 * (or ensures the local atomic JSON store is initialized in local-file mode).
 */
const ensureDBConnection = ({ required = false } = {}) => async (req, res, next) => {
  try {
    if (isLocalStorageMode()) {
      await localStore.ensureReady();
      return next();
    }

    if (!isDBConnected() && (process.env.MONGODB_URI || process.env.MONGO_URI)) {
      await connectDB();
    }

    if (required && !isDBConnected()) {
      return next(
        new AppError(
          'Database is currently unavailable. Check MONGODB_URI configuration.',
          503,
          'DB_UNAVAILABLE',
          { reason: dbCache.lastConnectError || 'Not connected to MongoDB.' }
        )
      );
    }

    return next();
  } catch (err) {
    if (!required) return next();
    return next(
      new AppError(
        'Database connection failed.',
        503,
        'DB_UNAVAILABLE',
        { reason: scrubUriSecrets(err.message) }
      )
    );
  }
};

/**
 * Probes active storage backend (`local-file` or `mongodb`) with a short timeout.
 */
const getMongoHealth = async (timeoutMs = 2000) => {
  if (isLocalStorageMode()) {
    return localStore.healthCheck();
  }

  const readyState = mongoose.connection.readyState;
  const state = READY_STATE_LABELS[readyState] || 'unknown';

  if (readyState !== 1 || !mongoose.connection.db) {
    return {
      connected: false,
      mode: 'mongodb',
      state,
      host: mongoose.connection.host || null,
      database: mongoose.connection.name || null,
      latencyMs: null,
      error:
        process.env.MONGODB_URI || process.env.MONGO_URI
          ? dbCache.lastConnectError || 'Not connected to MongoDB.'
          : 'MONGODB_URI is not configured.',
    };
  }

  const start = Date.now();
  try {
    await Promise.race([
      mongoose.connection.db.admin().ping(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('MongoDB ping timeout')), timeoutMs)
      ),
    ]);

    return {
      connected: true,
      mode: 'mongodb',
      state: 'connected',
      host: mongoose.connection.host || null,
      database: mongoose.connection.name || null,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      connected: false,
      mode: 'mongodb',
      state: 'degraded',
      host: mongoose.connection.host || null,
      database: mongoose.connection.name || null,
      latencyMs: Date.now() - start,
      error: scrubUriSecrets(err.message),
    };
  }
};

module.exports = {
  isLocalStorageMode,
  getStorageMode,
  connectDB,
  isDBConnected,
  ensureDBConnection,
  getMongoHealth,
};
