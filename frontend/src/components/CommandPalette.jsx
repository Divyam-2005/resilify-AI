/**
 * Resilify AI — Global Command Palette (Ctrl/Cmd + K)
 *
 * Full keyboard arrow navigation (ArrowUp/ArrowDown/Enter/Escape):
 * - Jump to any route (Overview, Console, Incidents, Sandbox, Telemetry, Auth)
 * - Load sample crash presets fetched from GET /api/incidents/presets
 * - Switch active Ollama model discovered via GET /api/system/health
 * - Toggle Dark / Light theme & refresh system health
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/router";
import {
  Search,
  Compass,
  Terminal,
  AlertTriangle,
  FlaskConical,
  Activity,
  Cpu,
  Sun,
  Moon,
  Flame,
  Check,
  RefreshCw,
  LogIn,
  CornerDownLeft,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";

export default function CommandPalette() {
  const router = useRouter();
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const open = useAppStore((s) => s.commandPaletteOpen);
  const closePalette = useAppStore((s) => s.closeCommandPalette);
  const togglePalette = useAppStore((s) => s.toggleCommandPalette);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const presets = useAppStore((s) => s.presets);
  const presetsLoaded = useAppStore((s) => s.presetsLoaded);
  const fetchPresets = useAppStore((s) => s.fetchPresets);
  const setPendingPreset = useAppStore((s) => s.setPendingPreset);
  const systemHealth = useAppStore((s) => s.systemHealth);
  const fetchSystemHealth = useAppStore((s) => s.fetchSystemHealth);
  const aiMode = useAppStore((s) => s.aiMode);
  const cloudModels = useAppStore((s) => s.cloudModels);
  const cloudModel = useAppStore((s) => s.cloudModel);
  const selectedModel = useAppStore((s) => s.selectedModel);
  const setSelectedModel = useAppStore((s) => s.setSelectedModel);

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  // Global Ctrl/Cmd + K shortcut
  useEffect(() => {
    const onGlobalKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        togglePalette();
      }
    };
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => window.removeEventListener("keydown", onGlobalKeyDown);
  }, [togglePalette]);

  // Focus input & lazily fetch presets when opened
  useEffect(() => {
    if (!open) return undefined;
    setQuery("");
    setActiveIndex(0);
    if (!presetsLoaded) {
      fetchPresets();
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const raf = window.requestAnimationFrame(() => inputRef.current?.focus());

    return () => {
      window.cancelAnimationFrame(raf);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, presetsLoaded, fetchPresets]);

  // Deduplicated available models list scoped to active Local/Cloud AI mode
  const modelOptions = useMemo(() => {
    const names = new Set();
    if (aiMode === "cloud") {
      if (Array.isArray(cloudModels) && cloudModels.length > 0) {
        cloudModels.slice(0, 40).forEach((m) => {
          if (m?.id) names.add(m.id);
        });
      }
      if (cloudModel) names.add(cloudModel);
      if (systemHealth?.cloud?.model) names.add(systemHealth.cloud.model);
    } else {
      const ollama = systemHealth?.ollama || {};
      if (Array.isArray(ollama.models)) {
        ollama.models.forEach((m) => {
          const name = typeof m === "string" ? m : m?.name;
          if (name) names.add(name);
        });
      }
      if (ollama.configuredModel) names.add(ollama.configuredModel);
      if (ollama.fallbackModel) names.add(ollama.fallbackModel);
    }
    if (selectedModel && selectedModel !== "demo-simulator") names.add(selectedModel);
    return Array.from(names);
  }, [systemHealth, aiMode, cloudModels, cloudModel, selectedModel]);

  const allCommands = useMemo(() => {
    const routes = [
      {
        id: "nav-overview",
        group: "Navigation",
        label: "Overview",
        subtitle: "Landing & architecture overview",
        icon: Compass,
        keywords: "home landing overview hero",
        action: () => router.push("/"),
      },
      {
        id: "nav-console",
        group: "Navigation",
        label: "AI Diagnostic Console",
        subtitle: "Stream 4-stage SRE pipeline & patches",
        icon: Terminal,
        keywords: "console log analyze sse stream",
        action: () => router.push("/console"),
      },
      {
        id: "nav-incidents",
        group: "Navigation",
        label: "Incidents History",
        subtitle: "Browse, filter, and audit persisted reports",
        icon: AlertTriangle,
        keywords: "incidents history table search",
        action: () => router.push("/incidents"),
      },
      {
        id: "nav-sandbox",
        group: "Navigation",
        label: "Sandbox Studio",
        subtitle: "Open isolated allowlisted patch verifier",
        icon: FlaskConical,
        keywords: "sandbox verify test patch check studio",
        action: () => router.push("/sandbox"),
      },
      {
        id: "nav-telemetry",
        group: "Navigation",
        label: "Telemetry Dashboard",
        subtitle: "MTTD, sandbox pass rates, severity & stage latencies",
        icon: Activity,
        keywords: "telemetry metrics dashboard stats observability",
        action: () => router.push("/telemetry"),
      },
      {
        id: "nav-login",
        group: "Navigation",
        label: "Sign In",
        subtitle: "Authenticate operator session",
        icon: LogIn,
        keywords: "login auth sign in account",
        action: () => router.push("/login"),
      },
    ];

    const presetCommands = (presets || []).map((preset) => ({
      id: `preset-${preset.id}`,
      group: "Crash Presets",
      label: preset.label,
      subtitle: `${preset.serviceName} · ${preset.category || preset.severity || "Preset"}`,
      icon: Flame,
      badge: preset.severity,
      keywords: `preset demo crash ${preset.id} ${preset.serviceName} ${preset.category || ""}`,
      action: () => {
        setPendingPreset(preset);
        router.push("/console");
      },
    }));

    const modelCommands = modelOptions.map((modelName) => ({
      id: `model-${modelName}`,
      group: aiMode === "cloud" ? "Cloud Models" : "Ollama Models",
      label: modelName,
      subtitle:
        selectedModel === modelName ? "Currently active model" : "Switch active inference model",
      icon: Cpu,
      isSelected: selectedModel === modelName,
      keywords: `ollama cloud model llm switch ${modelName}`,
      action: () => {
        setSelectedModel(modelName);
      },
    }));

    const systemCommands = [
      {
        id: "sys-theme",
        group: "Preferences & System",
        label:
          theme === "dark"
            ? "Switch to Morning Mist (Light Theme)"
            : "Switch to Midnight Slate (Dark Theme)",
        subtitle: "Toggle eye-relaxing theme immediately",
        icon: theme === "dark" ? Sun : Moon,
        keywords: "theme dark light appearance mode toggle",
        action: () => toggleTheme(),
      },
      {
        id: "sys-refresh-health",
        group: "Preferences & System",
        label: "Refresh Ollama & MongoDB Health",
        subtitle: "Re-probe GET /api/system/health",
        icon: RefreshCw,
        keywords: "health ping refresh ollama mongodb status",
        action: () => fetchSystemHealth(),
      },
    ];

    return [...routes, ...presetCommands, ...modelCommands, ...systemCommands];
  }, [
    router,
    presets,
    modelOptions,
    aiMode,
    selectedModel,
    theme,
    setPendingPreset,
    setSelectedModel,
    toggleTheme,
    fetchSystemHealth,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allCommands;
    return allCommands.filter((cmd) => {
      const hay = `${cmd.label} ${cmd.subtitle || ""} ${cmd.group} ${cmd.keywords || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [allCommands, query]);

  // Clamp active index on filter changes
  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  // Keep active row scrolled into view
  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector(`[data-cmd-index="${activeIndex}"]`);
    if (activeEl && typeof activeEl.scrollIntoView === "function") {
      activeEl.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, open]);

  if (!open) return null;

  const executeItem = (item) => {
    if (!item) return;
    closePalette();
    item.action();
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closePalette();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      executeItem(filtered[activeIndex]);
    }
  };

  // Group filtered items preserving global flat index for keyboard selection
  const grouped = [];
  let runningIdx = 0;
  const groupMap = new Map();
  filtered.forEach((item) => {
    if (!groupMap.has(item.group)) {
      const entry = { name: item.group, items: [] };
      groupMap.set(item.group, entry);
      grouped.push(entry);
    }
    groupMap.get(item.group).items.push({ ...item, flatIndex: runningIdx });
    runningIdx += 1;
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Global command palette"
      className="fixed inset-0 z-[60] flex items-start justify-center pt-[12vh] px-4"
      onKeyDown={handleKeyDown}
    >
      {/* Backdrop */}
      <div
        onClick={closePalette}
        aria-hidden="true"
        className="fixed inset-0 bg-canvas/70 backdrop-blur-sm animate-fade-in"
      />

      {/* Modal Container */}
      <div className="relative z-10 w-full max-w-xl rounded-2xl border border-subtle bg-surface shadow-glass overflow-hidden animate-slide-up">
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 h-14 border-b border-subtle">
          <Search className="w-4 h-4 text-ink-secondary flex-shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page, load crash preset, switch Ollama model, or toggle theme…"
            aria-label="Command search"
            className="w-full bg-transparent text-sm text-ink-primary placeholder:text-ink-secondary/75 focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 rounded bg-elevated border border-subtle font-mono text-[10px] text-ink-secondary flex-shrink-0">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div ref={listRef} className="max-h-[58vh] overflow-y-auto p-2 space-y-3">
          {grouped.length === 0 ? (
            <div className="py-10 text-center text-sm text-ink-secondary">
              No matching commands for <span className="text-ink-primary font-medium">&ldquo;{query}&rdquo;</span>.
            </div>
          ) : (
            grouped.map((section) => (
              <div key={section.name}>
                <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-secondary">
                  {section.name}
                </div>
                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = item.flatIndex === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-cmd-index={item.flatIndex}
                        onMouseEnter={() => setActiveIndex(item.flatIndex)}
                        onClick={() => executeItem(item)}
                        className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                          isActive
                            ? "bg-elevated text-ink-primary"
                            : "text-ink-secondary hover:bg-elevated/60 hover:text-ink-primary"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 border ${
                              isActive
                                ? "bg-surface border-subtle-hover text-accent-primary"
                                : "bg-surface/60 border-subtle text-ink-secondary"
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-ink-primary truncate">
                              {item.label}
                            </p>
                            {item.subtitle && (
                              <p className="text-xs text-ink-secondary truncate">
                                {item.subtitle}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                          {item.badge && (
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                item.badge === "CRITICAL"
                                  ? "badge-critical"
                                  : item.badge === "HIGH"
                                  ? "badge-high"
                                  : "badge-medium"
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                          {item.isSelected && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-primary">
                              <Check className="w-3.5 h-3.5" />
                              Active
                            </span>
                          )}
                          {isActive && !item.isSelected && (
                            <CornerDownLeft className="w-3.5 h-3.5 text-ink-secondary" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-4 py-2.5 border-t border-subtle bg-elevated/40 flex items-center justify-between text-[11px] text-ink-secondary">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded bg-surface border border-subtle font-mono text-[10px]">↑↓</kbd>
              Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded bg-surface border border-subtle font-mono text-[10px]">↵</kbd>
              Select
            </span>
          </div>
          <span className="font-mono text-[10px]">Resilify Command</span>
        </div>
      </div>
    </div>
  );
}
