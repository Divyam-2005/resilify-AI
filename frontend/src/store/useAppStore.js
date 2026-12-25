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

  // ─── Live System Health & Ollama Models ───────────────────────────────────
  systemHealth: {
    status: "loading",
    mongodb: { connected: false, state: "unknown", latencyMs: null },
    ollama: {
      connected: false,
      baseUrl: "http://localhost:11434",
      configuredModel: "qwen2.5-coder:1.5b-instruct-q4_K_M",
      fallbackModel: "llama3.2:1b-instruct-q4_K_M",
      models: [],
      latencyMs: null,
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
      const currentSelection = get().selectedModel || readStoredModel();
      const discoveredNames = models
        .map((m) => (typeof m === "string" ? m : m?.name))
        .filter(Boolean);

      const defaultModel =
        currentSelection ||
        discoveredNames[0] ||
        data?.ollama?.configuredModel ||
        "qwen2.5-coder:1.5b-instruct-q4_K_M";

      set({
        systemHealth: {
          status: data?.status || "degraded",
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
          lastCheckedAt: new Date().toISOString(),
          error: null,
        },
        selectedModel: defaultModel,
        healthLoading: false,
      });
    } catch (err) {
      const currentSelection = get().selectedModel || readStoredModel();
      set((state) => ({
        systemHealth: {
          ...state.systemHealth,
          status: "offline",
          mongodb: { ...state.systemHealth.mongodb, connected: false, state: "unreachable" },
          ollama: { ...state.systemHealth.ollama, connected: false },
          lastCheckedAt: new Date().toISOString(),
          error: err?.message || "Backend unreachable",
        },
        selectedModel:
          currentSelection || state.systemHealth.ollama.configuredModel || "qwen2.5-coder:1.5b-instruct-q4_K_M",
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
