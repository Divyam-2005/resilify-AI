/**
 * Resilify AI — DeepMind-Inspired Sticky Navigation Bar (Navbar.jsx)
 *
 * - Transparent at scrollY === 0, transitioning smoothly to frosted glass on scroll.
 * - Left: Adaptive ResilifyLogo + live Ollama/MongoDB health indicator with tooltip.
 * - Center/Left: Overview, Console, Incidents, Sandbox, Telemetry with active indicators.
 * - Right: Sun/Moon theme toggle, Cmd/Ctrl+K search pill, Ingest Log glass pill, Launch Console CTA.
 */
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { Sun, Moon, Search, Menu, X, Terminal, Cpu, Database } from "lucide-react";
import ResilifyLogo from "./ResilifyLogo";
import { useAppStore } from "../store/useAppStore";

export const NAV_ITEMS = [
  { label: "Overview", href: "/", match: (r) => r.pathname === "/" },
  {
    label: "Console",
    href: "/console",
    match: (r) => r.pathname === "/console" && r.query?.view !== "sandbox",
  },
  {
    label: "Incidents",
    href: "/incidents",
    match: (r) => r.pathname === "/incidents" || r.pathname.startsWith("/incidents/"),
  },
  {
    label: "Sandbox",
    href: "/console?view=sandbox",
    match: (r) => r.pathname === "/console" && r.query?.view === "sandbox",
  },
  {
    label: "Telemetry",
    href: "/dashboard",
    match: (r) => r.pathname === "/dashboard",
  },
];

function SystemStatusBadge() {
  const systemHealth = useAppStore((s) => s.systemHealth);
  const selectedModel = useAppStore((s) => s.selectedModel);
  const [tooltipOpen, setTooltipOpen] = useState(false);

  const ollama = systemHealth?.ollama || {};
  const mongo = systemHealth?.mongodb || {};
  const modelCount = Array.isArray(ollama.models) ? ollama.models.length : 0;

  let dotColor = "bg-ink-secondary";
  let statusLabel = "Checking";
  if (systemHealth?.status === "ok") {
    dotColor = "bg-accent-primary";
    statusLabel = "Operational";
  } else if (systemHealth?.status === "degraded") {
    dotColor = "bg-status-warn";
    statusLabel = "Degraded";
  } else if (systemHealth?.status === "offline") {
    dotColor = "bg-status-error";
    statusLabel = "Offline";
  }

  return (
    <div
      className="relative"
      onMouseEnter={() => setTooltipOpen(true)}
      onMouseLeave={() => setTooltipOpen(false)}
    >
      <button
        type="button"
        onClick={() => setTooltipOpen((v) => !v)}
        onBlur={() => setTooltipOpen(false)}
        aria-label={`System status: ${statusLabel}`}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border border-subtle bg-surface/60 hover:border-subtle-hover text-ink-secondary hover:text-ink-primary transition-colors"
      >
        <span className="relative flex h-2 w-2">
          {systemHealth?.status === "ok" && (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent-primary opacity-60" />
          )}
          <span className={`relative inline-flex rounded-full h-2 w-2 ${dotColor}`} />
        </span>
        <span className="hidden xl:inline">
          {ollama.connected
            ? `${modelCount || 1} model${modelCount === 1 ? "" : "s"}`
            : statusLabel}
        </span>
      </button>

      {tooltipOpen && (
        <div
          role="tooltip"
          className="absolute left-0 top-full mt-2 w-64 rounded-xl border border-subtle bg-surface p-3.5 shadow-glass z-50 animate-fade-in"
        >
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-subtle">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
              Runtime Health
            </span>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                systemHealth?.status === "ok"
                  ? "bg-accent-primary/15 text-accent-primary"
                  : systemHealth?.status === "degraded"
                  ? "bg-status-warn/15 text-status-warn"
                  : "bg-status-error/15 text-status-error"
              }`}
            >
              {statusLabel}
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                <Cpu className="w-3.5 h-3.5 text-accent-secondary" />
                Ollama
              </span>
              <span className={ollama.connected ? "text-accent-primary font-medium" : "text-status-warn"}>
                {ollama.connected ? `${modelCount} discovered` : "Offline (Demo ready)"}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                <Database className="w-3.5 h-3.5 text-accent-primary" />
                MongoDB
              </span>
              <span className={mongo.connected ? "text-accent-primary font-medium" : "text-status-warn"}>
                {mongo.connected
                  ? mongo.latencyMs != null
                    ? `Connected · ${mongo.latencyMs}ms`
                    : "Connected"
                  : mongo.state || "Disconnected"}
              </span>
            </div>

            {selectedModel && (
              <div className="pt-2 mt-1 border-t border-subtle">
                <p className="text-[10px] uppercase tracking-wider text-ink-secondary mb-0.5">
                  Active Model
                </p>
                <p className="font-mono text-[11px] text-ink-primary truncate">{selectedModel}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Navbar({ mobileOpen, onToggleMobile, mobileToggleRef }) {
  const router = useRouter();
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const openCommandPalette = useAppStore((s) => s.openCommandPalette);
  const activePipelineRunning = useAppStore((s) => s.activePipelineRunning);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 12);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const isHeroRoute = router.pathname === "/";
  const useTransparent = isHeroRoute && !scrolled && !mobileOpen;

  return (
    <header
      className={`sticky top-0 z-50 w-full transition-all duration-300 ${
        useTransparent
          ? "bg-transparent border-b border-transparent"
          : "glass-nav"
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* Left Zone: Logo + Live Status + Desktop Links */}
        <div className="flex items-center gap-3 lg:gap-6 min-w-0">
          <Link
            href="/"
            className="flex items-center rounded-lg focus-visible:outline-none"
            aria-label="Resilify AI home"
          >
            <ResilifyLogo size={30} showWordmark isActive={activePipelineRunning} />
          </Link>

          <SystemStatusBadge />

          <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-1 ml-1">
            {NAV_ITEMS.map((item) => {
              const active = item.match(router);
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative px-3 py-1.5 rounded-full text-[13px] font-medium transition-colors duration-200 ${
                    active
                      ? "text-ink-primary bg-elevated/90"
                      : "text-ink-secondary hover:text-ink-primary hover:bg-surface/70"
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute left-1/2 -translate-x-1/2 -bottom-[1px] h-[2px] w-4 rounded-full bg-accent-primary"
                    />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Right Zone: Theme Toggle + CmdK + Action Pills + Mobile Menu Trigger */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Open command palette"
            className="inline-flex items-center gap-2 h-9 px-2.5 sm:px-3 rounded-full border border-subtle bg-surface/65 hover:border-subtle-hover text-ink-secondary hover:text-ink-primary text-xs transition-colors"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Search</span>
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-elevated border border-subtle font-mono text-[10px] text-ink-secondary">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to Morning Mist (Light)" : "Switch to Midnight Slate (Dark)"}
            className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-subtle bg-surface/65 hover:border-subtle-hover text-ink-secondary hover:text-ink-primary transition-colors"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4 text-status-warn" />
            ) : (
              <Moon className="w-4 h-4 text-accent-secondary" />
            )}
          </button>

          <Link
            href="/console?action=ingest"
            className="hidden lg:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-xs font-medium border border-subtle bg-surface/70 hover:border-subtle-hover text-ink-primary transition-colors"
          >
            <Terminal className="w-3.5 h-3.5 text-accent-secondary" />
            Ingest Log
          </Link>

          <Link
            href="/console"
            className="hidden sm:inline-flex items-center justify-center h-9 px-4 rounded-full text-xs font-semibold btn-primary whitespace-nowrap"
          >
            Launch Console
          </Link>

          <button
            ref={mobileToggleRef}
            type="button"
            onClick={onToggleMobile}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen}
            aria-controls="resilify-mobile-drawer"
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-full border border-subtle bg-surface/75 hover:border-subtle-hover text-ink-primary transition-colors"
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
