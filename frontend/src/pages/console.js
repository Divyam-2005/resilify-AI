/**
 * Resilify AI — Primary Diagnostic Console (/console)
 *
 * Upgraded to native SSE streaming (`streamAnalyzeIncident`), instant cancellation
 * (`cancelIncidentRun`), Demo Mode toggle, command-palette preset handoff,
 * shared Layout navbar (fixes invalid `z-45`), and dual-theme semantic tokens.
 */
import Head from "next/head";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { Play, Square, Sparkles, Terminal, FlaskConical, ArrowRight } from "lucide-react";
import {
  streamAnalyzeIncident,
  cancelIncidentRun,
  getStoredToken,
} from "../services/api";
import { useAppStore } from "../store/useAppStore";
import AgentTimeline from "../components/AgentTimeline";
import CodeDiffViewer from "../components/CodeDiffViewer";

export default function ConsolePage() {
  const router = useRouter();
  const logInputRef = useRef(null);
  const sandboxSectionRef = useRef(null);
  const abortControllerRef = useRef(null);
  const activeIncidentIdRef = useRef(null);

  const presets = useAppStore((s) => s.presets);
  const fetchPresets = useAppStore((s) => s.fetchPresets);
  const pendingPreset = useAppStore((s) => s.pendingPreset);
  const clearPendingPreset = useAppStore((s) => s.clearPendingPreset);
  const selectedModel = useAppStore((s) => s.selectedModel);
  const systemHealth = useAppStore((s) => s.systemHealth);
  const setActivePipelineRunning = useAppStore((s) => s.setActivePipelineRunning);

  const [rawLog, setRawLog] = useState("");
  const [serviceName, setServiceName] = useState("");
  const [demoMode, setDemoMode] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");

  // Real-time SSE pipeline states
  const [timelineSteps, setTimelineSteps] = useState({});
  const [streamedTokens, setStreamedTokens] = useState("");
  const [sandboxStdout, setSandboxStdout] = useState("");
  const [sandboxResult, setSandboxResult] = useState(null);
  const [originalCode, setOriginalCode] = useState("");
  const [proposedPatch, setProposedPatch] = useState("");
  const [verificationCmds, setVerificationCmds] = useState([]);
  const [completedIncident, setCompletedIncident] = useState(null);

  // Fetch presets if not already hydrated
  useEffect(() => {
    if (presets.length === 0) {
      fetchPresets();
    }
  }, [presets.length, fetchPresets]);

  // Apply preset picked from Global Command Palette (Cmd/Ctrl+K)
  useEffect(() => {
    if (!pendingPreset) return;
    setRawLog(pendingPreset.log || "");
    setServiceName(pendingPreset.serviceName || "");
    setError("");
    clearPendingPreset();
  }, [pendingPreset, clearPendingPreset]);

  // Honor navbar query intents (?action=ingest or ?view=sandbox)
  useEffect(() => {
    if (router.query?.action === "ingest") {
      logInputRef.current?.focus();
    }
    if (router.query?.view === "sandbox" && sandboxSectionRef.current) {
      sandboxSectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [router.query]);

  // Auto-enable Demo Mode suggestion if Ollama is detected offline on load
  useEffect(() => {
    if (systemHealth?.status === "degraded" && systemHealth?.ollama?.connected === false) {
      setDemoMode(true);
    }
  }, [systemHealth?.status, systemHealth?.ollama?.connected]);

  // Abort active stream on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      setActivePipelineRunning(false);
    };
  }, [setActivePipelineRunning]);

  const resetRunState = () => {
    setTimelineSteps({});
    setStreamedTokens("");
    setSandboxStdout("");
    setSandboxResult(null);
    setOriginalCode("");
    setProposedPatch("");
    setVerificationCmds([]);
    setCompletedIncident(null);
    activeIncidentIdRef.current = null;
  };

  const loadPreset = (preset) => {
    setRawLog(preset.log);
    setServiceName(preset.serviceName);
    setError("");
    resetRunState();
  };

  const handleCancel = async () => {
    const runningId = activeIncidentIdRef.current;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    if (runningId) {
      try {
        await cancelIncidentRun(runningId);
      } catch {
        // Stream disconnect already triggers backend abort
      }
    }
    setAnalyzing(false);
    setActivePipelineRunning(false);
  };

  const handleAnalyze = async (e) => {
    e.preventDefault();
    if (!rawLog.trim()) {
      setError("Please paste a crash log or select one of the presets.");
      return;
    }

    const token = getStoredToken();
    if (!token) {
      router.push("/login");
      return;
    }

    setError("");
    setAnalyzing(true);
    setActivePipelineRunning(true);
    resetRunState();

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      await streamAnalyzeIncident(
        {
          rawLog,
          serviceName: serviceName.trim() || "unknown-service",
          model: selectedModel || undefined,
          demoMode,
          runSandbox: true,
        },
        {
          onIncidentId: (id) => {
            activeIncidentIdRef.current = id;
          },
          onStageStart: (data) => {
            setTimelineSteps((prev) => ({
              ...prev,
              [data.stage]: {
                status: "active",
                message: data.message,
                ...data,
              },
            }));
          },
          onToken: (data) => {
            if (data?.delta) {
              setStreamedTokens((prev) => prev + data.delta);
            }
          },
          onStageComplete: (data) => {
            setTimelineSteps((prev) => ({
              ...prev,
              [data.stage]: {
                ...(prev[data.stage] || {}),
                status: "done",
                latencyMs: data.latencyMs,
                modelUsed: data.modelUsed,
                usedFallback: data.usedFallback,
                ...(data.data || {}),
              },
            }));
          },
          onSandboxStdout: (data) => {
            if (data?.chunk) {
              setSandboxStdout((prev) => prev + data.chunk);
            }
          },
          onSandboxResult: (data) => {
            if (data?.result) {
              setSandboxResult(data.result);
            }
          },
          onPipelineComplete: (data) => {
            const incident = data?.incident;
            if (incident) {
              setCompletedIncident(incident);
              setOriginalCode(incident.originalCode || "");
              setProposedPatch(incident.proposedPatch || "");
              setVerificationCmds(incident.verificationCommands || ["sandbox:verify"]);
              if (incident.verificationResult) {
                setSandboxResult(incident.verificationResult);
              }
            }
          },
          onPipelineError: (data) => {
            if (data?.stage) {
              setTimelineSteps((prev) => ({
                ...prev,
                [data.stage]: {
                  ...(prev[data.stage] || {}),
                  status: "error",
                  message: data.message,
                },
              }));
            }
            if (!data?.aborted) {
              setError(data?.message || "Pipeline execution failed.");
            }
          },
        },
        controller.signal
      );
    } catch (err) {
      if (err?.name !== "AbortError" && err?.code !== "REQUEST_ABORTED") {
        setError(err?.message || "Analysis failed. Verify the backend is online or enable Demo Mode.");
      }
    } finally {
      abortControllerRef.current = null;
      setAnalyzing(false);
      setActivePipelineRunning(false);
    }
  };

  return (
    <>
      <Head>
        <title>AI Diagnostic Console — Resilify AI</title>
        <meta
          name="description"
          content="Resilify AI log console — stream 4-stage SRE diagnostics and sandbox verification over SSE."
        />
      </Head>

      <main className="flex-1 px-4 sm:px-6 py-8 max-w-7xl w-full mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-ink-primary">
              AI Diagnostic Console
            </h1>
            <p className="text-sm text-ink-secondary mt-1">
              Ingest a microservice stack trace to stream 4-stage diagnostics and isolated sandbox verification over SSE.
            </p>
          </div>

          <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-full border border-subtle bg-surface text-xs text-ink-secondary cursor-pointer select-none self-start sm:self-auto">
            <input
              type="checkbox"
              checked={demoMode}
              onChange={(e) => setDemoMode(e.target.checked)}
              className="accent-[var(--accent-primary)] rounded"
            />
            <Sparkles className="w-3.5 h-3.5 text-accent-primary" />
            <span className="font-medium text-ink-primary">Demo Mode</span>
            <span className="hidden sm:inline text-[11px] text-ink-secondary">(Offline-safe SSE)</span>
          </label>
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          {/* Left: Log Input, Streaming Output, Diff & Sandbox */}
          <div className="lg:col-span-2 space-y-6 min-w-0">
            <div className="glass-card p-5">
              <form onSubmit={handleAnalyze} id="analyze-form" className="space-y-4">
                <div>
                  <label
                    htmlFor="service-name"
                    className="block text-[11px] font-semibold text-ink-secondary uppercase tracking-wider mb-1.5"
                  >
                    Microservice Name
                  </label>
                  <input
                    id="service-name"
                    type="text"
                    value={serviceName}
                    onChange={(e) => setServiceName(e.target.value)}
                    className="input-field text-sm"
                    placeholder="e.g. payment-service, order-service, inventory-service"
                  />
                </div>

                <div>
                  <label
                    htmlFor="log-input"
                    className="block text-[11px] font-semibold text-ink-secondary uppercase tracking-wider mb-1.5"
                  >
                    Stack Trace / Crash Log
                  </label>
                  <textarea
                    ref={logInputRef}
                    id="log-input"
                    value={rawLog}
                    onChange={(e) => setRawLog(e.target.value)}
                    rows={9}
                    className="input-field terminal resize-y text-xs"
                    placeholder="Paste your raw application crash logs or select a preset on the right..."
                  />
                </div>

                {error && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-status-error/15 border border-status-error/30 text-status-error text-sm"
                  >
                    {error}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    id="run-analysis-btn"
                    type="submit"
                    disabled={analyzing}
                    className="btn-primary flex-1 py-2.5 text-sm disabled:opacity-60 inline-flex items-center justify-center gap-2"
                  >
                    {analyzing ? (
                      <>
                        <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        Streaming SRE Pipeline...
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4" />
                        Ingest &amp; Diagnose Log
                      </>
                    )}
                  </button>

                  {analyzing && (
                    <button
                      type="button"
                      onClick={handleCancel}
                      className="btn-danger inline-flex items-center gap-1.5 text-xs py-2.5 px-4 rounded-full"
                    >
                      <Square className="w-3.5 h-3.5" />
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </div>

            {/* Live Incremental Token Stream */}
            {analyzing && streamedTokens && !proposedPatch && (
              <div className="glass-card p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Terminal className="w-4 h-4 text-accent-secondary" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-accent-secondary">
                    Synthesizing Patch (Live SSE Deltas)
                  </h3>
                </div>
                <pre className="terminal text-xs text-accent-primary surface-code p-4 rounded-xl overflow-x-auto whitespace-pre-wrap max-h-72">
                  {streamedTokens}
                </pre>
              </div>
            )}

            {/* Side-by-Side Diff Viewer */}
            {proposedPatch && (
              <CodeDiffViewer
                original={originalCode}
                proposed={proposedPatch}
                filename={completedIncident?.parsedData?.filePath || "patch.js"}
              />
            )}

            {/* Isolated Sandbox Verification Output */}
            <section ref={sandboxSectionRef} id="sandbox-panel" className="glass-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-accent-primary" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                    Isolated Sandbox Verification
                  </h3>
                </div>
                {completedIncident?._id && (
                  <Link
                    href={`/incidents/${completedIncident._id}`}
                    className="inline-flex items-center gap-1 text-xs font-medium text-accent-secondary hover:underline"
                  >
                    Open Full Report
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>

              {verificationCmds.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-3">
                  {verificationCmds.map((cmd, idx) => (
                    <code
                      key={`${cmd}-${idx}`}
                      className="terminal text-[11px] bg-elevated px-2.5 py-1 rounded-md text-accent-secondary border border-subtle"
                    >
                      {cmd}
                    </code>
                  ))}
                </div>
              )}

              {sandboxResult || sandboxStdout ? (
                <div className="surface-code rounded-xl p-3.5 font-mono text-xs overflow-x-auto space-y-2">
                  {sandboxResult && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px] pb-2 border-b border-subtle">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          sandboxResult.success
                            ? "bg-accent-primary/15 text-accent-primary"
                            : "bg-status-error/15 text-status-error"
                        }`}
                      >
                        {sandboxResult.success ? "PASSED" : "FAILED"} (exit {sandboxResult.exitCode})
                      </span>
                      <span className="text-ink-secondary">{sandboxResult.command}</span>
                      <span className="text-ink-secondary">· {sandboxResult.duration}</span>
                    </div>
                  )}
                  <pre className="whitespace-pre-wrap text-ink-primary">
                    {sandboxStdout || sandboxResult?.stdout || sandboxResult?.stderr}
                  </pre>
                </div>
              ) : (
                <p className="text-xs text-ink-secondary leading-relaxed">
                  Run a diagnostic pipeline above (or enable Demo Mode) to stream real V8 syntax checks and Node assertions in an ephemeral sandbox.
                </p>
              )}
            </section>
          </div>

          {/* Right: Curated Presets & Live Agent Timeline */}
          <div className="space-y-6">
            <div className="glass-card p-5">
              <div className="flex items-center justify-between mb-4 pb-2.5 border-b border-subtle">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                  Preset Failure Logs
                </h3>
                <span className="text-[10px] font-mono text-ink-secondary">⌘K</span>
              </div>

              <div className="space-y-2.5">
                {presets.length === 0 ? (
                  <p className="text-xs text-ink-secondary italic">
                    No demo failure presets loaded yet.
                  </p>
                ) : (
                  presets.map((preset) => (
                    <button
                      key={preset.id}
                      id={`preset-${preset.id}`}
                      type="button"
                      onClick={() => loadPreset(preset)}
                      className="w-full text-left bg-elevated/60 hover:bg-elevated border border-subtle hover:border-subtle-hover rounded-xl p-3.5 transition-all duration-200 group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-ink-primary group-hover:text-accent-primary transition-colors">
                          {preset.label}
                        </p>
                        {preset.severity && (
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${
                              preset.severity === "CRITICAL" ? "badge-critical" : "badge-high"
                            }`}
                          >
                            {preset.severity}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-mono text-ink-secondary mt-1">
                        {preset.serviceName}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>

            {(analyzing || Object.keys(timelineSteps).length > 0) && (
              <AgentTimeline steps={timelineSteps} activeModel={selectedModel} />
            )}
          </div>
        </div>
      </main>
    </>
  );
}
