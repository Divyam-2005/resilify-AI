/**
 * Resilify AI — Global Zustand Store (v2)
 *
 * Manages:
 * - Dual Dark / Light theme state synced with `localStorage` and `<html data-theme>`
 * - Live system health (`mongodb`, `ollama.connected`, `ollama.models`, `selectedModel`)
 * - Curated crash presets & command-palette preset handoff to `/console`
 * - Global Command Palette open/close state & active pipeline breathing state
 * - Safely hydrated user auth session
 */
import { create } from "zustand";
import {
  getSystemHealth,
  getIncidentPresets,
  getStoredUser,
  getStoredToken,
  setStoredAuth,
  clearStoredAuth,
  createLocalDesktopSession,
  isDesktopApp,
} from "../services/api";

const THEME_STORAGE_KEY = "resilify_theme";
const MODEL_STORAGE_KEY = "resilify_selected_model";
const SESSION_AI_MODE_KEY = "resilify_ai_mode";
const SESSION_CLOUD_PRESET_KEY = "resilify_cloud_preset";
const SESSION_CLOUD_MODEL_KEY = "resilify_cloud_model";
const SESSION_CLOUD_API_KEY = "resilify_session_cloud_key";
const SESSION_CLOUD_VERIFIED_KEY = "resilify_cloud_verified";
const SESSION_CLOUD_MODELS_KEY = "resilify_cloud_models";

export const CLOUD_PRESETS = [
  { id: "groq", label: "Groq", providerLabel: "Groq Cloud", defaultModel: "openai/gpt-oss-120b" },
  { id: "openai", label: "OpenAI", providerLabel: "OpenAI", defaultModel: "gpt-4o-mini" },
  { id: "openrouter", label: "OpenRouter", providerLabel: "OpenRouter", defaultModel: "meta-llama/llama-3.3-70b-instruct" },
  { id: "gemini", label: "Gemini", providerLabel: "Gemini", defaultModel: "gemini-2.5-flash" },
];

const sanitizeCloudModelsList = (list) => {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const id = String(typeof item === "string" ? item : item?.id || "").trim();
    if (!id) continue;
    const key = id.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const label = String(typeof item === "object" && item?.label ? item.label : id).trim() || id;
    const ctxNum = typeof item === "object" && item?.contextWindow != null ? Number(item.contextWindow) : null;
    out.push({
      id,
      label,
      contextWindow: Number.isFinite(ctxNum) && ctxNum > 0 ? Math.round(ctxNum) : null,
    });
  }
  return out;
};

const readSessionCloudModels = () => {
  const raw = readSession(SESSION_CLOUD_MODELS_KEY, "");
  if (!raw) return [];
  try {
    return sanitizeCloudModelsList(JSON.parse(raw));
  } catch {
    return [];
  }
};

const writeSessionCloudModels = (models) => {
  const cleaned = sanitizeCloudModelsList(models);
  if (cleaned.length === 0) {
    writeSession(SESSION_CLOUD_MODELS_KEY, null);
  } else {
    writeSession(SESSION_CLOUD_MODELS_KEY, JSON.stringify(cleaned));
  }
  return cleaned;
};

/**
 * Shared effective runtime status helper synchronizing Navbar, MobileDrawer,
 * Overview readiness strip, and Console with verified session BYOK credentials.
 */
export const getEffectiveRuntimeStatus = ({
  systemHealth,
  aiMode,
  cloudPreset,
  cloudModel,
  cloudApiKey,
  cloudKeyVerified,
  cloudModels = [],
  selectedModel,
}) => {
  const mongo = systemHealth?.mongodb || {};
  const storage = systemHealth?.storage || {
    mode: mongo.mode || "mongodb",
    connected: Boolean(mongo.connected),
    label: mongo.mode === "local-file" ? "Local Workspace" : "MongoDB",
    state: mongo.state || "disconnected",
    latencyMs: mongo.latencyMs ?? null,
  };
  const runtime = systemHealth?.runtime || {};
  const ollama = systemHealth?.ollama || {};
  const ollamaCount = Array.isArray(ollama.models) ? ollama.models.length : 0;
  const presetMeta = CLOUD_PRESETS.find((p) => p.id === cloudPreset) || CLOUD_PRESETS[0];

  const hasVerifiedByok =
    aiMode === "cloud" && Boolean(cloudApiKey) && Boolean(cloudKeyVerified);
  const serverAiLive = runtime.mode === "ollama" || runtime.mode === "cloud";
  const storageConnected = Boolean(storage.connected || mongo.connected);
  const storageMode = storage.mode || mongo.mode || "mongodb";
  const storageLabel =
    storage.label || (storageMode === "local-file" ? "Local Workspace" : "MongoDB");
  const isLoading = systemHealth?.status === "loading";
  const isOffline = systemHealth?.status === "offline";

  let status = "degraded";
  if (isLoading) status = "loading";
  else if (isOffline) status = "offline";
  else if (storageConnected && (hasVerifiedByok || serverAiLive)) status = "ok";

  const cleanSelected =
    selectedModel && selectedModel !== "demo-simulator" && selectedModel !== "rule-based-fallback"
      ? selectedModel
      : "";

  const baseStorage = {
    storageMode,
    storageLabel,
    storageConnected,
    storageState: storage.state || mongo.state || "disconnected",
    storageLatencyMs: storage.latencyMs ?? mongo.latencyMs ?? null,
  };

  if (hasVerifiedByok) {
    const activeModel =
      cleanSelected || cloudModel || cloudModels[0]?.id || presetMeta.defaultModel;
    return {
      status,
      mode: "cloud",
      byok: true,
      providerLabel: `${presetMeta.providerLabel} (BYOK)`,
      activeModel,
      modelCount: cloudModels.length,
      ...baseStorage,
    };
  }

  if (runtime.mode === "ollama") {
    return {
      status,
      mode: "ollama",
      byok: false,
      providerLabel: `${runtime.providerLabel || "Local Ollama"} (${ollamaCount || 1})`,
      activeModel: cleanSelected || runtime.activeModel || ollama.configuredModel || "",
      modelCount: ollamaCount,
      ...baseStorage,
    };
  }

  if (runtime.mode === "cloud") {
    return {
      status,
      mode: "cloud",
      byok: false,
      providerLabel: runtime.providerLabel || "Cloud LLM",
      activeModel: cleanSelected || runtime.activeModel || systemHealth?.cloud?.model || "",
      modelCount: 0,
      ...baseStorage,
    };
  }

  return {
    status,
    mode: isLoading ? "loading" : "demo",
    byok: false,
    providerLabel: isLoading ? "Checking…" : "Demo Mode",
    activeModel: isLoading ? "" : "demo-simulator",
    modelCount: 0,
    ...baseStorage,
  };
};

export const maskApiKey = (rawKey) => {
  const key = String(rawKey || "").trim();
  if (!key) return "";
  if (key.length <= 8) return `••••${key.slice(-4)}`;
  const prefix = key.slice(0, 4);
  const suffix = key.slice(-4);
  return `${prefix}••••${suffix}`;
};

const readSession = (key, fallback = "") => {
  if (typeof window === "undefined") return fallback;
  try {
    const val = window.sessionStorage.getItem(key);
    return val !== null ? val : fallback;
  } catch {
    return fallback;
  }
};

const writeSession = (key, val) => {
  if (typeof window === "undefined") return;
  try {
    if (val === null || val === undefined || val === "") {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, String(val));
    }
  } catch {
    // ignore storage quota errors
  }
};

const applyAiModeToDom = (mode) => {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-ai-mode", mode === "cloud" ? "cloud" : "local");
};

const applyThemeToDom = (theme) => {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", theme);
  document.documentElement.style.colorScheme = theme;
  if (typeof window !== "undefined" && typeof window.__RESILIFY_DESKTOP__?.setTheme === "function") {
    window.__RESILIFY_DESKTOP__.setTheme(theme);
  }
};

const readInitialTheme = () => {
  if (typeof window === "undefined") return "dark";
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "dark" || stored === "light") return stored;

    const domTheme = document.documentElement.getAttribute("data-theme");
    if (domTheme === "dark" || domTheme === "light") return domTheme;
  } catch {
    // ignore storage errors
  }
  return "dark";
};

const readStoredModel = () => {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(MODEL_STORAGE_KEY) || "";
  } catch {
    return "";
  }
};

export const useAppStore = create((set, get) => ({
  // ─── Theme State ──────────────────────────────────────────────────────────
  theme: "dark",
  themeInitialized: false,

  initTheme: () => {
    const resolved = readInitialTheme();
    applyThemeToDom(resolved);
    set({ theme: resolved, themeInitialized: true });
  },

  setTheme: (nextTheme) => {
    const resolved = nextTheme === "light" ? "light" : "dark";
    applyThemeToDom(resolved);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, resolved);
      } catch {
        // ignore storage errors
      }
    }
    set({ theme: resolved, themeInitialized: true });
  },

  toggleTheme: () => {
    const next = get().theme === "dark" ? "light" : "dark";
    get().setTheme(next);
  },

  // ─── Local <-> Cloud AI Mode & Session-Only BYOK Credentials ──────────────
  aiMode: "local",
  aiModeUserChosen: false,
  cloudPreset: "groq",
  cloudModel: "openai/gpt-oss-120b",
  cloudApiKey: "",
  cloudKeyVerified: false,
  cloudModels: [],
  cloudPopoverOpen: false,
  localNoticeOpen: false,
  modeRipples: [],
  modePulseNonce: 0,

  initAiMode: () => {
    const storedMode = readSession(SESSION_AI_MODE_KEY, "");
    const resolvedMode = storedMode === "cloud" ? "cloud" : "local";
    const storedPreset = readSession(SESSION_CLOUD_PRESET_KEY, "groq");
    const validPreset = CLOUD_PRESETS.some((p) => p.id === storedPreset) ? storedPreset : "groq";
    const presetDefault =
      CLOUD_PRESETS.find((p) => p.id === validPreset)?.defaultModel || "openai/gpt-oss-120b";
    const storedCloudModel = readSession(SESSION_CLOUD_MODEL_KEY, presetDefault) || presetDefault;
    const storedKey = readSession(SESSION_CLOUD_API_KEY, "");
    const storedVerified = readSession(SESSION_CLOUD_VERIFIED_KEY, "") === "true" && Boolean(storedKey);
    const storedModels = storedKey ? readSessionCloudModels() : [];

    applyAiModeToDom(resolvedMode);
    set((state) => ({
      aiMode: resolvedMode,
      aiModeUserChosen: storedMode === "cloud" || storedMode === "local",
      cloudPreset: validPreset,
      cloudModel: storedCloudModel,
      cloudApiKey: storedKey,
      cloudKeyVerified: storedVerified,
      cloudModels: storedModels,
      selectedModel: resolvedMode === "cloud" ? storedCloudModel : state.selectedModel,
    }));
  },

  setAiMode: (nextMode, rippleOrigin = null) => {
    const resolved = nextMode === "cloud" ? "cloud" : "local";
    const prev = get().aiMode;

    applyAiModeToDom(resolved);
    writeSession(SESSION_AI_MODE_KEY, resolved);

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const shouldRipple = prev !== resolved && !reducedMotion && typeof window !== "undefined";
    const fallbackOrigin =
      typeof window !== "undefined"
        ? { x: Math.round(window.innerWidth * 0.65), y: 32 }
        : { x: 640, y: 32 };
    const origin = rippleOrigin || fallbackOrigin;

    set((state) => {
      const presetDefault =
        CLOUD_PRESETS.find((p) => p.id === state.cloudPreset)?.defaultModel ||
        "openai/gpt-oss-120b";
      const nextModel =
        resolved === "cloud"
          ? state.cloudModel ||
            state.cloudModels[0]?.id ||
            state.systemHealth?.cloud?.model ||
            presetDefault
          : state.systemHealth?.ollama?.models?.[0]?.name ||
            state.systemHealth?.ollama?.configuredModel ||
            "qwen2.5-coder:1.5b-instruct-q4_K_M";

      const nextRipples = shouldRipple
        ? [
            ...state.modeRipples.slice(-2),
            {
              id: `ripple_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              x: origin.x,
              y: origin.y,
              targetMode: resolved,
              theme: state.theme,
            },
          ]
        : state.modeRipples;

      return {
        aiMode: resolved,
        aiModeUserChosen: true,
        selectedModel: nextModel || state.selectedModel,
        modeRipples: nextRipples,
        modePulseNonce: prev !== resolved ? state.modePulseNonce + 1 : state.modePulseNonce,
      };
    });
  },

  clearModeRipple: (id) =>
    set((state) => ({
      modeRipples: state.modeRipples.filter((r) => r.id !== id),
    })),

  setCloudCredentials: ({ preset, model, apiKey, verified = true, models }) => {
    const validPreset = CLOUD_PRESETS.some((p) => p.id === preset) ? preset : "groq";
    const presetDefault =
      CLOUD_PRESETS.find((p) => p.id === validPreset)?.defaultModel || "openai/gpt-oss-120b";
    const cleanModel = String(model || presetDefault).trim() || presetDefault;
    const cleanKey = String(apiKey || "").trim();

    writeSession(SESSION_CLOUD_PRESET_KEY, validPreset);
    writeSession(SESSION_CLOUD_MODEL_KEY, cleanModel);
    if (cleanKey) {
      writeSession(SESSION_CLOUD_API_KEY, cleanKey);
      writeSession(SESSION_CLOUD_VERIFIED_KEY, verified ? "true" : "false");
    }

    const nextModels =
      Array.isArray(models)
        ? writeSessionCloudModels(models)
        : validPreset !== get().cloudPreset
        ? writeSessionCloudModels([])
        : get().cloudModels;

    set((state) => ({
      cloudPreset: validPreset,
      cloudModel: cleanModel,
      cloudApiKey: cleanKey || state.cloudApiKey,
      cloudKeyVerified: cleanKey ? Boolean(verified) : state.cloudKeyVerified,
      cloudModels: nextModels,
      selectedModel: cleanModel,
    }));
  },

  setCloudModel: (modelId) => {
    const cleanModel = String(modelId || "").trim();
    if (!cleanModel || cleanModel === "demo-simulator" || cleanModel === "rule-based-fallback") {
      return;
    }
    writeSession(SESSION_CLOUD_MODEL_KEY, cleanModel);
    set((state) => ({
      cloudModel: cleanModel,
      selectedModel: state.aiMode === "cloud" ? cleanModel : state.selectedModel,
    }));
  },

  clearCloudModels: () => {
    writeSessionCloudModels([]);
    set({ cloudModels: [] });
  },

  clearCloudKey: () => {
    writeSession(SESSION_CLOUD_API_KEY, null);
    writeSession(SESSION_CLOUD_VERIFIED_KEY, null);
    writeSessionCloudModels([]);
    set({
      cloudApiKey: "",
      cloudKeyVerified: false,
      cloudModels: [],
    });
  },

  openCloudPopover: () => set({ cloudPopoverOpen: true, localNoticeOpen: false }),
  closeCloudPopover: () => set({ cloudPopoverOpen: false }),
  toggleCloudPopover: () =>
    set((state) => ({ cloudPopoverOpen: !state.cloudPopoverOpen, localNoticeOpen: false })),
  openLocalNotice: () => set({ localNoticeOpen: true, cloudPopoverOpen: false }),
  closeLocalNotice: () => set({ localNoticeOpen: false }),

  // ─── Live System Health & Dual-Mode AI Runtime (Ollama / Cloud / Demo) ───
  systemHealth: {
    status: "loading",
    runtime: {
      mode: "loading",
      providerLabel: "Checking runtime",
      activeModel: "",
      configuredProvider: "auto",
    },
    storage: {
      mode: "mongodb",
      connected: false,
      label: "MongoDB",
      state: "unknown",
      latencyMs: null,
    },
    mongodb: { connected: false, mode: "mongodb", state: "unknown", latencyMs: null },
    ollama: {
      connected: false,
      baseUrl: "http://localhost:11434",
      configuredModel: "qwen2.5-coder:1.5b-instruct-q4_K_M",
      fallbackModel: "llama3.2:1b-instruct-q4_K_M",
      models: [],
      latencyMs: null,
    },
    cloud: {
      configured: false,
      providerLabel: "Groq Cloud",
      baseUrl: "https://api.groq.com/openai/v1",
      model: "openai/gpt-oss-120b",
    },
    lastCheckedAt: null,
    error: null,
  },
  healthLoading: false,
  selectedModel: "",

  setSelectedModel: (modelName) => {
    const cleaned = String(modelName || "").trim();
    const state = get();
    if (state.aiMode === "cloud") {
      if (cleaned && cleaned !== "demo-simulator" && cleaned !== "rule-based-fallback") {
        writeSession(SESSION_CLOUD_MODEL_KEY, cleaned);
        set({ selectedModel: cleaned, cloudModel: cleaned });
      }
      return;
    }
    if (typeof window !== "undefined") {
      try {
        if (cleaned) {
          window.localStorage.setItem(MODEL_STORAGE_KEY, cleaned);
        } else {
          window.localStorage.removeItem(MODEL_STORAGE_KEY);
        }
      } catch {
        // ignore
      }
    }
    set({ selectedModel: cleaned });
  },

  fetchSystemHealth: async () => {
    set({ healthLoading: true });
    try {
      const data = await getSystemHealth();
      const models = Array.isArray(data?.ollama?.models) ? data.ollama.models : [];
      const discoveredNames = models
        .map((m) => (typeof m === "string" ? m : m?.name))
        .filter(Boolean);

      const runtime = data?.runtime || {
        mode: data?.ollama?.connected ? "ollama" : data?.cloud?.configured ? "cloud" : "demo",
        providerLabel: data?.ollama?.connected
          ? "Local Ollama"
          : data?.cloud?.configured
          ? data?.cloud?.providerLabel || "Cloud LLM"
          : "Demo Simulator",
        activeModel:
          discoveredNames[0] ||
          data?.cloud?.model ||
          data?.ollama?.configuredModel ||
          "demo-simulator",
        configuredProvider: "auto",
      };

      const cloud = {
        configured: Boolean(data?.cloud?.configured),
        providerLabel: data?.cloud?.providerLabel || "Groq Cloud",
        baseUrl: data?.cloud?.baseUrl || "https://api.groq.com/openai/v1",
        model: data?.cloud?.model || "openai/gpt-oss-120b",
      };

      const currentSelection = get().selectedModel || readStoredModel();
      const validPool =
        runtime.mode === "cloud"
          ? [cloud.model, runtime.activeModel].filter(Boolean)
          : runtime.mode === "ollama"
          ? [...discoveredNames, data?.ollama?.configuredModel, data?.ollama?.fallbackModel].filter(Boolean)
          : [];

      const resolvedModel =
        currentSelection && (validPool.length === 0 || validPool.includes(currentSelection))
          ? currentSelection
          : runtime.activeModel ||
            discoveredNames[0] ||
            cloud.model ||
            data?.ollama?.configuredModel ||
            "qwen2.5-coder:1.5b-instruct-q4_K_M";

      const stateBefore = get();
      const shouldAutoCloud =
        !stateBefore.aiModeUserChosen &&
        !stateBefore.cloudApiKey &&
        runtime.mode === "cloud";

      if (shouldAutoCloud) {
        applyAiModeToDom("cloud");
      }

      set({
        aiMode: shouldAutoCloud ? "cloud" : stateBefore.aiMode,
        systemHealth: {
          status: data?.status || "degraded",
          desktop: Boolean(data?.desktop),
          runtime,
          storage: data?.storage || {
            mode: data?.mongodb?.mode || "mongodb",
            connected: Boolean(data?.mongodb?.connected),
            label: data?.mongodb?.mode === "local-file" ? "Local Workspace" : "MongoDB",
            state: data?.mongodb?.state || "disconnected",
            latencyMs: data?.mongodb?.latencyMs ?? null,
          },
          mongodb: data?.mongodb || { connected: false, mode: "mongodb", state: "disconnected" },
          ollama: {
            connected: Boolean(data?.ollama?.connected),
            baseUrl: data?.ollama?.baseUrl || "http://localhost:11434",
            configuredModel: data?.ollama?.configuredModel || "qwen2.5-coder:1.5b-instruct-q4_K_M",
            fallbackModel: data?.ollama?.fallbackModel || "llama3.2:1b-instruct-q4_K_M",
            models,
            latencyMs: data?.ollama?.latencyMs ?? null,
            error: data?.ollama?.error || null,
          },
          cloud,
          lastCheckedAt: new Date().toISOString(),
          error: null,
        },
        selectedModel:
          shouldAutoCloud || stateBefore.aiMode === "cloud"
            ? stateBefore.cloudModel ||
              stateBefore.cloudModels[0]?.id ||
              cloud.model ||
              resolvedModel
            : resolvedModel,
        healthLoading: false,
      });
    } catch (err) {
      const currentSelection = get().selectedModel || readStoredModel();
      set((state) => ({
        systemHealth: {
          ...state.systemHealth,
          status: "offline",
          runtime: {
            mode: "demo",
            providerLabel: "Backend Offline",
            activeModel: "demo-simulator",
            configuredProvider: state.systemHealth.runtime?.configuredProvider || "auto",
          },
          storage: {
            ...(state.systemHealth.storage || {}),
            connected: false,
            state: "unreachable",
          },
          mongodb: { ...state.systemHealth.mongodb, connected: false, state: "unreachable" },
          ollama: { ...state.systemHealth.ollama, connected: false },
          lastCheckedAt: new Date().toISOString(),
          error: err?.message || "Backend unreachable",
        },
        selectedModel:
          currentSelection || state.systemHealth.ollama.configuredModel || "openai/gpt-oss-120b",
        healthLoading: false,
      }));
    }
  },

  // ─── Crash Presets & Command Palette Handoff ──────────────────────────────
  presets: [],
  presetsLoaded: false,
  pendingPreset: null,

  fetchPresets: async () => {
    try {
      const data = await getIncidentPresets();
      const list = Array.isArray(data?.data) ? data.data : [];
      set({ presets: list, presetsLoaded: true });
      return list;
    } catch {
      set({ presetsLoaded: true });
      return [];
    }
  },

  setPendingPreset: (preset) => set({ pendingPreset: preset }),
  clearPendingPreset: () => set({ pendingPreset: null }),

  // ─── Command Palette & Active Pipeline Indicator ──────────────────────────
  commandPaletteOpen: false,
  openCommandPalette: () => set({ commandPaletteOpen: true }),
  closeCommandPalette: () => set({ commandPaletteOpen: false }),
  toggleCommandPalette: () =>
    set((state) => ({ commandPaletteOpen: !state.commandPaletteOpen })),

  activePipelineRunning: false,
  setActivePipelineRunning: (running) => set({ activePipelineRunning: Boolean(running) }),

  lastIncident: null,
  setLastIncident: (incident) => set({ lastIncident: incident || null }),

  // ─── Subtle Dual-Theme Toast Notifications ────────────────────────────────
  toasts: [],
  demoNoticeShown: false,
  markDemoNoticeShown: () => set({ demoNoticeShown: true }),

  addToast: ({ title, description = "", variant = "info", durationMs = 3600 }) => {
    if (!title) return null;
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    set((state) => {
      // Avoid stacking duplicate identical active toasts
      const filtered = state.toasts.filter((t) => t.title !== title);
      return {
        toasts: [...filtered.slice(-2), { id, title, description, variant }],
      };
    });

    if (typeof window !== "undefined" && durationMs > 0) {
      window.setTimeout(() => {
        get().dismissToast(id);
      }, durationMs);
    }

    return id;
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),

  // ─── Auth Session (Safely Hydrated) ───────────────────────────────────────
  user: null,
  token: null,
  authHydrated: false,

  hydrateAuth: () => {
    const token = getStoredToken();
    const user = getStoredUser();
    set({
      token: token || null,
      user: token ? user : null,
      authHydrated: true,
    });
  },

  ensureLocalDesktopAuth: async () => {
    if (!isDesktopApp()) return;
    if (getStoredToken()) return;
    if (readSession("resilify_desktop_signed_out", "") === "true") return;
    try {
      const data = await createLocalDesktopSession();
      if (data?.token && data?.user) {
        setStoredAuth(data.token, data.user);
        set({ token: data.token, user: data.user, authHydrated: true });
      }
    } catch {
      // Fall back to normal login flow if unavailable
    }
  },

  setAuth: (token, user) => {
    writeSession("resilify_desktop_signed_out", null);
    setStoredAuth(token, user);
    set({ token, user, authHydrated: true });
  },

  clearAuth: () => {
    if (isDesktopApp()) {
      writeSession("resilify_desktop_signed_out", "true");
    }
    clearStoredAuth();
    set({ token: null, user: null, authHydrated: true });
  },
}));
