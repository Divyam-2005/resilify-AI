/**
 * Resilify AI — Incidents History (/incidents) — Phase 5
 *
 * - Instant debounced search (no submit click required)
 * - Clean horizontal severity & status filter pills
 * - Smooth skeleton loading states (zero jarring spinners)
 * - Cursor-illuminated SpotlightCard rows with sandbox & model metadata
 */
import Head from "next/head";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/router";
import {
  Plus,
  Search,
  CheckCircle2,
  XCircle,
  ChevronRight,
  Cpu,
  X,
} from "lucide-react";
import { getIncidents, getStoredToken } from "../../services/api";
import SpotlightCard from "../../components/SpotlightCard";

const SEVERITIES = ["", "CRITICAL", "HIGH", "MEDIUM", "LOW"];
const STATUSES = ["", "OPEN", "INVESTIGATING", "RESOLVED", "IGNORED"];

const SEVERITY_DOT = {
  CRITICAL: "bg-status-error",
  HIGH: "bg-status-warn",
  MEDIUM: "bg-accent-secondary",
  LOW: "bg-accent-primary",
};

const SEVERITY_BADGE = {
  CRITICAL: "badge-critical",
  HIGH: "badge-high",
  MEDIUM: "badge-medium",
  LOW: "badge-low",
};

const STATUS_BADGE = {
  OPEN: "status-open",
  INVESTIGATING: "status-investigating",
  RESOLVED: "status-resolved",
  IGNORED: "status-ignored",
};

export default function IncidentsPage() {
  const router = useRouter();
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [severity, setSeverity] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({});

  // Debounce instant search input cleanly (250ms)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setDebouncedSearch(search.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const fetchList = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      router.push("/login");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const params = { page, limit: 10 };
      if (debouncedSearch) params.search = debouncedSearch;
      if (severity) params.severity = severity;
      if (status) params.status = status;

      const data = await getIncidents(params);
      setIncidents(data?.data || []);
      setPagination(data?.pagination || {});
    } catch (err) {
      setIncidents([]);
      setError(err?.message || "Failed to load incidents.");
    } finally {
      setLoading(false);
    }
  }, [page, severity, status, debouncedSearch, router]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const hasActiveFilters = Boolean(debouncedSearch || severity || status);

  const clearFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setSeverity("");
    setStatus("");
    setPage(1);
  };

  return (
    <>
      <Head>
        <title>Incidents — Resilify AI</title>
        <meta
          name="description"
          content="Browse, search, and audit Resilify AI incident records and sandbox verification status."
        />
      </Head>

      <main className="flex-1 px-4 sm:px-6 lg:px-8 py-8 max-w-6xl w-full mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-secondary mb-1">
              Incident Archive
            </p>
            <h1 className="font-display font-medium text-2xl sm:text-3xl tracking-[-0.025em] text-ink-primary">
              Incidents
            </h1>
            <p className="text-sm text-ink-secondary mt-0.5">
              Instant search across diagnosed crashes, patches, and verification outcomes.
            </p>
          </div>
          <Link
            href="/console"
            className="btn-contrast inline-flex items-center gap-1.5 text-xs px-4 py-2.5"
          >
            <Plus className="w-3.5 h-3.5" />
            New Analysis
          </Link>
        </div>

        {/* Instant Search & Filter Pills */}
        <div className="rounded-2xl border border-subtle bg-surface p-4 space-y-3.5 shadow-calm">
          <div className="relative">
            <Search className="w-4 h-4 text-ink-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="incident-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field text-sm pl-10 pr-9"
              placeholder="Search instantly by incident title or microservice…"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-secondary hover:text-ink-primary"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
            {/* Severity Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink-secondary mr-1">
                Severity
              </span>
              {SEVERITIES.map((s) => {
                const active = severity === s;
                return (
                  <button
                    key={s || "all-sev"}
                    type="button"
                    onClick={() => {
                      setSeverity(s);
                      setPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors border ${
                      active
                        ? "border-accent-secondary/50 bg-accent-secondary/14 text-ink-primary"
                        : "border-subtle bg-elevated/45 text-ink-secondary hover:text-ink-primary hover:border-subtle-hover"
                    }`}
                  >
                    {s || "All"}
                  </button>
                );
              })}
            </div>

            {/* Status Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink-secondary mr-1">
                Status
              </span>
              {STATUSES.map((s) => {
                const active = status === s;
                return (
                  <button
                    key={s || "all-stat"}
                    type="button"
                    onClick={() => {
                      setStatus(s);
                      setPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors border ${
                      active
                        ? "border-accent-primary/50 bg-accent-primary/14 text-ink-primary"
                        : "border-subtle bg-elevated/45 text-ink-secondary hover:text-ink-primary hover:border-subtle-hover"
                    }`}
                  >
                    {s || "All"}
                  </button>
                );
              })}
            </div>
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

        {/* Incident List */}
        {loading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading incidents">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="rounded-2xl border border-subtle bg-surface p-4 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 flex-1">
                  <div className="skeleton w-2.5 h-2.5 rounded-full" />
                  <div className="space-y-2 flex-1 max-w-md">
                    <div className="skeleton h-4 w-3/4" />
                    <div className="skeleton h-3 w-1/2" />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="skeleton h-5 w-16 rounded-full" />
                  <div className="skeleton h-5 w-20 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : incidents.length === 0 ? (
          <div className="rounded-2xl border border-subtle bg-surface p-12 text-center text-ink-secondary space-y-3 shadow-calm">
            <Search className="w-6 h-6 mx-auto opacity-60" />
            <p className="text-sm">
              {hasActiveFilters
                ? "No incidents match your current search and filters."
                : "No incidents recorded yet."}
            </p>
            <div className="flex justify-center gap-3 pt-1">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="btn-glass text-xs px-4 py-2"
                >
                  Reset Filters
                </button>
              )}
              <Link href="/console" className="btn-contrast text-xs px-4 py-2">
                Run an Analysis
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {incidents.map((inc) => {
              const verified = inc.verificationResult;
              return (
                <SpotlightCard key={inc._id} className="transition-transform hover:-translate-y-[1px]">
                  <Link
                    href={`/incidents/${inc._id}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-4 rounded-2xl focus-visible:ring-2 focus-visible:ring-accent-secondary"
                  >
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                      <span
                        className={`w-2 h-2 rounded-full flex-shrink-0 mt-1.5 sm:mt-0 ${
                          SEVERITY_DOT[inc.severity] || "bg-ink-secondary"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-ink-primary truncate">
                          {inc.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1 text-xs text-ink-secondary">
                          <span className="font-mono text-[11px]">{inc.serviceName}</span>
                          {inc.modelUsed && (
                            <span className="hidden md:inline-flex items-center gap-1 font-mono text-[10px]">
                              <Cpu className="w-3 h-3 text-accent-secondary" />
                              {inc.modelUsed}
                            </span>
                          )}
                          {typeof inc.confidenceScore === "number" && inc.confidenceScore > 0 && (
                            <span className="font-mono text-[11px] text-accent-secondary">
                              {inc.confidenceScore}% conf
                            </span>
                          )}
                          <span className="text-[11px]">
                            {new Date(inc.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pl-5 sm:pl-0 flex-shrink-0">
                      {verified && (
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                            verified.success
                              ? "bg-accent-primary/14 text-accent-primary"
                              : "bg-status-error/14 text-status-error"
                          }`}
                        >
                          {verified.success ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <XCircle className="w-3 h-3" />
                          )}
                          {verified.success ? "PASS" : "FAIL"}
                        </span>
                      )}

                      <span
                        className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full ${
                          SEVERITY_BADGE[inc.severity] || "badge-medium"
                        }`}
                      >
                        {inc.severity}
                      </span>

                      <span
                        className={`text-[10px] font-medium px-2.5 py-0.5 rounded-full ${
                          STATUS_BADGE[inc.status] || "status-open"
                        }`}
                      >
                        {inc.status}
                      </span>

                      <ChevronRight className="w-4 h-4 text-ink-secondary/60 hidden sm:block" />
                    </div>
                  </Link>
                </SpotlightCard>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {pagination.pages > 1 && (
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              id="prev-page-btn"
              type="button"
              disabled={page === 1}
              onClick={() => setPage((p) => p - 1)}
              className="btn-glass text-xs px-4 py-1.5 disabled:opacity-40"
            >
              ← Prev
            </button>
            <span className="font-mono text-xs text-ink-secondary">
              {page} / {pagination.pages}
            </span>
            <button
              id="next-page-btn"
              type="button"
              disabled={page >= pagination.pages}
              onClick={() => setPage((p) => p + 1)}
              className="btn-glass text-xs px-4 py-1.5 disabled:opacity-40"
            >
              Next →
            </button>
          </div>
        )}
      </main>
    </>
  );
}
