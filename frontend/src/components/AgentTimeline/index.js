/**
 * Resilify AI — Agent Pipeline Timeline Component (v2 Dual Theme)
 * Displays the real-time SSE stages with latency metrics and model badges.
 */
import React from "react";
import { Check, X, Activity } from "lucide-react";

const STEP_LABELS = {
  LLM_CHECK: "Ollama Runtime Discovery",
  PARSER: "Log Parser Agent",
  RCA: "Root Cause Analysis Agent",
  PATCH: "Patch Synthesis Agent",
  SANDBOX: "Isolated Sandbox Verification",
  PERSISTENCE: "Persistence & Telemetry",
};

const STEP_DESCRIPTIONS = {
  LLM_CHECK: "Probing local Ollama endpoint (/api/tags)...",
  PARSER: "Extracting error class, file location, and severity...",
  RCA: "Analyzing stack trace frames to isolate root cause...",
  PATCH: "Streaming verified code patch over SSE...",
  SANDBOX: "Running V8 syntax checks & Node assertions...",
  PERSISTENCE: "Saving incident metrics & verification result...",
};

export default function AgentTimeline({ steps = {}, activeModel }) {
  const stepKeys = ["LLM_CHECK", "PARSER", "RCA", "PATCH", "SANDBOX", "PERSISTENCE"];

  const getStepStatus = (key) => steps[key]?.status || "pending";

  const getStatusIcon = (status) => {
    switch (status) {
      case "active":
        return (
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent-secondary opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-accent-secondary" />
          </span>
        );
      case "done":
        return <Check className="w-3.5 h-3.5 text-accent-primary" />;
      case "error":
        return <X className="w-3.5 h-3.5 text-status-error" />;
      default:
        return <span className="w-1.5 h-1.5 rounded-full bg-ink-secondary/40" />;
    }
  };

  const getStatusClass = (status) => {
    switch (status) {
      case "active":
        return "border-accent-secondary/50 bg-accent-secondary/10 text-ink-primary";
      case "done":
        return "border-accent-primary/40 bg-accent-primary/10 text-ink-primary";
      case "error":
        return "border-status-error/50 bg-status-error/10 text-status-error";
      default:
        return "border-subtle bg-elevated/40 text-ink-secondary";
    }
  };

  return (
    <div className="glass-card p-5">
      <div className="flex items-center justify-between mb-4 pb-3 border-b border-subtle">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-secondary">
          <Activity className="w-3.5 h-3.5 text-accent-primary" />
          Pipeline Execution
        </h3>
        {Object.values(steps).some((s) => s.status === "active") && (
          <span className="text-[10px] bg-accent-secondary/15 text-accent-secondary border border-accent-secondary/30 px-2 py-0.5 rounded-full animate-pulse">
            Streaming
          </span>
        )}
      </div>

      <div className="space-y-3">
        {stepKeys.map((key, index) => {
          const status = getStepStatus(key);
          const detail = steps[key] || {};

          return (
            <div
              key={key}
              className={`border rounded-xl p-3.5 transition-all duration-200 ${getStatusClass(
                status
              )}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold border border-current flex-shrink-0">
                    {index + 1}
                  </div>
                  <span className="text-xs font-semibold truncate">{STEP_LABELS[key]}</span>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {typeof detail.latencyMs === "number" && status === "done" && (
                    <span className="font-mono text-[10px] text-ink-secondary">
                      {detail.latencyMs}ms
                    </span>
                  )}
                  <span className="flex items-center justify-center w-5 h-5">
                    {getStatusIcon(status)}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-ink-secondary mt-1.5 leading-relaxed">
                {status === "active" && detail.message
                  ? detail.message
                  : key === "PATCH" && activeModel
                  ? `Synthesizing verified patch via ${activeModel}...`
                  : STEP_DESCRIPTIONS[key]}
              </p>

              {status === "done" && key === "LLM_CHECK" && (
                <div className="mt-2 text-[11px] text-ink-secondary">
                  Runtime:{" "}
                  <span
                    className={
                      detail.online
                        ? "text-accent-primary font-medium"
                        : "text-status-warn font-medium"
                    }
                  >
                    {detail.demoMode
                      ? "Demo Mode Simulator"
                      : detail.online
                      ? "Ollama Online"
                      : "Rule-based Fallback"}
                  </span>
                </div>
              )}

              {status === "done" && key === "PARSER" && detail.parsedData && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="text-[10px] font-mono bg-surface text-ink-primary px-2 py-0.5 rounded-md border border-subtle">
                    {detail.parsedData.errorType}
                  </span>
                  <span className="text-[10px] font-semibold bg-surface text-ink-primary px-2 py-0.5 rounded-md border border-subtle">
                    {detail.parsedData.severity}
                  </span>
                </div>
              )}

              {status === "done" && key === "RCA" && detail.rcaResult && (
                <div className="mt-2 text-[11px] bg-surface/80 p-2 rounded-lg border border-subtle">
                  <div className="text-accent-secondary font-medium">
                    Confidence: {detail.rcaResult.confidenceScore}%
                  </div>
                  <div className="text-ink-secondary mt-0.5 line-clamp-2">
                    {detail.rcaResult.rootCause}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
