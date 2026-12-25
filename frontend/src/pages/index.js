/**
 * Resilify AI — Overview Page (/) — Phase 4 DeepMind-Inspired Minimalist Craft
 *
 * - Full-viewport hero with dual-contrast WebGL2 cursor-reactive LuminousHalo (~68% vh).
 * - Calm, unhurried solid display typography centered inside the ring (zero text gradient).
 * - Lower-arc monochrome contrast CTA ("Launch Console") + frosted-glass pill ("Explore Pipeline").
 * - Below-the-fold interactive 4-stage architectural spotlight showcase (`#pipeline`) +
 *   minimal live MongoDB / Ollama readiness strip.
 */
import Head from "next/head";
import Link from "next/link";
import { ArrowRight, Cloud, Cpu, Database, HardDrive, Terminal } from "lucide-react";
import LuminousHalo from "../components/LuminousHalo";
import SpotlightCard from "../components/SpotlightCard";
import ResilifyLogo from "../components/ResilifyLogo";
import ErrorBoundary from "../components/ErrorBoundary";
import { getEffectiveRuntimeStatus, useAppStore } from "../store/useAppStore";

const PIPELINE_STAGES = [
  {
    index: "01",
    title: "Log Parser",
    detail:
      "Classifies raw stack traces into typed fault categories, extracts exact file and line coordinates, and preserves CRITICAL severity on fallback.",
    tag: "Zod + Rule Fallback",
  },
  {
    index: "02",
    title: "Root Cause",
    detail:
      "Isolates failing symbols and state transitions across call frames with calibrated confidence scores and targeted remediation hints.",
    tag: "Frame Isolation",
  },
  {
    index: "03",
    title: "Patch Synthesis",
    detail:
      "Streams incremental token deltas over SSE from local Ollama with schema validation and single-pass JSON repair.",
    tag: "SSE Delta Stream",
  },
  {
    index: "04",
    title: "Sandbox Verify",
    detail:
      "Runs allowlisted V8 syntax checks and isolated Node assertions in an ephemeral workspace with strict timeouts and output caps.",
    tag: "Ephemeral Sandbox",
  },
];

export default function OverviewPage() {
  const systemHealth = useAppStore((s) => s.systemHealth);
  const aiMode = useAppStore((s) => s.aiMode);
  const cloudPreset = useAppStore((s) => s.cloudPreset);
  const cloudModel = useAppStore((s) => s.cloudModel);
  const cloudApiKey = useAppStore((s) => s.cloudApiKey);
  const cloudKeyVerified = useAppStore((s) => s.cloudKeyVerified);
  const cloudModels = useAppStore((s) => s.cloudModels);
  const selectedModel = useAppStore((s) => s.selectedModel);
  const activePipelineRunning = useAppStore((s) => s.activePipelineRunning);
  const openCommandPalette = useAppStore((s) => s.openCommandPalette);

  const effective = getEffectiveRuntimeStatus({
    systemHealth,
    aiMode,
    cloudPreset,
    cloudModel,
    cloudApiKey,
    cloudKeyVerified,
    cloudModels,
    selectedModel,
  });
  const StorageIcon = effective.storageMode === "local-file" ? HardDrive : Database;

  const handleExplorePipeline = (e) => {
    e.preventDefault();
    const target = document.getElementById("pipeline");
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <>
      <Head>
        <title>Resilify AI — Self-Healing Local Incident Recovery</title>
        <meta
          name="description"
          content="Self-healing local incident recovery. Real-time SSE multi-agent diagnostics and isolated patch verification powered by local Ollama."
        />
      </Head>

      <main className="flex-1 bg-canvas text-ink-primary">
        {/* ── Full-Viewport Minimalist Hero ────────────────────────────────── */}
        <section className="relative min-h-screen w-full flex flex-col items-center justify-center overflow-hidden px-5 sm:px-8">
          {/* WebGL2 Cursor-Reactive Halo wrapped in resilient ErrorBoundary */}
          <ErrorBoundary
            compact
            fallback={<div aria-hidden="true" className="absolute inset-0 bg-canvas" />}
          >
            <LuminousHalo
              variant="hero"
              mode={activePipelineRunning ? "analyzing" : "idle"}
              className="absolute inset-0 w-full h-full z-0"
            />
          </ErrorBoundary>

          {/* Calm Center Typography inside the Ring */}
          <div className="relative z-10 text-center max-w-xl mx-auto px-4 -translate-y-3 sm:-translate-y-4">
            <h1 className="font-display font-medium tracking-[-0.035em] leading-[1.06] text-4xl sm:text-5xl md:text-[3.75rem] text-ink-primary">
              Resilify AI
            </h1>
            <p className="mt-3.5 text-sm sm:text-base text-ink-secondary font-normal tracking-[-0.005em]">
              Self-healing local incident recovery.
            </p>
          </div>

          {/* Lower-Arc Anchored Actions */}
          <div className="absolute bottom-10 sm:bottom-16 left-0 right-0 z-10 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 px-4">
            <Link
              href="/console"
              className="btn-contrast inline-flex items-center justify-center gap-2 h-10 sm:h-11 px-5 sm:px-6 text-[13px] sm:text-[14px] whitespace-nowrap"
            >
              Launch Console
              <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
            </Link>
            <a
              href="#pipeline"
              onClick={handleExplorePipeline}
              className="btn-glass inline-flex items-center justify-center h-10 sm:h-11 px-5 sm:px-6 text-[13px] sm:text-[14px] whitespace-nowrap"
            >
              Explore Pipeline
            </a>
          </div>
        </section>

        {/* ── Below-the-Fold Interactive Pipeline Showcase (#pipeline) ─────── */}
        <section
          id="pipeline"
          className="relative z-10 max-w-6xl mx-auto px-5 sm:px-8 py-24 sm:py-32 scroll-mt-16"
        >
          <div className="max-w-xl mb-12">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-secondary mb-3">
              Diagnostic Architecture
            </p>
            <h2 className="font-display font-medium tracking-[-0.025em] text-2xl sm:text-3xl text-ink-primary">
              Four deterministic stages from stack trace to verified patch.
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {PIPELINE_STAGES.map((stage) => (
              <SpotlightCard key={stage.index} className="p-6 flex flex-col justify-between min-h-[228px]">
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <span className="font-mono text-xs tracking-wider text-accent-secondary font-medium">
                      {stage.index}
                    </span>
                    <span className="font-mono text-[10px] tracking-wide text-ink-secondary">
                      {stage.tag}
                    </span>
                  </div>
                  <h3 className="font-display font-medium text-[17px] tracking-[-0.015em] text-ink-primary mb-2.5">
                    {stage.title}
                  </h3>
                  <p className="text-[13px] leading-relaxed text-ink-secondary">
                    {stage.detail}
                  </p>
                </div>
              </SpotlightCard>
            ))}
          </div>

          {/* Minimal Live System Readiness Strip */}
          <div className="mt-8 rounded-2xl border border-subtle bg-surface/80 px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
              <div className="inline-flex items-center gap-2">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    effective.status === "ok"
                      ? "bg-accent-primary"
                      : effective.status === "degraded"
                      ? "bg-status-warn"
                      : "bg-status-error"
                  }`}
                />
                <span className="text-ink-secondary uppercase font-mono text-[10px] tracking-wider">
                  System
                </span>
                <span className="text-ink-primary font-medium capitalize">
                  {effective.status === "ok" ? "operational" : effective.status}
                </span>
              </div>

              <div className="inline-flex items-center gap-2">
                <StorageIcon className="w-3.5 h-3.5 text-accent-primary" strokeWidth={1.75} />
                <span className="text-ink-secondary">{effective.storageLabel}</span>
                <span className="font-mono text-ink-primary">
                  {effective.storageConnected
                    ? effective.storageMode === "local-file"
                      ? "connected"
                      : effective.storageLatencyMs != null
                      ? `${effective.storageLatencyMs}ms`
                      : "connected"
                    : effective.storageState || "disconnected"}
                </span>
              </div>

              <div className="inline-flex items-center gap-2">
                {effective.mode === "cloud" ? (
                  <Cloud className="w-3.5 h-3.5 text-accent-secondary" strokeWidth={1.75} />
                ) : (
                  <Cpu className="w-3.5 h-3.5 text-accent-secondary" strokeWidth={1.75} />
                )}
                <span className="text-ink-secondary">
                  {effective.mode === "cloud" ? "Cloud AI" : "AI Runtime"}
                </span>
                <span className="font-mono text-ink-primary">
                  {effective.providerLabel}
                </span>
              </div>

              {effective.activeModel && effective.activeModel !== "demo-simulator" && (
                <div className="hidden sm:inline-flex items-center gap-1.5 text-ink-secondary">
                  <span>·</span>
                  <span className="font-mono text-[11px] text-ink-primary truncate max-w-[210px]">
                    {effective.activeModel}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-4 text-xs flex-shrink-0">
              <button
                type="button"
                onClick={openCommandPalette}
                className="text-ink-secondary hover:text-ink-primary transition-colors font-mono text-[11px]"
              >
                ⌘K Command Palette
              </button>
              <Link
                href="/console"
                className="inline-flex items-center gap-1.5 text-ink-primary hover:opacity-80 transition-opacity font-medium"
              >
                <Terminal className="w-3.5 h-3.5 text-accent-primary" strokeWidth={1.75} />
                Open Console
              </Link>
            </div>
          </div>
        </section>

        {/* Quiet Editorial Footer */}
        <footer className="border-t border-subtle px-5 sm:px-8 py-8">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-ink-secondary">
            <ResilifyLogo size={22} showWordmark />
            <p>© {new Date().getFullYear()} Resilify AI · Local-First SRE Engine</p>
          </div>
        </footer>
      </main>
    </>
  );
}
