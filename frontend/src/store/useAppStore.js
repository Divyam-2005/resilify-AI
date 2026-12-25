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
} from "../services/api";

const THEME_STORAGE_KEY = "resilify_theme";
const MODEL_STORAGE_KEY = "resilify_selected_model";
const SESSION_AI_MODE_KEY = "resilify_ai_mode";
const SESSION_CLOUD_PRESET_KEY = "resilify_cloud_preset";
const SESSION_CLOUD_MODEL_KEY = "resilify_cloud_model";
const SESSION_CLOUD_API_KEY = "resilify_session_cloud_key";
const SESSION_CLOUD_VERIFIED_KEY = "resilify_cloud_verified";

export const CLOUD_PRESETS = [
  { id: "groq", label: "Groq", defaultModel: "llama-3.3-70b-versatile" },
  { id: "openai", label: "OpenAI", defaultModel: "gpt-4o-mini" },
  { id: "openrouter", label: "OpenRouter", defaultModel: "meta-llama/llama-3.3-70b-instruct" },
  { id: "gemini", label: "Gemini", defaultModel: "gemini-2.5-flash" },
];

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
  cloudModel: "llama-3.3-70b-versatile",
  cloudApiKey: "",
  cloudKeyVerified: false,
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
      CLOUD_PRESETS.find((p) => p.id === validPreset)?.defaultModel || "llama-3.3-70b-versatile";
    const storedCloudModel = readSession(SESSION_CLOUD_MODEL_KEY, presetDefault) || presetDefault;
    const storedKey = readSession(SESSION_CLOUD_API_KEY, "");
    const storedVerified = readSession(SESSION_CLOUD_VERIFIED_KEY, "") === "true" && Boolean(storedKey);

    applyAiModeToDom(resolvedMode);
    set({
      aiMode: resolvedMode,
      aiModeUserChosen: storedMode === "cloud" || storedMode === "local",
      cloudPreset: validPreset,
      cloudModel: storedCloudModel,
      cloudApiKey: storedKey,
      cloudKeyVerified: storedVerified,
    });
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
      const nextModel =
        resolved === "cloud"
          ? state.cloudModel || state.systemHealth?.cloud?.model || "llama-3.3-70b-versatile"
          : state.systemHealth?.ollama?.models?.[0]?.name ||
            state.systemHealth?.ollama?.configuredModel ||
            state.selectedModel;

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

  setCloudCredentials: ({ preset, model, apiKey, verified = true }) => {
    const validPreset = CLOUD_PRESETS.some((p) => p.id === preset) ? preset : "groq";
    const presetDefault =
      CLOUD_PRESETS.find((p) => p.id === validPreset)?.defaultModel || "llama-3.3-70b-versatile";
    const cleanModel = String(model || presetDefault).trim() || presetDefault;
    const cleanKey = String(apiKey || "").trim();

    writeSession(SESSION_CLOUD_PRESET_KEY, validPreset);
    writeSession(SESSION_CLOUD_MODEL_KEY, cleanModel);
    if (cleanKey) {
      writeSession(SESSION_CLOUD_API_KEY, cleanKey);
      writeSession(SESSION_CLOUD_VERIFIED_KEY, verified ? "true" : "false");
    }

    set((state) => ({
      cloudPreset: validPreset,
      cloudModel: cleanModel,
      cloudApiKey: cleanKey || state.cloudApiKey,
      cloudKeyVerified: cleanKey ? Boolean(verified) : state.cloudKeyVerified,
      selectedModel: state.aiMode === "cloud" ? cleanModel : state.selectedModel,
    }));
  },

  clearCloudKey: () => {
    writeSession(SESSION_CLOUD_API_KEY, null);
    writeSession(SESSION_CLOUD_VERIFIED_KEY, null);
    set({
      cloudApiKey: "",
      cloudKeyVerified: false,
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
    mongodb: { connected: false, state: "unknown", latencyMs: null },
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
      model: "llama-3.3-70b-versatile",
    },
    lastCheckedAt: null,
    error: null,
  },
  healthLoading: false,
  selectedModel: "",

  setSelectedModel: (modelName) => {
    const cleaned = String(modelName || "").trim();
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
        model: data?.cloud?.model || "llama-3.3-70b-versatile",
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
          runtime,
          mongodb: data?.mongodb || { connected: false, state: "disconnected" },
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
          (shouldAutoCloud || stateBefore.aiMode === "cloud") && stateBefore.cloudApiKey
            ? stateBefore.cloudModel || resolvedModel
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
          mongodb: { ...state.systemHealth.mongodb, connected: false, state: "unreachable" },
          ollama: { ...state.systemHealth.ollama, connected: false },
          lastCheckedAt: new Date().toISOString(),
          error: err?.message || "Backend unreachable",
        },
        selectedModel:
          currentSelection || state.systemHealth.ollama.configuredModel || "llama-3.3-70b-versatile",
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

  setAuth: (token, user) => {
    setStoredAuth(token, user);
    set({ token, user, authHydrated: true });
  },

  clearAuth: () => {
    clearStoredAuth();
    set({ token: null, user: null, authHydrated: true });
  },
}));
