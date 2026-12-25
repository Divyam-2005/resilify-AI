/**
 * Resilify AI v2 - Backend Hardening, SSE, Sandbox & API Verification Tests
 * Run with: npm test (node --test test/*.test.js)
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-for-resilify-v2-verification';
delete process.env.MONGODB_URI;

const app = require('../src/app');
const Incident = require('../src/models/Incident');
const { ruleBasedParse } = require('../src/agents/parserAgent');
const { runVerification } = require('../src/services/sandboxService');
const { runPipeline } = require('../src/services/incidentService');
const { registerRun, cancelRun, unregisterRun } = require('../src/services/pipelineRegistry');
const {
  getOllamaOpenAIBaseUrl,
  getCloudApiBaseUrl,
  getModelChain,
  resolveAiProvider,
} = require('../src/services/localAiService');
const exportedServerApp = require('../src/server');
const { INCIDENT_PRESETS } = require('../src/data/presets');

test('Incident schema persists v2 fields and defines required compound indexes', () => {
  const paths = Incident.schema.paths;
  for (const field of [
    'affectedFunction',
    'fixHint',
    'verificationCommands',
    'verificationResult',
    'modelUsed',
    'usedFallback',
    'demoMode',
    'stageLatencies',
  ]) {
    assert.ok(paths[field], `Expected Incident schema path '${field}' to exist`);
  }

  const indexes = Incident.schema.indexes().map(([spec]) => JSON.stringify(spec));
  assert.ok(indexes.includes(JSON.stringify({ status: 1, createdAt: -1 })), 'Missing { status: 1, createdAt: -1 } index');
  assert.ok(indexes.includes(JSON.stringify({ serviceName: 1 })), 'Missing { serviceName: 1 } index');
});

test('localAiService supports dual-mode Ollama + Cloud provider resolution and Vercel defaults', async () => {
  const prevEnv = {
    VERCEL: process.env.VERCEL,
    LLM_PROVIDER: process.env.LLM_PROVIDER,
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_API_BASE_URL: process.env.LLM_API_BASE_URL,
    LLM_MODEL: process.env.LLM_MODEL,
    OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL,
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_FALLBACK_MODEL: process.env.LLM_FALLBACK_MODEL,
  };

  try {
    delete process.env.OLLAMA_BASE_URL;
    delete process.env.LLM_BASE_URL;
    delete process.env.LLM_MODEL;
    delete process.env.LLM_FALLBACK_MODEL;
    delete process.env.LLM_API_BASE_URL;

    assert.equal(getOllamaOpenAIBaseUrl(), 'http://localhost:11434/v1');
    assert.equal(getCloudApiBaseUrl(), 'https://api.groq.com/openai/v1');

    const chain = getModelChain('codellama:7b', 'ollama');
    assert.equal(chain[0], 'codellama:7b');
    assert.equal(chain[1], 'llama3.2:1b-instruct-q4_K_M');

    // Vercel + auto + LLM_API_KEY -> cloud mode
    process.env.VERCEL = '1';
    process.env.LLM_PROVIDER = 'auto';
    process.env.LLM_API_KEY = 'gsk_test_fake_key_123';
    const cloudResolved = await resolveAiProvider({ timeoutMs: 200 });
    assert.equal(cloudResolved.mode, 'cloud');
    assert.equal(cloudResolved.providerLabel, 'Groq Cloud');
    assert.equal(cloudResolved.activeModel, 'llama-3.3-70b-versatile');

    // Vercel + auto + no LLM_API_KEY -> graceful demo mode
    delete process.env.LLM_API_KEY;
    const demoResolved = await resolveAiProvider({ timeoutMs: 200 });
    assert.equal(demoResolved.mode, 'demo');
    assert.equal(demoResolved.providerLabel, 'Demo Simulator');
  } finally {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('server.js exports Express app cleanly for Vercel without starting listener on require', () => {
  assert.equal(typeof exportedServerApp, 'function');
  assert.equal(exportedServerApp.get('trust proxy'), 1);
});

test('parserAgent fallback preserves CRITICAL severity (no downgrade to HIGH)', () => {
  const dbLog = INCIDENT_PRESETS.find((p) => p.id === 'db-pool-exhaustion').log;
  const parsed = ruleBasedParse(dbLog);

  assert.equal(parsed.errorType, 'DATABASE_TIMEOUT');
  assert.equal(parsed.severity, 'CRITICAL');
  assert.equal(parsed.filePath, '/app/src/repositories/orderRepository.js');
  assert.equal(parsed.lineNumber, 42);
});

test('sandboxService blocks RCE / non-allowlisted commands with 400 COMMAND_NOT_ALLOWED', async () => {
  await assert.rejects(
    () => runVerification({ command: 'npm test && whoami', proposedPatch: 'const a = 1;' }),
    (err) => err.code === 'COMMAND_NOT_ALLOWED' && err.statusCode === 400
  );

  await assert.rejects(
    () => runVerification({ command: 'rm -rf /', proposedPatch: 'const a = 1;' }),
    (err) => err.code === 'COMMAND_NOT_ALLOWED' && err.statusCode === 400
  );
});

test('sandboxService fails on invalid syntax and passes on valid distinct patch with real assertions', async () => {
  const bad = await runVerification({
    command: 'sandbox:verify',
    originalCode: 'const x = 1;',
    proposedPatch: 'function broken( { return ;;; }',
  });
  assert.equal(bad.success, false);
  assert.notEqual(bad.exitCode, 0);

  const good = await runVerification({
    command: 'sandbox:verify',
    originalCode: 'function getId(u) { return u.id; }',
    proposedPatch: 'function getId(u) { return u?.id ?? null; }',
  });
  assert.equal(good.success, true);
  assert.equal(good.exitCode, 0);
  assert.ok(good.assertions.passed >= 4);
  assert.equal(good.assertions.failed, 0);
});

test('runPipeline in demoMode emits delta-only llm:token, sandbox events, and completes cleanly', async () => {
  const events = [];
  const tokenDeltas = [];
  const preset = INCIDENT_PRESETS[0];

  const incident = await runPipeline({
    rawLog: preset.log,
    serviceName: preset.serviceName,
    demoMode: true,
    runSandbox: true,
    onEvent: (name, payload) => {
      events.push(name);
      if (name === 'llm:token') {
        assert.equal(typeof payload.delta, 'string');
        assert.equal('accumulated' in payload, false, 'llm:token must emit delta only, not accumulated string');
        tokenDeltas.push(payload.delta);
      }
    },
  });

  assert.ok(events.includes('stage:start'));
  assert.ok(events.includes('stage:complete'));
  assert.ok(events.includes('llm:token'));
  assert.ok(events.includes('sandbox:stdout'));
  assert.ok(events.includes('sandbox:result'));
  assert.ok(events.includes('pipeline:complete'));
  assert.ok(tokenDeltas.length > 3);
  assert.equal(incident.verificationResult.success, true);
  assert.equal(incident.modelUsed, 'demo-simulator');
});

test('pipelineRegistry + AbortController cancels an active demo pipeline mid-flight', async () => {
  const controller = new AbortController();
  const fakeId = '65a1b2c3d4e5f60708090a1b';
  const userId = '65a1b2c3d4e5f60708090a1c';
  const events = [];

  registerRun(fakeId, userId, controller);
  setTimeout(() => {
    const res = cancelRun(fakeId, userId);
    assert.equal(res.cancelled, true);
  }, 150);

  await assert.rejects(
    () =>
      runPipeline({
        incidentId: fakeId,
        rawLog: INCIDENT_PRESETS[2].log,
        serviceName: 'inventory-service',
        demoMode: true,
        runSandbox: true,
        signal: controller.signal,
        onEvent: (name, payload) => events.push({ name, payload }),
      }),
    (err) => err.name === 'AbortError'
  );

  unregisterRun(fakeId);
  const errEvent = events.find((e) => e.name === 'pipeline:error');
  assert.ok(errEvent, 'Expected pipeline:error event on cancellation');
  assert.equal(errEvent.payload.aborted, true);
});

test('Live HTTP server: /api/system/health, /api/incidents/presets, /api/metrics, and error contract', async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. GET /api/system/health (with dual-mode runtime + cloud metadata)
    const healthRes = await fetch(`${base}/api/system/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.ok(['ok', 'degraded'].includes(health.status));
    assert.ok(['ollama', 'cloud', 'demo'].includes(health.runtime.mode));
    assert.equal(typeof health.runtime.providerLabel, 'string');
    assert.equal(typeof health.runtime.activeModel, 'string');
    assert.equal(typeof health.mongodb.connected, 'boolean');
    assert.equal(typeof health.ollama.connected, 'boolean');
    assert.equal(typeof health.ollama.baseUrl, 'string');
    assert.ok(Array.isArray(health.ollama.models));
    assert.equal(typeof health.cloud.configured, 'boolean');

    // 1b. CORS normalizes trailing slash on ALLOWED_ORIGINS
    const prevAllowed = process.env.ALLOWED_ORIGINS;
    process.env.ALLOWED_ORIGINS = 'https://resilify-demo.vercel.app/, http://localhost:3000/';
    try {
      const corsRes = await fetch(`${base}/api/health`, {
        headers: { Origin: 'https://resilify-demo.vercel.app' },
      });
      assert.equal(corsRes.status, 200);
      assert.equal(
        corsRes.headers.get('access-control-allow-origin'),
        'https://resilify-demo.vercel.app'
      );
    } finally {
      if (prevAllowed === undefined) delete process.env.ALLOWED_ORIGINS;
      else process.env.ALLOWED_ORIGINS = prevAllowed;
    }

    // 2. GET /api/incidents/presets
    const presetsRes = await fetch(`${base}/api/incidents/presets`);
    assert.equal(presetsRes.status, 200);
    const presets = await presetsRes.json();
    assert.equal(presets.success, true);
    assert.equal(presets.data.length, 3);
    assert.deepEqual(
      presets.data.map((p) => p.id),
      ['null-pointer', 'db-pool-exhaustion', 'async-race-condition']
    );

    // 3. GET /api/metrics (CommonJS metricsController wired cleanly with v2 telemetry fields)
    const metricsRes = await fetch(`${base}/api/metrics`);
    assert.equal(metricsRes.status, 200);
    const metrics = await metricsRes.json();
    assert.equal(metrics.success, true);
    assert.ok(metrics.metrics);
    assert.equal(typeof metrics.metrics.sandboxVerificationRate, 'number');
    assert.ok(metrics.metrics.avgStageLatencies);
    assert.equal(metrics.metrics.resolutionTrend.length, 7);

    // 4. Standardized error shape on 404
    const notFoundRes = await fetch(`${base}/api/does-not-exist`);
    assert.equal(notFoundRes.status, 404);
    const notFoundBody = await notFoundRes.json();
    assert.equal(notFoundBody.error.code, 'ROUTE_NOT_FOUND');
    assert.equal(typeof notFoundBody.error.message, 'string');

    // 5. Standardized Zod validation error shape on /api/auth/login
    const badLoginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email', password: '' }),
    });
    assert.equal(badLoginRes.status, 400);
    const badLoginBody = await badLoginRes.json();
    assert.equal(badLoginBody.error.code, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(badLoginBody.error.details));
    assert.ok(badLoginBody.error.details.length >= 2);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
