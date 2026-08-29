/**
 * Resilify AI — Incident Processing Service (Phase 2)
 *
 * Orchestrates the sequential 4-stage agent pipeline:
 *   1. Parser Agent — parses and categorizes the log.
 *   2. RCA Agent — conducts root cause analysis.
 *   3. Patch Agent — generates patch/code fix (streams via Socket.IO).
 *   4. Persistence — saves final results to MongoDB.
 *
 * Emits step-by-step progress events via Socket.IO.
 */

'use strict';

const { checkLLMHealth } = require('./localAiService');
const { parseLog } = require('../agents/parserAgent');
const { analyzeRootCause } = require('../agents/rcaAgent');
const { synthesizePatch } = require('../agents/patchAgent');
const Incident = require('../models/Incident');
const { getIO } = require('../config/socket');

/**
 * runPipeline
 * Ingests a raw log, executes the 4-stage agent chain, updates Socket.IO room, and persists the incident.
 *
 * @param {object} opts
 * @param {string} opts.rawLog - Raw stack trace or log string
 * @param {string} opts.serviceName - Microservice name
 * @param {string} opts.userId - User database ID
 * @param {string} [opts.tempRoom] - Temporary Socket.IO room for streaming before incident ID is generated
 * @returns {Promise<object>} Persisted incident document
 */
const runPipeline = async ({ rawLog, serviceName, userId, tempRoom }) => {
  let io;
  try {
    io = getIO();
  } catch (err) {
    console.warn('[IncidentService] Socket.IO server not initialized; proceeding without real-time updates.');
  }

  const emitStep = (stepName, status, data = {}) => {
    if (io && tempRoom) {
      io.to(tempRoom).emit('agent:timeline', { step: stepName, status, ...data });
    }
  };

  // 1. Check LLM health
  emitStep('LLM_CHECK', 'active', { message: 'Checking local LLM server health...' });
  const llmOnline = await checkLLMHealth();
  console.log(`[IncidentService] Local LLM Health Status: ${llmOnline ? 'ONLINE' : 'OFFLINE'}`);
  emitStep('LLM_CHECK', 'done', { online: llmOnline });

  // 2. STAGE 1: Log Parser Agent
  emitStep('PARSER', 'active', { message: 'Categorizing error and severity levels...' });
  const parsedData = await parseLog(rawLog, llmOnline);
  emitStep('PARSER', 'done', { parsedData });

  // 3. STAGE 2: Root Cause Analysis Agent
  emitStep('RCA', 'active', { message: 'Analyzing stack frames for root cause...' });
  const rcaResult = await analyzeRootCause(parsedData, rawLog, llmOnline);
  emitStep('RCA', 'done', { rcaResult });

  // 4. STAGE 3: Patch Synthesis Agent
  emitStep('PATCH', 'active', { message: 'Synthesizing code patch...' });
  const patchResult = await synthesizePatch({
    rcaResult,
    rawLog,
    llmOnline,
    io,
    socketRoom: tempRoom,
  });
  emitStep('PATCH', 'done', { patchResult });

  // 5. STAGE 4: Monitoring / Persistence
  emitStep('PERSISTENCE', 'active', { message: 'Persisting incident report to database...' });

  const incidentTitle = parsedData.summary || `${parsedData.errorType} in ${serviceName}`;

  const incident = await Incident.create({
    userId,
    title: incidentTitle,
    serviceName,
    severity: parsedData.severity,
    status: 'OPEN',
    rawLog,
    parsedData: {
      errorType: parsedData.errorType,
      filePath: parsedData.filePath,
      lineNumber: parsedData.lineNumber,
    },
    rootCause: rcaResult.rootCause,
    proposedPatch: patchResult.proposedPatch,
    originalCode: patchResult.originalCode,
    confidenceScore: rcaResult.confidenceScore,
  });

  emitStep('PERSISTENCE', 'done', { incidentId: incident._id });

  return incident;
};

module.exports = { runPipeline };
