/**
 * Resilify AI — Incidents List Page (/incidents)
 * Consolidated api.js client, shared Layout, keyboard-accessible rows, and dual-theme styling.
 */
import Head from "next/head";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/router";
import { Plus, Search } from "lucide-react";
import { getIncidents, getStoredToken } from "../../services/api";

const SEVERITIES = ["", "CRITICAL", "HIGH", "MEDIUM", "LOW"];
const STATUSES = ["", "OPEN", "INVESTIGATING", "RESOLVED", "IGNORED"];

export default function IncidentsPage() {
  const router = useRouter();
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [severity, setSeverity] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({});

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
      if (submittedSearch) params.search = submittedSearch;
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
  }, [page, severity, status, submittedSearch, router]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(1);
    setSubmittedSearch(search.trim());
  };

  const severityColor = {
    CRITICAL: "text-status-error",
    HIGH: "text-status-warn",
    MEDIUM: "text-accent-secondary",
    LOW: "text-accent-primary",
  };

  const statusColor = {
    OPEN: "status-open",
    INVESTIGATING: "status-investigating",
    RESOLVED: "status-resolved",
    IGNORED: "status-ignored",
  };

  return (
    <>
      <Head>
        <title>Incidents — Resilify AI</title>
        <meta
          name="description"
          content="Browse and manage all Resilify AI incident records with search and severity filters."
        />
      </Head>

      <main className="flex-1 px-4 sm:px-6 py-8 max-w-6xl w-full mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-ink-primary">Incident History</h1>
            <p className="text-sm text-ink-secondary mt-0.5">
              Search, filter, and audit past multi-agent diagnostic reports
            </p>
          </div>
          <Link
            href="/console"
            className="btn-primary inline-flex items-center gap-1.5 text-xs px-4 py-2.5"
          >
            <Plus className="w-3.5 h-3.5" />
            New Analysis
          </Link>
        </div>

        {/* Filters */}
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="incident-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field text-sm pl-9"
              placeholder="Search by title or service..."
            />
          </div>
          <select
            id="severity-filter"
            aria-label="Filter by severity"
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value);
              setPage(1);
            }}
            className="input-field text-sm sm:w-40"
          >
            {SEVERITIES.map((s) => (
              <option key={s || "all-sev"} value={s}>
                {s || "All Severities"}
              </option>
            ))}
          </select>
          <select
            id="status-filter"
            aria-label="Filter by status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="input-field text-sm sm:w-40"
          >
            {STATUSES.map((s) => (
              <option key={s || "all-stat"} value={s}>
                {s || "All Statuses"}
              </option>
            ))}
          </select>
          <button type="submit" id="search-btn" className="btn-secondary text-sm px-5">
            Search
          </button>
        </form>

        {error && (
          <div
            role="alert"
            className="mb-6 p-3.5 rounded-xl bg-status-error/15 border border-status-error/30 text-status-error text-sm"
          >
            {error}
          </div>
        )}

        {/* Table */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="skeleton h-14" />
            ))}
          </div>
        ) : incidents.length === 0 ? (
          <div className="glass-card p-12 text-center text-ink-secondary">
            <Search className="w-7 h-7 mx-auto mb-3 opacity-60" />
            <p className="text-sm">
              No incidents found.{" "}
              <Link href="/console" className="text-accent-primary hover:underline font-medium">
                Run an analysis →
              </Link>
            </p>
          </div>
        ) : (
          <div className="glass-card overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-subtle">
                  <th className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wider px-4 py-3">
                    Incident
                  </th>
                  <th className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wider px-4 py-3 hidden md:table-cell">
                    Service
                  </th>
                  <th className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wider px-4 py-3">
                    Severity
                  </th>
                  <th className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wider px-4 py-3">
                    Status
                  </th>
                  <th className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wider px-4 py-3 hidden lg:table-cell">
                    Date
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {incidents.map((inc) => (
                  <tr
                    key={inc._id}
                    tabIndex={0}
                    role="link"
                    onClick={() => router.push(`/incidents/${inc._id}`)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        router.push(`/incidents/${inc._id}`);
                      }
                    }}
                    className="hover:bg-elevated/60 transition-colors cursor-pointer"
                  >
                    <td className="px-4 py-3.5">
                      <p className="text-sm font-medium text-ink-primary truncate max-w-[260px]">
                        {inc.title}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 hidden md:table-cell">
                      <span className="text-xs font-mono text-ink-secondary">
                        {inc.serviceName}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={`text-xs font-semibold ${severityColor[inc.severity]}`}>
                        {inc.severity}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium ${
                          statusColor[inc.status]
                        }`}
                      >
                        {inc.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 hidden lg:table-cell">
                      <span className="text-xs text-ink-secondary">
                        {new Date(inc.createdAt).toLocaleDateString()}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {pagination.pages > 1 && (
          <div className="flex items-center justify-center gap-3 mt-6">
            <button
              id="prev-page-btn"
              type="button"
              disabled={page === 1}
              onClick={() => setPage((p) => p - 1)}
              className="btn-secondary text-xs px-3.5 py-1.5 disabled:opacity-40"
            >
              ← Prev
            </button>
            <span className="text-xs text-ink-secondary">
              Page {page} of {pagination.pages}
            </span>
            <button
              id="next-page-btn"
              type="button"
              disabled={page >= pagination.pages}
              onClick={() => setPage((p) => p + 1)}
              className="btn-secondary text-xs px-3.5 py-1.5 disabled:opacity-40"
            >
              Next →
            </button>
          </div>
        )}
      </main>
    </>
  );
}
