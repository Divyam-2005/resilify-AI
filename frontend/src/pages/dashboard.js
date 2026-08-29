/**
 * Resilify AI — Dashboard Page (/dashboard)
 * Operator console: metrics grid, active incidents, recent activity feed.
 */
import Head from "next/head";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import axios from "axios";

const StatCard = ({ label, value, sublabel, color }) => (
  <div className="glass-card p-5">
    <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">{label}</p>
    <p className={`text-3xl font-bold mt-2 ${color || "text-slate-100"}`}>{value}</p>
    {sublabel && <p className="text-xs text-slate-500 mt-1">{sublabel}</p>}
  </div>
);

const SeverityDot = ({ severity }) => {
  const colors = { CRITICAL: "bg-red-500", HIGH: "bg-orange-500", MEDIUM: "bg-amber-500", LOW: "bg-green-500" };
  return <span className={`inline-block w-2 h-2 rounded-full ${colors[severity] || "bg-slate-500"}`} />;
};

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("resilify_token");
    const storedUser = localStorage.getItem("resilify_user");
    if (!token) { router.push("/login"); return; }
    setUser(JSON.parse(storedUser));

    const api = axios.create({
      baseURL: process.env.NEXT_PUBLIC_API_URL,
      headers: { Authorization: `Bearer ${token}` },
    });

    Promise.all([
      api.get("/metrics/summary").catch(() => ({ data: null })),
      api.get("/incidents?limit=5").catch(() => ({ data: null })),
    ]).then(([m, i]) => {
      setMetrics(m.data?.data || null);
      setIncidents(i.data?.data || []);
    }).finally(() => setLoading(false));
  }, [router]);

  const handleLogout = () => {
    localStorage.removeItem("resilify_token");
    localStorage.removeItem("resilify_user");
    router.push("/login");
  };

  return (
    <>
      <Head>
        <title>Dashboard — Resilify AI</title>
        <meta name="description" content="Resilify AI operator dashboard — real-time incident metrics and system health." />
      </Head>
      <div className="min-h-screen bg-[#0a0f1e]">
        {/* Nav */}
        <nav className="border-b border-slate-800/60 px-6 py-3.5 flex items-center justify-between sticky top-0 bg-[#0a0f1e]/95 backdrop-blur z-40">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-xs">R</div>
              <span className="font-bold text-slate-100">Resilify AI</span>
            </Link>
            <div className="hidden md:flex items-center gap-1">
              <Link href="/dashboard" className="text-xs px-3 py-1.5 rounded-md bg-blue-900/40 text-blue-300 font-medium">Dashboard</Link>
              <Link href="/console" className="text-xs px-3 py-1.5 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 transition-colors">Console</Link>
              <Link href="/incidents" className="text-xs px-3 py-1.5 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 transition-colors">Incidents</Link>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400">{user?.name}</span>
            <button id="logout-btn" onClick={handleLogout} className="text-xs text-slate-500 hover:text-red-400 transition-colors">Logout</button>
          </div>
        </nav>

        <main className="px-6 py-8 max-w-7xl mx-auto">
          <div className="mb-8">
            <h1 className="text-2xl font-bold text-slate-100">Operator Dashboard</h1>
            <p className="text-sm text-slate-400 mt-1">System health overview and recent activity</p>
          </div>

          {/* Stats Grid */}
          {loading ? (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
              {[1,2,3,4].map(i => <div key={i} className="skeleton h-24 rounded-xl" />)}
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
              <StatCard label="Total Incidents" value={metrics?.total ?? "—"} sublabel="All time" color="text-slate-100" />
              <StatCard label="Critical" value={metrics?.bySeverity?.CRITICAL ?? 0} sublabel="Needs attention" color="text-red-400" />
              <StatCard label="Resolved" value={metrics?.byStatus?.RESOLVED ?? 0} sublabel="Successfully closed" color="text-green-400" />
              <StatCard label="Resolution Rate" value={`${metrics?.resolutionRate ?? 0}%`} sublabel="Auto-resolved" color="text-blue-400" />
            </div>
          )}

          {/* CTA */}
          <div className="glass-card p-6 mb-8 flex flex-col md:flex-row items-center justify-between gap-4 border-blue-500/20">
            <div>
              <h2 className="font-semibold text-slate-100">Ready to diagnose an incident?</h2>
              <p className="text-sm text-slate-400 mt-0.5">Paste a stack trace into the AI console and get a code fix in seconds.</p>
            </div>
            <Link href="/console" id="open-console-btn" className="btn-primary whitespace-nowrap">Open AI Console →</Link>
          </div>

          {/* Recent Incidents */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-slate-200">Recent Incidents</h2>
              <Link href="/incidents" className="text-xs text-blue-400 hover:text-blue-300">View all →</Link>
            </div>
            {loading ? (
              <div className="space-y-3">{[1,2,3].map(i => <div key={i} className="skeleton h-16 rounded-xl" />)}</div>
            ) : incidents.length === 0 ? (
              <div className="glass-card p-8 text-center text-slate-500">
                <p className="text-2xl mb-2">📭</p>
                <p>No incidents yet. <Link href="/console" className="text-blue-400 hover:underline">Run your first analysis →</Link></p>
              </div>
            ) : (
              <div className="space-y-2">
                {incidents.map((inc) => (
                  <Link key={inc._id} href={`/incidents/${inc._id}`} className="glass-card p-4 flex items-center gap-4 hover:border-slate-600/60 transition-all duration-200 block">
                    <SeverityDot severity={inc.severity} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-200 truncate">{inc.title}</p>
                      <p className="text-xs text-slate-500">{inc.serviceName} · {new Date(inc.createdAt).toLocaleDateString()}</p>
                    </div>
                    <span className={`text-xs px-2 py-0.5 rounded font-medium status-${inc.status.toLowerCase()}`}>{inc.status}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </main>
      </div>
    </>
  );
}
