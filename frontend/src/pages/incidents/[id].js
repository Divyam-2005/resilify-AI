/**
 * Resilify AI — Incident Detail Page (/incidents/[id])
 * Consolidated api.js, dual-theme CodeDiffViewer, persisted verificationResult, and clean error reporting.
 */
import Head from "next/head";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { ArrowLeft, Trash2, FlaskConical } from "lucide-react";
import {
  getIncidentById,
  updateIncidentStatus,
  deleteIncidentById,
  verifyIncidentPatch,
  getStoredToken,
} from "../../services/api";
import CodeDiffViewer from "../../components/CodeDiffViewer";

const STATUSES = ["OPEN", "INVESTIGATING", "RESOLVED", "IGNORED"];

export default function IncidentDetailPage() {
  const router = useRouter();
  const { id } = router.query;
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

  const handleRunVerification = async () => {
    setIsVerifying(true);
    setError("");
    try {
      const data = await verifyIncidentPatch(id, "sandbox:verify");
      if (data?.success) {
        setTerminalOutput(data.verification);
        if (data.incident) setIncident(data.incident);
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
      setIncident(data?.data || incident);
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

  const severityColor = {
    CRITICAL: "badge-critical",
    HIGH: "badge-high",
    MEDIUM: "badge-medium",
    LOW: "badge-low",
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center py-24">
        <div className="w-8 h-8 border-2 border-accent-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <>
      <Head>
        <title>{incident?.title || "Incident"} — Resilify AI</title>
        <meta name="description" content={`Resilify AI incident report: ${incident?.title}`} />
      </Head>

      <main className="flex-1 px-4 sm:px-6 py-8 max-w-4xl w-full mx-auto">
        <div className="mb-5">
          <Link
            href="/incidents"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink-primary transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Incidents
          </Link>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-start gap-4 mb-6 justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-ink-primary">
              {incident?.title}
            </h1>
            <p className="text-xs sm:text-sm text-ink-secondary mt-1">
              <span className="font-mono">{incident?.serviceName}</span> · Created{" "}
              {incident?.createdAt ? new Date(incident.createdAt).toLocaleString() : "—"}
              {incident?.modelUsed ? ` · Model: ${incident.modelUsed}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <span
              className={`text-xs px-2.5 py-1 rounded-full font-semibold ${
                severityColor[incident?.severity] || "badge-medium"
              }`}
            >
              {incident?.severity}
            </span>
            <button
              id="delete-incident-btn"
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="btn-danger inline-flex items-center gap-1.5 text-xs py-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {deleting ? "Deleting..." : "Delete"}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 p-3.5 rounded-xl bg-status-error/15 border border-status-error/30 text-status-error text-sm"
          >
            {error}
          </div>
        )}

        {/* Lifecycle Status */}
        <div className="glass-card p-5 mb-5">
          <p className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wider mb-3">
            Lifecycle Status
          </p>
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
                    ? "bg-accent-primary text-canvas font-semibold"
                    : "bg-elevated text-ink-secondary hover:text-ink-primary border border-subtle"
                } disabled:opacity-70`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Raw Log */}
        <div className="glass-card p-5 mb-5">
          <p className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wider mb-3">
            Raw Log Input
          </p>
          <pre className="terminal text-xs text-ink-primary whitespace-pre-wrap surface-code rounded-xl p-4 max-h-60 overflow-y-auto">
            {incident?.rawLog}
          </pre>
        </div>

        {/* Parsed Error & Confidence */}
        <div className="grid md:grid-cols-2 gap-4 mb-5">
          <div className="glass-card p-5">
            <p className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wider mb-2">
              Parsed Error Type
            </p>
            <p className="text-sm font-semibold text-status-warn">
              {incident?.parsedData?.errorType || "—"}
            </p>
            <p className="text-xs font-mono text-ink-secondary mt-1 break-all">
              {incident?.parsedData?.filePath || "unknown"}:{incident?.parsedData?.lineNumber ?? 0}
            </p>
            {incident?.affectedFunction && (
              <p className="text-xs text-ink-secondary mt-1">
                Function: <span className="font-mono text-ink-primary">{incident.affectedFunction}</span>
              </p>
            )}
          </div>
          <div className="glass-card p-5">
            <p className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wider mb-2">
              AI Confidence Score
            </p>
            <p className="font-display text-3xl font-bold text-accent-secondary">
              {incident?.confidenceScore ?? 0}
              <span className="text-sm text-ink-secondary font-normal">%</span>
            </p>
            {incident?.fixHint && (
              <p className="text-xs text-ink-secondary mt-2 leading-relaxed">{incident.fixHint}</p>
            )}
          </div>
        </div>

        {/* Root Cause */}
        {incident?.rootCause && (
          <div className="glass-card p-5 mb-5">
            <p className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wider mb-2">
              Root Cause Analysis
            </p>
            <p className="text-sm text-ink-primary leading-relaxed">{incident.rootCause}</p>
          </div>
        )}

        {/* Dual-Theme Diff Viewer */}
        {incident?.proposedPatch && (
          <div className="mb-5">
            <CodeDiffViewer
              original={incident.originalCode || ""}
              proposed={incident.proposedPatch}
              filename={incident?.parsedData?.filePath || "patch.js"}
            />
          </div>
        )}

        {/* Isolated Sandbox Verification Panel */}
        <div className="glass-card p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 font-mono text-xs text-ink-secondary">
              <FlaskConical className="w-4 h-4 text-accent-primary" />
              $ sandbox:verify (Isolated Patch Verifier)
            </span>
            <button
              type="button"
              onClick={handleRunVerification}
              disabled={isVerifying}
              className="btn-primary text-xs px-4 py-2 disabled:opacity-60"
            >
              {isVerifying ? "Verifying Patch..." : "Run Sandbox Verification"}
            </button>
          </div>

          {terminalOutput ? (
            <div className="space-y-2 overflow-x-auto rounded-xl surface-code p-3.5 font-mono text-xs">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-secondary pb-2 border-b border-subtle">
                <span
                  className={`px-2 py-0.5 rounded-full font-semibold ${
                    terminalOutput.success
                      ? "bg-accent-primary/15 text-accent-primary"
                      : "bg-status-error/15 text-status-error"
                  }`}
                >
                  {terminalOutput.success ? "PASSED" : "FAILED"} (exit {terminalOutput.exitCode})
                </span>
                <span>{terminalOutput.command}</span>
                <span>· {terminalOutput.duration}</span>
              </div>
              <pre className="whitespace-pre-wrap text-ink-primary">
                {terminalOutput.stdout || terminalOutput.stderr}
              </pre>
            </div>
          ) : (
            <p className="font-mono text-xs text-ink-secondary">
              Click &ldquo;Run Sandbox Verification&rdquo; to execute isolated V8 syntax checks and Node assertions against the synthesized patch.
            </p>
          )}
        </div>
      </main>
    </>
  );
}
