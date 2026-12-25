/**
 * Resilify AI — Interactive Operator Console (/console) — Phase 5
 *
 * - Compact workspace header with docked LuminousHalo (`variant="orb"`), dynamic Ollama
 *   model selector, Demo Mode switch, "Load Sample Crash" presets, and live `Stop Run`
 *   cancellation (AbortController + POST /api/incidents/:id/cancel).
 * - Desktop (>= 1024px): Airy 2-column split (Left: Log Ingestion + Live 4-Stage Stepper;
 *   Right: Active Stage Inspector + Dual-Theme CodeDiffViewer + Streaming SandboxTerminal).
 * - Tablet/Mobile (< 1024px): Segmented tab bar (`Logs` | `Pipeline` | `Code Diff` | `Sandbox`).
 */
import Head from "next/head";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/router";
import {
  Play,
  Square,
  Sparkles,
  Cpu,
  Cloud,
  KeyRound,
  ArrowUpRight,
  Lightbulb,
  AlertTriangle,
  Code2,
  FileJson2,
  FlaskConical,
  Terminal,
  Layers,
  ChevronDown,
} from "lucide-react";
import {
  streamAnalyzeIncident,
  cancelIncidentRun,
  verifyIncidentPatch,
  buildAiModeHeaders,
  getStoredToken,
} from "../services/api";
import { CLOUD_PRESETS, maskApiKey, useAppStore } from "../store/useAppStore";
import LuminousHalo from "../components/LuminousHalo";
import PipelineStepper, { PIPELINE_STAGE_DEFS } from "../components/PipelineStepper";
import CodeDiffViewer from "../components/CodeDiffViewer";
import SandboxTerminal from "../components/SandboxTerminal";
import ErrorBoundary from "../components/ErrorBoundary";

const MOBILE_TABS = [
  { id: "logs", label: "Logs", icon: Terminal },
  { id: "pipeline", label: "Pipeline", icon: Layers },
  { id: "diff", label: "Code Diff", icon: Code2 },
  { id: "sandbox", label: "Sandbox", icon: FlaskConical },
];

function computeOrbMode({ analyzing, activeStage, sandboxResult, completedIncident }) {
  if (analyzing) {
    if (activeStage === "PATCH" || activeStage === "SANDBOX" || activeStage === "PERSISTENCE") {
      return "synthesizing";
    }
    return "analyzing";
  }
  if (sandboxResult?.success || completedIncident) {
    return "verified";
  }
  return "idle";
}

function StageInspectorPanel({
  selectedStage,
  stages,
  streamedTokens,
  analyzing,
  completedIncident,
}) {
  const stageDef = PIPELINE_STAGE_DEFS.find((d) => d.key === selectedStage);
  const stageState = selectedStage ? stages[selectedStage] : null;

  if (!stageDef || !stageState || stageState.status === "pending") {
    return (
      <div className="rounded-2xl border border-subtle bg-surface p-5 shadow-calm">
        <div className="flex items-center justify-between mb-2">
          <span className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-secondary">
            <FileJson2 className="w-3.5 h-3.5 text-accent-secondary" />
            Stage Inspector
          </span>
          <span className="text-[11px] text-ink-secondary">Click any completed stage</span>
        </div>
        <p className="text-xs text-ink-secondary leading-relaxed">
          Structured JSON output, reasoning traces, and remediation hints from each SSE stage appear here as the pipeline progresses.
        </p>
      </div>
    );
  }

  // Build focused JSON payload for the inspected stage
  let structuredOutput = null;
  let fixHint = "";
  let reasoningText = "";

  if (selectedStage === "PARSER" && stageState.parsedData) {
    structuredOutput = stageState.parsedData;
    reasoningText = stageState.parsedData.summary || "";
  } else if (selectedStage === "RCA" && stageState.rcaResult) {
    structuredOutput = stageState.rcaResult;
    fixHint = stageState.rcaResult.fixHint || "";
    reasoningText = stageState.rcaResult.rootCause || "";
  } else if (selectedStage === "PATCH") {
    if (stageState.patchResult) {
      structuredOutput = {
        modelUsed: stageState.modelUsed || completedIncident?.modelUsed || "",
        usedFallback: Boolean(stageState.usedFallback),
        verificationCommands: stageState.patchResult.verificationCommands || [],
        originalLines: String(stageState.patchResult.originalCode || "").split("\n").length,
        patchedLines: String(stageState.patchResult.proposedPatch || "").split("\n").length,
      };
    }
  } else if (selectedStage === "SANDBOX" && stageState.verificationResult) {
    structuredOutput = {
      success: stageState.verificationResult.success,
      command: stageState.verificationResult.command,
      mode: stageState.verificationResult.mode,
      exitCode: stageState.verificationResult.exitCode,
      duration: stageState.verificationResult.duration,
      assertions: stageState.verificationResult.assertions,
      message: stageState.verificationResult.message,
    };
  }

  return (
    <div className="rounded-2xl border border-subtle bg-surface overflow-hidden shadow-calm">
      <div className="px-4 py-3 border-b border-subtle bg-elevated/40 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileJson2 className="w-4 h-4 text-accent-secondary flex-shrink-0" strokeWidth={1.75} />
          <span className="font-mono text-[11px] text-accent-secondary">{stageDef.index}</span>
          <span className="text-xs font-medium text-ink-primary truncate">
            {stageDef.label} Inspector
          </span>
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px] text-ink-secondary">
          {stageState.modelUsed && (
            <span className="px-2 py-0.5 rounded-md bg-surface border border-subtle text-[10px]">
              {stageState.modelUsed}
            </span>
          )}
          {typeof stageState.latencyMs === "number" && (
            <span>{stageState.latencyMs}ms</span>
          )}
        </div>
      </div>

      <div className="p-4 space-y-3.5">
        {stageState.usedFallback && stageState.fallbackReason && (
          <div className="rounded-xl border border-status-warn/35 bg-status-warn/[0.08] px-3.5 py-2.5 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-status-warn flex-shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-wider text-status-warn mb-0.5">
                Fallback Reason
              </p>
              <p className="text-xs text-ink-primary leading-relaxed break-words">
                {stageState.fallbackReason}
              </p>
            </div>
          </div>
        )}

        {reasoningText && (
          <p className="text-[13px] text-ink-primary leading-relaxed">{reasoningText}</p>
        )}

        {fixHint && (
          <div className="rounded-xl border border-accent-primary/25 bg-accent-primary/[0.07] px-3.5 py-2.5 flex items-start gap-2.5">
            <Lightbulb className="w-4 h-4 text-accent-primary flex-shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-wider text-accent-primary mb-0.5">
                Fix Hint
              </p>
              <p className="text-xs text-ink-primary leading-relaxed">{fixHint}</p>
            </div>
          </div>
        )}

        {/* Live streaming delta console while Stage 03 is active */}
        {selectedStage === "PATCH" && analyzing && streamedTokens && (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-accent-secondary mb-1.5">
              Live SSE Token Deltas
            </p>
            <pre className="surface-code rounded-xl p-3.5 terminal text-xs text-accent-primary overflow-x-auto max-h-56 whitespace-pre-wrap break-words">
              {streamedTokens}
            </pre>
          </div>
        )}

        {structuredOutput && (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-ink-secondary mb-1.5">
              Structured Stage Output
            </p>
            <pre className="surface-code rounded-xl p-3.5 terminal text-[11px] text-ink-primary overflow-x-auto max-h-56 whitespace-pre-wrap">
              {JSON.stringify(structuredOutput, null, 2)}
            </pre>
          </div>
        )}

        {stageState.status === "active" && !structuredOutput && !(selectedStage === "PATCH" && streamedTokens) && (
          <p className="text-xs text-ink-secondary animate-pulse">
            {stageState.message || "Streaming stage output…"}
          </p>
        )}
      </div>
    </div>
  );
}

export default function ConsolePage() {
  const router = useRouter();
  const logInputRef = useRef(null);
  const abortControllerRef = useRef(null);
  const activeIncidentIdRef = useRef(null);
  const userToggledDemoRef = useRef(false);
  const fallbackToastedRef = useRef(false);

  const presets = useAppStore((s) => s.presets);
  const fetchPresets = useAppStore((s) => s.fetchPresets);
  const pendingPreset = useAppStore((s) => s.pendingPreset);
  const clearPendingPreset = useAppStore((s) => s.clearPendingPreset);
  const selectedModel = useAppStore((s) => s.selectedModel);
  const setSelectedModel = useAppStore((s) => s.setSelectedModel);
  const aiMode = useAppStore((s) => s.aiMode);
  const cloudPreset = useAppStore((s) => s.cloudPreset);
  const cloudModel = useAppStore((s) => s.cloudModel);
  const cloudApiKey = useAppStore((s) => s.cloudApiKey);
  const cloudKeyVerified = useAppStore((s) => s.cloudKeyVerified);
  const cloudModels = useAppStore((s) => s.cloudModels);
  const openCloudPopover = useAppStore((s) => s.openCloudPopover);
  const systemHealth = useAppStore((s) => s.systemHealth);
  const setActivePipelineRunning = useAppStore((s) => s.setActivePipelineRunning);
  const setLastIncident = useAppStore((s) => s.setLastIncident);
  const addToast = useAppStore((s) => s.addToast);
  const demoNoticeShown = useAppStore((s) => s.demoNoticeShown);
  const markDemoNoticeShown = useAppStore((s) => s.markDemoNoticeShown);

  const [rawLog, setRawLog] = useState("");
  const [serviceName, setServiceName] = useState("");
  const [demoMode, setDemoMode] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [activeStage, setActiveStage] = useState(null);
  const [selectedStage, setSelectedStage] = useState(null);
  const [mobileTab, setMobileTab] = useState("logs");
  const [error, setError] = useState("");

  // Live SSE data states
  const [stages, setStages] = useState({});
  const [streamedTokens, setStreamedTokens] = useState("");
  const [sandboxStdout, setSandboxStdout] = useState("");
  const [sandboxResult, setSandboxResult] = useState(null);
  const [isRerunningSandbox, setIsRerunningSandbox] = useState(false);
  const [sandboxError, setSandboxError] = useState("");
  const [originalCode, setOriginalCode] = useState("");
  const [proposedPatch, setProposedPatch] = useState("");
  const [verificationCmds, setVerificationCmds] = useState([]);
  const [completedIncident, setCompletedIncident] = useState(null);

  // Active AI runtime mode combining Navbar Local/Cloud switch + BYOK + server health
  const hasSessionByok = Boolean(cloudApiKey);
  const hasVerifiedByok = Boolean(cloudApiKey && cloudKeyVerified);
  const serverCloudConfigured = Boolean(systemHealth?.cloud?.configured);
  const ollamaConnected = Boolean(systemHealth?.ollama?.connected);

  const effectiveRuntimeMode =
    aiMode === "cloud"
      ? hasSessionByok || serverCloudConfigured
        ? "cloud"
        : "demo"
      : ollamaConnected
      ? "ollama"
      : "demo";

  const presetMeta = CLOUD_PRESETS.find((p) => p.id === cloudPreset) || CLOUD_PRESETS[0];
  const presetLabel =
    presetMeta?.providerLabel ||
    presetMeta?.label ||
    systemHealth?.cloud?.providerLabel ||
    "Cloud LLM";

  const providerLabel =
    effectiveRuntimeMode === "cloud"
      ? hasSessionByok
        ? `${presetLabel} · ${maskApiKey(cloudApiKey)}`
        : systemHealth?.cloud?.providerLabel || "Cloud LLM"
      : effectiveRuntimeMode === "ollama"
      ? "Local Ollama"
      : "Demo Simulator";

  // Deduplicated model dropdown options scoped to the active provider (bound to cloudModels when verified BYOK is active)
  const modelOptions = useMemo(() => {
    const ollama = systemHealth?.ollama || {};
    const cloud = systemHealth?.cloud || {};
    const seen = new Set();
    const list = [];

    const pushModel = (id, contextWindow = null) => {
      const clean = String(id || "").trim();
      if (!clean || clean === "demo-simulator" || clean === "rule-based-fallback") return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      const ctxBadge =
        contextWindow && Number.isFinite(contextWindow) && contextWindow > 0
          ? contextWindow >= 1000000
            ? `${(contextWindow / 1000000).toFixed(contextWindow % 1000000 === 0 ? 0 : 1)}M`
            : `${Math.round(contextWindow / 1000)}k`
          : "";
      list.push({
        id: clean,
        display: ctxBadge ? `${clean} (${ctxBadge})` : clean,
      });
    };

    if (aiMode === "cloud") {
      if (hasVerifiedByok && Array.isArray(cloudModels) && cloudModels.length > 0) {
        if (selectedModel) pushModel(selectedModel);
        cloudModels.forEach((m) => pushModel(m.id, m.contextWindow));
        if (cloudModel) pushModel(cloudModel);
      } else {
        if (cloudModel) pushModel(cloudModel);
        if (selectedModel) pushModel(selectedModel);
        if (cloud.model) pushModel(cloud.model);
        CLOUD_PRESETS.forEach((p) => pushModel(p.defaultModel));
      }
    } else {
      if (Array.isArray(ollama.models)) {
        ollama.models.forEach((m) => {
          const name = typeof m === "string" ? m : m?.name;
          if (name) pushModel(name);
        });
      }
      if (ollama.configuredModel) pushModel(ollama.configuredModel);
      if (ollama.fallbackModel) pushModel(ollama.fallbackModel);
      if (selectedModel) pushModel(selectedModel);
    }

    return list;
  }, [systemHealth, aiMode, hasVerifiedByok, cloudModels, cloudModel, selectedModel]);

  const activeSelectModel =
    (aiMode === "cloud"
      ? (selectedModel && selectedModel !== "demo-simulator" ? selectedModel : "") ||
        cloudModel ||
        modelOptions[0]?.id
      : (selectedModel && selectedModel !== "demo-simulator" ? selectedModel : "") ||
        modelOptions[0]?.id) || "";

  const noLiveLlmAvailable =
    systemHealth?.status !== "loading" && effectiveRuntimeMode === "demo";

  // When a Cloud BYOK key is freshly verified, ensure Demo Mode turns off unless toggled on afterwards
  useEffect(() => {
    if (aiMode === "cloud" && hasVerifiedByok) {
      userToggledDemoRef.current = false;
      setDemoMode(false);
    }
  }, [aiMode, hasVerifiedByok, cloudApiKey]);

  // Auto-suggest Demo Mode ONLY when selected mode has no live local/cloud engine ready
  useEffect(() => {
    if (noLiveLlmAvailable && !userToggledDemoRef.current) {
      setDemoMode(true);
      if (!demoNoticeShown) {
        markDemoNoticeShown();
        addToast({
          title: "No live LLM detected — Demo Mode active",
          description: "Streaming simulated 4-stage pipeline with real isolated sandbox checks.",
          variant: "warn",
          durationMs: 4800,
        });
      }
    } else if (
      (effectiveRuntimeMode === "ollama" || effectiveRuntimeMode === "cloud") &&
      !userToggledDemoRef.current
    ) {
      setDemoMode(false);
    }
  }, [noLiveLlmAvailable, effectiveRuntimeMode, demoNoticeShown, markDemoNoticeShown, addToast]);

  // Fetch presets if not already hydrated
  useEffect(() => {
    if (presets.length === 0) {
      fetchPresets();
    }
  }, [presets.length, fetchPresets]);

  // Apply preset or replayed incident handed off via Command Palette or Incident Detail
  useEffect(() => {
    if (!pendingPreset) return;
    setRawLog(pendingPreset.log || pendingPreset.rawLog || "");
    setServiceName(pendingPreset.serviceName || "");
    setError("");
    setMobileTab("logs");
    clearPendingPreset();
  }, [pendingPreset, clearPendingPreset]);

  // Focus textarea when arriving via "Ingest Log"
  useEffect(() => {
    if (router.query?.action === "ingest") {
      setMobileTab("logs");
      logInputRef.current?.focus();
    }
  }, [router.query]);

  // Cleanly abort in-flight stream on page unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      setActivePipelineRunning(false);
    };
  }, [setActivePipelineRunning]);

  const resetRunState = () => {
    setStages({});
    setActiveStage(null);
    setSelectedStage(null);
    setStreamedTokens("");
    setSandboxStdout("");
    setSandboxResult(null);
    setSandboxError("");
    setOriginalCode("");
    setProposedPatch("");
    setVerificationCmds([]);
    setCompletedIncident(null);
    activeIncidentIdRef.current = null;
    fallbackToastedRef.current = false;
  };

  const applyPreset = (preset) => {
    if (!preset) return;
    setRawLog(preset.log || "");
    setServiceName(preset.serviceName || "");
    setError("");
    resetRunState();
  };

  const handleStopRun = async () => {
    const runningId = activeIncidentIdRef.current;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    if (runningId) {
      try {
        await cancelIncidentRun(runningId);
      } catch {
        // Client disconnect already triggers backend abort cleanly
      }
    }
    setAnalyzing(false);
    setActiveStage(null);
    setActivePipelineRunning(false);
    addToast({
      title: "Pipeline run cancelled",
      description: "Aborted active SSE stream and released local inference.",
      variant: "info",
    });
  };

  const handleRunDiagnostics = async (e) => {
    e.preventDefault();
    if (!rawLog.trim()) {
      setError("Paste a crash trace or load a sample crash above to begin.");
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
    setMobileTab("pipeline");

    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Force demoMode: false when Cloud BYOK is verified unless the user explicitly enabled Demo Mode
    const effectiveDemoMode =
      aiMode === "cloud" && hasVerifiedByok
        ? Boolean(userToggledDemoRef.current && demoMode)
        : demoMode;

    const effectiveModel = activeSelectModel || undefined;

    const byokHeaders = buildAiModeHeaders({
      aiMode,
      cloudPreset,
      cloudModel: effectiveModel || cloudModel,
      cloudApiKey,
      model: effectiveModel,
    });

    try {
      await streamAnalyzeIncident(
        {
          rawLog,
          serviceName: serviceName.trim() || "unknown-service",
          model: effectiveModel,
          demoMode: effectiveDemoMode,
          runSandbox: true,
        },
        {
          onIncidentId: (id) => {
            activeIncidentIdRef.current = id;
          },
          onStageStart: (data) => {
            const stageKey = data?.stage;
            if (!stageKey) return;
            setActiveStage(stageKey);
            if (PIPELINE_STAGE_DEFS.some((d) => d.key === stageKey)) {
              setSelectedStage(stageKey);
            }
            setStages((prev) => ({
              ...prev,
              [stageKey]: {
                ...(prev[stageKey] || {}),
                status: "active",
                startedAt: Date.now(),
                message: data.message,
                demoMode: data.demoMode,
              },
            }));
          },
          onToken: (data) => {
            if (data?.delta) {
              setStreamedTokens((prev) => prev + data.delta);
            }
          },
          onStageComplete: (data) => {
            const stageKey = data?.stage;
            if (!stageKey) return;
            const stageData = data.data || {};
            setStages((prev) => ({
              ...prev,
              [stageKey]: {
                ...(prev[stageKey] || {}),
                status: "done",
                latencyMs: data.latencyMs,
                modelUsed: data.modelUsed,
                usedFallback: data.usedFallback,
                fallbackReason: data.fallbackReason || null,
                repaired: data.repaired,
                ...stageData,
              },
            }));

            if (
              !effectiveDemoMode &&
              data.usedFallback &&
              data.fallbackReason &&
              !fallbackToastedRef.current
            ) {
              fallbackToastedRef.current = true;
              addToast({
                title: `${aiMode === "cloud" ? "Cloud LLM" : "LLM"} fell back to rule-based mode`,
                description: data.fallbackReason,
                variant: "warn",
                durationMs: 6500,
              });
            }

            if (stageKey === "PATCH" && stageData.patchResult) {
              setOriginalCode(stageData.patchResult.originalCode || "");
              setProposedPatch(stageData.patchResult.proposedPatch || "");
              setVerificationCmds(stageData.patchResult.verificationCommands || ["sandbox:verify"]);
            }
            if (stageKey === "SANDBOX" && stageData.verificationResult) {
              setSandboxResult(stageData.verificationResult);
            }
          },
          onSandboxStdout: (data) => {
            if (data?.chunk) {
              setSandboxStdout((prev) => prev + data.chunk);
            }
          },
          onSandboxResult: (data) => {
            if (data?.result) {
              setSandboxResult(data.result);
              addToast({
                title: data.result.success
                  ? "Sandbox verification passed"
                  : "Sandbox verification failed",
                description: data.result.message || `Exited with status ${data.result.exitCode}.`,
                variant: data.result.success ? "success" : "error",
              });
            }
          },
          onPipelineComplete: (data) => {
            const incident = data?.incident;
            if (incident) {
              setCompletedIncident(incident);
              setLastIncident(incident);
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
              setStages((prev) => ({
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
        controller.signal,
        byokHeaders
      );
    } catch (err) {
      if (err?.name !== "AbortError" && err?.code !== "REQUEST_ABORTED") {
        setError(
          err?.message ||
            "Streaming failed. Ensure the backend is running or enable Demo Mode."
        );
      }
    } finally {
      abortControllerRef.current = null;
      setAnalyzing(false);
      setActiveStage(null);
      setActivePipelineRunning(false);
    }
  };

  const handleRerunSandbox = async (command) => {
    const incidentId = completedIncident?._id;
    if (!incidentId) return;
    setIsRerunningSandbox(true);
    setSandboxError("");
    setSandboxStdout("");
    try {
      const data = await verifyIncidentPatch(incidentId, command);
      if (data?.verification) {
        setSandboxResult(data.verification);
        addToast({
          title: data.verification.success
            ? "Sandbox verification passed"
            : "Sandbox verification failed",
          description: data.verification.message || `Command exited with code ${data.verification.exitCode}.`,
          variant: data.verification.success ? "success" : "error",
        });
        setStages((prev) => ({
          ...prev,
          SANDBOX: {
            ...(prev.SANDBOX || {}),
            status: "done",
            latencyMs: data.verification.durationMs,
            verificationResult: data.verification,
          },
        }));
      }
      if (data?.incident) {
        setCompletedIncident(data.incident);
        setLastIncident(data.incident);
      }
    } catch (err) {
      setSandboxError(err?.message || "Sandbox verification failed.");
    } finally {
      setIsRerunningSandbox(false);
    }
  };

  const orbMode = computeOrbMode({
    analyzing,
    activeStage,
    sandboxResult,
    completedIncident,
  });

  const statusText = analyzing
    ? activeStage === "PATCH"
      ? "Synthesizing code patch…"
      : activeStage === "SANDBOX"
      ? "Running isolated sandbox checks…"
      : "Analyzing stack frames…"
    : sandboxResult?.success
    ? "Patch verified in sandbox"
    : completedIncident
    ? "Diagnostic run complete"
    : "Ready for log ingestion";

  return (
    <>
      <Head>
        <title>Operator Console — Resilify AI</title>
        <meta
          name="description"
          content="Stream 4-stage SRE diagnostics, inspect live diffs, and run isolated sandbox verification over SSE."
        />
      </Head>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* ── Compact Workspace Header ─────────────────────────────────────── */}
        <section className="rounded-2xl border border-subtle bg-surface px-4 sm:px-5 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4 shadow-calm">
          {/* Left: Docked LuminousHalo Orb + Live Status */}
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-full overflow-hidden border border-subtle flex-shrink-0 bg-canvas">
              <ErrorBoundary
                compact
                fallback={
                  <div
                    aria-hidden="true"
                    className="w-full h-full rounded-full bg-gradient-to-tr from-accent-secondary/35 to-accent-primary/35"
                  />
                }
              >
                <LuminousHalo variant="orb" mode={orbMode} className="w-full h-full" />
              </ErrorBoundary>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display font-medium text-lg tracking-[-0.02em] text-ink-primary truncate">
                  Operator Console
                </h1>
                <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full border border-subtle bg-elevated/70 text-ink-secondary">
                  {orbMode}
                </span>
                <span
                  style={{
                    borderColor: "var(--ai-border-tint)",
                    backgroundColor: "var(--ai-accent-soft)",
                  }}
                  className="inline-flex items-center gap-1 font-mono text-[10px] px-2 py-0.5 rounded-full border text-ink-primary"
                >
                  {demoMode || effectiveRuntimeMode === "demo" ? (
                    <Sparkles className="w-3 h-3" style={{ color: "var(--ai-accent)" }} />
                  ) : effectiveRuntimeMode === "cloud" ? (
                    <Cloud className="w-3 h-3" style={{ color: "var(--ai-accent)" }} />
                  ) : (
                    <Cpu className="w-3 h-3" style={{ color: "var(--ai-accent)" }} />
                  )}
                  {demoMode ? "Demo Mode" : providerLabel}
                </span>
              </div>
              <p className="text-xs text-ink-secondary truncate mt-0.5">{statusText}</p>
            </div>
          </div>

          {/* Right: Model Selector + Demo Toggle + Sample Crash + Stop Run */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Dynamic Provider Model Selector */}
            <div className="relative inline-flex items-center">
              {aiMode === "cloud" ? (
                <Cloud className="w-3.5 h-3.5 absolute left-3 pointer-events-none" style={{ color: "var(--ai-accent)" }} />
              ) : (
                <Cpu className="w-3.5 h-3.5 absolute left-3 pointer-events-none" style={{ color: "var(--ai-accent)" }} />
              )}
              <select
                aria-label="Active AI model"
                value={activeSelectModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                disabled={analyzing || demoMode}
                className="h-9 pl-8 pr-7 rounded-full border border-subtle bg-elevated/60 hover:border-subtle-hover font-mono text-[11px] text-ink-primary appearance-none focus:outline-none focus:border-accent-secondary max-w-[240px] truncate disabled:opacity-60"
              >
                {modelOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-ink-secondary absolute right-2.5 pointer-events-none" />
            </div>

            {aiMode === "cloud" && !hasSessionByok && !serverCloudConfigured && (
              <button
                type="button"
                onClick={openCloudPopover}
                className="h-9 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 text-ink-primary transition-colors"
                style={{
                  borderColor: "var(--ai-border-tint)",
                  backgroundColor: "var(--ai-accent-soft)",
                }}
              >
                <KeyRound className="w-3.5 h-3.5" style={{ color: "var(--ai-accent)" }} />
                Add Cloud Key
              </button>
            )}

            {/* Load Sample Crash Dropdown */}
            <div className="relative inline-flex items-center">
              <select
                aria-label="Load sample crash log"
                value=""
                onChange={(e) => {
                  const found = presets.find((p) => p.id === e.target.value);
                  if (found) applyPreset(found);
                }}
                disabled={analyzing || presets.length === 0}
                className="h-9 pl-3.5 pr-7 rounded-full border border-subtle bg-elevated/60 hover:border-subtle-hover text-xs font-medium text-ink-primary appearance-none focus:outline-none focus:border-accent-secondary disabled:opacity-50"
              >
                <option value="" disabled>
                  Load Sample Crash…
                </option>
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.category || p.label} ({p.serviceName})
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-ink-secondary absolute right-2.5 pointer-events-none" />
            </div>

            {/* Demo Mode Toggle */}
            <button
              type="button"
              role="switch"
              aria-checked={demoMode}
              onClick={() => {
                userToggledDemoRef.current = true;
                setDemoMode((v) => !v);
              }}
              disabled={analyzing}
              title={
                noLiveLlmAvailable
                  ? "No live Ollama or Cloud LLM configured — Demo Mode streams all 4 SSE stages & real sandbox checks"
                  : "Toggle deterministic offline-safe Demo Mode"
              }
              className={`h-9 px-3.5 rounded-full border text-xs font-medium inline-flex items-center gap-2 transition-colors disabled:opacity-60 ${
                demoMode
                  ? "border-accent-primary/45 bg-accent-primary/12 text-ink-primary"
                  : "border-subtle bg-elevated/50 text-ink-secondary hover:text-ink-primary"
              }`}
            >
              <Sparkles
                className={`w-3.5 h-3.5 ${
                  demoMode ? "text-accent-primary" : "text-ink-secondary"
                }`}
              />
              <span>Demo Mode</span>
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  demoMode ? "bg-accent-primary" : "bg-ink-secondary/40"
                }`}
              />
            </button>

            {/* Live Stop Run Button */}
            {analyzing && (
              <button
                type="button"
                onClick={handleStopRun}
                className="btn-danger h-9 px-4 rounded-full text-xs inline-flex items-center gap-1.5"
              >
                <Square className="w-3 h-3 fill-current" />
                Stop Run
              </button>
            )}
          </div>
        </section>

        {/* Quiet Auto-Suggested Demo Mode Notice when no live provider is configured */}
        {noLiveLlmAvailable && demoMode && (
          <div className="px-4 py-2.5 rounded-xl border border-subtle bg-surface/70 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
            <span>
              Neither local Ollama nor a Cloud LLM API key is configured — <strong className="text-ink-primary font-medium">Demo Mode</strong> is active so you can stream all 4 SSE stages and real sandbox assertions immediately.
            </span>
            <Link href="/sandbox" className="font-mono text-[11px] text-accent-secondary hover:underline">
              Open Sandbox Studio →
            </Link>
          </div>
        )}

        {/* ── Tablet / Mobile Segmented Tab Bar (< 1024px) ─────────────────── */}
        <div
          role="tablist"
          aria-label="Console workspace panes"
          className="lg:hidden grid grid-cols-4 gap-1 p-1 rounded-2xl border border-subtle bg-surface"
        >
          {MOBILE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = mobileTab === tab.id;
            const hasActivity =
              (tab.id === "pipeline" && analyzing) ||
              (tab.id === "diff" && Boolean(proposedPatch)) ||
              (tab.id === "sandbox" && Boolean(sandboxResult || sandboxStdout));
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setMobileTab(tab.id)}
                className={`relative flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-medium transition-colors ${
                  active
                    ? "bg-elevated text-ink-primary"
                    : "text-ink-secondary hover:text-ink-primary"
                }`}
              >
                <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                <span className="truncate">{tab.label}</span>
                {hasActivity && (
                  <span className="w-1.5 h-1.5 rounded-full bg-accent-primary flex-shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        {/* ── Main 2-Column Split Workspace (Desktop) / Tabbed (Mobile) ────── */}
        <ErrorBoundary
          title="Console workspace interrupted"
          description="An unexpected UI error occurred inside the diagnostic console."
          onReset={resetRunState}
        >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN: Log Ingestion + Live 4-Stage Pipeline Stepper */}
          <div className="lg:col-span-5 space-y-6 min-w-0">
            {/* Log Ingestion Card */}
            <div className={`${mobileTab === "logs" ? "block" : "hidden lg:block"}`}>
              <div className="rounded-2xl border border-subtle bg-surface p-5 shadow-calm">
                <form onSubmit={handleRunDiagnostics} id="analyze-form" className="space-y-4">
                  <div>
                    <label
                      htmlFor="service-name"
                      className="block font-mono text-[10px] uppercase tracking-[0.14em] text-ink-secondary mb-1.5"
                    >
                      Service Name
                    </label>
                    <input
                      id="service-name"
                      type="text"
                      value={serviceName}
                      onChange={(e) => setServiceName(e.target.value)}
                      className="input-field text-sm"
                      placeholder="payment-service, order-service, inventory-service…"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="log-input"
                        className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-secondary"
                      >
                        Crash Log / Stack Trace
                      </label>
                      {rawLog && !analyzing && (
                        <button
                          type="button"
                          onClick={() => {
                            setRawLog("");
                            setServiceName("");
                            resetRunState();
                          }}
                          className="text-[11px] text-ink-secondary hover:text-ink-primary transition-colors"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <textarea
                      ref={logInputRef}
                      id="log-input"
                      value={rawLog}
                      onChange={(e) => setRawLog(e.target.value)}
                      rows={9}
                      className="input-field terminal resize-y text-xs"
                      placeholder="Paste raw stack trace or load a curated crash preset below…"
                    />
                  </div>

                  {/* Quick Sample Crash Pills */}
                  {presets.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {presets.map((preset) => (
                        <button
                          key={preset.id}
                          id={`preset-${preset.id}`}
                          type="button"
                          disabled={analyzing}
                          onClick={() => applyPreset(preset)}
                          className="px-2.5 py-1 rounded-full border border-subtle bg-elevated/55 hover:border-subtle-hover text-[11px] text-ink-secondary hover:text-ink-primary transition-colors disabled:opacity-50"
                        >
                          {preset.category || preset.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {error && (
                    <div
                      role="alert"
                      className="p-3 rounded-xl bg-status-error/12 border border-status-error/30 text-status-error text-xs leading-relaxed"
                    >
                      {error}
                    </div>
                  )}

                  <button
                    id="run-analysis-btn"
                    type="submit"
                    disabled={analyzing}
                    className="btn-contrast w-full h-10 text-xs sm:text-[13px] inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {analyzing ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        Streaming 4-Stage Pipeline…
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        Run Diagnostic Pipeline
                      </>
                    )}
                  </button>
                </form>
              </div>
            </div>

            {/* Live 4-Stage SSE Pipeline Stepper */}
            <div className={`${mobileTab === "pipeline" ? "block" : "hidden lg:block"}`}>
              <PipelineStepper
                stages={stages}
                selectedStage={selectedStage}
                onSelectStage={setSelectedStage}
                streamedTokens={streamedTokens}
                demoMode={demoMode}
              />

              {completedIncident?._id && completedIncident?.persisted !== false && (
                <div className="mt-3 flex justify-end">
                  <Link
                    href={`/incidents/${completedIncident._id}`}
                    className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink-primary transition-colors"
                  >
                    Inspect full incident record
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: Stage Inspector + Code Diff Studio + Sandbox Terminal */}
          <div className="lg:col-span-7 space-y-6 min-w-0">
            {/* Active Stage Inspector (shown on Desktop & Mobile Pipeline tab) */}
            <div className={`${mobileTab === "pipeline" ? "block" : "hidden lg:block"}`}>
              <StageInspectorPanel
                selectedStage={selectedStage}
                stages={stages}
                streamedTokens={streamedTokens}
                analyzing={analyzing}
                completedIncident={completedIncident}
              />
            </div>

            {/* Dual-Theme Interactive Code Diff Studio */}
            <div className={`${mobileTab === "diff" ? "block" : "hidden lg:block"}`}>
              {proposedPatch ? (
                <CodeDiffViewer
                  original={originalCode}
                  proposed={proposedPatch}
                  filename={completedIncident?.parsedData?.filePath || "patch.js"}
                />
              ) : (
                <div className="rounded-2xl border border-subtle bg-surface p-6 text-center shadow-calm">
                  <Code2 className="w-5 h-5 mx-auto mb-2 text-ink-secondary/70" strokeWidth={1.6} />
                  <p className="text-xs font-medium text-ink-primary">Code Diff Studio</p>
                  <p className="text-xs text-ink-secondary mt-1">
                    Synthesized Split &amp; Unified diffs with syntax highlighting will render here after Stage 03 completes.
                  </p>
                </div>
              )}
            </div>

            {/* Streaming Sandbox Terminal */}
            <div className={`${mobileTab === "sandbox" ? "block" : "hidden lg:block"}`}>
              <SandboxTerminal
                streamingOutput={sandboxStdout}
                result={sandboxResult}
                isRunning={
                  isRerunningSandbox ||
                  (analyzing && activeStage === "SANDBOX")
                }
                suggestedCommands={verificationCmds}
                canRerun={Boolean(
                  completedIncident?._id && completedIncident?.persisted !== false && !analyzing
                )}
                onRerun={handleRerunSandbox}
                error={sandboxError}
              />
            </div>
          </div>
        </div>
        </ErrorBoundary>
      </main>
    </>
  );
}
