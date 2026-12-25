/**
 * Resilify AI — Animated Local <-> Cloud AI Mode Switch & Frosted BYOK Popover (AiModeSwitch.jsx)
 *
 * - Smooth spring-thumb pill toggle (`Local` <-> `Cloud`) capturing switch bounding-box
 *   center `(x, y)` to fire the GPU-composited radial ripple + WebGL2 halo color shift.
 * - Frosted glass BYOK popover supporting Groq, OpenAI, OpenRouter, and Gemini presets,
 *   masked key previews (`gsk_••••1234`), `POST /api/system/verify-cloud`, and `Clear Key`.
 * - Non-blocking inline notice when toggling to `Local` while local Ollama is unreachable.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/router";
import {
  Cpu,
  Cloud,
  KeyRound,
  CheckCircle2,
  ShieldCheck,
  X,
  Loader2,
  Trash2,
  Sparkles,
  AlertCircle,
  ChevronDown,
  Search,
  Check,
  PencilLine,
  Download,
} from "lucide-react";
import { CLOUD_PRESETS, maskApiKey, useAppStore } from "../store/useAppStore";
import {
  verifyCloudCredentialsApi,
  isDesktopApp,
  isLocalHostOrigin,
} from "../services/api";

const DESKTOP_RELEASE_URL = "https://github.com/Divyam-2005/resilify-AI/releases/latest";

function formatContextWindow(ctx) {
  if (!ctx || !Number.isFinite(ctx) || ctx <= 0) return "";
  if (ctx >= 1000000) {
    const m = ctx / 1000000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  if (ctx >= 1000) {
    return `${Math.round(ctx / 1000)}k`;
  }
  return String(ctx);
}

function ModelCombobox({
  id,
  value,
  models,
  presetDefault,
  onSelect,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef(null);
  const boxRef = useRef(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      const raf = window.requestAnimationFrame(() => searchRef.current?.focus());
      return () => window.cancelAnimationFrame(raf);
    }
    return undefined;
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onOutside = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onOutside);
    return () => document.removeEventListener("pointerdown", onOutside);
  }, [open]);

  const effectiveOptions = useMemo(() => {
    if (Array.isArray(models) && models.length > 0) return models;
    const fallback = presetDefault || value || "";
    return fallback ? [{ id: fallback, label: fallback, contextWindow: null }] : [];
  }, [models, presetDefault, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return effectiveOptions;
    return effectiveOptions.filter(
      (m) =>
        m.id.toLowerCase().includes(q) ||
        (m.label && m.label.toLowerCase().includes(q))
    );
  }, [effectiveOptions, query]);

  const trimmedQuery = query.trim();
  const hasExactMatch = effectiveOptions.some(
    (m) => m.id.toLowerCase() === trimmedQuery.toLowerCase()
  );

  const choose = (modelId) => {
    const clean = String(modelId || "").trim();
    if (!clean) return;
    onSelect(clean);
    setOpen(false);
    setQuery("");
  };

  const discoveredCount = Array.isArray(models) ? models.length : 0;

  return (
    <div ref={boxRef} className="relative">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label
          htmlFor={id}
          className="block font-mono text-[10px] uppercase tracking-wider text-ink-secondary"
        >
          Model
        </label>
        {discoveredCount > 0 ? (
          <span
            style={{
              backgroundColor: "var(--ai-accent-soft)",
              borderColor: "var(--ai-border-tint)",
              color: "var(--ai-accent)",
            }}
            className="font-mono text-[10px] px-1.5 py-0.5 rounded-full border leading-none"
          >
            {discoveredCount} {discoveredCount === 1 ? "model" : "models"}
          </span>
        ) : (
          <span className="font-mono text-[10px] text-ink-secondary/75">
            Verify key to discover
          </span>
        )}
      </div>

      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="input-field w-full flex items-center justify-between gap-2 py-1.5 text-left font-mono text-xs"
      >
        <span className="truncate text-ink-primary">
          {value || presetDefault || "Select model…"}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-ink-secondary flex-shrink-0 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Available cloud models"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setOpen(false);
            }
          }}
          className="mt-1.5 rounded-xl border border-subtle bg-elevated/95 backdrop-blur-xl shadow-glass overflow-hidden animate-fade-in"
        >
          {/* Search / Custom ID input */}
          <div className="flex items-center gap-2 px-2.5 h-9 border-b border-subtle bg-surface/60">
            <Search className="w-3.5 h-3.5 text-ink-secondary flex-shrink-0" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  if (filtered.length > 0 && !trimmedQuery) {
                    choose(filtered[0].id);
                  } else if (trimmedQuery) {
                    const exact = filtered.find(
                      (m) => m.id.toLowerCase() === trimmedQuery.toLowerCase()
                    );
                    choose(exact ? exact.id : filtered[0]?.id || trimmedQuery);
                  }
                }
              }}
              spellCheck={false}
              autoComplete="off"
              placeholder="Filter models or type custom ID…"
              className="w-full bg-transparent text-[11px] font-mono text-ink-primary placeholder:text-ink-secondary/75 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear model filter"
                className="text-ink-secondary hover:text-ink-primary"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Filtered Model List */}
          <div className="max-h-44 overflow-y-auto p-1 space-y-0.5">
            {filtered.map((m) => {
              const selected =
                value && m.id.toLowerCase() === String(value).toLowerCase();
              const ctxText = formatContextWindow(m.contextWindow);
              const showSubLabel =
                m.label && m.label.toLowerCase() !== m.id.toLowerCase();
              return (
                <button
                  key={m.id}
                  type="button"
                  role="option"
                  aria-selected={Boolean(selected)}
                  onClick={() => choose(m.id)}
                  style={
                    selected
                      ? { backgroundColor: "var(--ai-accent-soft)" }
                      : undefined
                  }
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left transition-colors ${
                    selected
                      ? "text-ink-primary"
                      : "text-ink-secondary hover:bg-surface/70 hover:text-ink-primary"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] text-ink-primary truncate">
                      {m.id}
                    </p>
                    {showSubLabel && (
                      <p className="text-[10px] text-ink-secondary truncate">
                        {m.label}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {ctxText && (
                      <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-surface border border-subtle text-ink-secondary">
                        {ctxText}
                      </span>
                    )}
                    {selected && (
                      <Check
                        className="w-3 h-3"
                        style={{ color: "var(--ai-accent)" }}
                      />
                    )}
                  </div>
                </button>
              );
            })}

            {filtered.length === 0 && !trimmedQuery && (
              <p className="px-2 py-3 text-[11px] text-ink-secondary text-center">
                No models listed yet.
              </p>
            )}

            {/* Manual Custom Model ID option */}
            {trimmedQuery && !hasExactMatch && (
              <button
                type="button"
                onClick={() => choose(trimmedQuery)}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-[11px] text-ink-primary hover:bg-surface/80 border-t border-subtle mt-1 pt-2"
              >
                <PencilLine
                  className="w-3.5 h-3.5 flex-shrink-0"
                  style={{ color: "var(--ai-accent)" }}
                />
                <span className="truncate">
                  Use custom ID:{" "}
                  <span className="font-mono font-medium">{trimmedQuery}</span>
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AiModeSwitch({ inline = false, onActionDone }) {
  const router = useRouter();
  const containerRef = useRef(null);
  const toggleRef = useRef(null);

  const aiMode = useAppStore((s) => s.aiMode);
  const setAiMode = useAppStore((s) => s.setAiMode);
  const cloudPreset = useAppStore((s) => s.cloudPreset);
  const cloudModel = useAppStore((s) => s.cloudModel);
  const cloudApiKey = useAppStore((s) => s.cloudApiKey);
  const cloudKeyVerified = useAppStore((s) => s.cloudKeyVerified);
  const cloudModels = useAppStore((s) => s.cloudModels);
  const setCloudCredentials = useAppStore((s) => s.setCloudCredentials);
  const setCloudModel = useAppStore((s) => s.setCloudModel);
  const clearCloudModels = useAppStore((s) => s.clearCloudModels);
  const clearCloudKey = useAppStore((s) => s.clearCloudKey);
  const cloudPopoverOpen = useAppStore((s) => s.cloudPopoverOpen);
  const openCloudPopover = useAppStore((s) => s.openCloudPopover);
  const closeCloudPopover = useAppStore((s) => s.closeCloudPopover);
  const toggleCloudPopover = useAppStore((s) => s.toggleCloudPopover);
  const localNoticeOpen = useAppStore((s) => s.localNoticeOpen);
  const openLocalNotice = useAppStore((s) => s.openLocalNotice);
  const closeLocalNotice = useAppStore((s) => s.closeLocalNotice);
  const systemHealth = useAppStore((s) => s.systemHealth);
  const addToast = useAppStore((s) => s.addToast);

  // Local form state for BYOK popover (never pre-populated with raw saved key)
  const [draftPreset, setDraftPreset] = useState(cloudPreset || "groq");
  const [draftModel, setDraftModel] = useState(cloudModel || "openai/gpt-oss-120b");
  const [draftKey, setDraftKey] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [formError, setFormError] = useState("");
  const [showDesktopDownload, setShowDesktopDownload] = useState(false);

  useEffect(() => {
    setShowDesktopDownload(!isDesktopApp() && !isLocalHostOrigin());
  }, []);

  // Sync draft preset/model when popover opens
  useEffect(() => {
    if (cloudPopoverOpen) {
      setDraftPreset(cloudPreset || "groq");
      setDraftModel(cloudModel || "openai/gpt-oss-120b");
      setDraftKey("");
      setFormError("");
    }
  }, [cloudPopoverOpen, cloudPreset, cloudModel]);

  // Close anchored desktop popover on Escape or outside click
  useEffect(() => {
    if (inline || (!cloudPopoverOpen && !localNoticeOpen)) return undefined;

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        closeCloudPopover();
        closeLocalNotice();
      }
    };
    const onPointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        closeCloudPopover();
        closeLocalNotice();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [inline, cloudPopoverOpen, localNoticeOpen, closeCloudPopover, closeLocalNotice]);

  const ollamaConnected = Boolean(systemHealth?.ollama?.connected);
  const serverCloudConfigured = Boolean(systemHealth?.cloud?.configured);
  const maskedKey = maskApiKey(cloudApiKey);

  const captureSwitchOrigin = () => {
    const el = toggleRef.current;
    if (!el) return { x: window.innerWidth * 0.65, y: 32 };
    const rect = el.getBoundingClientRect();
    return {
      x: Math.round(rect.left + rect.width / 2),
      y: Math.round(rect.top + rect.height / 2),
    };
  };

  const handleSelectMode = (target) => {
    const origin = captureSwitchOrigin();
    setAiMode(target, origin);

    if (target === "cloud") {
      closeLocalNotice();
      if (!cloudApiKey && !serverCloudConfigured) {
        openCloudPopover();
      }
    } else {
      closeCloudPopover();
      if (systemHealth?.status !== "loading" && !ollamaConnected) {
        openLocalNotice();
      }
    }
  };

  const handlePresetClick = (preset) => {
    if (preset.id !== draftPreset) {
      clearCloudModels();
    }
    setDraftPreset(preset.id);
    setDraftModel(preset.defaultModel);
    setFormError("");
  };

  const handleSelectModel = (modelId) => {
    setDraftModel(modelId);
    setFormError("");
    // Instant sync with Console bar when selecting a model on the active verified preset
    if (cloudKeyVerified && draftPreset === cloudPreset) {
      setCloudModel(modelId);
    }
  };

  const handleVerifyAndActivate = async (e) => {
    e.preventDefault();
    const keyToVerify = draftKey.trim() || cloudApiKey;
    if (!keyToVerify) {
      setFormError("Enter an API key to verify and activate Cloud mode.");
      return;
    }

    setVerifying(true);
    setFormError("");
    try {
      const res = await verifyCloudCredentialsApi({
        preset: draftPreset,
        model: draftModel.trim(),
        apiKey: keyToVerify,
      });

      if (res?.ok) {
        const discoveredModels = Array.isArray(res.models) ? res.models : [];
        const resolvedModel = res.model || draftModel.trim();
        setCloudCredentials({
          preset: draftPreset,
          model: resolvedModel,
          apiKey: keyToVerify,
          verified: true,
          models: discoveredModels,
        });
        setAiMode("cloud", captureSwitchOrigin());
        setDraftModel(resolvedModel);
        setDraftKey("");
        closeCloudPopover();
        addToast({
          title: `${res.providerLabel || "Cloud LLM"} verified`,
          description:
            discoveredModels.length > 0
              ? `${maskApiKey(keyToVerify)} · ${resolvedModel} (${discoveredModels.length} models discovered)`
              : `Session key active (${maskApiKey(keyToVerify)}) · ${resolvedModel}`,
          variant: "success",
        });
        onActionDone?.();
      }
    } catch (err) {
      setFormError(err?.message || "Verification failed. Check your API key and provider preset.");
    } finally {
      setVerifying(false);
    }
  };

  const handleClearKey = () => {
    clearCloudKey();
    setDraftKey("");
    setFormError("");
    addToast({
      title: "Session Cloud key cleared",
      description: "Removed from browser sessionStorage.",
      variant: "info",
    });
  };

  const isCloud = aiMode === "cloud";

  const cloudFormContent = (
    <form onSubmit={handleVerifyAndActivate} className="space-y-3.5">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-subtle">
        <div className="flex items-center gap-2 min-w-0">
          <KeyRound className="w-3.5 h-3.5 flex-shrink-0" style={{ color: "var(--ai-accent)" }} />
          <span className="text-xs font-medium text-ink-primary truncate">
            Cloud LLM · BYOK
          </span>
        </div>
        {!inline && (
          <button
            type="button"
            onClick={closeCloudPopover}
            aria-label="Close Cloud API settings"
            className="p-1 rounded-md text-ink-secondary hover:text-ink-primary transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Active Masked Key or Server-Side Cloud Status */}
      {maskedKey ? (
        <div
          className="rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[11px] border"
          style={{
            backgroundColor: "var(--ai-accent-soft)",
            borderColor: "var(--ai-border-tint)",
          }}
        >
          <span className="inline-flex items-center gap-1.5 font-mono text-ink-primary truncate">
            <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" style={{ color: "var(--ai-accent)" }} />
            {maskedKey}
          </span>
          <span className="text-[10px] font-medium text-ink-secondary flex-shrink-0">
            {cloudKeyVerified ? "Verified" : "Session"}
          </span>
        </div>
      ) : serverCloudConfigured ? (
        <div className="rounded-xl px-3 py-2 border border-subtle bg-elevated/55 text-[11px] text-ink-secondary">
          Server Cloud key active ({systemHealth?.cloud?.providerLabel}). Add your own key below to override for this session.
        </div>
      ) : null}

      {/* Provider Preset Selector */}
      <div>
        <span className="block font-mono text-[10px] uppercase tracking-wider text-ink-secondary mb-1.5">
          Provider Preset
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {CLOUD_PRESETS.map((preset) => {
            const active = draftPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handlePresetClick(preset)}
                style={
                  active
                    ? {
                        borderColor: "var(--ai-border-tint)",
                        backgroundColor: "var(--ai-accent-soft)",
                      }
                    : undefined
                }
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium text-left transition-colors ${
                  active
                    ? "text-ink-primary"
                    : "border-subtle bg-elevated/45 text-ink-secondary hover:text-ink-primary hover:border-subtle-hover"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Searchable Model Combobox (populated dynamically from verify-cloud) */}
      <ModelCombobox
        id={inline ? "mobile-byok-model" : "byok-model"}
        value={draftModel}
        models={draftPreset === cloudPreset ? cloudModels : []}
        presetDefault={
          CLOUD_PRESETS.find((p) => p.id === draftPreset)?.defaultModel ||
          "openai/gpt-oss-120b"
        }
        onSelect={handleSelectModel}
      />

      {/* Password API Key Input (never echoed in plain text once saved) */}
      <div>
        <label
          htmlFor={inline ? "mobile-byok-key" : "byok-key"}
          className="block font-mono text-[10px] uppercase tracking-wider text-ink-secondary mb-1"
        >
          API Key
        </label>
        <input
          id={inline ? "mobile-byok-key" : "byok-key"}
          type="password"
          value={draftKey}
          onChange={(e) => setDraftKey(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          className="input-field font-mono text-xs py-1.5"
          placeholder={maskedKey ? "Enter new key to replace…" : "Paste provider API key…"}
        />
        <p className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-ink-secondary">
          <ShieldCheck className="w-3 h-3 text-accent-primary flex-shrink-0" />
          Session-only · Never stored on server or database
        </p>
      </div>

      {formError && (
        <div
          role="alert"
          className="rounded-lg bg-status-error/12 border border-status-error/30 px-2.5 py-2 text-[11px] text-status-error leading-snug"
        >
          {formError}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-2 pt-0.5">
        <button
          type="submit"
          disabled={verifying}
          className="btn-contrast flex-1 h-8 px-3 text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
        >
          {verifying ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Verifying…
            </>
          ) : (
            "Verify & Activate"
          )}
        </button>

        {maskedKey && (
          <button
            type="button"
            onClick={handleClearKey}
            disabled={verifying}
            className="h-8 px-2.5 rounded-full border border-subtle bg-elevated/55 hover:border-status-error/40 text-[11px] text-ink-secondary hover:text-status-error inline-flex items-center gap-1 transition-colors"
            title="Clear session key"
          >
            <Trash2 className="w-3 h-3" />
            Clear Key
          </button>
        )}
      </div>
    </form>
  );

  const localNoticeContent = (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-status-warn flex-shrink-0" />
          <span className="text-xs font-medium text-ink-primary">Local Ollama Unreachable</span>
        </div>
        {!inline && (
          <button
            type="button"
            onClick={closeLocalNotice}
            aria-label="Dismiss local Ollama notice"
            className="p-0.5 rounded text-ink-secondary hover:text-ink-primary"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <p className="text-[11px] text-ink-secondary leading-relaxed">
        {showDesktopDownload ? (
          <>
            Local Ollama runs on <span className="font-mono text-ink-primary">localhost:11434</span>{" "}
            on your machine and isn&apos;t reachable from a remote cloud deployment.
          </>
        ) : (
          <>
            Local Ollama wasn&apos;t detected on{" "}
            <span className="font-mono text-ink-primary">localhost:11434</span>. Start Ollama locally,
            switch to Cloud BYOK, or try Demo Mode.
          </>
        )}
      </p>

      {showDesktopDownload && (
        <div className="space-y-1.5">
          <a
            href={DESKTOP_RELEASE_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              closeLocalNotice();
              onActionDone?.();
            }}
            style={{
              borderColor: "var(--ai-border-tint)",
              backgroundColor: "var(--ai-accent-soft)",
            }}
            className="w-full h-8 px-3 rounded-full border text-[11px] font-medium text-ink-primary inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
          >
            <Download className="w-3.5 h-3.5 flex-shrink-0" style={{ color: "var(--ai-accent)" }} />
            Download Desktop App (.exe)
          </a>
          <p className="text-[10px] text-ink-secondary/90 leading-snug">
            Windows SmartScreen may prompt — choose{" "}
            <span className="text-ink-primary font-medium">More info → Run anyway</span>, or run
            from source on GitHub.
          </p>
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => handleSelectMode("cloud")}
          className="btn-contrast flex-1 h-8 text-[11px] inline-flex items-center justify-center gap-1.5"
        >
          <Cloud className="w-3 h-3" />
          Switch to Cloud
        </button>
        <button
          type="button"
          onClick={() => {
            closeLocalNotice();
            onActionDone?.();
            router.push("/console");
          }}
          className="btn-glass flex-1 h-8 text-[11px] inline-flex items-center justify-center gap-1.5"
        >
          <Sparkles className="w-3 h-3 text-accent-primary" />
          Demo Mode
        </button>
      </div>
    </div>
  );

  return (
    <div
      ref={containerRef}
      className={`relative shrink-0 ${inline ? "w-full space-y-3" : "inline-flex items-center gap-1"}`}
    >
      <div className={`flex items-center gap-1 shrink-0 ${inline ? "justify-between" : ""}`}>
        {/* Animated Pill Toggle (Local <-> Cloud) */}
        <div
          ref={toggleRef}
          role="group"
          aria-label="AI runtime mode"
          style={{ borderColor: "var(--ai-border-tint)" }}
          className="relative grid grid-cols-2 items-center p-0.5 rounded-full border bg-surface/80 backdrop-blur-md select-none shrink-0"
        >
          {/* Sliding Spring Thumb */}
          <span
            aria-hidden="true"
            style={{
              backgroundColor: "var(--ai-accent-soft)",
              boxShadow: "0 0 14px -4px var(--ai-glow)",
              transform: isCloud ? "translateX(100%)" : "translateX(0%)",
              transition: "transform 340ms cubic-bezier(0.34, 1.56, 0.64, 1), background-color 260ms ease",
            }}
            className="absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-full pointer-events-none"
          />

          <button
            type="button"
            aria-pressed={!isCloud}
            onClick={() => handleSelectMode("local")}
            className={`relative z-10 inline-flex items-center justify-center gap-1 h-7 px-2 xl:px-2.5 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors ${
              !isCloud ? "text-ink-primary" : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            <Cpu
              className="w-3 h-3 shrink-0"
              style={!isCloud ? { color: "var(--ai-accent)" } : undefined}
            />
            <span>Local</span>
          </button>

          <button
            type="button"
            aria-pressed={isCloud}
            onClick={() => handleSelectMode("cloud")}
            className={`relative z-10 inline-flex items-center justify-center gap-1 h-7 px-2 xl:px-2.5 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors ${
              isCloud ? "text-ink-primary" : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            <Cloud
              className="w-3 h-3 shrink-0"
              style={isCloud ? { color: "var(--ai-accent)" } : undefined}
            />
            <span>Cloud</span>
          </button>
        </div>

        {/* Compact Key / BYOK Popover Trigger */}
        <button
          type="button"
          onClick={toggleCloudPopover}
          aria-label="Configure Cloud API key"
          aria-expanded={cloudPopoverOpen}
          title={maskedKey ? `Cloud BYOK active (${maskedKey})` : "Configure session Cloud API key"}
          className="relative inline-flex items-center justify-center w-7 h-7 xl:w-8 xl:h-8 rounded-full shrink-0 text-ink-primary/70 hover:text-ink-primary hover:bg-ink-primary/[0.06] transition-colors"
        >
          <KeyRound className="w-[15px] h-[15px]" strokeWidth={1.75} />
          {maskedKey && (
            <span
              aria-hidden="true"
              style={{ backgroundColor: "var(--ai-accent)" }}
              className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
            />
          )}
        </button>
      </div>

      {/* Anchored Frosted Glass Cloud API Key Popover */}
      {cloudPopoverOpen && (
        <div
          role="dialog"
          aria-label="Cloud API key configuration"
          className={
            inline
              ? "rounded-xl border border-subtle bg-elevated/60 p-3.5 animate-fade-in"
              : "absolute right-0 top-full mt-2.5 w-80 rounded-2xl border border-subtle bg-surface/95 backdrop-blur-xl p-4 shadow-glass z-50 animate-slide-up"
          }
        >
          {cloudFormContent}
        </div>
      )}

      {/* Non-Blocking Local Ollama Unavailable Notice */}
      {localNoticeOpen && !cloudPopoverOpen && (
        <div
          role="status"
          className={
            inline
              ? "rounded-xl border border-subtle bg-elevated/60 p-3.5 animate-fade-in"
              : "absolute right-0 top-full mt-2.5 w-72 rounded-2xl border border-subtle bg-surface/95 backdrop-blur-xl p-4 shadow-glass z-50 animate-slide-up"
          }
        >
          {localNoticeContent}
        </div>
      )}
    </div>
  );
}
