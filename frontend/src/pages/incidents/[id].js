/**
 * Resilify AI — Incident Detail Page (/incidents/[id])
 * Full incident report with status controls and patch viewer (Phase 2).
 */
import Head from "next/head";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import axios from "axios";
import { verifyIncidentPatch } from "../../services/api";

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
  useEffect(() => {
    if (!id) return;
    const token = localStorage.getItem("resilify_token");
    if (!token) { router.push("/login"); return; }

    axios.get(`${process.env.NEXT_PUBLIC_API_URL}/incidents/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(({ data }) => setIncident(data.data))
      .catch(() => router.push("/incidents"))
      .finally(() => setLoading(false));
  }, [id, router]);
  const handleRunVerification = async () => {
    setIsVerifying(true);
    try {
      const data = await verifyIncidentPatch(id, "npm test");
      if (data.success) {
        setTerminalOutput(data.verification);
        if (data.incident) setIncident(data.incident);
      }
    } catch (error) {
      console.error("Verification failed:", error);
    } finally {
      setIsVerifying(false);
    }
  };

  const updateStatus = async (newStatus) => {
    setUpdating(true);
    try {
      const token = localStorage.getItem("resilify_token");
      const { data } = await axios.patch(
        `${process.env.NEXT_PUBLIC_API_URL}/incidents/${id}/status`,
        { status: newStatus },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setIncident(data.data);
    } catch { }
    finally { setUpdating(false); }
  };

  const deleteIncident = async () => {
    if (!confirm("Delete this incident? This cannot be undone.")) return;
    setDeleting(true);
    try {
      const token = localStorage.getItem("resilify_token");
      await axios.delete(`${process.env.NEXT_PUBLIC_API_URL}/incidents/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      router.push("/incidents");
    } catch { setDeleting(false); }
  };

  const severityColor = { CRITICAL: "badge-critical", HIGH: "badge-high", MEDIUM: "badge-medium", LOW: "badge-low" };

  if (loading) return (
    <div className="min-h-screen bg-[#0a0f1e] flex items-center justify-center">
      <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  return (
    <>
      <Head>
        <title>{incident?.title || "Incident"} — Resilify AI</title>
        <meta name="description" content={`Resilify AI incident report: ${incident?.title}`} />
      </Head>
      <div className="min-h-screen bg-[#0a0f1e]">
        <nav className="border-b border-slate-800/60 px-6 py-3.5 flex items-center gap-4 sticky top-0 bg-[#0a0f1e]/95 backdrop-blur z-40">
          <Link href="/incidents" className="text-xs text-slate-400 hover:text-slate-200 transition-colors">Back to Incidents</Link>
          <span className="text-slate-700">/</span>
          <span className="text-xs text-slate-400 truncate">{incident?.title}</span>
        </nav>

        <main className="px-6 py-8 max-w-4xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-start gap-4 mb-6 justify-between">
            <div>
              <h1 className="text-xl font-bold text-slate-100">{incident?.title}</h1>
              <p className="text-sm text-slate-400 mt-1">{incident?.serviceName} - Created {new Date(incident?.createdAt).toLocaleString()}</p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <span className={`text-xs px-2 py-1 rounded font-semibold ${severityColor[incident?.severity]}`}>{incident?.severity}</span>
              <button id="delete-incident-btn" onClick={deleteIncident} disabled={deleting} className="btn-danger text-xs py-1.5">
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>

          <div className="glass-card p-5 mb-5">
            <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-3">Lifecycle Status</p>
            <div className="flex flex-wrap gap-2">
              {STATUSES.map((s) => (
                <button key={s} id={`status-${s.toLowerCase()}-btn`} onClick={() => updateStatus(s)}
                  disabled={updating || incident?.status === s}
                  className={`text-xs px-3 py-1.5 rounded-lg font-medium transition-all ${incident?.status === s ? "bg-blue-600 text-white" : "bg-slate-700/50 text-slate-300 hover:bg-slate-700"} disabled:opacity-60`}>
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="glass-card p-5 mb-5">
            <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-3">Raw Log Input</p>
            <pre className="terminal text-xs text-green-300 whitespace-pre-wrap bg-slate-900 rounded-lg p-4 max-h-60 overflow-y-auto">{incident?.rawLog}</pre>
          </div>

          <div className="grid md:grid-cols-2 gap-4 mb-5">
            <div className="glass-card p-5">
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Parsed Error Type</p>
              <p className="text-sm font-semibold text-amber-400">{incident?.parsedData?.errorType || "-"}</p>
              <p className="text-xs text-slate-500 mt-1">{incident?.parsedData?.filePath}:{incident?.parsedData?.lineNumber}</p>
            </div>
            <div className="glass-card p-5">
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Confidence Score</p>
              <p className="text-3xl font-bold text-blue-400">{incident?.confidenceScore ?? 0}<span className="text-sm text-slate-500">%</span></p>
            </div>
          </div>

          {incident?.rootCause && (
            <div className="glass-card p-5 mb-5">
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Root Cause Analysis</p>
              <p className="text-sm text-slate-300 leading-relaxed">{incident.rootCause}</p>
            </div>
          )}

          {incident?.proposedPatch && (
            <div className="glass-card p-5">
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-3">Proposed Patch (Phase 2: Diff View)</p>
              <pre className="terminal text-xs text-green-300 whitespace-pre-wrap bg-slate-900 rounded-lg p-4 max-h-80 overflow-y-auto">{incident.proposedPatch}</pre>
            </div>
          )}

          {/* Sandbox Terminal Panel */}
          <div className="mt-6 rounded-lg border border-gray-800 bg-gray-900 p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-mono text-sm text-gray-400">
                $ npm test (Sandbox Test Runner)
              </span>
              <button
                onClick={handleRunVerification}
                disabled={isVerifying}
                className="flex items-center gap-2 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-500 disabled:bg-gray-700"
              >
                {isVerifying ? "Running Tests..." : "Run Terminal Verification"}
              </button>
            </div>

            {terminalOutput ? (
              <div className="space-y-1 overflow-x-auto rounded bg-black p-3 font-mono text-xs text-green-400">
                <div className="text-gray-500">
                  [Command]: {terminalOutput.command} | [Duration]: {terminalOutput.duration} | [Exit Code]: {terminalOutput.exitCode}
                </div>
                <hr className="my-2 border-gray-800" />
                <pre>{terminalOutput.stdout || terminalOutput.stderr}</pre>
              </div>
            ) : (
              <div className="font-mono text-xs italic text-gray-500">
                Click &apos;Run Terminal Verification&apos; to run automated unit tests against the generated patch.
              </div>
            )}
          </div>
        </main>
      </div>
    </>
  );
}