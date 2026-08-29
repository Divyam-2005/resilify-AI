/**
 * Resilify AI — Incidents List Page (/incidents)
 * Searchable, filterable CRUD list with status toggles.
 */
import Head from "next/head";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import axios from "axios";

const SEVERITIES = ["", "CRITICAL", "HIGH", "MEDIUM", "LOW"];
const STATUSES = ["", "OPEN", "INVESTIGATING", "RESOLVED", "IGNORED"];

export default function IncidentsPage() {
  const router = useRouter();
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({});

  const fetchIncidents = async () => {
    const token = localStorage.getItem("resilify_token");
    if (!token) { router.push("/login"); return; }
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: 10 });
      if (search) params.set("search", search);
      if (severity) params.set("severity", severity);
      if (status) params.set("status", status);

      const { data } = await axios.get(
        `${process.env.NEXT_PUBLIC_API_URL}/incidents?${params}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setIncidents(data.data || []);
      setPagination(data.pagination || {});
    } catch { setIncidents([]); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchIncidents(); }, [page, severity, status]);

  const handleSearch = (e) => { e.preventDefault(); setPage(1); fetchIncidents(); };

  const severityColor = { CRITICAL: "text-red-400", HIGH: "text-orange-400", MEDIUM: "text-amber-400", LOW: "text-green-400" };
  const statusColor = { OPEN: "status-open", INVESTIGATING: "status-investigating", RESOLVED: "status-resolved", IGNORED: "status-ignored" };

  return (
    <>
      <Head>
        <title>Incidents — Resilify AI</title>
        <meta name="description" content="Browse and manage all Resilify AI incident records with full-text search and severity filters." />
      </Head>
      <div className="min-h-screen bg-[#0a0f1e]">
        <nav className="border-b border-slate-800/60 px-6 py-3.5 flex items-center justify-between sticky top-0 bg-[#0a0f1e]/95 backdrop-blur z-40">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-xs">R</div>
              <span className="font-bold text-slate-100">Resilify AI</span>
            </Link>
            <div className="hidden md:flex items-center gap-1">
              <Link href="/dashboard" className="text-xs px-3 py-1.5 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 transition-colors">Dashboard</Link>
              <Link href="/console" className="text-xs px-3 py-1.5 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 transition-colors">Console</Link>
              <Link href="/incidents" className="text-xs px-3 py-1.5 rounded-md bg-blue-900/40 text-blue-300 font-medium">Incidents</Link>
            </div>
          </div>
        </nav>

        <main className="px-6 py-8 max-w-6xl mx-auto">
          <div className="flex items-center justify-between mb-6">
            <h1 className="text-2xl font-bold text-slate-100">Incident History</h1>
            <Link href="/console" className="btn-primary text-sm">+ New Analysis</Link>
          </div>

          {/* Filters */}
          <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3 mb-6">
            <input
              id="incident-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-dark text-sm flex-1"
              placeholder="Search by title or service..."
            />
            <select id="severity-filter" value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1); }} className="input-dark text-sm w-40">
              {SEVERITIES.map((s) => <option key={s} value={s}>{s || "All Severities"}</option>)}
            </select>
            <select id="status-filter" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="input-dark text-sm w-40">
              {STATUSES.map((s) => <option key={s} value={s}>{s || "All Statuses"}</option>)}
            </select>
            <button type="submit" id="search-btn" className="btn-secondary text-sm px-5">Search</button>
          </form>

          {/* Table */}
          {loading ? (
            <div className="space-y-3">{[1,2,3,4,5].map(i => <div key={i} className="skeleton h-14 rounded-xl" />)}</div>
          ) : incidents.length === 0 ? (
            <div className="glass-card p-12 text-center text-slate-500">
              <p className="text-3xl mb-3">🔍</p>
              <p>No incidents found. <Link href="/console" className="text-blue-400 hover:underline">Run an analysis →</Link></p>
            </div>
          ) : (
            <div className="glass-card overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-700/50">
                    <th className="text-left text-xs font-medium text-slate-400 uppercase tracking-wider px-4 py-3">Incident</th>
                    <th className="text-left text-xs font-medium text-slate-400 uppercase tracking-wider px-4 py-3 hidden md:table-cell">Service</th>
                    <th className="text-left text-xs font-medium text-slate-400 uppercase tracking-wider px-4 py-3">Severity</th>
                    <th className="text-left text-xs font-medium text-slate-400 uppercase tracking-wider px-4 py-3">Status</th>
                    <th className="text-left text-xs font-medium text-slate-400 uppercase tracking-wider px-4 py-3 hidden lg:table-cell">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  {incidents.map((inc) => (
                    <tr key={inc._id} className="hover:bg-slate-800/20 transition-colors cursor-pointer" onClick={() => router.push(`/incidents/${inc._id}`)}>
                      <td className="px-4 py-3">
                        <p className="text-sm font-medium text-slate-200 truncate max-w-[200px]">{inc.title}</p>
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell">
                        <span className="text-xs text-slate-400">{inc.serviceName}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-semibold ${severityColor[inc.severity]}`}>{inc.severity}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs px-2 py-0.5 rounded font-medium ${statusColor[inc.status]}`}>{inc.status}</span>
                      </td>
                      <td className="px-4 py-3 hidden lg:table-cell">
                        <span className="text-xs text-slate-500">{new Date(inc.createdAt).toLocaleDateString()}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {pagination.pages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-6">
              <button id="prev-page-btn" disabled={page === 1} onClick={() => setPage(p => p - 1)} className="btn-secondary text-xs px-3 py-1.5 disabled:opacity-40">← Prev</button>
              <span className="text-xs text-slate-400">Page {page} of {pagination.pages}</span>
              <button id="next-page-btn" disabled={page >= pagination.pages} onClick={() => setPage(p => p + 1)} className="btn-secondary text-xs px-3 py-1.5 disabled:opacity-40">Next →</button>
            </div>
          )}
        </main>
      </div>
    </>
  );
}
