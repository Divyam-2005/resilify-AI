/**
 * Resilify AI - Active Pipeline Run Registry
 * Tracks in-flight incident diagnostic runs so POST /api/incidents/:id/cancel
 * or client disconnects immediately abort active Ollama and sandbox work.
 */
'use strict';

const activeRuns = new Map();

/**
 * Registers an active pipeline run with its AbortController.
 * @param {string} incidentId
 * @param {string} userId
 * @param {AbortController} controller
 */
const registerRun = (incidentId, userId, controller) => {
  const key = String(incidentId);
  activeRuns.set(key, {
    incidentId: key,
    userId: String(userId),
    controller,
    startedAt: Date.now(),
    stage: 'INIT',
    cancelled: false,
  });
};

const updateRunStage = (incidentId, stage) => {
  const entry = activeRuns.get(String(incidentId));
  if (entry) {
    entry.stage = stage;
  }
};

/**
 * Cancels an active pipeline run owned by `userId`.
 * Returns { found, forbidden, cancelled, stage }.
 */
const cancelRun = (incidentId, userId, reason = 'Cancelled by user request') => {
  const key = String(incidentId);
  const entry = activeRuns.get(key);

  if (!entry) {
    return { found: false, forbidden: false, cancelled: false, stage: null };
  }

  if (entry.userId !== String(userId)) {
    return { found: true, forbidden: true, cancelled: false, stage: entry.stage };
  }

  if (!entry.cancelled && !entry.controller.signal.aborted) {
    entry.cancelled = true;
    const err = new Error(reason);
    err.name = 'AbortError';
    entry.controller.abort(err);
  }

  return { found: true, forbidden: false, cancelled: true, stage: entry.stage };
};

const unregisterRun = (incidentId) => {
  activeRuns.delete(String(incidentId));
};

const getActiveRun = (incidentId) => activeRuns.get(String(incidentId)) || null;

const getActiveRunCount = () => activeRuns.size;

module.exports = {
  registerRun,
  updateRunStage,
  cancelRun,
  unregisterRun,
  getActiveRun,
  getActiveRunCount,
};
