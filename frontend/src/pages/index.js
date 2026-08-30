/**
 * Resilify AI — Landing Page (/)
 * Professional hero showcasing platform architecture, agent flow, and CTAs.
 */
import Head from "next/head";
import { useState, useEffect } from "react";
import Link from "next/link";
import { getSystemMetrics } from '../services/api';

const AgentStep = ({ number, label, description, color }) => (
  <div className="flex items-start gap-4">
    <div className={`flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm border-2 ${color}`}>
      {number}
    </div>
    <div>
      <p className="font-semibold text-slate-200">{label}</p>
      <p className="text-sm text-slate-400 mt-0.5">{description}</p>
    </div>
  </div>
);

const FeatureCard = ({ icon, title, description }) => (
  <div className="glass-card p-5 hover:border-blue-500/30 transition-all duration-300 group">
    <div className="text-2xl mb-3">{icon}</div>
    <h3 className="font-semibold text-slate-100 mb-2 group-hover:text-blue-400 transition-colors">{title}</h3>
    <p className="text-sm text-slate-400 leading-relaxed">{description}</p>
  </div>
);


export default function LandingPage() {
  const [metrics, setMetrics] = useState(null);

  useEffect(() => {
    const fetchMetrics = async () => {
      try {
        const data = await getSystemMetrics();
        if (data.success) {
          setMetrics(data.metrics);
        }
      } catch (err) {
        console.error('Failed to load system metrics:', err);
      }
    };

    fetchMetrics();
    const interval = setInterval(fetchMetrics, 10000);
    return () => clearInterval(interval);
  }, []);
  return (
    <>
      <Head>
        <title>Resilify AI — Self-Healing SRE & Incident Management Platform</title>
        <meta name="description" content="AI-driven incident diagnosis with local LLMs. Resilify AI captures stack traces, runs multi-agent analysis, and generates actionable code patches — all on your laptop." />
      </Head>

      <div className="min-h-screen bg-[#0a0f1e] text-slate-200">
        {/* ---- Nav ---- */}
        <nav className="border-b border-slate-800/60 px-6 py-4 flex items-center justify-between sticky top-0 bg-[#0a0f1e]/90 backdrop-blur z-50">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-sm">R</div>
            <span className="font-bold text-lg tracking-tight">Resilify AI</span>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/login" className="text-sm text-slate-400 hover:text-slate-200 transition-colors px-3 py-1.5">
              Sign In
            </Link>
            <Link href="/register" className="btn-primary text-sm">
              Get Started
            </Link>
          </div>
        </nav>

        {/* ---- Hero ---- */}
        <section className="px-6 py-24 max-w-6xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 bg-blue-900/30 border border-blue-700/40 rounded-full px-4 py-1.5 text-xs text-blue-300 font-medium mb-8">
            <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
            Powered by Local LLM — Zero API Costs
          </div>
          <h1 className="text-5xl md:text-7xl font-extrabold tracking-tight leading-tight mb-6">
            <span className="gradient-text">Self-Healing SRE</span>
            <br />
            <span className="text-slate-100">for Modern Teams</span>
          </h1>
          <p className="text-lg md:text-xl text-slate-400 max-w-3xl mx-auto mb-10 leading-relaxed">
            Resilify AI captures your microservice stack traces, runs a 4-stage multi-agent diagnostic pipeline
            on a <strong className="text-slate-200">local LLM</strong>, and delivers side-by-side code patches
            — in real-time, without sending data to the cloud.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link href="/register" className="btn-primary text-base px-8 py-3">
              Launch Console →
            </Link>
            <Link href="/login" className="btn-secondary text-base px-8 py-3">
              Sign In
            </Link>
          </div>
        </section>
        {/* ---- Live Telemetry Stats ---- */}
        {metrics && (
          <section className="px-6 py-4 max-w-6xl mx-auto">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-6 glass-card rounded-xl">
              <div className="text-center md:text-left">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Incidents</p>
                <p className="text-2xl font-bold text-white mt-1">{metrics.totalIncidents}</p>
              </div>
              <div className="text-center md:text-left">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Resolution Rate</p>
                <p className="text-2xl font-bold text-emerald-400 mt-1">{metrics.resolutionRate}</p>
              </div>
              <div className="text-center md:text-left">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Avg AI Confidence</p>
                <p className="text-2xl font-bold text-blue-400 mt-1">{metrics.avgConfidenceScore}%</p>
              </div>
              <div className="text-center md:text-left">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">System Health</p>
                <span className="inline-block px-2.5 py-1 mt-1 text-xs font-bold text-emerald-300 bg-emerald-950/80 border border-emerald-800 rounded">
                  ● {metrics.systemStatus}
                </span>
              </div>
            </div>
          </section>
        )}

        {/* ---- Agent Pipeline ---- */}
        <section className="px-6 py-16 max-w-4xl mx-auto">
          <div className="glass-card p-8">
            <h2 className="text-2xl font-bold text-center mb-8 gradient-text">4-Stage Agent Execution Chain</h2>
            <div className="flex flex-col gap-6">
              <AgentStep number="1" label="Log Parser Agent" description="Ingests raw stack traces, categorizes error types and assigns severity levels." color="border-blue-500 text-blue-400" />
              <div className="border-l-2 border-dashed border-slate-700 ml-5 h-4" />
              <AgentStep number="2" label="Root Cause Agent" description="Identifies exact file, function, and line number with confidence score (0–100%)." color="border-cyan-500 text-cyan-400" />
              <div className="border-l-2 border-dashed border-slate-700 ml-5 h-4" />
              <AgentStep number="3" label="Patch Synthesis Agent" description="Prompts local qwen2.5-coder LLM to generate a safe, clean code fix with diff view." color="border-purple-500 text-purple-400" />
              <div className="border-l-2 border-dashed border-slate-700 ml-5 h-4" />
              <AgentStep number="4" label="Monitoring Agent" description="Persists incident to MongoDB Atlas and streams live updates via Socket.IO." color="border-green-500 text-green-400" />
            </div>
          </div>
        </section>

        {/* ---- Features Grid ---- */}
        <section className="px-6 py-16 max-w-6xl mx-auto">
          <h2 className="text-3xl font-bold text-center mb-12">Platform Capabilities</h2>
          <div className="grid md:grid-cols-3 gap-4">
            <FeatureCard icon="🔍" title="Intelligent Log Analysis" description="Automatically classifies DATABASE_TIMEOUT, AUTH_FAILURE, MEMORY_LEAK and more from raw stack traces." />
            <FeatureCard icon="⚡" title="Real-Time Streaming" description="Socket.IO pushes live agent progress step-by-step. No frozen UI while the CPU computes." />
            <FeatureCard icon="🛠️" title="AI Code Patches" description="Git-style side-by-side diff view with original broken code vs. the AI-suggested fix." />
            <FeatureCard icon="📊" title="Operator Dashboard" description="Metrics grid showing active incidents, severity distribution, and auto-resolution rates." />
            <FeatureCard icon="🔒" title="JWT Auth & Security" description="bcrypt password hashing (cost 12), Helmet headers, restricted CORS, and zero credential exposure." />
            <FeatureCard icon="🖥️" title="CPU-First Design" description="Runs qwen2.5-coder:1.5b-q4_K_M — under 2.5 GB RAM. Fallback rule-engine if LLM is offline." />
          </div>
        </section>

        {/* ---- Footer ---- */}
        <footer className="border-t border-slate-800/60 px-6 py-8 text-center text-sm text-slate-500">
          <p>© {new Date().getFullYear()} Resilify AI — Built on Next.js, Express & Ollama</p>
        </footer>
      </div>
    </>
  );
}
