/**
 * Resilify AI v2 - Backend Hardening, SSE, Sandbox & API Verification Tests
 * Run with: npm test (node --test test/*.test.js)
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-for-resilify-v2-verification';
delete process.env.MONGODB_URI;

const app = require('../src/app');
const Incident = require('../src/models/Incident');
const { isLocalStorageMode } = require('../src/config/db');
const localStore = require('../src/storage/localStore');
const { ruleBasedParse } = require('../src/agents/parserAgent');
const { runVerification } = require('../src/services/sandboxService');
const { runPipeline } = require('../src/services/incidentService');
const { registerRun, cancelRun, unregisterRun } = require('../src/services/pipelineRegistry');
const {
  getOllamaOpenAIBaseUrl,
  getCloudApiBaseUrl,
  getModelChain,
  resolveAiProvider,
  resolveCloudPreset,
  extractByokOverride,
  sanitizeSecretText,
  sanitizeChatRequestPayload,
  normalizeProviderModels,
  verifyCloudCredentials,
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
    assert.equal(cloudResolved.activeModel, 'openai/gpt-oss-120b');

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

test('BYOK preset allowlist rejects untrusted URLs/presets (SSRF protection) and honors valid presets', () => {
  const groq = resolveCloudPreset('groq');
  assert.equal(groq.baseUrl, 'https://api.groq.com/openai/v1');
  const gemini = resolveCloudPreset('GEMINI');
  assert.equal(gemini.baseUrl, 'https://generativelanguage.googleapis.com/v1beta/openai');

  // SSRF / arbitrary host attempts must be rejected with 400 INVALID_PROVIDER_PRESET
  for (const badPreset of [
    'http://169.254.169.254/latest/meta-data',
    'http://localhost:11434/v1',
    'https://evil.example.com/v1',
    'custom-proxy',
  ]) {
    assert.throws(
      () => resolveCloudPreset(badPreset),
      (err) => err.statusCode === 400 && err.code === 'INVALID_PROVIDER_PRESET'
    );
  }
});

test('per-request BYOK header override switches runtime to cloud without mutating env and scrubs keys', async () => {
  const secretKey = 'gsk_super_secret_byok_test_99887766';
  const prevApiKey = process.env.LLM_API_KEY;
  delete process.env.LLM_API_KEY;

  try {
    const override = extractByokOverride({
      headers: {
        'x-llm-provider': 'cloud',
        'x-llm-preset': 'openrouter',
        'x-llm-model': 'meta-llama/llama-3.3-70b-instruct',
        'x-llm-api-key': secretKey,
      },
    });

    assert.equal(override.provider, 'cloud');
    assert.equal(override.preset.baseUrl, 'https://openrouter.ai/api/v1');
    assert.equal(override.model, 'meta-llama/llama-3.3-70b-instruct');

    const resolved = await resolveAiProvider({ override, timeoutMs: 150 });
    assert.equal(resolved.mode, 'cloud');
    assert.equal(resolved.byok, true);
    assert.equal(resolved.providerLabel, 'OpenRouter (BYOK)');
    assert.equal(resolved.activeModel, 'meta-llama/llama-3.3-70b-instruct');
    assert.equal(process.env.LLM_API_KEY, undefined);

    // Ensure key never leaks through serialized resolved payload or sanitized error message
    const serialized = JSON.stringify(resolved);
    assert.equal(serialized.includes(secretKey), false);
    const scrubbed = sanitizeSecretText(`Upstream failed with Authorization Bearer ${secretKey}`, secretKey);
    assert.equal(scrubbed.includes(secretKey), false);
  } finally {
    if (prevApiKey !== undefined) process.env.LLM_API_KEY = prevApiKey;
  }
});

test('sanitizeChatRequestPayload strips Ollama-only & unsupported fields and uses json_object for Cloud', () => {
  const dirty = {
    model: 'openai/gpt-oss-120b',
    temperature: 0.1,
    max_tokens: 512,
    messages: [{ role: 'system', content: 'Return JSON' }],
    format: 'json',
    keep_alive: '5m',
    options: { num_ctx: 4096 },
    think: true,
    logprobs: true,
    top_logprobs: 3,
    logit_bias: { 12: -1 },
    response_format: { type: 'json_schema', json_schema: { name: 'strict' } },
  };

  const cleaned = sanitizeChatRequestPayload(dirty, 'cloud');
  for (const forbidden of [
    'format',
    'keep_alive',
    'options',
    'think',
    'logprobs',
    'top_logprobs',
    'logit_bias',
  ]) {
    assert.equal(forbidden in cleaned, false, `Expected '${forbidden}' to be stripped for cloud`);
  }
  assert.deepEqual(cleaned.response_format, { type: 'json_object' });
  assert.equal(cleaned.model, 'openai/gpt-oss-120b');
});

test('normalizeProviderModels filters non-chat models, strips Gemini models/ prefix, and pins defaults', () => {
  // 1. Groq: filters audio/moderation/TTS, pins openai/gpt-oss-120b ahead of allam-2-7b
  const groqModels = normalizeProviderModels('groq', [
    { id: 'whisper-large-v3', context_window: 448 },
    { id: 'playai-tts', context_window: 8192 },
    { id: 'canopylabs/orpheus-v1-english', context_window: 4000 },
    { id: 'meta-llama/llama-guard-4-12b', context_window: 131072 },
    { id: 'openai/gpt-oss-safeguard-20b', context_window: 131072 },
    { id: 'allam-2-7b', context_window: 4096 },
    { id: 'llama-3.1-8b-instant', context_window: 131072 },
    { id: 'openai/gpt-oss-120b', context_window: 131072 },
    { id: 'qwen/qwen3-32b', context_window: 131072 },
  ]);
  assert.deepEqual(
    groqModels.map((m) => m.id),
    ['openai/gpt-oss-120b', 'allam-2-7b', 'llama-3.1-8b-instant', 'qwen/qwen3-32b']
  );
  assert.equal(groqModels[0].contextWindow, 131072);

  // 2. OpenAI: filters non-chat models & pins preferred model when available
  const openaiModels = normalizeProviderModels(
    'openai',
    [
      { id: 'text-embedding-3-large' },
      { id: 'whisper-1' },
      { id: 'tts-1-hd' },
      { id: 'dall-e-3' },
      { id: 'omni-moderation-latest' },
      { id: 'sora-2' },
      { id: 'gpt-image-1' },
      { id: 'gpt-4o-transcribe' },
      { id: 'gpt-4o-realtime-preview' },
      { id: 'babbage-002' },
      { id: 'davinci-002' },
      { id: 'gpt-4o' },
      { id: 'gpt-4o-mini' },
      { id: 'o3-mini' },
    ],
    'gpt-4o'
  );
  assert.deepEqual(
    openaiModels.map((m) => m.id),
    ['gpt-4o', 'gpt-4o-mini', 'o3-mini']
  );

  // 3. Gemini: strips leading models/ prefix and filters non-chat models
  const geminiModels = normalizeProviderModels('gemini', [
    { id: 'models/text-embedding-004', inputTokenLimit: 2048 },
    { id: 'models/imagen-3.0-generate-002' },
    { id: 'models/veo-2.0-generate-001' },
    { id: 'models/aqa' },
    { id: 'models/gemini-2.5-flash-preview-tts' },
    { id: 'models/lyria-realtime-exp' },
    { id: 'models/gemini-2.5-pro', displayName: 'Gemini 2.5 Pro', inputTokenLimit: 1048576 },
    { id: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', inputTokenLimit: 1048576 },
  ]);
  assert.deepEqual(
    geminiModels.map((m) => m.id),
    ['gemini-2.5-flash', 'gemini-2.5-pro']
  );
  assert.equal(geminiModels[0].label, 'Gemini 2.5 Flash');
  assert.equal(geminiModels[0].contextWindow, 1048576);

  // 4. OpenRouter: keeps text-output models, sorts alphabetically, pins preset default first
  const orModels = normalizeProviderModels('openrouter', [
    {
      id: 'black-forest-labs/flux-pro',
      name: 'FLUX Pro',
      architecture: { output_modalities: ['image'], modality: 'text->image' },
    },
    {
      id: 'z-ai/glm-4.5',
      name: 'GLM 4.5',
      context_length: 128000,
      architecture: { output_modalities: ['text'], modality: 'text->text' },
    },
    {
      id: 'anthropic/claude-3.5-sonnet',
      name: 'Claude 3.5 Sonnet',
      context_length: 200000,
      architecture: { output_modalities: ['text'], modality: 'text+image->text' },
    },
    {
      id: 'meta-llama/llama-3.3-70b-instruct',
      name: 'Llama 3.3 70B Instruct',
      context_length: 131072,
      architecture: { output_modalities: ['text'], modality: 'text->text' },
    },
  ]);
  assert.deepEqual(
    orModels.map((m) => m.id),
    [
      'meta-llama/llama-3.3-70b-instruct',
      'anthropic/claude-3.5-sonnet',
      'z-ai/glm-4.5',
    ]
  );
});

test('verifyCloudCredentials discovers models (OpenRouter /models/user -> /models fallback & 1-token chat fallback)', async () => {
  const originalFetch = global.fetch;
  try {
    // Case A: OpenRouter /models/user empty -> falls back to /models and returns normalized array
    const seenUrls = [];
    global.fetch = async (url) => {
      seenUrls.push(String(url));
      if (String(url).endsWith('/models/user')) {
        return { ok: true, status: 200, json: async () => ({ data: [] }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: [
            { id: 'openai/gpt-4o-mini', context_length: 128000, architecture: { output_modalities: ['text'] } },
            { id: 'meta-llama/llama-3.3-70b-instruct', context_length: 131072, architecture: { output_modalities: ['text'] } },
            { id: 'stabilityai/sdxl', architecture: { output_modalities: ['image'] } },
          ],
        }),
      };
    };

    const orResult = await verifyCloudCredentials({
      presetName: 'openrouter',
      model: '',
      apiKey: 'sk-or-v1-test-key-123456',
    });
    assert.equal(orResult.ok, true);
    assert.equal(seenUrls[0], 'https://openrouter.ai/api/v1/models/user');
    assert.equal(seenUrls[1], 'https://openrouter.ai/api/v1/models');
    assert.deepEqual(
      orResult.models.map((m) => m.id),
      ['meta-llama/llama-3.3-70b-instruct', 'openai/gpt-4o-mini']
    );
    assert.equal(orResult.model, 'meta-llama/llama-3.3-70b-instruct');

    // Case B: Provider rejects /models (404) but passes 1-token chat probe -> graceful [defaultModel] fallback
    global.fetch = async (url) => {
      if (String(url).endsWith('/models')) {
        return { ok: false, status: 404, json: async () => ({}) };
      }
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) };
    };

    const fallbackRes = await verifyCloudCredentials({
      presetName: 'groq',
      model: '',
      apiKey: 'gsk_test_fallback_123456',
    });
    assert.equal(fallbackRes.ok, true);
    assert.equal(fallbackRes.model, 'openai/gpt-oss-120b');
    assert.deepEqual(fallbackRes.models, [
      { id: 'openai/gpt-oss-120b', label: 'openai/gpt-oss-120b', contextWindow: null },
    ]);
  } finally {
    global.fetch = originalFetch;
  }
});

test('BYOK Cloud override runs all 3 stages live (json_object, zero fallback) and scrubs keys on HTTP error', async () => {
  const secretKey = 'gsk_NEVER_LEAK_IN_FALLBACK_REASON_991122';
  const originalFetch = global.fetch;

  const override = extractByokOverride({
    headers: {
      'x-llm-provider': 'cloud',
      'x-llm-preset': 'groq',
      'x-llm-model': 'openai/gpt-oss-120b',
      'x-llm-api-key': secretKey,
    },
  });

  try {
    // 1. Live 3-stage Cloud BYOK success: verify headers, json_object, JSON system prompt, zero fallback
    const capturedRequests = [];
    let callIdx = 0;

    global.fetch = async (url, init = {}) => {
      const reqBody = JSON.parse(init.body || '{}');
      const authHeader =
        init.headers instanceof Headers
          ? init.headers.get('authorization')
          : init.headers?.authorization || init.headers?.Authorization || '';
      capturedRequests.push({ url: String(url), authHeader, body: reqBody });
      callIdx += 1;

      if (callIdx === 1) {
        return new Response(
          JSON.stringify({
            id: 'chatcmpl-1',
            object: 'chat.completion',
            choices: [
              {
                index: 0,
                message: {
                  role: 'assistant',
                  content: JSON.stringify({
                    errorType: 'UNHANDLED_EXCEPTION',
                    severity: 'CRITICAL',
                    filePath: '/app/src/services/paymentService.js',
                    lineNumber: 88,
                    summary: 'Null dereference on customer.billingProfile in chargeCustomer.',
                  }),
                },
                finish_reason: 'stop',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      if (callIdx === 2) {
        return new Response(
          JSON.stringify({
            id: 'chatcmpl-2',
            object: 'chat.completion',
            choices: [
              {
                index: 0,
                message: {
                  role: 'assistant',
                  content: JSON.stringify({
                    rootCause: 'customer.billingProfile was undefined for guest checkout accounts.',
                    affectedFunction: 'chargeCustomer',
                    confidenceScore: 94,
                    fixHint: 'Guard customer?.billingProfile before reading paymentMethodId.',
                  }),
                },
                finish_reason: 'stop',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      // Stage 3: Streaming SSE response from OpenAI-compatible Cloud API
      const patchJson = JSON.stringify({
        originalCode: 'function charge(c) { return c.billingProfile.id; }',
        proposedPatch: 'function charge(c) { return c?.billingProfile?.id ?? null; }',
        verificationCommands: ['sandbox:verify', 'node --check'],
      });
      const ssePayload = [
        `data: ${JSON.stringify({ choices: [{ delta: { content: patchJson.slice(0, 40) } }] })}\n\n`,
        `data: ${JSON.stringify({ choices: [{ delta: { content: patchJson.slice(40) } }] })}\n\n`,
        'data: [DONE]\n\n',
      ].join('');

      return new Response(ssePayload, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    };

    const okEvents = [];
    const okIncident = await runPipeline({
      rawLog: INCIDENT_PRESETS[0].log,
      serviceName: INCIDENT_PRESETS[0].serviceName,
      model: override.model,
      byokOverride: override,
      demoMode: false,
      runSandbox: false,
      onEvent: (name, payload) => okEvents.push({ name, payload }),
    });

    assert.equal(capturedRequests.length, 3);
    for (const req of capturedRequests) {
      assert.equal(req.url, 'https://api.groq.com/openai/v1/chat/completions');
      assert.equal(req.authHeader, `Bearer ${secretKey}`);
      assert.equal(req.body.model, 'openai/gpt-oss-120b');
      assert.deepEqual(req.body.response_format, { type: 'json_object' });
      assert.ok(/json/i.test(req.body.messages?.[0]?.content || ''), 'System prompt must mention JSON');
    }
    assert.equal(okIncident.usedFallback, false);
    assert.equal(okIncident.modelUsed, 'openai/gpt-oss-120b');
    assert.equal(JSON.stringify(okEvents).includes(secretKey), false);

    // 2. Upstream HTTP 401 failure echoing Bearer token -> scrubbed fallbackReason, zero key leak
    const errEvents = [];
    global.fetch = async () =>
      new Response(
        JSON.stringify({
          error: { message: `Invalid API Key Bearer ${secretKey}` },
        }),
        { status: 401, headers: { 'content-type': 'application/json' } }
      );

    const errIncident = await runPipeline({
      rawLog: INCIDENT_PRESETS[0].log,
      serviceName: INCIDENT_PRESETS[0].serviceName,
      model: override.model,
      byokOverride: override,
      demoMode: false,
      runSandbox: false,
      onEvent: (name, payload) => errEvents.push({ name, payload }),
    });

    const llmCheck = errEvents.find((e) => e.name === 'stage:complete' && e.payload.stage === 'LLM_CHECK');
    assert.ok(llmCheck);
    assert.equal(llmCheck.payload.data.mode, 'cloud');
    assert.equal(llmCheck.payload.data.demoMode, false);
    assert.equal(llmCheck.payload.data.providerLabel, 'Groq Cloud (BYOK)');

    const parserStage = errEvents.find((e) => e.name === 'stage:complete' && e.payload.stage === 'PARSER');
    assert.ok(parserStage);
    assert.equal(parserStage.payload.usedFallback, true);
    assert.match(parserStage.payload.fallbackReason, /401/);
    assert.match(parserStage.payload.fallbackReason, /REDACTED/);
    assert.equal(
      JSON.stringify(errEvents).includes(secretKey),
      false,
      'Raw BYOK API key must never leak into SSE fallbackReason or stage payloads'
    );
    assert.equal(errIncident.usedFallback, true);
    assert.equal(errIncident.modelUsed, 'rule-based-fallback');
  } finally {
    global.fetch = originalFetch;
  }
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
    // 6. POST /api/system/verify-cloud rejects SSRF presets & never leaks raw key in error payloads
    const fakeSecret = 'sk-proj-NEVERLEAKTHISSECRET987654321';
    const ssrfVerifyRes = await fetch(`${base}/api/system/verify-cloud`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-llm-preset': 'http://169.254.169.254/latest',
        'x-llm-api-key': fakeSecret,
      },
      body: JSON.stringify({ preset: 'http://169.254.169.254/latest', model: 'x' }),
    });
    assert.equal(ssrfVerifyRes.status, 400);
    const ssrfText = await ssrfVerifyRes.text();
    assert.equal(ssrfText.includes(fakeSecret), false, 'Raw API key must never appear in error response');
    const ssrfJson = JSON.parse(ssrfText);
    assert.equal(ssrfJson.error.code, 'INVALID_PROVIDER_PRESET');

    // 7. Health endpoint never leaks server LLM_API_KEY even when configured
    const prevKey = process.env.LLM_API_KEY;
    process.env.LLM_API_KEY = fakeSecret;
    try {
      const h2Text = await (await fetch(`${base}/api/system/health`)).text();
      assert.equal(h2Text.includes(fakeSecret), false, 'Health endpoint must never expose LLM_API_KEY');
    } finally {
      if (prevKey === undefined) delete process.env.LLM_API_KEY;
      else process.env.LLM_API_KEY = prevKey;
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Zero-config local JSON storage adapter persists incidents, auth, and telemetry without MongoDB', async () => {
  const prevStorageMode = process.env.RESILIFY_STORAGE_MODE;
  const prevDataDir = process.env.RESILIFY_DATA_DIR;
  const prevMongoUri = process.env.MONGODB_URI;
  const prevVercel = process.env.VERCEL;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'resilify-local-store-test-'));

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // MongoDB Atlas mode stays intact whenever MONGODB_URI is provided
    delete process.env.RESILIFY_STORAGE_MODE;
    delete process.env.VERCEL;
    process.env.MONGODB_URI = 'mongodb+srv://user:pass@cluster.example.net/resilify';
    assert.equal(isLocalStorageMode(), false);

    // Local storage activates automatically when MONGODB_URI is unset
    delete process.env.MONGODB_URI;
    process.env.RESILIFY_STORAGE_MODE = 'local';
    process.env.RESILIFY_DATA_DIR = tempDir;
    localStore.resetCache();
    assert.equal(isLocalStorageMode(), true);

    // 1. /api/system/health exposes local-file storage mode cleanly
    const healthRes = await fetch(`${base}/api/system/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.storage.mode, 'local-file');
    assert.equal(health.storage.connected, true);
    assert.equal(health.storage.label, 'Local Workspace');
    assert.equal(health.mongodb.mode, 'local-file');
    assert.equal(health.mongodb.connected, true);

    // 2. Local workspace auto-session works on loopback
    const sessionRes = await fetch(`${base}/api/auth/local-session`, { method: 'POST' });
    assert.equal(sessionRes.status, 200);
    const sessionBody = await sessionRes.json();
    assert.ok(sessionBody.token);
    assert.equal(sessionBody.user.email, 'operator@resilify.local');
    const authHeader = { Authorization: `Bearer ${sessionBody.token}` };

    // 3. Persist two incidents through the real API without MongoDB
    const p1 = INCIDENT_PRESETS[0];
    const p2 = INCIDENT_PRESETS[1];

    const create1 = await fetch(`${base}/api/incidents/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader },
      body: JSON.stringify({
        rawLog: p1.log,
        serviceName: p1.serviceName,
        demoMode: true,
        runSandbox: true,
      }),
    });
    assert.equal(create1.status, 201);
    const inc1 = (await create1.json()).data;
    assert.ok(/^[a-f0-9]{24}$/.test(inc1._id));
    assert.equal(inc1.verificationResult.success, true);

    const create2 = await fetch(`${base}/api/incidents/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader },
      body: JSON.stringify({
        rawLog: p2.log,
        serviceName: p2.serviceName,
        demoMode: true,
        runSandbox: true,
      }),
    });
    assert.equal(create2.status, 201);
    const inc2 = (await create2.json()).data;

    // Verify atomic JSON file was actually written to RESILIFY_DATA_DIR
    const dbFile = path.join(tempDir, 'workspace-db.json');
    assert.ok(fs.existsSync(dbFile), 'Expected workspace-db.json to exist in RESILIFY_DATA_DIR');

    // Clear in-memory cache to prove true disk persistence across cold restarts
    localStore.resetCache();

    // 4. Retrieve list, search/filter, get by ID, update status
    const listRes = await fetch(`${base}/api/incidents?page=1&limit=10`, { headers: authHeader });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.pagination.total, 2);
    assert.equal(listBody.data.length, 2);

    const searchRes = await fetch(
      `${base}/api/incidents?search=${encodeURIComponent(p1.serviceName)}`,
      { headers: authHeader }
    );
    const searchBody = await searchRes.json();
    assert.equal(searchBody.data.length, 1);
    assert.equal(searchBody.data[0]._id, inc1._id);

    const detailRes = await fetch(`${base}/api/incidents/${inc1._id}`, { headers: authHeader });
    assert.equal(detailRes.status, 200);
    const detailBody = await detailRes.json();
    assert.equal(detailBody.data._id, inc1._id);
    assert.ok(detailBody.data.proposedPatch.length > 0);

    const patchStatusRes = await fetch(`${base}/api/incidents/${inc1._id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeader },
      body: JSON.stringify({ status: 'RESOLVED' }),
    });
    assert.equal(patchStatusRes.status, 200);
    assert.equal((await patchStatusRes.json()).data.status, 'RESOLVED');

    // 5. Telemetry aggregations (/api/metrics and /api/metrics/summary)
    const metricsRes = await fetch(`${base}/api/metrics`);
    assert.equal(metricsRes.status, 200);
    const metrics = (await metricsRes.json()).metrics;
    assert.equal(metrics.storageMode, 'local-file');
    assert.equal(metrics.totalIncidents, 2);
    assert.equal(metrics.resolvedIncidents, 1);
    assert.equal(metrics.openIncidents, 1);
    assert.equal(metrics.resolutionRateNumeric, 50);
    assert.equal(metrics.sandboxVerifiedCount, 2);
    assert.equal(metrics.sandboxVerificationRate, 100);
    assert.equal(metrics.resolutionTrend.length, 7);
    assert.ok(metrics.topServices.length >= 1);

    const summaryRes = await fetch(`${base}/api/metrics/summary`, { headers: authHeader });
    assert.equal(summaryRes.status, 200);
    const summary = (await summaryRes.json()).data;
    assert.equal(summary.total, 2);
    assert.equal(summary.resolved, 1);
    assert.equal(summary.resolutionRate, 50);

    // 6. Delete works cleanly
    const delRes = await fetch(`${base}/api/incidents/${inc2._id}`, {
      method: 'DELETE',
      headers: authHeader,
    });
    assert.equal(delRes.status, 200);
    const afterDelList = await (await fetch(`${base}/api/incidents`, { headers: authHeader })).json();
    assert.equal(afterDelList.pagination.total, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    localStore.resetCache();
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (prevStorageMode === undefined) delete process.env.RESILIFY_STORAGE_MODE;
    else process.env.RESILIFY_STORAGE_MODE = prevStorageMode;
    if (prevDataDir === undefined) delete process.env.RESILIFY_DATA_DIR;
    else process.env.RESILIFY_DATA_DIR = prevDataDir;
    if (prevMongoUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = prevMongoUri;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  }
});
