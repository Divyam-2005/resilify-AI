/**
 * Resilify AI - JWT Authentication Middleware (v2)
 * Validates Bearer token and forwards standardized AppErrors.
 */
'use strict';

const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { isLocalStorageMode } = require('../config/db');
const localStore = require('../storage/localStore');

const protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return next(new AppError('Not authorized — no token provided.', 401, 'UNAUTHORIZED'));
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = isLocalStorageMode()
      ? await localStore.findUserById(decoded.id, { includePassword: false })
      : await User.findById(decoded.id).select('-password');

    if (!req.user) {
      return next(
        new AppError('User associated with this token no longer exists.', 401, 'USER_NOT_FOUND')
      );
    }

    return next();
  } catch (error) {
    return next(error);
  }
};

const adminOnly = (req, res, next) => {
  if (req.user && req.user.role === 'admin') {
    return next();
  }
  return next(new AppError('Access denied — admin role required.', 403, 'FORBIDDEN'));
};

module.exports = { protect, adminOnly };
