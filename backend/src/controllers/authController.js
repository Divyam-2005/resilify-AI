/**
 * Resilify AI - Auth Controller (v2)
 * Uses Zod request validation middleware and standardized AppError responses.
 */
'use strict';

const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { isLocalStorageMode } = require('../config/db');
const localStore = require('../storage/localStore');

const signToken = (userId) =>
  jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });

const sendTokenResponse = (user, statusCode, res) => {
  const token = signToken(user._id);
  return res.status(statusCode).json({
    success: true,
    token,
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    },
  });
};

const isLoopbackRequest = (req) => {
  const addr = String(req.ip || req.socket?.remoteAddress || '').trim();
  return (
    addr === '127.0.0.1' ||
    addr === '::1' ||
    addr === '::ffff:127.0.0.1' ||
    addr.startsWith('127.')
  );
};

/**
 * POST /api/auth/register
 */
const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;
    const user = isLocalStorageMode()
      ? await localStore.createUser({ name, email, password })
      : await User.create({ name, email, password });
    return sendTokenResponse(user, 201, res);
  } catch (error) {
    return next(error);
  }
};

/**
 * POST /api/auth/login
 */
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (isLocalStorageMode()) {
      const user = await localStore.findUserByEmail(email, { includePassword: true });
      if (!user) {
        return next(new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS'));
      }
      const isMatch = await localStore.comparePassword(password, user.password);
      if (!isMatch) {
        return next(new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS'));
      }
      return sendTokenResponse(user, 200, res);
    }

    const user = await User.findOne({ email }).select('+password');
    if (!user) {
      return next(new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS'));
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return next(new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS'));
    }

    return sendTokenResponse(user, 200, res);
  } catch (error) {
    return next(error);
  }
};

/**
 * POST /api/auth/local-session
 * Zero-config auto-session strictly for local desktop / loopback `local-file` mode.
 * Disabled on Vercel and non-loopback requests.
 */
const createLocalSession = async (req, res, next) => {
  try {
    if (process.env.VERCEL || !isLocalStorageMode() || !isLoopbackRequest(req)) {
      return next(new AppError('Local workspace session is unavailable in this environment.', 404, 'ROUTE_NOT_FOUND'));
    }

    const user = await localStore.ensureDefaultDesktopUser();
    return sendTokenResponse(user, 200, res);
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/auth/me
 */
const getMe = async (req, res) =>
  res.status(200).json({
    success: true,
    user: req.user,
  });

module.exports = { register, login, createLocalSession, getMe };
