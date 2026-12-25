/**
 * Resilify AI - Incident Controller (v2 — SSE Streaming, Cancellation & Safe Sandbox)
 */
'use strict';

const mongoose = require('mongoose');
const Incident = require('../models/Incident');
const AppError = require('../utils/AppError');
const { isLocalStorageMode } = require('../config/db');
const localStore = require('../storage/localStore');
const { runPipeline } = require('../services/incidentService');
const { runVerification, getAllowedCommandNames } = require('../services/sandboxService');
const {
  registerRun,
  cancelRun,
  unregisterRun,
} = require('../services/pipelineRegistry');
const { createAbortError, isAbortError, extractByokOverride } = require('../services/localAiService');
const { INCIDENT_PRESETS } = require('../data/presets');

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * GET /api/incidents/presets (Public — 3 curated production crash traces)
 */
const getIncidentPresets = (req, res) => {
  return res.status(200).json({
    success: true,
    count: INCIDENT_PRESETS.length,
    data: INCIDENT_PRESETS,
  });
};

/**
 * GET /api/incidents - Paginated, filterable, user-scoped list
 */
const getIncidents = async (req, res, next) => {
  try {
    const { page, limit, severity, status, search } = req.query;

    if (isLocalStorageMode()) {
      const { incidents, total } = await localStore.findIncidents({
        userId: req.user._id,
        severity,
        status,
        search,
        page,
        limit,
      });

      return res.status(200).json({
        success: true,
        data: incidents,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      });
    }

    const query = { userId: req.user._id };

    if (severity) query.severity = severity;
    if (status) query.status = status;
    if (search) {
      const safeRegex = escapeRegex(search);
      query.$or = [
        { title: { $regex: safeRegex, $options: 'i' } },
        { serviceName: { $regex: safeRegex, $options: 'i' } },
      ];
    }

    const skip = (page - 1) * limit;
    const [incidents, total] = await Promise.all([
      Incident.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('-rawLog -proposedPatch -originalCode'),
      Incident.countDocuments(query),
    ]);

    return res.status(200).json({
      success: true,
      data: incidents,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return next(error);
  }
};

const resolveRequestedModel = (bodyModel, byokOverride) => {
  const cleanBody =
    typeof bodyModel === 'string' &&
    bodyModel.trim() &&
    bodyModel.trim() !== 'demo-simulator' &&
    bodyModel.trim() !== 'rule-based-fallback'
      ? bodyModel.trim()
      : undefined;

  if (byokOverride?.provider === 'cloud') {
    return byokOverride.model || cleanBody || undefined;
  }
  return cleanBody || byokOverride?.model || undefined;
};

/**
 * POST /api/incidents/analyze - Synchronous JSON pipeline execution (with AbortController)
 */
const analyzeIncident = async (req, res, next) => {
  let byokOverride = null;
  try {
    byokOverride = extractByokOverride(req);
  } catch (err) {
    return next(err);
  }

  const { rawLog, serviceName, model, demoMode, runSandbox } = req.body;
  const incidentId = new mongoose.Types.ObjectId().toString();
  const controller = new AbortController();

  registerRun(incidentId, req.user._id, controller);

  const onDisconnect = () => {
    if (!res.writableEnded && !controller.signal.aborted) {
      controller.abort(createAbortError('Client disconnected during analysis'));
    }
  };
  req.on('aborted', onDisconnect);
  res.on('close', onDisconnect);

  try {
    const incident = await runPipeline({
      incidentId,
      rawLog,
      serviceName,
      userId: req.user._id,
      model: resolveRequestedModel(model, byokOverride),
      byokOverride,
      demoMode,
      runSandbox,
      signal: controller.signal,
    });

    return res.status(201).json({
      success: true,
      message: 'Analysis pipeline completed.',
      data: incident,
    });
  } catch (error) {
    return next(error);
  } finally {
    req.off('aborted', onDisconnect);
    res.off('close', onDisconnect);
    unregisterRun(incidentId);
  }
};

/**
 * POST /api/incidents/analyze/stream - Real-Time SSE Streaming Pipeline
 *
 * Emits: stage:start, llm:token, stage:complete, sandbox:stdout,
 *        sandbox:result, pipeline:complete, pipeline:error
 * Automatically aborts Ollama + sandbox calls on req.on('close') or POST /api/incidents/:id/cancel.
 */
const streamAnalyzeIncident = async (req, res, next) => {
  let byokOverride = null;
  try {
    byokOverride = extractByokOverride(req);
  } catch (err) {
    return next(err);
  }

  const { rawLog, serviceName, model, demoMode, runSandbox } = req.body;
  const incidentId = new mongoose.Types.ObjectId().toString();
  const controller = new AbortController();

  registerRun(incidentId, req.user._id, controller);

  // Configure SSE response headers
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.setHeader('X-Incident-Id', incidentId);
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  let closed = false;

  const writeSSE = (eventName, payload) => {
    if (closed || res.writableEnded) return;
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  // Heartbeat keeps proxies and browsers from closing idle CPU-inference connections
  const heartbeat = setInterval(() => {
    if (!closed && !res.writableEnded) {
      res.write(': heartbeat\n\n');
    }
  }, 15000);

  const onDisconnect = () => {
    closed = true;
    clearInterval(heartbeat);
    if (!res.writableEnded && !controller.signal.aborted) {
      controller.abort(createAbortError('Client closed SSE stream'));
    }
  };
  const onReqClose = () => {
    // Only abort on req 'close' when the underlying stream actually aborted prematurely
    if (!res.writableEnded && (req.destroyed || !req.complete)) {
      onDisconnect();
    }
  };
  req.on('close', onReqClose);
  req.on('aborted', onDisconnect);
  res.on('close', onDisconnect);

  try {
    await runPipeline({
      incidentId,
      rawLog,
      serviceName,
      userId: req.user._id,
      model: resolveRequestedModel(model, byokOverride),
      byokOverride,
      demoMode,
      runSandbox,
      onEvent: writeSSE,
      signal: controller.signal,
    });
  } catch (err) {
    // pipeline:error is already emitted by runPipeline; silence expected AbortError logs
    if (!isAbortError(err, controller.signal)) {
      console.error(`[IncidentController] SSE pipeline error (${incidentId}):`, err.message);
    }
  } finally {
    clearInterval(heartbeat);
    req.off('close', onReqClose);
    req.off('aborted', onDisconnect);
    res.off('close', onDisconnect);
    unregisterRun(incidentId);
    if (!res.writableEnded) {
      res.end();
    }
  }
};

/**
 * POST /api/incidents/:id/cancel - Abort an active in-flight diagnostic run
 */
const cancelIncidentPipeline = async (req, res, next) => {
  const { id } = req.params;
  const result = cancelRun(id, req.user._id, 'Cancelled via API request');

  if (!result.found) {
    return next(
      new AppError(
        `No active pipeline run found for incident '${id}'.`,
        404,
        'RUN_NOT_ACTIVE',
        { incidentId: id }
      )
    );
  }

  if (result.forbidden) {
    return next(
      new AppError(
        'You are not authorized to cancel this pipeline run.',
        403,
        'FORBIDDEN',
        { incidentId: id }
      )
    );
  }

  return res.status(200).json({
    success: true,
    cancelled: result.cancelled,
    incidentId: id,
    abortedAtStage: result.stage,
  });
};

/**
 * GET /api/incidents/:id
 */
const getIncidentById = async (req, res, next) => {
  try {
    const incident = isLocalStorageMode()
      ? await localStore.findIncidentById(req.params.id, req.user._id)
      : await Incident.findOne({
          _id: req.params.id,
          userId: req.user._id,
        });

    if (!incident) {
      return next(new AppError('Incident not found.', 404, 'INCIDENT_NOT_FOUND'));
    }

    return res.status(200).json({ success: true, data: incident });
  } catch (error) {
    return next(error);
  }
};

/**
 * PATCH /api/incidents/:id/status
 */
const updateIncidentStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    const incident = isLocalStorageMode()
      ? await localStore.updateIncident(req.params.id, req.user._id, { status })
      : await Incident.findOneAndUpdate(
          { _id: req.params.id, userId: req.user._id },
          { status },
          { new: true, runValidators: true }
        );

    if (!incident) {
      return next(new AppError('Incident not found.', 404, 'INCIDENT_NOT_FOUND'));
    }

    return res.status(200).json({ success: true, data: incident });
  } catch (error) {
    return next(error);
  }
};

/**
 * DELETE /api/incidents/:id
 */
const deleteIncident = async (req, res, next) => {
  try {
    const incident = isLocalStorageMode()
      ? await localStore.deleteIncident(req.params.id, req.user._id)
      : await Incident.findOneAndDelete({
          _id: req.params.id,
          userId: req.user._id,
        });

    if (!incident) {
      return next(new AppError('Incident not found.', 404, 'INCIDENT_NOT_FOUND'));
    }

    return res.status(200).json({
      success: true,
      message: 'Incident deleted successfully.',
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * POST /api/incidents/:id/verify - Isolated allowlisted sandbox patch verification
 */
const verifyIncidentPatch = async (req, res, next) => {
  const controller = new AbortController();
  const onDisconnect = () => {
    if (!res.writableEnded && !controller.signal.aborted) {
      controller.abort(createAbortError('Client disconnected during sandbox verification'));
    }
  };
  req.on('aborted', onDisconnect);
  res.on('close', onDisconnect);

  try {
    const localMode = isLocalStorageMode();
    const incident = localMode
      ? await localStore.findIncidentById(req.params.id, req.user._id)
      : await Incident.findOne({
          _id: req.params.id,
          userId: req.user._id,
        });

    if (!incident) {
      return next(new AppError('Incident not found.', 404, 'INCIDENT_NOT_FOUND'));
    }

    const command = req.body.command || 'sandbox:verify';
    const result = await runVerification({
      command,
      proposedPatch: incident.proposedPatch,
      originalCode: incident.originalCode,
      signal: controller.signal,
    });

    let updatedIncident;
    if (localMode) {
      updatedIncident = await localStore.updateIncident(req.params.id, req.user._id, {
        verificationResult: result,
        ...(result.success ? { status: 'RESOLVED' } : {}),
      });
    } else {
      incident.verificationResult = result;
      if (result.success) {
        incident.status = 'RESOLVED';
      }
      await incident.save();
      updatedIncident = incident;
    }

    return res.status(200).json({
      success: true,
      allowedCommands: getAllowedCommandNames(),
      verification: result,
      incident: updatedIncident,
    });
  } catch (error) {
    return next(error);
  } finally {
    req.off('aborted', onDisconnect);
    res.off('close', onDisconnect);
  }
};

module.exports = {
  getIncidentPresets,
  getIncidents,
  analyzeIncident,
  streamAnalyzeIncident,
  cancelIncidentPipeline,
  getIncidentById,
  updateIncidentStatus,
  deleteIncident,
  verifyIncidentPatch,
};
