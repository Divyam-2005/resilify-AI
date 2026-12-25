/**
 * Resilify AI — Animated Local <-> Cloud AI Mode Switch & Frosted BYOK Popover (AiModeSwitch.jsx)
 *
 * - Smooth spring-thumb pill toggle (`Local` <-> `Cloud`) capturing switch bounding-box
 *   center `(x, y)` to fire the GPU-composited radial ripple + WebGL2 halo color shift.
 * - Frosted glass BYOK popover supporting Groq, OpenAI, OpenRouter, and Gemini presets,
 *   masked key previews (`gsk_••••1234`), `POST /api/system/verify-cloud`, and `Clear Key`.
 * - Non-blocking inline notice when toggling to `Local` while local Ollama is unreachable.
 */
import React, { useEffect, useRef, useState } from "react";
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
} from "lucide-react";
import { CLOUD_PRESETS, maskApiKey, useAppStore } from "../store/useAppStore";
import { verifyCloudCredentialsApi } from "../services/api";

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
  const setCloudCredentials = useAppStore((s) => s.setCloudCredentials);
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
  const [draftModel, setDraftModel] = useState(cloudModel || "llama-3.3-70b-versatile");
  const [draftKey, setDraftKey] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [formError, setFormError] = useState("");

  // Sync draft preset/model when popover opens
  useEffect(() => {
    if (cloudPopoverOpen) {
      setDraftPreset(cloudPreset || "groq");
      setDraftModel(cloudModel || "llama-3.3-70b-versatile");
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
    setDraftPreset(preset.id);
    setDraftModel(preset.defaultModel);
    setFormError("");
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
        setCloudCredentials({
          preset: draftPreset,
          model: res.model || draftModel.trim(),
          apiKey: keyToVerify,
          verified: true,
        });
        setAiMode("cloud", captureSwitchOrigin());
        setDraftKey("");
        closeCloudPopover();
        addToast({
          title: `${res.providerLabel || "Cloud LLM"} verified`,
          description: `Session key active (${maskApiKey(keyToVerify)}) · ${res.model || draftModel}`,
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

      {/* Editable Model Input */}
      <div>
        <label
          htmlFor={inline ? "mobile-byok-model" : "byok-model"}
          className="block font-mono text-[10px] uppercase tracking-wider text-ink-secondary mb-1"
        >
          Model
        </label>
        <input
          id={inline ? "mobile-byok-model" : "byok-model"}
          type="text"
          value={draftModel}
          onChange={(e) => setDraftModel(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          className="input-field font-mono text-xs py-1.5"
          placeholder="llama-3.3-70b-versatile"
        />
      </div>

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
        Local Ollama runs on <span className="font-mono text-ink-primary">localhost:11434</span> on your machine and isn&apos;t reachable from a remote cloud deployment.
      </p>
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
