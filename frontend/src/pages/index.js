/**
 * Resilify AI — Landing Page (/) — Phase 3 Dual-Theme Shell
 * Transparent sticky navbar smoothly transitions to glass as the user scrolls.
 */
import Head from "next/head";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Search,
  Activity,
  Wrench,
  ShieldCheck,
  Cpu,
  Terminal,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { getSystemMetrics } from "../services/api";
import ResilifyLogo from "../components/ResilifyLogo";

const AgentStep = ({ number, label, description, accentClass }) => (
  <div className="flex items-start gap-4">
    <div
      className={`flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center font-display font-bold text-xs border ${accentClass}`}
    >
      {number}
    </div>
    <div>
      <p className="font-display font-semibold text-ink-primary">{label}</p>
      <p className="text-sm text-ink-secondary mt-0.5 leading-relaxed">{description}</p>
    </div>
  </div>
);

const FeatureCard = ({ icon: Icon, title, description }) => (
  <div className="glass-card-interactive p-5 group">
    <div className="w-9 h-9 rounded-xl bg-elevated border border-subtle flex items-center justify-center mb-3.5 text-accent-primary group-hover:border-subtle-hover transition-colors">
      <Icon className="w-4 h-4" />
    </div>
    <h3 className="font-display font-semibold text-ink-primary mb-1.5 group-hover:text-accent-primary transition-colors">
      {title}
    </h3>
    <p className="text-sm text-ink-secondary leading-relaxed">{description}</p>
  </div>
);

export default function LandingPage() {
  const [metrics, setMetrics] = useState(null);

  useEffect(() => {
    let active = true;
    const fetchMetrics = async () => {
      try {
        const data = await getSystemMetrics();
        if (active && data?.success) {
          setMetrics(data.metrics);
        }
      } catch {
        // Backend offline; keep landing page clean without redirecting
      }
    };

    fetchMetrics();
    const interval = window.setInterval(fetchMetrics, 15000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  return (
    <>
      <Head>
        <title>Resilify AI — Self-Healing SRE &amp; Incident Management Platform</title>
        <meta
          name="description"
          content="AI-driven incident diagnosis with local Ollama LLMs. Resilify AI parses stack traces, streams multi-agent analysis over SSE, and verifies patches in an isolated sandbox."
        />
      </Head>

      <main className="flex-1 bg-canvas text-ink-primary">
        {/* Hero */}
        <section className="relative overflow-hidden px-4 sm:px-6 pt-16 pb-20 sm:pt-24 sm:pb-24 max-w-6xl mx-auto text-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[560px] h-[300px] rounded-full bg-accent-primary/10 blur-3xl"
          />
          <div className="relative z-10">
            <div className="inline-flex items-center gap-2 bg-surface border border-subtle rounded-full px-4 py-1.5 text-xs text-ink-secondary font-medium mb-8 shadow-calm">
              <Sparkles className="w-3.5 h-3.5 text-accent-primary" />
              Powered by Local Ollama — Real-Time SSE &amp; Isolated Sandbox
            </div>

            <h1 className="font-display text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight leading-[1.08] mb-6">
              <span className="gradient-text">Self-Healing SRE</span>
              <br />
              <span className="text-ink-primary">for Calm Incident Recovery</span>
            </h1>

            <p className="text-base sm:text-lg text-ink-secondary max-w-2xl mx-auto mb-10 leading-relaxed">
              Resilify AI captures production stack traces, streams a 4-stage multi-agent diagnostic
              pipeline on a <strong className="text-ink-primary font-semibold">local LLM</strong>,
              and verifies synthesized patches in an isolated sandbox — with zero cloud API costs.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
              <Link
                href="/console"
                className="btn-primary inline-flex items-center justify-center gap-2 text-sm px-7 py-3 w-full sm:w-auto"
              >
                Launch Console
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/dashboard"
                className="btn-secondary inline-flex items-center justify-center gap-2 text-sm px-7 py-3 w-full sm:w-auto"
              >
                Explore Telemetry
              </Link>
            </div>
          </div>
        </section>

        {/* Live Telemetry Stats */}
        {metrics && (
          <section className="px-4 sm:px-6 pb-8 max-w-6xl mx-auto">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-5 sm:p-6 glass-card">
              <div>
                <p className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wider">
                  Total Incidents
                </p>
                <p className="font-display text-2xl font-bold text-ink-primary mt-1">
                  {metrics.totalIncidents}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wider">
                  Resolution Rate
                </p>
                <p className="font-display text-2xl font-bold text-accent-primary mt-1">
                  {metrics.resolutionRate}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wider">
                  Avg AI Confidence
                </p>
                <p className="font-display text-2xl font-bold text-accent-secondary mt-1">
                  {metrics.avgConfidenceScore}%
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wider">
                  System Health
                </p>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 mt-1.5 text-xs font-semibold rounded-full ${
                    metrics.systemStatus === "HEALTHY"
                      ? "bg-accent-primary/15 text-accent-primary"
                      : "bg-status-warn/15 text-status-warn"
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-current" />
                  {metrics.systemStatus}
                </span>
              </div>
            </div>
          </section>
        )}

        {/* 4-Stage Pipeline */}
        <section className="px-4 sm:px-6 py-12 max-w-4xl mx-auto">
          <div className="glass-card p-6 sm:p-8">
            <h2 className="font-display text-2xl font-bold text-center mb-8 gradient-text">
              4-Stage Agent Execution Pipeline
            </h2>
            <div className="flex flex-col gap-5">
              <AgentStep
                number="1"
                label="Log Parser Agent"
                description="Classifies raw stack traces with Zod-validated JSON and CRITICAL-preserving fallback rules."
                accentClass="border-accent-secondary/50 bg-accent-secondary/10 text-accent-secondary"
              />
              <div className="border-l border-dashed border-subtle ml-4 h-3" />
              <AgentStep
                number="2"
                label="Root Cause Analysis Agent"
                description="Pinpoints file, function, and line number with calibrated confidence scoring and fix hints."
                accentClass="border-accent-primary/50 bg-accent-primary/10 text-accent-primary"
              />
              <div className="border-l border-dashed border-subtle ml-4 h-3" />
              <AgentStep
                number="3"
                label="Patch Synthesis Agent"
                description="Streams incremental token deltas over SSE from local Ollama to produce a clean, verified diff."
                accentClass="border-accent-secondary/50 bg-accent-secondary/10 text-accent-secondary"
              />
              <div className="border-l border-dashed border-subtle ml-4 h-3" />
              <AgentStep
                number="4"
                label="Sandbox Verification & Telemetry"
                description="Runs isolated V8 syntax and assertion tests, persists stage latencies, and updates fleet telemetry."
                accentClass="border-accent-primary/50 bg-accent-primary/10 text-accent-primary"
              />
            </div>
          </div>
        </section>

        {/* Capabilities Grid */}
        <section className="px-4 sm:px-6 py-12 max-w-6xl mx-auto">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-center mb-10 text-ink-primary">
            Platform Capabilities
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <FeatureCard
              icon={Search}
              title="Structured Log Classification"
              description="Extracts error types, severities, and stack frames with automatic JSON-repair retry on local models."
            />
            <FeatureCard
              icon={Terminal}
              title="Real-Time SSE Streaming"
              description="Incremental token deltas, live sandbox stdout, and instant AbortController cancellation."
            />
            <FeatureCard
              icon={Wrench}
              title="Isolated Sandbox Verification"
              description="Strict command allowlisting with V8 syntax checks and Node assertion suites in ephemeral temp directories."
            />
            <FeatureCard
              icon={Activity}
              title="Fleet Telemetry Dashboard"
              description="Aggregated MongoDB metrics tracking resolution rates, confidence scores, and pipeline latencies."
            />
            <FeatureCard
              icon={ShieldCheck}
              title="Security-First Architecture"
              description="JWT auth, bcrypt hashing, Helmet headers, Zod request validation, and zero cloud credential leaks."
            />
            <FeatureCard
              icon={Cpu}
              title="Local-First & Demo Ready"
              description="Discovers installed Ollama models dynamically and runs deterministic Demo Mode even when offline."
            />
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t border-subtle px-4 sm:px-6 py-8 mt-8">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-ink-secondary">
            <ResilifyLogo size={24} showWordmark />
            <p>© {new Date().getFullYear()} Resilify AI — Built with Next.js, Express &amp; Local Ollama</p>
          </div>
        </footer>
      </main>
    </>
  );
}
