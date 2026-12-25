/**
 * Resilify AI — Consolidated API & SSE Streaming Service (v2)
 *
 * Replaces all scattered raw axios calls and legacy Socket.IO client code.
 * - Normalizes backend `{ error: { code, message, details } }` errors consistently.
 * - Provides native fetch + ReadableStream SSE streaming with `X-Incident-Id` & AbortSignal.
 * - Guards localStorage reads against malformed JSON.
 */
import axios from "axios";

/**
 * Normalizes NEXT_PUBLIC_API_URL without trailing slash and ensures the `/api`
 * mount path is present. Falls back to `http://localhost:5000/api` ONLY in local dev.
 */
const resolveApiBaseUrl = () => {
  const raw = (process.env.NEXT_PUBLIC_API_URL || "").trim();
  if (!raw) {
    return process.env.NODE_ENV === "development"
      ? "http://localhost:5000/api"
      : "/api";
  }
  const stripped = raw.replace(/\/+$/, "");
  return stripped.endsWith("/api") ? stripped : `${stripped}/api`;
};

export const API_BASE_URL = resolveApiBaseUrl();

export const isDesktopApp = () =>
  typeof window !== "undefined" &&
  Boolean(
    window.__RESILIFY_DESKTOP__?.isDesktop ||
      /Electron\//i.test(window.navigator?.userAgent || "")
  );

export const isLocalHostOrigin = () => {
  if (typeof window === "undefined") return false;
  const host = String(window.location?.hostname || "").toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
};

const TOKEN_KEY = "resilify_token";
const USER_KEY = "resilify_user";

// ─── Safe Storage Helpers ─────────────────────────────────────────────────────

export const getStoredToken = () => {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};

export const getStoredUser = () => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    try {
      window.localStorage.removeItem(USER_KEY);
    } catch {
      // ignore storage cleanup errors
    }
    return null;
  }
};

export const setStoredAuth = (token, user) => {
  if (typeof window === "undefined") return;
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    if (user) window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // ignore storage quota errors
  }
};

export const clearStoredAuth = () => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
  } catch {
    // ignore
  }
};

// ─── Consistent Error Normalizer ──────────────────────────────────────────────

/**
 * Normalizes backend `{ error: { code, message, details } }`, Axios, and Fetch errors.
 */
export const parseApiError = (err, fallbackMessage = "Request failed. Please try again.") => {
  if (err && err.name === "AbortError") {
    return {
      code: "REQUEST_ABORTED",
      message: "Operation cancelled.",
      details: null,
      status: 499,
      aborted: true,
    };
  }

  const responseData = err?.response?.data ?? err?.data ?? null;
  const status = err?.response?.status ?? err?.status ?? 0;

  if (responseData?.error && typeof responseData.error === "object") {
    const { code, message, details } = responseData.error;
    let formattedMessage = message || fallbackMessage;
    if (Array.isArray(details) && details.length > 0 && code === "VALIDATION_ERROR") {
      const joined = details
        .map((d) => (d.path ? `${d.path}: ${d.message}` : d.message))
        .filter(Boolean)
        .join(" · ");
      if (joined) formattedMessage = joined;
    }
    return {
      code: code || "API_ERROR",
      message: formattedMessage,
      details: details ?? null,
      status,
      aborted: false,
    };
  }

  if (responseData?.message) {
    return {
      code: responseData.code || "API_ERROR",
      message: responseData.message,
      details: responseData.errors ?? null,
      status,
      aborted: false,
    };
  }

  return {
    code: err?.code || "NETWORK_ERROR",
    message: err?.message || fallbackMessage,
    details: null,
    status,
    aborted: false,
  };
};

const createNormalizedError = (normalized) => {
  const error = new Error(normalized.message);
  error.code = normalized.code;
  error.details = normalized.details;
  error.status = normalized.status;
  error.normalizedError = normalized;
  return error;
};

// ─── Axios Client Instance ────────────────────────────────────────────────────

const PUBLIC_PATHS = [
  "/system/health",
  "/system/verify-cloud",
  "/metrics",
  "/incidents/presets",
  "/auth/login",
  "/auth/register",
  "/auth/local-session",
  "/health",
];

const isPublicEndpoint = (url = "") =>
  PUBLIC_PATHS.some((path) => url === path || url.startsWith(`${path}?`));

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
});

api.interceptors.request.use(
  (config) => {
    const token = getStoredToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const normalized = parseApiError(error);
    const reqUrl = error?.config?.url || "";

    if (
      normalized.status === 401 &&
      typeof window !== "undefined" &&
      !isPublicEndpoint(reqUrl)
    ) {
      clearStoredAuth();
      if (window.location.pathname !== "/login") {
        window.location.href = "/login";
      }
    }

    return Promise.reject(createNormalizedError(normalized));
  }
);

// ─── System Health & Presets ──────────────────────────────────────────────────

export const getSystemHealth = async () => {
  const { data } = await api.get("/system/health", { timeout: 6000 });
  return data;
};

/**
 * Verifies a session-only BYOK Cloud API key via POST /api/system/verify-cloud.
 * Sends credentials strictly in headers/POST body — never URL query params.
 */
export const verifyCloudCredentialsApi = async ({ preset, model, apiKey }) => {
  const { data } = await api.post(
    "/system/verify-cloud",
    { preset, model },
    {
      timeout: 12000,
      headers: {
        "x-llm-preset": preset,
        ...(model ? { "x-llm-model": model } : {}),
        "x-llm-api-key": apiKey,
      },
    }
  );
  return data;
};

const isRealModelId = (m) => {
  const clean = String(m || "").trim();
  return Boolean(clean && clean !== "demo-simulator" && clean !== "rule-based-fallback");
};

/**
 * Builds per-request BYOK / AI-mode override headers cleanly (in memory only).
 */
export const buildAiModeHeaders = ({ aiMode, cloudPreset, cloudModel, cloudApiKey, model } = {}) => {
  const headers = {};
  if (aiMode === "cloud") {
    headers["x-llm-provider"] = "cloud";
    if (cloudPreset) headers["x-llm-preset"] = cloudPreset;
    const chosenModel = isRealModelId(model) ? String(model).trim() : isRealModelId(cloudModel) ? String(cloudModel).trim() : "";
    if (chosenModel) headers["x-llm-model"] = chosenModel;
    if (cloudApiKey) headers["x-llm-api-key"] = cloudApiKey;
  } else if (aiMode === "local") {
    headers["x-llm-provider"] = "local";
    if (isRealModelId(model)) headers["x-llm-model"] = String(model).trim();
  }
  return headers;
};

export const getIncidentPresets = async () => {
  const { data } = await api.get("/incidents/presets");
  return data;
};

// ─── Real-Time SSE Streaming (`POST /api/incidents/analyze/stream`) ───────────

/**
 * Parses SSE event frames chunk-by-chunk and dispatches typed handler callbacks.
 *
 * @param {object} payload - `{ rawLog, serviceName, model?, demoMode?, runSandbox? }`
 * @param {object} handlers - `{ onIncidentId, onStageStart, onToken, onStageComplete, onSandboxStdout, onSandboxResult, onPipelineComplete, onPipelineError, onEvent }`
 * @param {AbortSignal} [signal]
 * @param {object} [extraHeaders] - Optional per-request BYOK headers (`x-llm-*`)
 */
export const streamAnalyzeIncident = async (payload, handlers = {}, signal, extraHeaders = {}) => {
  const token = getStoredToken();
  const headers = {
    "Content-Type": "application/json",
    Accept: "text/event-stream",
    ...extraHeaders,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}/incidents/analyze/stream`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    let errorBody = null;
    try {
      errorBody = await response.json();
    } catch {
      errorBody = null;
    }

    const normalized = parseApiError(
      { status: response.status, data: errorBody },
      `Streaming request failed with status ${response.status}.`
    );

    if (response.status === 401 && typeof window !== "undefined") {
      clearStoredAuth();
      if (window.location.pathname !== "/login") {
        window.location.href = "/login";
      }
    }

    throw createNormalizedError(normalized);
  }

  const incidentId = response.headers.get("X-Incident-Id");
  if (incidentId && typeof handlers.onIncidentId === "function") {
    handlers.onIncidentId(incidentId);
  }

  if (!response.body) {
    throw createNormalizedError({
      code: "STREAM_UNSUPPORTED",
      message: "Browser response body streaming is unavailable.",
      details: null,
      status: 0,
    });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const dispatchEvent = (eventName, rawData) => {
    if (!rawData) return;
    let parsed;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      parsed = { raw: rawData };
    }

    if (typeof handlers.onEvent === "function") {
      handlers.onEvent(eventName, parsed);
    }

    switch (eventName) {
      case "stage:start":
        handlers.onStageStart?.(parsed);
        break;
      case "llm:token":
        handlers.onToken?.(parsed);
        break;
      case "stage:complete":
        handlers.onStageComplete?.(parsed);
        break;
      case "sandbox:stdout":
        handlers.onSandboxStdout?.(parsed);
        break;
      case "sandbox:result":
        handlers.onSandboxResult?.(parsed);
        break;
      case "pipeline:complete":
        handlers.onPipelineComplete?.(parsed);
        break;
      case "pipeline:error":
        handlers.onPipelineError?.(parsed);
        break;
      default:
        break;
    }
  };

  const processFrame = (frameText) => {
    const lines = frameText.split(/\r?\n/);
    let eventName = "message";
    const dataLines = [];

    for (const line of lines) {
      if (!line || line.startsWith(":")) continue; // ignore heartbeat comments
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length > 0) {
      dispatchEvent(eventName, dataLines.join("\n"));
    }
  };

  try {
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() || "";

      for (const frame of frames) {
        if (frame.trim()) processFrame(frame);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      processFrame(buffer);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore release errors
    }
  }

  return { incidentId };
};

export const cancelIncidentRun = async (id) => {
  const { data } = await api.post(`/incidents/${id}/cancel`);
  return data;
};

// ─── Auth Endpoints ───────────────────────────────────────────────────────────

export const loginUser = async ({ email, password }) => {
  const { data } = await api.post("/auth/login", { email, password });
  return data;
};

export const registerUser = async ({ name, email, password }) => {
  const { data } = await api.post("/auth/register", { name, email, password });
  return data;
};

export const createLocalDesktopSession = async () => {
  const { data } = await api.post("/auth/local-session");
  return data;
};

export const getCurrentUser = async () => {
  const { data } = await api.get("/auth/me");
  return data;
};

// ─── Incident & Sandbox Endpoints ─────────────────────────────────────────────

export const getIncidents = async (params = {}) => {
  const { data } = await api.get("/incidents", { params });
  return data;
};

export const getIncidentById = async (id) => {
  const { data } = await api.get(`/incidents/${id}`);
  return data;
};

export const analyzeIncident = async (payload, extraHeaders = {}) => {
  const { data } = await api.post("/incidents/analyze", payload, {
    timeout: 180000,
    headers: extraHeaders,
  });
  return data;
};

export const updateIncidentStatus = async (id, status) => {
  const { data } = await api.patch(`/incidents/${id}/status`, { status });
  return data;
};

export const deleteIncidentById = async (id) => {
  const { data } = await api.delete(`/incidents/${id}`);
  return data;
};

export const verifyIncidentPatch = async (id, command = "sandbox:verify") => {
  const { data } = await api.post(`/incidents/${id}/verify`, { command }, { timeout: 30000 });
  return data;
};

// ─── Metrics & Telemetry Endpoints ────────────────────────────────────────────

export const getSystemMetrics = async () => {
  const { data } = await api.get("/metrics");
  return data;
};

export const getMetricsSummary = async () => {
  const { data } = await api.get("/metrics/summary");
  return data;
};

export default api;
