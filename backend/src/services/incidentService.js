/**
 * Resilify AI - Incident Processing Service (v2 — Dual-Mode AI + SSE + Cancellation)
 *
 * Resolves AI runtime automatically (`ollama` -> `cloud` -> `demo`) and orchestrates:
 *   0. LLM_CHECK   - Provider resolution (Local Ollama, OpenAI-compatible Cloud, or Demo)
 *   1. PARSER      - Log Parser Agent (Zod-validated + CRITICAL-preserving fallback)
 *   2. RCA         - Root Cause Analysis Agent (Zod-validated + fallback)
 *   3. PATCH       - Patch Synthesis Agent (delta-only `llm:token` stream + Zod validation)
 *   4. SANDBOX     - Isolated allowlisted verification in os.tmpdir() (`sandbox:stdout` + `sandbox:result`)
 *   5. PERSISTENCE - Saves full report (latencies, modelUsed, verificationResult) to MongoDB
 */
'use strict';

const mongoose = require('mongoose');
const {
  resolveAiProvider,
  isAbortError,
  createAbortError,
} = require('./localAiService');
const { parseLog } = require('../agents/parserAgent');
const { analyzeRootCause } = require('../agents/rcaAgent');
const { synthesizePatch } = require('../agents/patchAgent');
const { runVerification } = require('./sandboxService');
const { updateRunStage } = require('./pipelineRegistry');
const { resolveDemoScenario } = require('../data/presets');
const { isDBConnected, isLocalStorageMode } = require('../config/db');
const localStore = require('../storage/localStore');
const Incident = require('../models/Incident');

const abortableDelay = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal && signal.aborted) {
      return reject(createAbortError(signal.reason));
    }
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError(signal.reason));
    };

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });

const assertNotAborted = (signal) => {
  if (signal && signal.aborted) {
    throw createAbortError(signal.reason || 'Pipeline execution aborted');
  }
};

const streamDemoTokens = async (text, onDelta, signal) => {
  const chunkSize = 28;
  for (let i = 0; i < text.length; i += chunkSize) {
    assertNotAborted(signal);
    const delta = text.slice(i, i + chunkSize);
    if (typeof onDelta === 'function') {
      onDelta(delta);
    }
    await abortableDelay(18, signal);
  }
};

const clampTitle = (rawTitle, fallback) => {
  const value = String(rawTitle || fallback || 'Untitled Incident').trim();
  return value.length > 200 ? `${value.slice(0, 197)}...` : value;
};

const runPipeline = async ({
  incidentId,
  rawLog,
  serviceName,
  userId,
  model,
  byokOverride = null,
  demoMode = false,
  runSandbox = true,
  onEvent,
  signal,
}) => {
  const assignedObjectId =
    incidentId && mongoose.Types.ObjectId.isValid(incidentId)
      ? new mongoose.Types.ObjectId(incidentId)
      : new mongoose.Types.ObjectId();
  const idStr = assignedObjectId.toString();

  const pipelineStart = Date.now();
  const stageLatencies = {
    llmCheckMs: 0,
    parserMs: 0,
    rcaMs: 0,
    patchMs: 0,
    sandboxMs: 0,
    persistenceMs: 0,
    totalMs: 0,
  };

  const emit = (eventName, payload = {}) => {
    if (typeof onEvent === 'function') {
      onEvent(eventName, {
        incidentId: idStr,
        ...payload,
        timestamp: new Date().toISOString(),
      });
    }
  };

  let currentStage = 'LLM_CHECK';

  try {
    assertNotAborted(signal);

    // ─── Stage 0: Provider Resolution (Local Ollama -> Cloud LLM -> Demo) ────
    currentStage = 'LLM_CHECK';
    updateRunStage(idStr, currentStage);
    emit('stage:start', {
      stage: currentStage,
      message: demoMode
        ? 'Demo mode active — initializing deterministic simulator...'
        : 'Resolving AI runtime (Local Ollama / Cloud LLM)...',
      demoMode: Boolean(demoMode),
    });

    const t0 = Date.now();
    let runtime;
    if (demoMode) {
      await abortableDelay(80, signal);
      runtime = {
        mode: 'demo',
        providerLabel: 'Demo Simulator',
        activeModel: 'demo-simulator',
        ollama: { connected: false, models: [] },
        cloud: { configured: false },
      };
    } else {
      runtime = await resolveAiProvider({
        requestedModel: model,
        timeoutMs: 1500,
        override: byokOverride,
        signal,
      });
    }
    stageLatencies.llmCheckMs = Date.now() - t0;

    const effectiveDemoMode = Boolean(demoMode) || runtime.mode === 'demo';
    const activeProvider = runtime.mode === 'cloud' ? 'cloud' : 'ollama';

    emit('stage:complete', {
      stage: currentStage,
      latencyMs: stageLatencies.llmCheckMs,
      data: {
        online: runtime.mode === 'ollama' || runtime.mode === 'cloud',
        mode: effectiveDemoMode ? 'demo' : runtime.mode,
        providerLabel: effectiveDemoMode ? 'Demo Simulator' : runtime.providerLabel,
        activeModel: effectiveDemoMode ? 'demo-simulator' : runtime.activeModel,
        demoMode: effectiveDemoMode,
        availableModels: Array.isArray(runtime.ollama?.models)
          ? runtime.ollama.models.map((m) => m.name)
          : [],
      },
    });

    let parsedData;
    let rcaResult;
    let patchResult;
    let verificationResult = null;
    let modelUsed = effectiveDemoMode ? 'demo-simulator' : 'rule-based-fallback';
    let usedFallback = false;
    const fallbackReasons = [];

    if (effectiveDemoMode) {
      const scenario = resolveDemoScenario(rawLog, serviceName);

      // ─── Stage 1: Demo Log Parser ───────────────────────────────────────────
      currentStage = 'PARSER';
      updateRunStage(idStr, currentStage);
      emit('stage:start', {
        stage: currentStage,
        message: 'Parsing stack trace & classifying severity...',
        demoMode: true,
      });
      const t1 = Date.now();
      await abortableDelay(160, signal);
      parsedData = { ...scenario.parsedData, usedFallback: false, modelUsed: 'demo-simulator' };
      stageLatencies.parserMs = Date.now() - t1;
      emit('stage:complete', {
        stage: currentStage,
        latencyMs: stageLatencies.parserMs,
        modelUsed: 'demo-simulator',
        usedFallback: false,
        data: { parsedData },
      });

      // ─── Stage 2: Demo Root Cause Analysis ──────────────────────────────────
      currentStage = 'RCA';
      updateRunStage(idStr, currentStage);
      emit('stage:start', {
        stage: currentStage,
        message: 'Tracing failure frames & scoring root cause...',
        demoMode: true,
      });
      const t2 = Date.now();
      await abortableDelay(200, signal);
      rcaResult = { ...scenario.rcaResult, usedFallback: false, modelUsed: 'demo-simulator' };
      stageLatencies.rcaMs = Date.now() - t2;
      emit('stage:complete', {
        stage: currentStage,
        latencyMs: stageLatencies.rcaMs,
        modelUsed: 'demo-simulator',
        usedFallback: false,
        data: { rcaResult },
      });

      // ─── Stage 3: Demo Patch Synthesis (Streaming incremental deltas) ───────
      currentStage = 'PATCH';
      updateRunStage(idStr, currentStage);
      emit('stage:start', {
        stage: currentStage,
        message: 'Streaming synthesized code patch...',
        demoMode: true,
      });
      const t3 = Date.now();
      patchResult = { ...scenario.patchResult, usedFallback: false, modelUsed: 'demo-simulator' };
      const serializedDemoPatch = JSON.stringify(
        {
          originalCode: patchResult.originalCode,
          proposedPatch: patchResult.proposedPatch,
          verificationCommands: patchResult.verificationCommands,
        },
        null,
        2
      );
      await streamDemoTokens(
        serializedDemoPatch,
        (delta) => emit('llm:token', { stage: 'PATCH', delta }),
        signal
      );
      stageLatencies.patchMs = Date.now() - t3;
      emit('stage:complete', {
        stage: currentStage,
        latencyMs: stageLatencies.patchMs,
        modelUsed: 'demo-simulator',
        usedFallback: false,
        data: { patchResult },
      });
    } else {
      const targetModel = model || runtime.activeModel;

      // ─── Stage 1: Log Parser Agent ──────────────────────────────────────────
      assertNotAborted(signal);
      currentStage = 'PARSER';
      updateRunStage(idStr, currentStage);
      emit('stage:start', {
        stage: currentStage,
        message: `Categorizing error and severity via ${runtime.providerLabel}...`,
      });
      const t1 = Date.now();
      parsedData = await parseLog(rawLog, {
        llmOnline: true,
        provider: activeProvider,
        model: targetModel,
        override: byokOverride,
        signal,
      });
      stageLatencies.parserMs = Date.now() - t1;
      if (parsedData.usedFallback) {
        usedFallback = true;
        if (parsedData.fallbackReason) fallbackReasons.push(`Parser: ${parsedData.fallbackReason}`);
      }
      if (parsedData.modelUsed && parsedData.modelUsed !== 'rule-based-fallback') {
        modelUsed = parsedData.modelUsed;
      }
      emit('stage:complete', {
        stage: currentStage,
        latencyMs: stageLatencies.parserMs,
        modelUsed: parsedData.modelUsed,
        usedFallback: Boolean(parsedData.usedFallback),
        fallbackReason: parsedData.fallbackReason || null,
        repaired: Boolean(parsedData.repaired),
        data: { parsedData },
      });

      // ─── Stage 2: Root Cause Analysis Agent ─────────────────────────────────
      assertNotAborted(signal);
      currentStage = 'RCA';
      updateRunStage(idStr, currentStage);
      emit('stage:start', {
        stage: currentStage,
        message: `Analyzing stack frames via ${runtime.providerLabel}...`,
      });
      const t2 = Date.now();
      rcaResult = await analyzeRootCause(parsedData, rawLog, {
        llmOnline: true,
        provider: activeProvider,
        model: targetModel,
        override: byokOverride,
        signal,
      });
      stageLatencies.rcaMs = Date.now() - t2;
      if (rcaResult.usedFallback) {
        usedFallback = true;
        if (rcaResult.fallbackReason) fallbackReasons.push(`RCA: ${rcaResult.fallbackReason}`);
      }
      if (rcaResult.modelUsed && rcaResult.modelUsed !== 'rule-based-fallback') {
        modelUsed = rcaResult.modelUsed;
      }
      emit('stage:complete', {
        stage: currentStage,
        latencyMs: stageLatencies.rcaMs,
        modelUsed: rcaResult.modelUsed,
        usedFallback: Boolean(rcaResult.usedFallback),
        fallbackReason: rcaResult.fallbackReason || null,
        repaired: Boolean(rcaResult.repaired),
        data: { rcaResult },
      });

      // ─── Stage 3: Patch Synthesis Agent (Delta-only token stream) ───────────
      assertNotAborted(signal);
      currentStage = 'PATCH';
      updateRunStage(idStr, currentStage);
      emit('stage:start', {
        stage: currentStage,
        message: `Synthesizing verified code patch via ${runtime.providerLabel}...`,
      });
      const t3 = Date.now();
      patchResult = await synthesizePatch({
        parsedData,
        rcaResult,
        rawLog,
        llmOnline: true,
        provider: activeProvider,
        model: targetModel,
        override: byokOverride,
        onDelta: (delta) => emit('llm:token', { stage: 'PATCH', delta }),
        signal,
      });
      stageLatencies.patchMs = Date.now() - t3;
      if (patchResult.usedFallback) {
        usedFallback = true;
        if (patchResult.fallbackReason) fallbackReasons.push(`Patch: ${patchResult.fallbackReason}`);
      }
      if (patchResult.modelUsed && patchResult.modelUsed !== 'rule-based-fallback') {
        modelUsed = patchResult.modelUsed;
      }
      emit('stage:complete', {
        stage: currentStage,
        latencyMs: stageLatencies.patchMs,
        modelUsed: patchResult.modelUsed,
        usedFallback: Boolean(patchResult.usedFallback),
        fallbackReason: patchResult.fallbackReason || null,
        repaired: Boolean(patchResult.repaired),
        data: { patchResult },
      });
    }

    // ─── Stage 4: Isolated Sandbox Verification ──────────────────────────────
    if (runSandbox) {
      assertNotAborted(signal);
      currentStage = 'SANDBOX';
      updateRunStage(idStr, currentStage);
      emit('stage:start', {
        stage: currentStage,
        message: 'Running isolated patch syntax & assertion verification...',
      });
      const t4 = Date.now();
      verificationResult = await runVerification({
        command: 'sandbox:verify',
        proposedPatch: patchResult.proposedPatch,
        originalCode: patchResult.originalCode,
        onStdout: ({ stream, chunk }) => emit('sandbox:stdout', { stream, chunk }),
        signal,
      });
      stageLatencies.sandboxMs = Date.now() - t4;
      emit('sandbox:result', { result: verificationResult });
      emit('stage:complete', {
        stage: currentStage,
        latencyMs: stageLatencies.sandboxMs,
        data: { verificationResult },
      });
    }

    // ─── Stage 5: Persistence & Monitoring Telemetry ─────────────────────────
    assertNotAborted(signal);
    currentStage = 'PERSISTENCE';
    updateRunStage(idStr, currentStage);
    emit('stage:start', {
      stage: currentStage,
      message: 'Persisting diagnostic report & telemetry...',
    });
    const t5 = Date.now();

    const incidentPayload = {
      _id: assignedObjectId,
      userId,
      title: clampTitle(parsedData.summary, `${parsedData.errorType} in ${serviceName}`),
      serviceName,
      severity: parsedData.severity,
      status: 'OPEN',
      pipelineStatus: 'COMPLETED',
      rawLog,
      parsedData: {
        errorType: parsedData.errorType,
        filePath: parsedData.filePath || 'unknown',
        lineNumber: parsedData.lineNumber || 0,
      },
      rootCause: rcaResult.rootCause,
      affectedFunction: rcaResult.affectedFunction || 'unknown',
      fixHint: rcaResult.fixHint || '',
      proposedPatch: patchResult.proposedPatch,
      originalCode: patchResult.originalCode,
      verificationCommands: patchResult.verificationCommands || ['sandbox:verify'],
      verificationResult,
      confidenceScore: rcaResult.confidenceScore,
      modelUsed,
      usedFallback,
      demoMode: effectiveDemoMode,
      stageLatencies: {
        ...stageLatencies,
        persistenceMs: 0,
        totalMs: Date.now() - pipelineStart,
      },
    };

    let savedIncident;
    if (isLocalStorageMode() && userId) {
      stageLatencies.persistenceMs = Math.max(1, Date.now() - t5);
      stageLatencies.totalMs = Date.now() - pipelineStart;
      savedIncident = await localStore.createIncident({
        ...incidentPayload,
        _id: idStr,
        userId: String(userId),
        stageLatencies,
      });
    } else if (isDBConnected() && userId) {
      savedIncident = await Incident.create(incidentPayload);
      stageLatencies.persistenceMs = Date.now() - t5;
      stageLatencies.totalMs = Date.now() - pipelineStart;
      savedIncident.stageLatencies = stageLatencies;
      await savedIncident.save();
    } else {
      stageLatencies.persistenceMs = Date.now() - t5;
      stageLatencies.totalMs = Date.now() - pipelineStart;
      savedIncident = {
        ...incidentPayload,
        _id: idStr,
        stageLatencies,
        persisted: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }

    emit('stage:complete', {
      stage: currentStage,
      latencyMs: stageLatencies.persistenceMs,
      data: {
        incidentId: idStr,
        persisted: Boolean((isLocalStorageMode() || isDBConnected()) && userId),
        storageMode: isLocalStorageMode() ? 'local-file' : 'mongodb',
      },
    });

    emit('pipeline:complete', {
      incident: savedIncident,
      stageLatencies,
      modelUsed,
      usedFallback,
      fallbackReason: fallbackReasons[0] || null,
      fallbackReasons,
      demoMode: effectiveDemoMode,
      providerMode: effectiveDemoMode ? 'demo' : runtime.mode,
      providerLabel: effectiveDemoMode ? 'Demo Simulator' : runtime.providerLabel,
    });

    return savedIncident;
  } catch (err) {
    const aborted = isAbortError(err, signal);
    emit('pipeline:error', {
      stage: currentStage,
      code: aborted ? 'PIPELINE_CANCELLED' : err.code || 'PIPELINE_FAILED',
      message: aborted ? 'Diagnostic pipeline cancelled.' : err.message || 'Pipeline execution failed.',
      aborted,
    });
    throw err;
  }
};

module.exports = { runPipeline };
