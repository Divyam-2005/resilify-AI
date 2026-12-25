/**
 * Resilify AI — Shared Application Shell & Layout Wrapper (Layout.jsx)
 *
 * Mounted globally in `_app.js` so every route inherits:
 * - Hydrated theme & auth state
 * - Live GET /api/system/health polling & preset discovery
 * - DeepMind-inspired sticky glass Navbar, MobileDrawer, and Global CommandPalette
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import Navbar from "./Navbar";
import MobileDrawer from "./MobileDrawer";
import CommandPalette from "./CommandPalette";
import ToastHost from "./ToastHost";
import AiModeRipple from "./AiModeRipple";
import { isDesktopApp } from "../services/api";
import { useAppStore } from "../store/useAppStore";

export default function Layout({ children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopShell, setDesktopShell] = useState(false);
  const mobileToggleRef = useRef(null);

  const initTheme = useAppStore((s) => s.initTheme);
  const initAiMode = useAppStore((s) => s.initAiMode);
  const hydrateAuth = useAppStore((s) => s.hydrateAuth);
  const ensureLocalDesktopAuth = useAppStore((s) => s.ensureLocalDesktopAuth);
  const fetchSystemHealth = useAppStore((s) => s.fetchSystemHealth);
  const fetchPresets = useAppStore((s) => s.fetchPresets);

  useEffect(() => {
    const runningInDesktop = isDesktopApp();
    setDesktopShell(runningInDesktop);
    initTheme();
    initAiMode();
    hydrateAuth();
    if (runningInDesktop) {
      ensureLocalDesktopAuth();
    }
    fetchSystemHealth();
    fetchPresets();

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchSystemHealth();
      }
    }, 30000);

    return () => window.clearInterval(interval);
  }, [initTheme, initAiMode, hydrateAuth, ensureLocalDesktopAuth, fetchSystemHealth, fetchPresets]);

  const handleCloseMobile = useCallback(() => setMobileOpen(false), []);
  const handleToggleMobile = useCallback(() => setMobileOpen((v) => !v), []);

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink-primary overflow-x-clip transition-colors duration-200">
      {desktopShell && (
        <div
          aria-hidden="true"
          style={{ WebkitAppRegion: "drag" }}
          className="sticky top-0 z-[60] h-8 w-full flex items-center px-4 bg-canvas/95 border-b border-subtle select-none"
        >
          <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-ink-secondary/80">
            Resilify AI · Local Desktop
          </span>
        </div>
      )}
      <Navbar
        mobileOpen={mobileOpen}
        onToggleMobile={handleToggleMobile}
        mobileToggleRef={mobileToggleRef}
        desktopOffset={desktopShell}
      />
      <MobileDrawer
        open={mobileOpen}
        onClose={handleCloseMobile}
        returnFocusRef={mobileToggleRef}
      />
      <CommandPalette />
      <AiModeRipple />
      <ToastHost />
      <div className="flex-1 flex flex-col">{children}</div>
    </div>
  );
}
