/**
 * Resilify AI — Live SSE-Driven 4-Stage Pipeline Stepper (PipelineStepper.jsx)
 *
 * Tracks the 4 canonical diagnostic stages (`01 Log Parser`, `02 Root Cause`,
 * `03 Patch Synthesis`, `04 Sandbox Verification`) plus runtime/persistence context:
 * - Live ticking elapsed latency on the active stage, locking to backend `latencyMs` on completion.
 * - Inline severity, confidence, affected function, and sandbox PASS/FAIL pills.
 * - Live streaming token preview ticker during Stage 03 (`llm:token`).
 * - Clicking any completed or active stage focuses its exact JSON/reasoning in the Stage Inspector.
 */
import React, { useEffect, useState } from "react";
import {
  Check,
  X,
  ChevronRight,
  Cpu,
  Cloud,
  Sparkles,
  ShieldAlert,
  Database,
} from "lucide-react";

export const PIPELINE_STAGE_DEFS = [
  {
    key: "PARSER",
    index: "01",
    label: "Log Parser",
    idleHint: "Classify error type, severity, and stack coordinates",
  },
  {
    key: "RCA",
    index: "02",
    label: "Root Cause",
    idleHint: "Isolate failing function, cause, and confidence score",
  },
  {
    key: "PATCH",
    index: "03",
    label: "Patch Synthesis",
    idleHint: "Stream incremental patch deltas over SSE",
  },
  {
    key: "SANDBOX",
    index: "04",
    label: "Sandbox Verification",
    idleHint: "Run isolated V8 syntax check & Node assertions",
  },
];

function formatElapsed(ms) {
  if (ms == null || Number.isNaN(ms)) return "";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function severityBadgeClass(severity) {
  switch (severity) {
    case "CRITICAL":
      return "badge-critical";
    case "HIGH":
      return "badge-high";
    case "LOW":
      return "badge-low";
    default:
      return "badge-medium";
  }
}

export default function PipelineStepper({
  stages = {},
  selectedStage = null,
  onSelectStage,
  streamedTokens = "",
  demoMode = false,
}) {
  const [now, setNow] = useState(Date.now());

  const hasActiveStage = Object.values(stages).some((s) => s?.status === "active");

  useEffect(() => {
    if (!hasActiveStage) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 120);
    return () => window.clearInterval(timer);
  }, [hasActiveStage]);

  const llmCheck = stages.LLM_CHECK || null;
  const persistence = stages.PERSISTENCE || null;

  // Tail preview of live streamed tokens for Stage 03
  const tokenTail = streamedTokens
    ? streamedTokens.replace(/\s+/g, " ").trim().slice(-96)
    : "";

  return (
    <div className="rounded-2xl border border-subtle bg-surface overflow-hidden shadow-calm">
      {/* Compact Header & Runtime Note */}
      <div className="px-4 py-3 border-b border-subtle bg-elevated/40 flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-secondary">
          4-Stage SSE Pipeline
        </span>

        {llmCheck?.status === "done" ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-ink-secondary">
            {demoMode || llmCheck.demoMode || llmCheck.mode === "demo" ? (
              <>
                <Sparkles className="w-3 h-3 text-accent-primary" />
                Demo Simulator
              </>
            ) : llmCheck.mode === "cloud" ? (
              <>
                <Cloud className="w-3 h-3 text-accent-secondary" />
                {llmCheck.providerLabel || "Cloud LLM"}
              </>
            ) : llmCheck.online ? (
              <>
                <Cpu className="w-3 h-3 text-accent-primary" />
                {llmCheck.providerLabel || "Local Ollama"}
              </>
            ) : (
              <>
                <ShieldAlert className="w-3 h-3 text-status-warn" />
                Rule Fallback
              </>
            )}
          </span>
        ) : llmCheck?.status === "active" ? (
          <span className="text-[11px] font-mono text-accent-secondary animate-pulse">
            Probing runtime…
          </span>
        ) : (
          <span className="text-[11px] font-mono text-ink-secondary/75">Idle</span>
        )}
      </div>

      {/* Stage Rows */}
      <div className="divide-y divide-border-subtle">
        {PIPELINE_STAGE_DEFS.map((def) => {
          const state = stages[def.key] || { status: "pending" };
          const status = state.status || "pending";
          const isSelected = selectedStage === def.key;
          const clickable = status === "done" || status === "active" || status === "error";

          const elapsedMs =
            status === "done" && typeof state.latencyMs === "number"
              ? state.latencyMs
              : status === "active" && state.startedAt
              ? Math.max(0, now - state.startedAt)
              : null;

          const parsedData = state.parsedData;
          const rcaResult = state.rcaResult;
          const verificationResult = state.verificationResult;

          return (
            <button
              key={def.key}
              type="button"
              disabled={!clickable}
              onClick={() => clickable && onSelectStage?.(def.key)}
              className={`w-full text-left px-4 py-3.5 transition-colors relative flex flex-col gap-2 ${
                isSelected
                  ? "bg-elevated/80"
                  : clickable
                  ? "hover:bg-elevated/40 cursor-pointer"
                  : "cursor-default opacity-75"
              }`}
            >
              {/* Left active selection hairline */}
              {isSelected && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-2 bottom-2 w-[2px] rounded-r bg-accent-secondary"
                />
              )}

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  {/* Status Indicator */}
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 border text-[10px] font-mono ${
                      status === "done"
                        ? "border-accent-primary/45 bg-accent-primary/12 text-accent-primary"
                        : status === "active"
                        ? "border-accent-secondary/55 bg-accent-secondary/14 text-accent-secondary"
                        : status === "error"
                        ? "border-status-error/50 bg-status-error/12 text-status-error"
                        : "border-subtle bg-elevated/50 text-ink-secondary"
                    }`}
                  >
                    {status === "done" ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : status === "error" ? (
                      <X className="w-3.5 h-3.5" />
                    ) : status === "active" ? (
                      <span className="w-2 h-2 rounded-full bg-accent-secondary animate-ping" />
                    ) : (
                      def.index
                    )}
                  </span>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-ink-secondary">
                        {def.index}
                      </span>
                      <span className="text-[13px] font-medium text-ink-primary truncate">
                        {def.label}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0">
                  {elapsedMs != null && (
                    <span className="font-mono text-[11px] text-ink-secondary">
                      {formatElapsed(elapsedMs)}
                    </span>
                  )}
                  {clickable && (
                    <ChevronRight
                      className={`w-3.5 h-3.5 transition-transform ${
                        isSelected ? "text-ink-primary translate-x-0.5" : "text-ink-secondary/60"
                      }`}
                    />
                  )}
                </div>
              </div>

              {/* Stage Subtitle / Live Detail */}
              <div className="pl-9 space-y-1.5">
                {status === "pending" && (
                  <p className="text-[11px] text-ink-secondary">{def.idleHint}</p>
                )}

                {status === "active" && (
                  <p className="text-[11px] text-accent-secondary">
                    {state.message || def.idleHint}
                  </p>
                )}

                {status === "error" && (
                  <p className="text-[11px] text-status-error">
                    {state.message || "Stage aborted or failed."}
                  </p>
                )}

                {/* Stage 01 Badges */}
                {status === "done" && def.key === "PARSER" && parsedData && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${severityBadgeClass(
                        parsedData.severity
                      )}`}
                    >
                      {parsedData.severity}
                    </span>
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-elevated border border-subtle text-ink-primary">
                      {parsedData.errorType}
                    </span>
                    {parsedData.filePath && parsedData.filePath !== "unknown" && (
                      <span className="font-mono text-[10px] text-ink-secondary truncate max-w-[180px]">
                        {parsedData.filePath}:{parsedData.lineNumber ?? 0}
                      </span>
                    )}
                  </div>
                )}

                {/* Stage 02 Badges */}
                {status === "done" && def.key === "RCA" && rcaResult && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-accent-secondary/14 text-accent-secondary border border-accent-secondary/28 font-medium">
                      {rcaResult.confidenceScore}% confidence
                    </span>
                    {rcaResult.affectedFunction && rcaResult.affectedFunction !== "unknown" && (
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-elevated border border-subtle text-ink-primary truncate max-w-[200px]">
                        {rcaResult.affectedFunction}
                      </span>
                    )}
                  </div>
                )}

                {/* Stage 03 Live Token Stream Ticker / Completed Model Badge */}
                {def.key === "PATCH" && status === "active" && tokenTail && (
                  <div className="rounded-lg surface-code px-2.5 py-1.5 font-mono text-[10px] text-accent-primary truncate">
                    {tokenTail}
                  </div>
                )}
                {status === "done" && def.key === "PATCH" && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {state.modelUsed && (
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-elevated border border-subtle text-ink-secondary">
                        {state.modelUsed}
                      </span>
                    )}
                    {state.usedFallback && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-status-warn/14 text-status-warn">
                        fallback
                      </span>
                    )}
                  </div>
                )}

                {/* Scrubbed fallback reason surfaced whenever a live LLM stage degrades */}
                {status === "done" && state.usedFallback && state.fallbackReason && (
                  <p className="text-[11px] text-status-warn/95 leading-snug break-words">
                    Fallback: {state.fallbackReason}
                  </p>
                )}

                {/* Stage 04 Sandbox PASS / FAIL Pill */}
                {status === "done" && def.key === "SANDBOX" && verificationResult && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        verificationResult.success
                          ? "bg-accent-primary/15 text-accent-primary border border-accent-primary/30"
                          : "bg-status-error/15 text-status-error border border-status-error/30"
                      }`}
                    >
                      {verificationResult.success ? "PASS" : "FAIL"} · exit{" "}
                      {verificationResult.exitCode ?? 0}
                    </span>
                    {verificationResult.assertions?.total > 0 && (
                      <span className="font-mono text-[10px] text-ink-secondary">
                        {verificationResult.assertions.passed}/{verificationResult.assertions.total} checks
                      </span>
                    )}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Persistence Footer Note */}
      {persistence?.status === "done" && (
        <div className="px-4 py-2.5 border-t border-subtle bg-elevated/30 flex items-center justify-between text-[11px] text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <Database className="w-3 h-3 text-accent-primary" />
            {persistence.persisted === false
              ? "Completed in ephemeral session"
              : "Persisted to MongoDB"}
          </span>
          {typeof persistence.latencyMs === "number" && (
            <span className="font-mono text-[10px]">{formatElapsed(persistence.latencyMs)}</span>
          )}
        </div>
      )}
    </div>
  );
}
