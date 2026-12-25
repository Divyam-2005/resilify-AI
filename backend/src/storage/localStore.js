/**
 * Resilify AI - Zero-Config Pure-JS Atomic JSON Storage Adapter
 *
 * Activates automatically whenever `MONGODB_URI` is unset (outside Vercel) or
 * `RESILIFY_STORAGE_MODE=local`. Zero native C++/node-gyp addons required.
 *
 * Persistence Guarantees:
 * - Persists workspace metadata, users, incidents, and telemetry inside
 *   `process.env.RESILIFY_DATA_DIR` (defaulting to the OS AppData/userData directory).
 * - Uses serialized async writes + atomic temp-file write -> rename (with Windows
 *   transient EPERM/EBUSY retry) so sudden app termination never corrupts JSON data.
 * - Uses 24-hex ObjectId-compatible `_id` strings so all existing Zod validators and
 *   `/incidents/:id` routes work identically to MongoDB Atlas.
 */
'use strict';

const fs = require('fs/promises');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const DB_FILENAME = 'workspace-db.json';
const DB_VERSION = 1;

const generateObjectId = () => crypto.randomBytes(12).toString('hex');

const getDefaultDataDir = () => {
  const configured = String(process.env.RESILIFY_DATA_DIR || '').trim();
  if (configured) return path.resolve(configured);

  if (process.env.NODE_ENV === 'test') {
    return path.join(os.tmpdir(), 'resilify-ai-test-data');
  }

  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'Resilify AI');
  }

  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'Resilify AI');
  }

  const xdg = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(xdg, 'resilify-ai');
};

const getDbFilePath = () => path.join(getDefaultDataDir(), DB_FILENAME);

const createInitialState = () => {
  const now = new Date().toISOString();
  return {
    version: DB_VERSION,
    workspace: {
      _id: generateObjectId(),
      name: 'Local Workspace',
      mode: 'local-file',
      createdAt: now,
      updatedAt: now,
    },
    users: [],
    incidents: [],
  };
};

// In-memory state keyed by resolved dbPath (supports clean switching of RESILIFY_DATA_DIR in tests)
const _cacheByPath = new Map();
const _writeQueues = new Map();

const clone = (val) => (val === undefined ? undefined : JSON.parse(JSON.stringify(val)));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const atomicWriteJson = async (filePath, data) => {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });

  const tmpFile = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const serialized = JSON.stringify(data, null, 2);

  await fs.writeFile(tmpFile, serialized, 'utf8');

  let lastErr = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      await fs.rename(tmpFile, filePath);
      return;
    } catch (err) {
      lastErr = err;
      if (err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES')) {
        await sleep(25 * (attempt + 1));
        continue;
      }
      break;
    }
  }

  // Cleanup orphan temp file on failure
  await fs.unlink(tmpFile).catch(() => {});
  throw lastErr;
};

const loadState = async () => {
  const filePath = getDbFilePath();
  if (_cacheByPath.has(filePath)) {
    return _cacheByPath.get(filePath);
  }

  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });

  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    const state = {
      version: parsed.version || DB_VERSION,
      workspace: parsed.workspace || createInitialState().workspace,
      users: Array.isArray(parsed.users) ? parsed.users : [],
      incidents: Array.isArray(parsed.incidents) ? parsed.incidents : [],
    };
    _cacheByPath.set(filePath, state);
    return state;
  } catch (err) {
    if (err && err.code !== 'ENOENT') {
      // Preserve corrupted file as backup before reinitializing cleanly
      const backupPath = `${filePath}.corrupt.${Date.now()}.bak`;
      await fs.rename(filePath, backupPath).catch(() => {});
    }
    const fresh = createInitialState();
    _cacheByPath.set(filePath, fresh);
    await atomicWriteJson(filePath, fresh);
    return fresh;
  }
};

const enqueueMutation = (mutator) => {
  const filePath = getDbFilePath();
  const prev = _writeQueues.get(filePath) || Promise.resolve();

  const next = prev
    .catch(() => {})
    .then(async () => {
      const state = await loadState();
      const result = await mutator(state);
      state.workspace.updatedAt = new Date().toISOString();
      await atomicWriteJson(filePath, state);
      return result;
    });

  _writeQueues.set(filePath, next);
  return next;
};

const ensureReady = async () => {
  const start = Date.now();
  await loadState();
  return {
    connected: true,
    mode: 'local-file',
    dataDir: getDefaultDataDir(),
    filePath: getDbFilePath(),
    latencyMs: Date.now() - start,
  };
};

const healthCheck = async () => {
  const start = Date.now();
  const dataDir = getDefaultDataDir();
  try {
    await loadState();
    return {
      connected: true,
      mode: 'local-file',
      state: 'connected',
      host: 'local-workspace',
      database: DB_FILENAME,
      dataDir,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      connected: false,
      mode: 'local-file',
      state: 'degraded',
      host: 'local-workspace',
      database: DB_FILENAME,
      dataDir,
      latencyMs: Date.now() - start,
      error: err.message,
    };
  }
};

const resetCache = () => {
  _cacheByPath.clear();
};

// ─── Workspace Operations ─────────────────────────────────────────────────────

const getWorkspace = async () => {
  const state = await loadState();
  return clone(state.workspace);
};

// ─── User Operations ──────────────────────────────────────────────────────────

const sanitizeUser = (user, { includePassword = false } = {}) => {
  if (!user) return null;
  const copy = clone(user);
  if (!includePassword) {
    delete copy.password;
  }
  return copy;
};

const createUser = async ({ name, email, password, role = 'developer' }) => {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const hashedPassword = await bcrypt.hash(String(password), 12);

  return enqueueMutation(async (state) => {
    const exists = state.users.some((u) => u.email === normalizedEmail);
    if (exists) {
      const dupErr = new Error('A record with that email already exists.');
      dupErr.code = 11000;
      dupErr.keyValue = { email: normalizedEmail };
      throw dupErr;
    }

    const now = new Date().toISOString();
    const user = {
      _id: generateObjectId(),
      name: String(name || '').trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: role === 'admin' ? 'admin' : 'developer',
      createdAt: now,
      updatedAt: now,
    };

    state.users.push(user);
    return sanitizeUser(user, { includePassword: false });
  });
};

const findUserByEmail = async (email, { includePassword = false } = {}) => {
  const state = await loadState();
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const found = state.users.find((u) => u.email === normalizedEmail);
  return sanitizeUser(found, { includePassword });
};

const findUserById = async (id, { includePassword = false } = {}) => {
  const state = await loadState();
  const targetId = String(id || '');
  const found = state.users.find((u) => u._id === targetId);
  return sanitizeUser(found, { includePassword });
};

const findFirstUser = async () => {
  const state = await loadState();
  return sanitizeUser(state.users[0] || null, { includePassword: false });
};

const ensureDefaultDesktopUser = async () => {
  const existing = await findFirstUser();
  if (existing) return existing;

  return createUser({
    name: 'Local Operator',
    email: 'operator@resilify.local',
    password: crypto.randomBytes(24).toString('hex'),
    role: 'admin',
  });
};

const comparePassword = (candidatePassword, hashedPassword) =>
  bcrypt.compare(String(candidatePassword || ''), String(hashedPassword || ''));

// ─── Incident Operations ──────────────────────────────────────────────────────

const createIncident = async (payload = {}) => {
  return enqueueMutation(async (state) => {
    const now = new Date().toISOString();
    const idStr = payload._id ? String(payload._id) : generateObjectId();

    const doc = {
      _id: idStr,
      userId: payload.userId ? String(payload.userId) : null,
      title: String(payload.title || 'Untitled Incident').slice(0, 200),
      serviceName: String(payload.serviceName || 'unknown-service').trim(),
      severity: payload.severity || 'MEDIUM',
      status: payload.status || 'OPEN',
      pipelineStatus: payload.pipelineStatus || 'COMPLETED',
      rawLog: String(payload.rawLog || ''),
      parsedData: {
        errorType: payload.parsedData?.errorType || 'UNHANDLED_EXCEPTION',
        filePath: payload.parsedData?.filePath || 'unknown',
        lineNumber: Number(payload.parsedData?.lineNumber) || 0,
      },
      rootCause: String(payload.rootCause || ''),
      affectedFunction: String(payload.affectedFunction || 'unknown'),
      fixHint: String(payload.fixHint || ''),
      proposedPatch: String(payload.proposedPatch || ''),
      originalCode: String(payload.originalCode || ''),
      verificationCommands: Array.isArray(payload.verificationCommands)
        ? payload.verificationCommands
        : ['sandbox:verify'],
      verificationResult: payload.verificationResult ? clone(payload.verificationResult) : null,
      confidenceScore: Number(payload.confidenceScore) || 0,
      modelUsed: String(payload.modelUsed || ''),
      usedFallback: Boolean(payload.usedFallback),
      demoMode: Boolean(payload.demoMode),
      stageLatencies: {
        llmCheckMs: Number(payload.stageLatencies?.llmCheckMs) || 0,
        parserMs: Number(payload.stageLatencies?.parserMs) || 0,
        rcaMs: Number(payload.stageLatencies?.rcaMs) || 0,
        patchMs: Number(payload.stageLatencies?.patchMs) || 0,
        sandboxMs: Number(payload.stageLatencies?.sandboxMs) || 0,
        persistenceMs: Number(payload.stageLatencies?.persistenceMs) || 0,
        totalMs: Number(payload.stageLatencies?.totalMs) || 0,
      },
      createdAt: payload.createdAt || now,
      updatedAt: now,
    };

    const existingIdx = state.incidents.findIndex((i) => i._id === idStr);
    if (existingIdx >= 0) {
      state.incidents[existingIdx] = doc;
    } else {
      state.incidents.push(doc);
    }

    return clone(doc);
  });
};

const findIncidents = async ({
  userId,
  severity,
  status,
  search,
  page = 1,
  limit = 10,
} = {}) => {
  const state = await loadState();
  const uid = userId ? String(userId) : null;
  const searchLower = search ? String(search).trim().toLowerCase() : '';

  const filtered = state.incidents
    .filter((inc) => {
      if (uid && String(inc.userId) !== uid) return false;
      if (severity && inc.severity !== severity) return false;
      if (status && inc.status !== status) return false;
      if (searchLower) {
        const title = String(inc.title || '').toLowerCase();
        const svc = String(inc.serviceName || '').toLowerCase();
        if (!title.includes(searchLower) && !svc.includes(searchLower)) return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const total = filtered.length;
  const skip = (page - 1) * limit;
  const slice = filtered.slice(skip, skip + limit).map((inc) => {
    const copy = clone(inc);
    delete copy.rawLog;
    delete copy.proposedPatch;
    delete copy.originalCode;
    return copy;
  });

  return { incidents: slice, total };
};

const findIncidentById = async (id, userId) => {
  const state = await loadState();
  const targetId = String(id || '');
  const uid = userId ? String(userId) : null;
  const found = state.incidents.find(
    (inc) => inc._id === targetId && (!uid || String(inc.userId) === uid)
  );
  return found ? clone(found) : null;
};

const updateIncident = async (id, userId, updates = {}) => {
  const targetId = String(id || '');
  const uid = userId ? String(userId) : null;

  return enqueueMutation(async (state) => {
    const idx = state.incidents.findIndex(
      (inc) => inc._id === targetId && (!uid || String(inc.userId) === uid)
    );
    if (idx === -1) return null;

    const updated = {
      ...state.incidents[idx],
      ...clone(updates),
      _id: state.incidents[idx]._id,
      userId: state.incidents[idx].userId,
      updatedAt: new Date().toISOString(),
    };
    state.incidents[idx] = updated;
    return clone(updated);
  });
};

const deleteIncident = async (id, userId) => {
  const targetId = String(id || '');
  const uid = userId ? String(userId) : null;

  return enqueueMutation(async (state) => {
    const idx = state.incidents.findIndex(
      (inc) => inc._id === targetId && (!uid || String(inc.userId) === uid)
    );
    if (idx === -1) return null;

    const [removed] = state.incidents.splice(idx, 1);
    return clone(removed);
  });
};

// ─── Telemetry Aggregations (Parity with MongoDB pipelines) ───────────────────

const buildSevenDayTrend = (dailyRows = []) => {
  const byDate = new Map(dailyRows.map((row) => [row._id, row]));
  const days = [];
  const now = new Date();

  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    const row = byDate.get(key);
    days.push({
      date: key,
      label,
      total: row ? row.total : 0,
      resolved: row ? row.resolved : 0,
      open: row ? row.open : 0,
    });
  }

  return days;
};

const aggregateTelemetry = async (matchFilter = {}) => {
  const state = await loadState();
  const uid = matchFilter.userId ? String(matchFilter.userId) : null;
  const rows = state.incidents.filter((inc) => !uid || String(inc.userId) === uid);

  const byStatus = {};
  const bySeverity = {};
  const serviceCounts = new Map();
  const modelStats = new Map();
  const dailyMap = new Map();

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 6);
  sevenDaysAgo.setUTCHours(0, 0, 0, 0);
  const cutoffMs = sevenDaysAgo.getTime();

  let sumConfidence = 0;
  let sumParser = 0;
  let sumRca = 0;
  let sumPatch = 0;
  let sumSandbox = 0;
  let sumPersist = 0;
  let sumTotal = 0;
  let sandboxVerified = 0;
  let sandboxPassed = 0;

  for (const inc of rows) {
    const st = inc.status || 'OPEN';
    byStatus[st] = (byStatus[st] || 0) + 1;

    const sev = inc.severity || 'MEDIUM';
    bySeverity[sev] = (bySeverity[sev] || 0) + 1;

    sumConfidence += Number(inc.confidenceScore) || 0;
    const lat = inc.stageLatencies || {};
    sumParser += Number(lat.parserMs) || 0;
    sumRca += Number(lat.rcaMs) || 0;
    sumPatch += Number(lat.patchMs) || 0;
    sumSandbox += Number(lat.sandboxMs) || 0;
    sumPersist += Number(lat.persistenceMs) || 0;
    sumTotal += Number(lat.totalMs) || 0;

    if (inc.verificationResult && inc.verificationResult.exitCode !== null && inc.verificationResult.exitCode !== undefined) {
      sandboxVerified += 1;
      if (inc.verificationResult.success === true) {
        sandboxPassed += 1;
      }
    }

    const svc = inc.serviceName || 'unknown-service';
    serviceCounts.set(svc, (serviceCounts.get(svc) || 0) + 1);

    if (inc.modelUsed) {
      const mEntry = modelStats.get(inc.modelUsed) || { count: 0, sumMs: 0 };
      mEntry.count += 1;
      mEntry.sumMs += Number(lat.totalMs) || 0;
      modelStats.set(inc.modelUsed, mEntry);
    }

    const createdMs = new Date(inc.createdAt).getTime();
    if (Number.isFinite(createdMs) && createdMs >= cutoffMs) {
      const dayKey = new Date(createdMs).toISOString().slice(0, 10);
      const dayRow = dailyMap.get(dayKey) || { _id: dayKey, total: 0, resolved: 0, open: 0 };
      dayRow.total += 1;
      if (st === 'RESOLVED') dayRow.resolved += 1;
      if (st === 'OPEN') dayRow.open += 1;
      dailyMap.set(dayKey, dayRow);
    }
  }

  const totalIncidents = rows.length;
  const resolvedIncidents = byStatus.RESOLVED || 0;
  const openIncidents = byStatus.OPEN || 0;
  const investigatingIncidents = byStatus.INVESTIGATING || 0;
  const ignoredIncidents = byStatus.IGNORED || 0;

  const avg = (sum) => (totalIncidents > 0 ? sum / totalIncidents : 0);
  const resolutionRateNumeric =
    totalIncidents > 0 ? Number(((resolvedIncidents / totalIncidents) * 100).toFixed(1)) : 0;
  const sandboxVerificationRate =
    sandboxVerified > 0 ? Math.round((sandboxPassed / sandboxVerified) * 100) : 0;

  const topServices = Array.from(serviceCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([serviceName, count]) => ({ serviceName, count }));

  const modelBreakdown = Array.from(modelStats.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 5)
    .map(([model, info]) => ({
      model,
      count: info.count,
      avgLatencyMs: info.count > 0 ? Math.round(info.sumMs / info.count) : 0,
    }));

  return {
    totalIncidents,
    resolvedIncidents,
    openIncidents,
    investigatingIncidents,
    ignoredIncidents,
    resolutionRate: `${resolutionRateNumeric.toFixed(1)}%`,
    resolutionRateNumeric,
    avgConfidenceScore: Number(avg(sumConfidence).toFixed(1)),
    avgPipelineLatencyMs: Math.round(avg(sumTotal)),
    sandboxVerifiedCount: sandboxVerified,
    sandboxPassedCount: sandboxPassed,
    sandboxVerificationRate,
    avgStageLatencies: {
      parserMs: Math.round(avg(sumParser)),
      rcaMs: Math.round(avg(sumRca)),
      patchMs: Math.round(avg(sumPatch)),
      sandboxMs: Math.round(avg(sumSandbox)),
      persistenceMs: Math.round(avg(sumPersist)),
      totalMs: Math.round(avg(sumTotal)),
    },
    bySeverity,
    byStatus,
    resolutionTrend: buildSevenDayTrend(Array.from(dailyMap.values())),
    topServices,
    modelBreakdown,
    systemStatus: 'HEALTHY',
    storageMode: 'local-file',
    timestamp: new Date().toISOString(),
  };
};

module.exports = {
  generateObjectId,
  getDefaultDataDir,
  getDbFilePath,
  ensureReady,
  healthCheck,
  resetCache,
  getWorkspace,
  createUser,
  findUserByEmail,
  findUserById,
  findFirstUser,
  ensureDefaultDesktopUser,
  comparePassword,
  createIncident,
  findIncidents,
  findIncidentById,
  updateIncident,
  deleteIncident,
  aggregateTelemetry,
};
