/**
 * Resilify AI — Isolated Sandbox Verification Studio (/sandbox) — Phase 5
 *
 * Dedicated studio to inspect persisted or latest synthesized patches side-by-side
 * and trigger allowlisted sandbox verification runs (`POST /api/incidents/:id/verify`).
 */
import Head from "next/head";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  FlaskConical,
  ArrowRight,
  CheckCircle2,
  XCircle,
  Clock,
  Lightbulb,
  LogIn,
} from "lucide-react";
import {
  getIncidents,
  getIncidentById,
  verifyIncidentPatch,
  getStoredToken,
} from "../services/api";
import { useAppStore } from "../store/useAppStore";
import CodeDiffViewer from "../components/CodeDiffViewer";
import SandboxTerminal from "../components/SandboxTerminal";

export default function SandboxStudioPage() {
  const lastIncident = useAppStore((s) => s.lastIncident);
  const addToast = useAppStore((s) => s.addToast);
  const [hasToken, setHasToken] = useState(true);
  const [incidents, setIncidents] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [activeIncident, setActiveIncident] = useState(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setHasToken(false);
      setLoadingList(false);
      if (lastIncident) {
        setActiveIncident(lastIncident);
        setVerifyResult(lastIncident.verificationResult || null);
      }
      return undefined;
    }

    let active = true;
    getIncidents({ limit: 20 })
      .then((res) => {
        if (!active) return;
        const rows = res?.data || [];
        setIncidents(rows);
        const preferred =
          (lastIncident?._id && rows.find((r) => r._id === lastIncident._id)?._id) ||
          rows[0]?._id ||
          "";
        if (preferred) {
          setSelectedId(preferred);
        } else if (lastIncident) {
          setActiveIncident(lastIncident);
          setVerifyResult(lastIncident.verificationResult || null);
        }
      })
      .catch((err) => {
        if (active) setError(err?.message || "Unable to load incidents for sandbox studio.");
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });

    return () => {
      active = false;
    };
  }, [lastIncident]);

  useEffect(() => {
    if (!selectedId || !hasToken) return undefined;

    let active = true;
    setLoadingDetail(true);
    setError("");
    getIncidentById(selectedId)
      .then((res) => {
        if (!active) return;
        const inc = res?.data || null;
        setActiveIncident(inc);
        setVerifyResult(inc?.verificationResult || null);
      })
      .catch((err) => {
        if (active) setError(err?.message || "Failed to load incident patch details.");
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });

    return () => {
      active = false;
    };
  }, [selectedId, hasToken]);

  const handleRerunVerification = async (command) => {
    if (!activeIncident?._id) return;
    setIsVerifying(true);
    setError("");
    try {
      const data = await verifyIncidentPatch(activeIncident._id, command);
      if (data?.verification) {
        setVerifyResult(data.verification);
        addToast({
          title: data.verification.success
            ? "Sandbox verification passed"
            : "Sandbox verification failed",
          description: data.verification.message || `Command exited with code ${data.verification.exitCode}.`,
          variant: data.verification.success ? "success" : "error",
        });
      }
      if (data?.incident) {
        setActiveIncident(data.incident);
        setIncidents((prev) =>
          prev.map((item) =>
            item._id === data.incident._id
              ? { ...item, status: data.incident.status, verificationResult: data.verification }
              : item
          )
        );
      }
    } catch (err) {
      setError(err?.message || "Sandbox execution failed.");
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <>
      <Head>
        <title>Sandbox Studio — Resilify AI</title>
        <meta
          name="description"
          content="Verify AI-synthesized patches in an isolated allowlisted Node sandbox with V8 syntax checks and real assertions."
        />
      </Head>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-secondary mb-1.5">
              Isolated Execution Environment
            </p>
            <h1 className="font-display font-medium text-2xl sm:text-3xl tracking-[-0.025em] text-ink-primary">
              Sandbox Verification Studio
            </h1>
            <p className="text-sm text-ink-secondary mt-1">
              Run allowlisted V8 syntax checks and Node assertions (`shell: false`, 32KB output cap) against synthesized patches.
            </p>
          </div>

          <Link
            href="/console"
            className="btn-contrast inline-flex items-center gap-2 text-xs px-4 py-2.5 self-start sm:self-auto"
          >
            New Diagnostic Run
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {!hasToken && !activeIncident ? (
          <div className="rounded-2xl border border-subtle bg-surface p-10 text-center space-y-4 shadow-calm">
            <FlaskConical className="w-7 h-7 mx-auto text-accent-primary" strokeWidth={1.6} />
            <div>
              <h2 className="font-display font-medium text-lg text-ink-primary">
                Sign in to verify persisted incident patches
              </h2>
              <p className="text-sm text-ink-secondary mt-1 max-w-md mx-auto">
                Authenticate to browse your incident history and re-run allowlisted verification suites on demand.
              </p>
            </div>
            <div className="flex justify-center gap-3 pt-1">
              <Link href="/login" className="btn-contrast inline-flex items-center gap-1.5 text-xs px-5 py-2.5">
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </Link>
              <Link href="/console" className="btn-glass inline-flex items-center text-xs px-5 py-2.5">
                Open Console
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Selector Column */}
            <aside className="lg:col-span-4 rounded-2xl border border-subtle bg-surface overflow-hidden shadow-calm">
              <div className="px-4 py-3 border-b border-subtle bg-elevated/40 flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-secondary">
                  Select Incident Patch
                </span>
                <span className="font-mono text-[10px] text-ink-secondary">
                  {incidents.length} loaded
                </span>
              </div>

              {loadingList ? (
                <div className="p-4 space-y-2.5">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="skeleton h-14" />
                  ))}
                </div>
              ) : incidents.length === 0 ? (
                <div className="p-6 text-center text-xs text-ink-secondary space-y-2">
                  <p>No persisted incidents found yet.</p>
                  <Link href="/console" className="text-accent-primary hover:underline inline-block">
                    Generate your first patch in Console →
                  </Link>
                </div>
              ) : (
                <div className="divide-y divide-border-subtle max-h-[540px] overflow-y-auto">
                  {incidents.map((item) => {
                    const selected = item._id === selectedId;
                    const verified = item.verificationResult;
                    return (
                      <button
                        key={item._id}
                        type="button"
                        onClick={() => setSelectedId(item._id)}
                        className={`w-full text-left px-4 py-3.5 transition-colors relative ${
                          selected ? "bg-elevated/80" : "hover:bg-elevated/40"
                        }`}
                      >
                        {selected && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-2 bottom-2 w-[2px] rounded-r bg-accent-primary"
                          />
                        )}
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-medium text-ink-primary line-clamp-1">
                            {item.title}
                          </p>
                          {verified ? (
                            verified.success ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-accent-primary flex-shrink-0 mt-0.5" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-status-error flex-shrink-0 mt-0.5" />
                            )
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-ink-secondary/60 flex-shrink-0 mt-0.5" />
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-1.5 font-mono text-[10px] text-ink-secondary">
                          <span className="truncate">{item.serviceName}</span>
                          <span>·</span>
                          <span>{item.severity}</span>
                          <span>·</span>
                          <span>{item.status}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </aside>

            {/* Right Studio Pane */}
            <div className="lg:col-span-8 space-y-6 min-w-0">
              {loadingDetail ? (
                <div className="space-y-4">
                  <div className="skeleton h-64" />
                  <div className="skeleton h-48" />
                </div>
              ) : activeIncident ? (
                <>
                  {activeIncident.fixHint && (
                    <div className="rounded-2xl border border-subtle bg-surface px-4 py-3.5 flex items-start gap-3">
                      <Lightbulb className="w-4 h-4 text-accent-primary flex-shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="font-mono text-[10px] uppercase tracking-wider text-ink-secondary">
                          Remediation Context · {activeIncident.affectedFunction || activeIncident.serviceName}
                        </p>
                        <p className="text-xs text-ink-primary mt-1 leading-relaxed">
                          {activeIncident.fixHint}
                        </p>
                      </div>
                    </div>
                  )}

                  {activeIncident.proposedPatch ? (
                    <CodeDiffViewer
                      original={activeIncident.originalCode || ""}
                      proposed={activeIncident.proposedPatch}
                      filename={activeIncident.parsedData?.filePath || "patch.js"}
                    />
                  ) : (
                    <div className="rounded-2xl border border-subtle bg-surface p-6 text-xs text-ink-secondary">
                      This incident does not contain a synthesized code patch.
                    </div>
                  )}

                  <SandboxTerminal
                    result={verifyResult}
                    isRunning={isVerifying}
                    suggestedCommands={activeIncident.verificationCommands || []}
                    canRerun={Boolean(activeIncident._id && activeIncident.persisted !== false)}
                    onRerun={handleRerunVerification}
                    error={error}
                    title={`Sandbox Runner · ${activeIncident.serviceName}`}
                  />
                </>
              ) : (
                <div className="rounded-2xl border border-subtle bg-surface p-10 text-center text-xs text-ink-secondary">
                  Select an incident from the left list to inspect its patch and run sandbox verification.
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </>
  );
}
