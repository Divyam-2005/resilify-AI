/**
 * Resilify AI - Incident Controller
 * CRUD endpoints for incidents (Phase 1 stubs; AI pipeline added in Phase 2).
 */
const { validationResult } = require('express-validator');
const Incident = require('../models/Incident');
const { runPipeline } = require('../services/incidentService');
const { runVerification } = require('../services/sandboxService');

/**
 * GET /api/incidents - Fetch incidents with pagination, filter, search
 */
const getIncidents = async (req, res, next) => {
  try {
    const { page = 1, limit = 10, severity, status, search } = req.query;
    const query = { userId: req.user._id };

    if (severity) query.severity = severity;
    if (status) query.status = status;
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { serviceName: { $regex: search, $options: 'i' } },
      ];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [incidents, total] = await Promise.all([
      Incident.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .select('-rawLog -proposedPatch -originalCode'), // Omit large fields in list view
      Incident.countDocuments(query),
    ]);

    res.status(200).json({
      success: true,
      data: incidents,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit)),
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/incidents/analyze - Core AI pipeline (stub for Phase 1)
 */
const analyzeIncident = async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, errors: errors.array() });
  }

  try {
    const { rawLog, serviceName } = req.body;
    // Client can pass a temporary room identifier via headers or body for streaming progress before incident creation
    const tempRoom = req.headers['x-socket-room'] || req.body.socketRoom;

    console.log(`[IncidentController] Starting incident analysis pipeline for service: ${serviceName}`);
    const incident = await runPipeline({
      rawLog,
      serviceName,
      userId: req.user._id,
      tempRoom,
    });

    res.status(201).json({
      success: true,
      message: 'Analysis pipeline completed and incident persisted.',
      data: incident,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/incidents/:id
 */
const getIncidentById = async (req, res, next) => {
  try {
    const incident = await Incident.findOne({
      _id: req.params.id,
      userId: req.user._id,
    });

    if (!incident) {
      return res.status(404).json({
        success: false,
        message: 'Incident not found.',
      });
    }

    res.status(200).json({ success: true, data: incident });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/incidents/:id/status
 */
const updateIncidentStatus = async (req, res, next) => {
  const VALID_STATUSES = ['OPEN', 'INVESTIGATING', 'RESOLVED', 'IGNORED'];

  try {
    const { status } = req.body;
    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}`,
      });
    }

    const incident = await Incident.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { status },
      { new: true, runValidators: true }
    );

    if (!incident) {
      return res.status(404).json({ success: false, message: 'Incident not found.' });
    }

    res.status(200).json({ success: true, data: incident });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/incidents/:id
 */
const deleteIncident = async (req, res, next) => {
  try {
    const incident = await Incident.findOneAndDelete({
      _id: req.params.id,
      userId: req.user._id,
    });

    if (!incident) {
      return res.status(404).json({ success: false, message: 'Incident not found.' });
    }

    res.status(200).json({ success: true, message: 'Incident deleted successfully.' });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/incidents/:id/verify
 */
const verifyIncidentPatch = async (req, res, next) => {
  try {
    const incident = await Incident.findOne({
      _id: req.params.id,
      userId: req.user._id,
    });

    if (!incident) {
      return res.status(404).json({ success: false, message: 'Incident not found.' });
    }

    const command = req.body.command || 'npm test';
    const result = await runVerification(command);

    incident.verificationResult = result;
    if (result.success) {
      incident.status = 'RESOLVED';
    }
    await incident.save();

    res.status(200).json({
      success: true,
      verification: result,
      incident,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getIncidents,
  analyzeIncident,
  getIncidentById,
  updateIncidentStatus,
  deleteIncident,
  verifyIncidentPatch,
};
