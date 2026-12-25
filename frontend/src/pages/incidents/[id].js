/**
 * Resilify AI — Incident Detail Inspector (/incidents/[id]) — Phase 5
 *
 * Displays all Phase 2 persisted fields:
 * - `affectedFunction`, `fixHint`, `verificationCommands`, `verificationResult`,
 *   `stageLatencies`, `modelUsed`, `usedFallback`, `demoMode`
 * - Dual-theme PrismJS `CodeDiffViewer` (Split/Unified + Copy Unified Diff)
 * - Streaming/persisted `SandboxTerminal` with "Re-run Sandbox Verification"
 * - Quick "Replay in Console" button passing the log directly to `/console`
 */
import Head from "next/head";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import {
  ArrowLeft,
  Trash2,
  RotateCcw,
  Lightbulb,
  Cpu,
  Clock,
  Sparkles,
  FileCode2,
} from "lucide-react";
import {
  getIncidentById,
  updateIncidentStatus,
  deleteIncidentById,
  verifyIncidentPatch,
  getStoredToken,
} from "../../services/api";
import { useAppStore } from "../../store/useAppStore";
import CodeDiffViewer from "../../components/CodeDiffViewer";
import SandboxTerminal from "../../components/SandboxTerminal";

const STATUSES = ["OPEN", "INVESTIGATING", "RESOLVED", "IGNORED"];

const SEVERITY_BADGE = {
  CRITICAL: "badge-critical",
  HIGH: "badge-high",
  MEDIUM: "badge-medium",
  LOW: "badge-low",
};

function formatMs(ms) {
  if (typeof ms !== "number" || ms <= 0) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export default function IncidentDetailPage() {
  const router = useRouter();
  const queryId = Array.isArray(router.query.id) ? router.query.id[0] : router.query.id;
  const fallbackPathId =
    typeof window !== "undefined"
      ? window.location.pathname.match(/^\/incidents\/([a-fA-F0-9]{24})\/?$/)?.[1] || null
      : null;
  const id = queryId || fallbackPathId;
  const setPendingPreset = useAppStore((s) => s.setPendingPreset);
  const addToast = useAppStore((s) => s.addToast);

  const [incident, setIncident] = useState(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [terminalOutput, setTerminalOutput] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return undefined;
    const token = getStoredToken();
    if (!token) {
      router.push("/login");
      return undefined;
    }

    let active = true;
    setLoading(true);
    getIncidentById(id)
      .then((res) => {
        if (!active) return;
        setIncident(res?.data || null);
        if (res?.data?.verificationResult) {
          setTerminalOutput(res.data.verificationResult);
        }
      })
      .catch(() => {
        if (active) router.push("/incidents");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, router]);

  const handleRunVerification = async (command = "sandbox:verify") => {
    setIsVerifying(true);
    setError("");
    try {
      const data = await verifyIncidentPatch(id, command);
      if (data?.success) {
        setTerminalOutput(data.verification);
        if (data.incident) setIncident(data.incident);
        if (data.verification) {
          addToast({
            title: data.verification.success
              ? "Sandbox verification passed"
              : "Sandbox verification failed",
            description: data.verification.message || `Exit code ${data.verification.exitCode}.`,
            variant: data.verification.success ? "success" : "error",
          });
        }
      }
    } catch (err) {
      setError(err?.message || "Sandbox verification failed.");
    } finally {
      setIsVerifying(false);
    }
  };

  const handleUpdateStatus = async (newStatus) => {
    setUpdating(true);
    setError("");
    try {
      const data = await updateIncidentStatus(id, newStatus);
      if (data?.data) setIncident(data.data);
    } catch (err) {
      setError(err?.message || "Failed to update incident status.");
    } finally {
      setUpdating(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm("Delete this incident? This cannot be undone.")) return;
    setDeleting(true);
    setError("");
    try {
      await deleteIncidentById(id);
      router.push("/incidents");
    } catch (err) {
      setError(err?.message || "Failed to delete incident.");
      setDeleting(false);
    }
  };

  const handleReplayInConsole = () => {
    if (!incident) return;
    setPendingPreset({
      id: `replay-${incident._id}`,
      label: incident.title,
      serviceName: incident.serviceName,
      log: incident.rawLog,
    });
    router.push("/console");
  };

  if (loading) {
    return (
      <main className="flex-1 px-4 sm:px-6 lg:px-8 py-8 max-w-5xl w-full mx-auto space-y-5">
        <div className="skeleton h-4 w-32" />
        <div className="skeleton h-10 w-2/3" />
        <div className="grid md:grid-cols-3 gap-4">
          <div className="skeleton h-28" />
          <div className="skeleton h-28" />
          <div className="skeleton h-28" />
        </div>
        <div className="skeleton h-64" />
        <div className="skeleton h-48" />
      </main>
    );
  }

  const latencies = incident?.stageLatencies || {};
  const latencyMetrics = [
    { label: "Parser", value: latencies.parserMs },
    { label: "Root Cause", value: latencies.rcaMs },
    { label: "Patch", value: latencies.patchMs },
    { label: "Sandbox", value: latencies.sandboxMs },
    { label: "Total", value: latencies.totalMs },
  ];

  return (
    <>
      <Head>
        <title>{incident?.title || "Incident"} — Resilify AI</title>
        <meta name="description" content={`Resilify AI incident report: ${incident?.title}`} />
      </Head>

      <main className="flex-1 px-4 sm:px-6 lg:px-8 py-8 max-w-5xl w-full mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/incidents"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink-primary transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Incidents
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReplayInConsole}
              className="btn-glass inline-flex items-center gap-1.5 text-xs px-3.5 py-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5 text-accent-secondary" />
              Replay in Console
            </button>
            <button
              id="delete-incident-btn"
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="btn-danger inline-flex items-center gap-1.5 text-xs py-1.5 px-3.5 rounded-full"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {deleting ? "Deleting…" : "Delete"}
            </button>
          </div>
        </div>

        {/* Title & Provenance Strip */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold ${
                SEVERITY_BADGE[incident?.severity] || "badge-medium"
              }`}
            >
              {incident?.severity}
            </span>
            <span className="font-mono text-xs text-ink-secondary">
              {incident?.serviceName}
            </span>
            {incident?.modelUsed && (
              <span className="inline-flex items-center gap-1 font-mono text-[11px] px-2.5 py-0.5 rounded-full border border-subtle bg-surface text-ink-secondary">
                <Cpu className="w-3 h-3 text-accent-secondary" />
                {incident.modelUsed}
              </span>
            )}
            {incident?.demoMode && (
              <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full border border-accent-primary/30 bg-accent-primary/10 text-accent-primary">
                <Sparkles className="w-3 h-3" />
                Demo Mode
              </span>
            )}
            {incident?.usedFallback && !incident?.demoMode && (
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-status-warn/15 text-status-warn">
                Rule Fallback
              </span>
            )}
          </div>

          <h1 className="font-display font-medium text-2xl sm:text-3xl tracking-[-0.02em] text-ink-primary">
            {incident?.title}
          </h1>

          <p className="text-xs text-ink-secondary">
            Created {incident?.createdAt ? new Date(incident.createdAt).toLocaleString() : "—"}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-status-error/12 border border-status-error/30 text-status-error text-sm"
          >
            {error}
          </div>
        )}

        {/* Lifecycle Status Controls */}
        <div className="rounded-2xl border border-subtle bg-surface p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-calm">
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-secondary">
            Lifecycle Status
          </span>
          <div className="flex flex-wrap gap-2">
            {STATUSES.map((s) => (
              <button
                key={s}
                id={`status-${s.toLowerCase()}-btn`}
                type="button"
                onClick={() => handleUpdateStatus(s)}
                disabled={updating || incident?.status === s}
                className={`text-xs px-3.5 py-1.5 rounded-full font-medium transition-colors ${
                  incident?.status === s
                    ? "btn-contrast"
                    : "border border-subtle bg-elevated/55 text-ink-secondary hover:text-ink-primary"
                } disabled:opacity-75`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Diagnostic Summary Grid (Error Type, Affected Function, Confidence) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-subtle bg-surface p-5 shadow-calm">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-secondary mb-2">
              Error Classification
            </p>
            <p className="font-mono text-sm font-semibold text-status-warn">
              {incident?.parsedData?.errorType || "—"}
            </p>
            <p className="font-mono text-[11px] text-ink-secondary mt-1.5 break-all">
              {incident?.parsedData?.filePath || "unknown"}:{incident?.parsedData?.lineNumber ?? 0}
            </p>
          </div>

          <div className="rounded-2xl border border-subtle bg-surface p-5 shadow-calm">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-secondary mb-2">
              Affected Function
            </p>
            <p className="font-mono text-sm font-medium text-ink-primary break-all">
              {incident?.affectedFunction || "unknown"}
            </p>
            {incident?.verificationCommands?.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {incident.verificationCommands.map((cmd, idx) => (
                  <code
                    key={`${cmd}-${idx}`}
                    className="font-mono text-[10px] px-2 py-0.5 rounded bg-elevated border border-subtle text-ink-secondary"
                  >
                    {cmd}
                  </code>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-subtle bg-surface p-5 shadow-calm">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-secondary mb-2">
              AI Confidence
            </p>
            <p className="font-display text-3xl font-medium text-accent-secondary">
              {incident?.confidenceScore ?? 0}
              <span className="text-sm text-ink-secondary font-normal ml-0.5">%</span>
            </p>
            <div className="mt-2.5 h-1.5 rounded-full bg-elevated overflow-hidden">
              <div
                className="h-full rounded-full bg-accent-secondary"
                style={{ width: `${Math.min(100, Math.max(0, incident?.confidenceScore || 0))}%` }}
              />
            </div>
          </div>
        </div>

        {/* Stage Latencies Telemetry Strip */}
        {latencyMetrics.some((m) => typeof m.value === "number" && m.value > 0) && (
          <div className="rounded-2xl border border-subtle bg-surface px-5 py-4 shadow-calm">
            <div className="flex items-center gap-2 mb-3">
              <Clock className="w-3.5 h-3.5 text-accent-primary" />
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-secondary">
                Persisted Stage Latencies
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {latencyMetrics.map((m) => (
                <div
                  key={m.label}
                  className="rounded-xl border border-subtle bg-elevated/40 px-3 py-2"
                >
                  <p className="text-[11px] text-ink-secondary">{m.label}</p>
                  <p className="font-mono text-sm font-medium text-ink-primary mt-0.5">
                    {formatMs(m.value)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Root Cause & Actionable Fix Hint */}
        {(incident?.rootCause || incident?.fixHint) && (
          <div className="rounded-2xl border border-subtle bg-surface p-5 space-y-4 shadow-calm">
            {incident?.rootCause && (
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-secondary mb-2">
                  Root Cause Analysis
                </p>
                <p className="text-sm text-ink-primary leading-relaxed">{incident.rootCause}</p>
              </div>
            )}

            {incident?.fixHint && (
              <div className="rounded-xl border border-accent-primary/25 bg-accent-primary/[0.07] px-4 py-3 flex items-start gap-2.5">
                <Lightbulb className="w-4 h-4 text-accent-primary flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-accent-primary mb-0.5">
                    Remediation Hint
                  </p>
                  <p className="text-xs sm:text-sm text-ink-primary leading-relaxed">
                    {incident.fixHint}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Dual-Theme PrismJS Code Diff Viewer */}
        {incident?.proposedPatch && (
          <CodeDiffViewer
            original={incident.originalCode || ""}
            proposed={incident.proposedPatch}
            filename={incident?.parsedData?.filePath || "patch.js"}
          />
        )}

        {/* Persisted & Re-Runnable Sandbox Verification Terminal */}
        <SandboxTerminal
          result={terminalOutput}
          isRunning={isVerifying}
          suggestedCommands={incident?.verificationCommands || []}
          canRerun={Boolean(incident?._id)}
          onRerun={handleRunVerification}
          title="Isolated Sandbox Verification"
        />

        {/* Raw Stack Trace */}
        <div className="rounded-2xl border border-subtle bg-surface p-5 shadow-calm">
          <div className="flex items-center gap-2 mb-3">
            <FileCode2 className="w-3.5 h-3.5 text-ink-secondary" />
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-secondary">
              Raw Log Input
            </p>
          </div>
          <pre className="terminal text-xs text-ink-primary whitespace-pre-wrap surface-code rounded-xl p-4 max-h-64 overflow-y-auto">
            {incident?.rawLog}
          </pre>
        </div>
      </main>
    </>
  );
}
