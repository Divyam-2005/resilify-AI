/**
 * Resilify AI — Dual-Theme Telemetry & Observability Dashboard (TelemetryDashboard.jsx)
 *
 * Rendered by both `/telemetry` and `/dashboard` for seamless route consistency.
 * - Wired directly to Phase 2 `GET /api/metrics` and `GET /api/metrics/summary`.
 * - 4 SpotlightCard KPIs: MTTD, Sandbox Patch Verification Rate, Total Incidents Resolved,
 *   and Average Stage / Local Model Latency.
 * - Interactive SVG charts wrapped in ErrorBoundary, skeleton loading states, and an
 *   inviting zero-incident empty state launching directly into Console.
 */
import Head from "next/head";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import {
  Clock,
  ShieldCheck,
  CheckCircle2,
  Cpu,
  ArrowRight,
  LogOut,
  Sparkles,
  RefreshCw,
  ChevronRight,
} from "lucide-react";
import {
  getSystemMetrics,
  getMetricsSummary,
  getIncidents,
  getStoredToken,
} from "../services/api";
import { useAppStore } from "../store/useAppStore";
import SpotlightCard from "./SpotlightCard";
import ErrorBoundary from "./ErrorBoundary";
import {
  SeverityDistributionChart,
  ResolutionTrendChart,
  StageLatencyChart,
  formatDurationMs,
} from "./TelemetryCharts";

function KpiCard({ icon: Icon, label, value, sublabel, accentClass }) {
  return (
    <SpotlightCard className="p-5">
      <div className="flex items-center justify-between mb-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-secondary">
          {label}
        </span>
        <Icon className={`w-4 h-4 ${accentClass || "text-ink-secondary"}`} strokeWidth={1.75} />
      </div>
      <p className="font-display font-medium text-2xl sm:text-3xl tracking-[-0.02em] text-ink-primary">
        {value}
      </p>
      {sublabel && <p className="text-xs text-ink-secondary mt-1.5 truncate">{sublabel}</p>}
    </SpotlightCard>
  );
}

export default function TelemetryDashboard() {
  const router = useRouter();
  const user = useAppStore((s) => s.user);
  const clearAuth = useAppStore((s) => s.clearAuth);
  const presets = useAppStore((s) => s.presets);
  const setPendingPreset = useAppStore((s) => s.setPendingPreset);
  const selectedModel = useAppStore((s) => s.selectedModel);

  const [hasToken, setHasToken] = useState(false);
  const [scope, setScope] = useState("workspace"); // "workspace" | "fleet"
  const [userSummary, setUserSummary] = useState(null);
  const [fleetMetrics, setFleetMetrics] = useState(null);
  const [recentIncidents, setRecentIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadTelemetry = async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");

    const token = getStoredToken();
    const authed = Boolean(token);
    setHasToken(authed);
    if (!authed) setScope("fleet");

    try {
      const tasks = [getSystemMetrics().catch(() => null)];
      if (authed) {
        tasks.push(getMetricsSummary().catch(() => null));
        tasks.push(getIncidents({ limit: 5 }).catch(() => null));
      }

      const [fleetRes, summaryRes, incidentsRes] = await Promise.all(tasks);
      setFleetMetrics(fleetRes?.metrics || null);
      if (authed) {
        setUserSummary(summaryRes?.data || null);
        setRecentIncidents(incidentsRes?.data || []);
      }
    } catch (err) {
      setError(err?.message || "Unable to fetch telemetry metrics.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadTelemetry(false);
  }, []);

  const handleLogout = () => {
    clearAuth();
    router.push("/login");
  };

  const handleLaunchSampleCrash = () => {
    const sample = presets?.[0] || null;
    if (sample) {
      setPendingPreset(sample);
    }
    router.push("/console");
  };

  // Resolve active dataset based on chosen scope
  const activeData =
    scope === "workspace" && hasToken && userSummary
      ? {
          total: userSummary.total ?? 0,
          resolved: userSummary.resolved ?? userSummary.byStatus?.RESOLVED ?? 0,
          resolutionRate: userSummary.resolutionRate ?? 0,
          avgPipelineLatencyMs: userSummary.avgPipelineLatencyMs ?? 0,
          sandboxVerificationRate: userSummary.sandboxVerificationRate ?? 0,
          sandboxVerifiedCount: userSummary.sandboxVerifiedCount ?? 0,
          sandboxPassedCount: userSummary.sandboxPassedCount ?? 0,
          avgStageLatencies: userSummary.avgStageLatencies || {},
          bySeverity: userSummary.bySeverity || {},
          resolutionTrend: userSummary.resolutionTrend || [],
          modelBreakdown: userSummary.modelBreakdown || [],
          topServices: userSummary.topServices || [],
        }
      : {
          total: fleetMetrics?.totalIncidents ?? 0,
          resolved: fleetMetrics?.resolvedIncidents ?? 0,
          resolutionRate: fleetMetrics?.resolutionRateNumeric ?? 0,
          avgPipelineLatencyMs: fleetMetrics?.avgPipelineLatencyMs ?? 0,
          sandboxVerificationRate: fleetMetrics?.sandboxVerificationRate ?? 0,
          sandboxVerifiedCount: fleetMetrics?.sandboxVerifiedCount ?? 0,
          sandboxPassedCount: fleetMetrics?.sandboxPassedCount ?? 0,
          avgStageLatencies: fleetMetrics?.avgStageLatencies || {},
          bySeverity: fleetMetrics?.bySeverity || {},
          resolutionTrend: fleetMetrics?.resolutionTrend || [],
          modelBreakdown: fleetMetrics?.modelBreakdown || [],
          topServices: fleetMetrics?.topServices || [],
        };

  const stageValues = [
    activeData.avgStageLatencies.parserMs || 0,
    activeData.avgStageLatencies.rcaMs || 0,
    activeData.avgStageLatencies.patchMs || 0,
    activeData.avgStageLatencies.sandboxMs || 0,
  ].filter((v) => v > 0);
  const avgStageLatencyMs =
    stageValues.length > 0
      ? Math.round(stageValues.reduce((a, b) => a + b, 0) / stageValues.length)
      : 0;

  return (
    <>
      <Head>
        <title>Telemetry &amp; Observability — Resilify AI</title>
        <meta
          name="description"
          content="Resilify AI observability dashboard — MTTD, sandbox verification pass rates, severity breakdown, and local Ollama stage latencies."
        />
      </Head>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-secondary mb-1">
              Observability
            </p>
            <h1 className="font-display font-medium text-2xl sm:text-3xl tracking-[-0.025em] text-ink-primary">
              Telemetry Dashboard
            </h1>
            <p className="text-sm text-ink-secondary mt-1">
              Live MongoDB aggregations across diagnostic speed, sandbox pass rates, and model latencies
              {user?.name ? ` · ${user.name}` : ""}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasToken && (
              <div
                role="group"
                aria-label="Telemetry scope"
                className="inline-flex items-center rounded-full border border-subtle bg-surface p-0.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => setScope("workspace")}
                  className={`px-3 py-1 rounded-full font-medium transition-colors ${
                    scope === "workspace"
                      ? "bg-elevated text-ink-primary"
                      : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  My Workspace
                </button>
                <button
                  type="button"
                  onClick={() => setScope("fleet")}
                  className={`px-3 py-1 rounded-full font-medium transition-colors ${
                    scope === "fleet"
                      ? "bg-elevated text-ink-primary"
                      : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  Fleet Total
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => loadTelemetry(true)}
              disabled={refreshing}
              aria-label="Refresh telemetry"
              className="btn-glass inline-flex items-center gap-1.5 text-xs px-3.5 py-2 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </button>

            {hasToken && (
              <button
                id="logout-btn"
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-subtle bg-surface text-xs font-medium text-ink-secondary hover:text-status-error hover:border-status-error/35 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            )}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-status-error/12 border border-status-error/30 text-status-error text-sm"
          >
            {error}
          </div>
        )}

        {/* Skeleton Loading State */}
        {loading ? (
          <div className="space-y-6" aria-busy="true" aria-label="Loading telemetry">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="skeleton h-32" />
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 skeleton h-72" />
              <div className="lg:col-span-5 skeleton h-72" />
            </div>
            <div className="skeleton h-60" />
          </div>
        ) : (
          <>
            {/* 4 SpotlightCard KPIs */}
            <section aria-label="Key telemetry indicators" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                icon={Clock}
                label="Mean Time to Diagnose"
                value={
                  activeData.avgPipelineLatencyMs > 0
                    ? formatDurationMs(activeData.avgPipelineLatencyMs)
                    : "—"
                }
                sublabel="End-to-end 4-stage MTTD"
                accentClass="text-accent-secondary"
              />
              <KpiCard
                icon={ShieldCheck}
                label="Sandbox Verification Rate"
                value={
                  activeData.sandboxVerifiedCount > 0
                    ? `${activeData.sandboxVerificationRate}%`
                    : "—"
                }
                sublabel={
                  activeData.sandboxVerifiedCount > 0
                    ? `${activeData.sandboxPassedCount}/${activeData.sandboxVerifiedCount} patches passed`
                    : "Awaiting first sandbox check"
                }
                accentClass="text-accent-primary"
              />
              <KpiCard
                icon={CheckCircle2}
                label="Incidents Resolved"
                value={activeData.resolved}
                sublabel={`${activeData.resolutionRate}% of ${activeData.total} diagnosed`}
                accentClass="text-accent-primary"
              />
              <KpiCard
                icon={Cpu}
                label="Avg Stage Latency"
                value={avgStageLatencyMs > 0 ? formatDurationMs(avgStageLatencyMs) : "—"}
                sublabel={selectedModel ? `Model: ${selectedModel}` : "Local Ollama runtime"}
                accentClass="text-accent-secondary"
              />
            </section>

            {/* Inviting Empty State when MongoDB has zero incidents */}
            {activeData.total === 0 ? (
              <div className="rounded-2xl border border-subtle bg-surface p-10 sm:p-12 text-center shadow-calm space-y-4">
                <div className="w-11 h-11 mx-auto rounded-full border border-subtle bg-elevated/60 flex items-center justify-center text-accent-primary">
                  <Sparkles className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <div className="max-w-md mx-auto space-y-1.5">
                  <h2 className="font-display font-medium text-xl text-ink-primary">
                    Run your first sample crash in Console
                  </h2>
                  <p className="text-sm text-ink-secondary leading-relaxed">
                    Once your first incident completes through the 4-stage SSE pipeline, MTTD, severity breakdown, resolution velocity, and per-stage latency telemetry will populate here automatically.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleLaunchSampleCrash}
                    className="btn-contrast inline-flex items-center gap-2 text-xs px-5 py-2.5"
                  >
                    Load Sample Crash in Console
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <Link href="/console" className="btn-glass text-xs px-5 py-2.5">
                    Open Blank Console
                  </Link>
                </div>
              </div>
            ) : (
              /* Dual-Theme Visualizations protected by ErrorBoundary */
              <ErrorBoundary
                title="Telemetry charts unavailable"
                description="Unable to render observability charts for the current dataset."
              >
                <div className="space-y-6">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-7">
                      <ResolutionTrendChart trend={activeData.resolutionTrend} />
                    </div>
                    <div className="lg:col-span-5">
                      <SeverityDistributionChart
                        bySeverity={activeData.bySeverity}
                        total={activeData.total}
                      />
                    </div>
                  </div>

                  <StageLatencyChart
                    avgStageLatencies={activeData.avgStageLatencies}
                    modelBreakdown={activeData.modelBreakdown}
                  />
                </div>
              </ErrorBoundary>
            )}

            {/* Recent Activity Feed (for authenticated operators) */}
            {hasToken && recentIncidents.length > 0 && (
              <section className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <h2 className="font-display font-medium text-base text-ink-primary">
                    Recent Diagnosed Incidents
                  </h2>
                  <Link
                    href="/incidents"
                    className="text-xs font-medium text-ink-secondary hover:text-ink-primary transition-colors"
                  >
                    View archive →
                  </Link>
                </div>

                <div className="space-y-2">
                  {recentIncidents.map((inc) => (
                    <SpotlightCard key={inc._id}>
                      <Link
                        href={`/incidents/${inc._id}`}
                        className="px-4 py-3.5 flex items-center justify-between gap-4 rounded-2xl focus-visible:ring-2 focus-visible:ring-accent-secondary"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-ink-primary truncate">
                            {inc.title}
                          </p>
                          <p className="font-mono text-[11px] text-ink-secondary mt-0.5">
                            {inc.serviceName} · {inc.severity} ·{" "}
                            {new Date(inc.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <div className="flex items-center gap-2.5 flex-shrink-0">
                          <span
                            className={`text-[10px] px-2.5 py-0.5 rounded-full font-medium status-${String(
                              inc.status || "open"
                            ).toLowerCase()}`}
                          >
                            {inc.status}
                          </span>
                          <ChevronRight className="w-4 h-4 text-ink-secondary/60" />
                        </div>
                      </Link>
                    </SpotlightCard>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </>
  );
}
