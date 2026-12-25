/**
 * Resilify AI - Auth Routes (v2)
 * Validates payloads with Zod schemas.
 */
'use strict';

const express = require('express');
const { register, login, createLocalSession, getMe } = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const { ensureDBConnection } = require('../config/db');
const { validate } = require('../middleware/validate');
const { registerSchema, loginSchema } = require('../validation/schemas');

const router = express.Router();

router.post('/register', validate(registerSchema, 'body'), ensureDBConnection({ required: true }), register);
router.post('/login', validate(loginSchema, 'body'), ensureDBConnection({ required: true }), login);
router.post('/local-session', ensureDBConnection({ required: true }), createLocalSession);
router.get('/me', ensureDBConnection({ required: true }), protect, getMe);

module.exports = router;
