/**
 * Resilify AI — Whisper-Quiet DeepMind / Linear-Grade Navigation Bar (Navbar.jsx)
 *
 * - Fixed & completely transparent over the full-viewport hero (`/`), transitioning
 *   smoothly on scroll to frosted glass (`backdrop-filter: blur(18px)`).
 * - Borderless 14px navigation links (`opacity-70 hover:opacity-100`) with a subtle
 *   bottom hairline on the active route.
 * - Tiny, quiet live health dot tucked cleanly beside the brand (no boxed badge).
 * - Minimal borderless icon buttons for Cmd/Ctrl+K and Theme Toggle, one frosted-glass
 *   pill (`Ingest Log`), and one crisp monochrome contrast pill (`Launch Console`).
 */
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { Sun, Moon, Search, Menu, X, Cpu, Cloud, Sparkles, Database, HardDrive } from "lucide-react";
import ResilifyLogo from "./ResilifyLogo";
import AiModeSwitch from "./AiModeSwitch";
import { getEffectiveRuntimeStatus, useAppStore } from "../store/useAppStore";

export const NAV_ITEMS = [
  { label: "Overview", href: "/", match: (r) => r.pathname === "/" },
  {
    label: "Console",
    href: "/console",
    match: (r) => r.pathname === "/console",
  },
  {
    label: "Incidents",
    href: "/incidents",
    match: (r) => r.pathname === "/incidents" || r.pathname.startsWith("/incidents/"),
  },
  {
    label: "Sandbox",
    href: "/sandbox",
    match: (r) => r.pathname === "/sandbox",
  },
  {
    label: "Telemetry",
    href: "/telemetry",
    match: (r) => r.pathname === "/telemetry" || r.pathname === "/dashboard",
  },
];

function QuietHealthDot() {
  const systemHealth = useAppStore((s) => s.systemHealth);
  const aiMode = useAppStore((s) => s.aiMode);
  const cloudPreset = useAppStore((s) => s.cloudPreset);
  const cloudModel = useAppStore((s) => s.cloudModel);
  const cloudApiKey = useAppStore((s) => s.cloudApiKey);
  const cloudKeyVerified = useAppStore((s) => s.cloudKeyVerified);
  const cloudModels = useAppStore((s) => s.cloudModels);
  const selectedModel = useAppStore((s) => s.selectedModel);
  const [tooltipOpen, setTooltipOpen] = useState(false);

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

  let dotClass = "bg-ink-secondary/50";
  let statusLabel = "Checking";
  if (effective.status === "ok") {
    dotClass = "bg-accent-primary";
    statusLabel = "Operational";
  } else if (effective.status === "degraded") {
    dotClass = "bg-status-warn";
    statusLabel = "Degraded";
  } else if (effective.status === "offline") {
    dotClass = "bg-status-error/85";
    statusLabel = "Offline";
  }

  const ProviderIcon =
    effective.mode === "cloud" ? Cloud : effective.mode === "ollama" ? Cpu : Sparkles;

  const providerValue = effective.providerLabel;
  const activeModelDisplay = effective.activeModel;

  return (
    <div
      className="relative flex items-center"
      onMouseEnter={() => setTooltipOpen(true)}
      onMouseLeave={() => setTooltipOpen(false)}
    >
      <button
        type="button"
        onClick={() => setTooltipOpen((v) => !v)}
        onBlur={() => setTooltipOpen(false)}
        aria-label={`Runtime health: ${statusLabel}`}
        className="inline-flex items-center justify-center w-6 h-6 rounded-full hover:bg-ink-primary/[0.06] transition-colors"
      >
        <span className="relative flex h-1.5 w-1.5">
          {effective.status === "ok" && (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent-primary opacity-55" />
          )}
          <span className={`relative inline-flex rounded-full h-1.5 w-1.5 ${dotClass}`} />
        </span>
      </button>

      {tooltipOpen && (
        <div
          role="tooltip"
          className="absolute left-0 top-full mt-2.5 w-64 rounded-xl border border-subtle bg-surface/95 backdrop-blur-xl p-3.5 shadow-glass z-50 animate-fade-in"
        >
          <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-subtle">
            <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
              AI Runtime
            </span>
            <span
              className={`text-[11px] font-medium ${
                effective.status === "ok"
                  ? "text-accent-primary"
                  : effective.status === "degraded"
                  ? "text-status-warn"
                  : "text-status-error"
              }`}
            >
              {statusLabel}
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                <ProviderIcon className="w-3.5 h-3.5 text-accent-secondary" />
                Provider
              </span>
              <span
                className={
                  effective.mode === "ollama" || effective.mode === "cloud"
                    ? "text-ink-primary font-medium truncate max-w-[148px]"
                    : "text-ink-secondary"
                }
              >
                {providerValue}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                <StorageIcon className="w-3.5 h-3.5 text-accent-primary" />
                {effective.storageLabel}
              </span>
              <span
                className={
                  effective.storageConnected ? "text-ink-primary font-medium" : "text-ink-secondary"
                }
              >
                {effective.storageConnected
                  ? effective.storageMode === "local-file"
                    ? "Connected"
                    : effective.storageLatencyMs != null
                    ? `Connected · ${effective.storageLatencyMs}ms`
                    : "Connected"
                  : effective.storageState || "Disconnected"}
              </span>
            </div>

            {activeModelDisplay && (
              <div className="pt-2 mt-1 border-t border-subtle">
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <p className="text-[10px] uppercase tracking-wider text-ink-secondary">
                    Active Model
                  </p>
                  {effective.byok && effective.modelCount > 0 && (
                    <span className="font-mono text-[10px] text-ink-secondary">
                      {effective.modelCount} available
                    </span>
                  )}
                </div>
                <p className="font-mono text-[11px] text-ink-primary truncate">
                  {activeModelDisplay}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Navbar({
  mobileOpen,
  onToggleMobile,
  mobileToggleRef,
  desktopOffset = false,
}) {
  const router = useRouter();
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const openCommandPalette = useAppStore((s) => s.openCommandPalette);
  const activePipelineRunning = useAppStore((s) => s.activePipelineRunning);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 14);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const isHeroRoute = router.pathname === "/";
  const useTransparent = isHeroRoute && !scrolled && !mobileOpen;

  const topPos = desktopOffset ? "top-8" : "top-0";

  return (
    <header
      className={`${
        isHeroRoute ? `fixed ${topPos} left-0 right-0` : `sticky ${topPos}`
      } z-50 w-full transition-all duration-300 ${
        useTransparent ? "bg-transparent border-b border-transparent" : "glass-nav"
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-5 xl:px-8 h-16 flex items-center justify-between gap-2 lg:gap-3">
        {/* Left Zone: Brand + Quiet Health Dot + Borderless Desktop Nav Links */}
        <div className="flex items-center gap-4 xl:gap-8 min-w-0 shrink-0">
          <div className="flex items-center gap-1 shrink-0">
            <Link
              href="/"
              className="flex items-center whitespace-nowrap rounded-md focus-visible:ring-2 focus-visible:ring-accent-secondary focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
              aria-label="Resilify AI home"
            >
              <ResilifyLogo size={25} showWordmark isActive={activePipelineRunning} />
            </Link>
            <QuietHealthDot />
          </div>

          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-3.5 xl:gap-6 shrink-0"
          >
            {NAV_ITEMS.map((item) => {
              const active = item.match(router);
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative py-1 text-[13px] xl:text-[14px] tracking-[-0.01em] whitespace-nowrap shrink-0 transition-opacity duration-200 ${
                    active
                      ? "text-ink-primary opacity-100 font-medium"
                      : "text-ink-primary opacity-70 hover:opacity-100 font-normal"
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 right-0 -bottom-0.5 h-[1.5px] rounded-full bg-ink-primary/75"
                    />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Right Zone: Tiered Controls (xl: full | lg: no Ingest Log | sm: compact | <sm: icons+menu) */}
        <div className="flex items-center gap-1 sm:gap-1.5 xl:gap-2 shrink-0">
          <div className="hidden sm:flex items-center shrink-0">
            <AiModeSwitch />
          </div>

          <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Open command palette"
            title="Search & Commands (⌘K)"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full shrink-0 text-ink-primary/70 hover:text-ink-primary hover:bg-ink-primary/[0.06] transition-colors"
          >
            <Search className="w-[16px] h-[16px]" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
            className="inline-flex items-center justify-center w-8 h-8 rounded-full shrink-0 text-ink-primary/70 hover:text-ink-primary hover:bg-ink-primary/[0.06] transition-colors"
          >
            {theme === "dark" ? (
              <Sun className="w-[16px] h-[16px]" strokeWidth={1.75} />
            ) : (
              <Moon className="w-[16px] h-[16px]" strokeWidth={1.75} />
            )}
          </button>

          {/* Secondary pill visible only at >= 1280px (xl+) so 1024-1279px stays spacious */}
          <Link
            href="/console?action=ingest"
            className="hidden xl:inline-flex items-center justify-center h-9 px-4 text-[13px] btn-glass whitespace-nowrap shrink-0 ml-0.5"
          >
            Ingest Log
          </Link>

          {/* Primary contrast pill visible at >= 640px (sm+); moved into MobileDrawer < 640px */}
          <Link
            href="/console"
            className="hidden sm:inline-flex items-center justify-center h-8 xl:h-9 px-3 sm:px-3.5 xl:px-4 text-[12px] xl:text-[13px] btn-contrast whitespace-nowrap shrink-0"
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
            className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-full shrink-0 text-ink-primary/80 hover:text-ink-primary hover:bg-ink-primary/[0.06] transition-colors"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>
    </header>
  );
}
