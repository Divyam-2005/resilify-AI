/**
 * Resilify AI — Telemetry & Operator Dashboard (/dashboard)
 * Fixes unguarded localStorage JSON.parse, migrates to consolidated api.js & dual-theme tokens.
 */
import Head from "next/head";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { ArrowRight, LogOut, Inbox } from "lucide-react";
import { getMetricsSummary, getIncidents, getStoredToken } from "../services/api";
import { useAppStore } from "../store/useAppStore";

const StatCard = ({ label, value, sublabel, valueClass }) => (
  <div className="glass-card p-5">
    <p className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wider">
      {label}
    </p>
    <p className={`font-display text-3xl font-bold mt-2 ${valueClass || "text-ink-primary"}`}>
      {value}
    </p>
    {sublabel && <p className="text-xs text-ink-secondary mt-1">{sublabel}</p>}
  </div>
);

const SeverityDot = ({ severity }) => {
  const colors = {
    CRITICAL: "bg-status-error",
    HIGH: "bg-status-warn",
    MEDIUM: "bg-accent-secondary",
    LOW: "bg-accent-primary",
  };
  return (
    <span
      className={`inline-block w-2 h-2 rounded-full flex-shrink-0 ${
        colors[severity] || "bg-ink-secondary"
      }`}
    />
  );
};

export default function DashboardPage() {
  const router = useRouter();
  const user = useAppStore((s) => s.user);
  const clearAuth = useAppStore((s) => s.clearAuth);
  const [metrics, setMetrics] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.push("/login");
      return undefined;
    }

    let active = true;
    Promise.all([
      getMetricsSummary().catch(() => null),
      getIncidents({ limit: 5 }).catch((err) => {
        if (active) setError(err.message || "Unable to load incidents.");
        return null;
      }),
    ])
      .then(([summaryRes, incidentsRes]) => {
        if (!active) return;
        setMetrics(summaryRes?.data || null);
        setIncidents(incidentsRes?.data || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [router]);

  const handleLogout = () => {
    clearAuth();
    router.push("/login");
  };

  return (
    <>
      <Head>
        <title>Telemetry Dashboard — Resilify AI</title>
        <meta
          name="description"
          content="Resilify AI operator telemetry — real-time incident metrics and system health."
        />
      </Head>

      <main className="flex-1 px-4 sm:px-6 py-8 max-w-7xl w-full mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="font-display text-2xl font-bold text-ink-primary">
              Telemetry Dashboard
            </h1>
            <p className="text-sm text-ink-secondary mt-1">
              System health overview and recent diagnostic activity
              {user?.name ? ` · ${user.name}` : ""}
            </p>
          </div>

          <button
            id="logout-btn"
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3.5 py-2 rounded-full border border-subtle bg-surface text-xs font-medium text-ink-secondary hover:text-status-error hover:border-status-error/40 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-6 p-3.5 rounded-xl bg-status-error/15 border border-status-error/30 text-status-error text-sm"
          >
            {error}
          </div>
        )}

        {/* Stats Grid */}
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="skeleton h-28" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            <StatCard
              label="Total Incidents"
              value={metrics?.total ?? "—"}
              sublabel="All time"
              valueClass="text-ink-primary"
            />
            <StatCard
              label="Critical"
              value={metrics?.bySeverity?.CRITICAL ?? 0}
              sublabel="High priority"
              valueClass="text-status-error"
            />
            <StatCard
              label="Resolved"
              value={metrics?.byStatus?.RESOLVED ?? 0}
              sublabel="Verified & closed"
              valueClass="text-accent-primary"
            />
            <StatCard
              label="Resolution Rate"
              value={`${metrics?.resolutionRate ?? 0}%`}
              sublabel={
                metrics?.avgConfidenceScore
                  ? `Avg confidence ${metrics.avgConfidenceScore}%`
                  : "Auto-assisted"
              }
              valueClass="text-accent-secondary"
            />
          </div>
        )}

        {/* CTA Banner */}
        <div className="glass-card p-6 mb-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <h2 className="font-display font-semibold text-ink-primary">
              Ready to diagnose an incident?
            </h2>
            <p className="text-sm text-ink-secondary mt-0.5">
              Stream a stack trace through the 4-stage AI pipeline and verify the patch in seconds.
            </p>
          </div>
          <Link
            href="/console"
            id="open-console-btn"
            className="btn-primary inline-flex items-center gap-2 text-sm whitespace-nowrap"
          >
            Open AI Console
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Recent Incidents */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display font-semibold text-ink-primary">Recent Incidents</h2>
            <Link
              href="/incidents"
              className="text-xs font-medium text-accent-secondary hover:underline"
            >
              View all →
            </Link>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="skeleton h-16" />
              ))}
            </div>
          ) : incidents.length === 0 ? (
            <div className="glass-card p-8 text-center text-ink-secondary">
              <Inbox className="w-7 h-7 mx-auto mb-2 opacity-60" />
              <p className="text-sm">
                No incidents yet.{" "}
                <Link href="/console" className="text-accent-primary hover:underline font-medium">
                  Run your first analysis →
                </Link>
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {incidents.map((inc) => (
                <Link
                  key={inc._id}
                  href={`/incidents/${inc._id}`}
                  className="glass-card-interactive p-4 flex items-center gap-4"
                >
                  <SeverityDot severity={inc.severity} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-ink-primary truncate">{inc.title}</p>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      {inc.serviceName} · {new Date(inc.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span
                    className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium status-${String(
                      inc.status || "open"
                    ).toLowerCase()}`}
                  >
                    {inc.status}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>
    </>
  );
}
