/**
 * Resilify AI - MongoDB Connection & Live Health Diagnostics (v2 — Vercel Promise Cache)
 * Caches Mongoose connection promises across serverless invocations so cold starts
 * never query Mongoose before Atlas connects.
 */
'use strict';

const mongoose = require('mongoose');
const AppError = require('../utils/AppError');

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

const isDBConnected = () => mongoose.connection.readyState === 1;

/**
 * Connects to MongoDB with promise caching across cold Vercel invocations.
 * Returns { connected: boolean, host?: string, reason?: string }.
 */
const connectDB = async () => {
  registerConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    dbCache.lastConnectError = null;
    return { connected: true, host: mongoose.connection.host };
  }

  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) {
    dbCache.lastConnectError = 'MONGODB_URI is not configured.';
    return { connected: false, reason: dbCache.lastConnectError };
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
    return { connected: true, host: conn.connection.host };
  } catch (error) {
    if (process.env.NODE_ENV === 'production' && !process.env.VERCEL) {
      throw error;
    }
    return { connected: false, reason: dbCache.lastConnectError || scrubUriSecrets(error.message) };
  }
};

/**
 * Express middleware that awaits cached MongoDB connection on incoming requests
 * (critical for Vercel cold invocations).
 */
const ensureDBConnection = ({ required = false } = {}) => async (req, res, next) => {
  try {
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
 * Probes MongoDB connection state with a short ping timeout.
 */
const getMongoHealth = async (timeoutMs = 2000) => {
  const readyState = mongoose.connection.readyState;
  const state = READY_STATE_LABELS[readyState] || 'unknown';

  if (readyState !== 1 || !mongoose.connection.db) {
    return {
      connected: false,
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
      state: 'connected',
      host: mongoose.connection.host || null,
      database: mongoose.connection.name || null,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      connected: false,
      state: 'degraded',
      host: mongoose.connection.host || null,
      database: mongoose.connection.name || null,
      latencyMs: Date.now() - start,
      error: scrubUriSecrets(err.message),
    };
  }
};

module.exports = { connectDB, isDBConnected, ensureDBConnection, getMongoHealth };
