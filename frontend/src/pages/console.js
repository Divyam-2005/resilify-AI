/**
 * Resilify AI — Console Page (/console)
 * Phase 1 shell: log input + preset loader.
 * Phase 2 will wire up AI pipeline and real-time agent drawer.
 */
import Head from "next/head";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import axios from "axios";

const SEVERITY_COLORS = { CRITICAL: "text-red-400", HIGH: "text-orange-400", MEDIUM: "text-amber-400", LOW: "text-green-400" };

export default function ConsolePage() {
  const router = useRouter();
  const [rawLog, setRawLog] = useState("");
  const [serviceName, setServiceName] = useState("");
  const [presets, setPresets] = useState([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const token = localStorage.getItem("resilify_token");
    if (!token) { router.push("/login"); return; }

    axios.get(`${process.env.NEXT_PUBLIC_API_URL}/metrics/presets`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(({ data }) => setPresets(data.data || [])).catch(() => {});
  }, [router]);

  const loadPreset = (preset) => {
    setRawLog(preset.log);
    setServiceName(preset.serviceName);
    setResult(null);
    setError("");
  };

  const handleAnalyze = async (e) => {
    e.preventDefault();
    if (!rawLog.trim()) return setError("Please enter a log or stack trace.");
    setError("");
    setAnalyzing(true);
    setResult(null);

    try {
      const token = localStorage.getItem("resilify_token");
      const { data } = await axios.post(
        `${process.env.NEXT_PUBLIC_API_URL}/incidents/analyze`,
        { rawLog, serviceName: serviceName || "unknown-service" },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setResult(data);
    } catch (err) {
      setError(err.response?.data?.message || "Analysis failed. Ensure the backend is running.");
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <>
      <Head>
        <title>AI Console — Resilify AI</title>
        <meta name="description" content="Resilify AI log ingestion console — paste your stack trace and get AI-powered diagnosis." />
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
              <Link href="/dashboard" className="text-xs px-3 py-1.5 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 transition-colors">Dashboard</Link>
              <Link href="/console" className="text-xs px-3 py-1.5 rounded-md bg-blue-900/40 text-blue-300 font-medium">Console</Link>
              <Link href="/incidents" className="text-xs px-3 py-1.5 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 transition-colors">Incidents</Link>
            </div>
          </div>
        </nav>

        <main className="px-6 py-8 max-w-5xl mx-auto">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-slate-100">AI Diagnostic Console</h1>
            <p className="text-sm text-slate-400 mt-1">Paste a stack trace or select a preset. The AI agent pipeline will diagnose and propose a fix.</p>
          </div>

          <div className="grid lg:grid-cols-3 gap-6">
            {/* Left: Input */}
            <div className="lg:col-span-2 space-y-4">
              <form onSubmit={handleAnalyze} id="analyze-form">
                <div className="mb-3">
                  <label htmlFor="service-name" className="block text-xs font-medium text-slate-400 mb-1.5">Service Name</label>
                  <input
                    id="service-name"
                    type="text"
                    value={serviceName}
                    onChange={(e) => setServiceName(e.target.value)}
                    className="input-dark text-sm"
                    placeholder="e.g. user-service, payment-api"
                  />
                </div>
                <div className="mb-3">
                  <label htmlFor="log-input" className="block text-xs font-medium text-slate-400 mb-1.5">Stack Trace / Log Output</label>
                  <textarea
                    id="log-input"
                    value={rawLog}
                    onChange={(e) => setRawLog(e.target.value)}
                    rows={14}
                    className="input-dark terminal resize-none text-sm"
                    placeholder="Paste your stack trace here...&#10;&#10;Example:&#10;MongooseServerSelectionError: connect ETIMEDOUT&#10;  at Connection.openUri (/app/src/config/db.js:12:18)"
                  />
                </div>
                {error && <p className="text-red-400 text-sm mb-3">{error}</p>}
                <button
                  id="run-analysis-btn"
                  type="submit"
                  disabled={analyzing}
                  className="btn-primary w-full py-3 disabled:opacity-60"
                >
                  {analyzing ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Running AI Agent Pipeline...
                    </span>
                  ) : "⚡ Run AI Analysis"}
                </button>
              </form>

              {/* Result area — Phase 2 will populate with real data */}
              {result && (
                <div className="glass-card p-5 animate-fade-in">
                  <h2 className="font-semibold text-slate-200 mb-2">Analysis Result</h2>
                  <pre className="terminal text-xs text-slate-400 whitespace-pre-wrap">{JSON.stringify(result, null, 2)}</pre>
                </div>
              )}
            </div>

            {/* Right: Presets */}
            <div>
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-3">Sample Stack Traces</p>
              <div className="space-y-2">
                {presets.length === 0 ? (
                  <p className="text-xs text-slate-600">Loading presets...</p>
                ) : (
                  presets.map((preset) => (
                    <button
                      key={preset.id}
                      id={`preset-${preset.id}`}
                      onClick={() => loadPreset(preset)}
                      className="w-full text-left glass-card p-3 hover:border-blue-500/30 transition-all duration-200 group"
                    >
                      <p className="text-xs font-medium text-slate-300 group-hover:text-blue-400 transition-colors">{preset.label}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{preset.serviceName}</p>
                    </button>
                  ))
                )}
              </div>
              <div className="mt-6 glass-card p-4">
                <p className="text-xs font-medium text-slate-400 mb-2">⚡ Agent Pipeline</p>
                {["Log Parser", "Root Cause Analysis", "Patch Synthesis", "Persistence"].map((step, i) => (
                  <div key={step} className="flex items-center gap-2 py-1.5">
                    <div className={`w-5 h-5 rounded text-[10px] flex items-center justify-center step-pending`}>{i + 1}</div>
                    <span className="text-xs text-slate-500">{step}</span>
                  </div>
                ))}
                <p className="text-[10px] text-slate-600 mt-3">Live steps will animate here (Phase 2)</p>
              </div>
            </div>
          </div>
        </main>
      </div>
    </>
  );
}
