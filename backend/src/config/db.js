/**
 * Resilify AI - MongoDB Connection & Live Health Diagnostics
 * Uses Mongoose with connection pooling and non-blocking health probes.
 */
'use strict';

const mongoose = require('mongoose');

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersRegistered = false;

const registerConnectionListeners = () => {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('disconnected', () => {
    console.warn('⚠️  MongoDB disconnected.');
  });

  mongoose.connection.on('error', (err) => {
    console.error('❌ MongoDB connection error:', err.message);
  });
};

/**
 * Connects to MongoDB if MONGODB_URI is configured.
 * Returns { connected: boolean, host?: string, reason?: string }.
 */
const connectDB = async () => {
  registerConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    return { connected: true, host: mongoose.connection.host };
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    return { connected: false, reason: 'MONGODB_URI is not configured.' };
  }

  try {
    const conn = await mongoose.connect(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
    });
    console.log(`✅ MongoDB connected: ${conn.connection.host}`);
    return { connected: true, host: conn.connection.host };
  } catch (error) {
    console.error('❌ MongoDB connection failed:', error.message);
    if (process.env.NODE_ENV === 'production') {
      throw error;
    }
    return { connected: false, reason: error.message };
  }
};

const isDBConnected = () => mongoose.connection.readyState === 1;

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
      error: process.env.MONGODB_URI ? 'Not connected to MongoDB.' : 'MONGODB_URI is not configured.',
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
      error: err.message,
    };
  }
};

module.exports = { connectDB, isDBConnected, getMongoHealth };
