/**
 * Resilify AI — Primary Diagnostic Console Page (/console)
 *
 * Implements:
 *   - Log ingestion terminal & service selection
 *   - Preset logs loader
 *   - Socket.IO connection for real-time progress & token streaming
 *   - Agent timeline tracking
 *   - Side-by-side original vs. proposed patch diff viewer
 */

import Head from "next/head";
import Link from "next/link";
import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/router";
import axios from "axios";
import { connectSocket, disconnectSocket } from "../services/socket";
import AgentTimeline from "../components/AgentTimeline";
import CodeDiffViewer from "../components/CodeDiffViewer";

export default function ConsolePage() {
  const router = useRouter();
  const [rawLog, setRawLog] = useState("");
  const [serviceName, setServiceName] = useState("");
  const [presets, setPresets] = useState([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");
  
  // Real-time states
  const [socketRoom, setSocketRoom] = useState("");
  const [timelineSteps, setTimelineSteps] = useState({});
  const [streamedPatch, setStreamedPatch] = useState("");
  const [originalCode, setOriginalCode] = useState("");
  const [proposedPatch, setProposedPatch] = useState("");
  const [verificationCmds, setVerificationCmds] = useState([]);
  const [completedIncident, setCompletedIncident] = useState(null);

  const socketRef = useRef(null);

  // Generate random room ID on mount
  useEffect(() => {
    const randomRoom = `room_${Math.random().toString(36).substring(2, 15)}`;
    setSocketRoom(randomRoom);
  }, []);

  // Socket Connection and Event Listeners
  useEffect(() => {
    const token = localStorage.getItem("resilify_token");
    if (!token) {
      router.push("/login");
      return;
    }

    // Fetch Presets
    axios.get(`${process.env.NEXT_PUBLIC_API_URL}/metrics/presets`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(({ data }) => setPresets(data.data || []))
      .catch(() => {});

    if (!socketRoom) return;

    // Connect socket
    const socket = connectSocket();
    socketRef.current = socket;

    socket.on("connect", () => {
      console.log("[Console] Socket connected, joining room:", socketRoom);
      socket.emit("join:incident", socketRoom);
    });

    // Timeline progress events
    socket.on("agent:timeline", (data) => {
      setTimelineSteps((prev) => ({
        ...prev,
        [data.step]: {
          status: data.status,
          message: data.message,
          ...data,
        },
      }));
    });

    // Real-time patch synthesis streaming
    socket.on("agent:patch:chunk", (data) => {
      setStreamedPatch(data.accumulated);
    });

    return () => {
      if (socketRef.current) {
        socketRef.current.off("agent:timeline");
        socketRef.current.off("agent:patch:chunk");
      }
      disconnectSocket();
    };
  }, [socketRoom, router]);

  const loadPreset = (preset) => {
    setRawLog(preset.log);
    setServiceName(preset.serviceName);
    setError("");
    resetState();
  };

  const resetState = () => {
    setTimelineSteps({});
    setStreamedPatch("");
    setOriginalCode("");
    setProposedPatch("");
    setVerificationCmds([]);
    setCompletedIncident(null);
  };

  const handleAnalyze = async (e) => {
    e.preventDefault();
    if (!rawLog.trim()) return setError("Please enter a log or stack trace.");
    setError("");
    setAnalyzing(true);
    resetState();

    try {
      const token = localStorage.getItem("resilify_token");
      
      const { data } = await axios.post(
        `${process.env.NEXT_PUBLIC_API_URL}/incidents/analyze`,
        { rawLog, serviceName: serviceName || "unknown-service" },
        { 
          headers: { 
            Authorization: `Bearer ${token}`,
            "x-socket-room": socketRoom,
          } 
        }
      );

      const incident = data.data;
      setCompletedIncident(incident);
      setOriginalCode(incident.originalCode);
      setProposedPatch(incident.proposedPatch);
      // Fallback verification commands if none generated
      setVerificationCmds(incident.verificationCommands || ["npm test"]);
    } catch (err) {
      setError(err.response?.data?.message || "Analysis failed. Ensure backend & local LLM are online.");
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <>
      <Head>
        <title>AI Diagnostic Console — Resilify AI</title>
        <meta name="description" content="Resilify AI log console — stream AI SRE patches in real time." />
      </Head>
      <div className="min-h-screen bg-[#0a0f1e] text-slate-200">
        {/* Nav */}
        <nav className="border-b border-slate-800/60 px-6 py-3.5 flex items-center justify-between sticky top-0 bg-[#0a0f1e]/95 backdrop-blur z-45">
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

        <main className="px-6 py-8 max-w-7xl mx-auto">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-slate-100">AI Diagnostic Console</h1>
            <p className="text-sm text-slate-400 mt-1">Ingest a microservice stack trace. The multi-agent SRE pipeline runs local diagnostic workflows in real time.</p>
          </div>

          <div className="grid lg:grid-cols-3 gap-6">
            {/* Left: Input Console & Code Viewers */}
            <div className="lg:col-span-2 space-y-6">
              
              {/* Form Input */}
              <div className="glass-card p-5">
                <form onSubmit={handleAnalyze} id="analyze-form">
                  <div className="mb-4">
                    <label htmlFor="service-name" className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Microservice Name</label>
                    <input
                      id="service-name"
                      type="text"
                      value={serviceName}
                      onChange={(e) => setServiceName(e.target.value)}
                      className="input-dark text-sm"
                      placeholder="e.g. auth-service, payment-gateway"
                    />
                  </div>
                  <div className="mb-4">
                    <label htmlFor="log-input" className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Stack Trace / Logs</label>
                    <textarea
                      id="log-input"
                      value={rawLog}
                      onChange={(e) => setRawLog(e.target.value)}
                      rows={10}
                      className="input-dark terminal resize-none text-xs"
                      placeholder="Paste your raw application crash logs or stack trace here..."
                    />
                  </div>
                  {error && <p className="text-red-400 text-sm mb-4">{error}</p>}
                  <button
                    id="run-analysis-btn"
                    type="submit"
                    disabled={analyzing}
                    className="btn-primary w-full py-3 disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {analyzing ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Running SRE Agents...
                      </>
                    ) : "⚡ Ingest & Diagnose Log"}
                  </button>
                </form>
              </div>

              {/* Streaming Content (Active completion output) */}
              {analyzing && streamedPatch && !proposedPatch && (
                <div className="glass-card p-5 animate-pulse-slow">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-blue-400 mb-3">🛠️ Synthesizing Patch (Streaming Tokens)</h3>
                  <pre className="terminal text-xs text-green-300 bg-slate-950 p-4 rounded-lg overflow-x-auto whitespace-pre-wrap max-h-80 select-all">
                    {streamedPatch}
                  </pre>
                </div>
              )}

              {/* Final Side-by-Side Diff View */}
              {proposedPatch && (
                <div className="space-y-4">
                  <CodeDiffViewer 
                    original={originalCode} 
                    proposed={proposedPatch} 
                    filename={completedIncident?.parsedData?.filePath || "patch.diff"} 
                  />

                  {/* Verification Command Area */}
                  {verificationCmds.length > 0 && (
                    <div className="glass-card bg-slate-900/50 p-4 border border-slate-800 rounded-lg">
                      <div className="flex items-center justify-between mb-2">
                        <h4 className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Terminal Verification Command</h4>
                        {completedIncident && (
                          <Link href={`/incidents/${completedIncident._id}`} className="text-xs text-blue-400 hover:text-blue-300 font-medium">
                            View Incident Details →
                          </Link>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {verificationCmds.map((cmd, i) => (
                          <code key={i} className="terminal text-[10px] bg-slate-950 px-3 py-1.5 rounded text-cyan-400 border border-slate-800">
                            {cmd}
                          </code>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right Side: Presets & Live Timeline Drawer */}
            <div className="space-y-6">
              
              {/* Presets List */}
              <div className="glass-card p-5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4 pb-2 border-b border-slate-800">Preset Failure Logs</h3>
                <div className="space-y-2">
                  {presets.length === 0 ? (
                    <p className="text-xs text-slate-500 italic">No demo failure presets loaded.</p>
                  ) : (
                    presets.map((preset) => (
                      <button
                        key={preset.id}
                        id={`preset-${preset.id}`}
                        onClick={() => loadPreset(preset)}
                        className="w-full text-left bg-slate-900/40 hover:bg-blue-950/20 border border-slate-800/80 hover:border-blue-500/30 rounded-lg p-3 transition-all duration-200 group"
                      >
                        <p className="text-xs font-semibold text-slate-300 group-hover:text-blue-400 transition-colors">{preset.label}</p>
                        <p className="text-[10px] text-slate-500 mt-1">{preset.serviceName}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* Real-time Timeline Progress Drawer */}
              {(analyzing || Object.keys(timelineSteps).length > 0) && (
                <AgentTimeline steps={timelineSteps} />
              )}
            </div>
          </div>
        </main>
      </div>
    </>
  );
}
