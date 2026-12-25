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
import { useAppStore } from "../store/useAppStore";

export default function Layout({ children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileToggleRef = useRef(null);

  const initTheme = useAppStore((s) => s.initTheme);
  const initAiMode = useAppStore((s) => s.initAiMode);
  const hydrateAuth = useAppStore((s) => s.hydrateAuth);
  const fetchSystemHealth = useAppStore((s) => s.fetchSystemHealth);
  const fetchPresets = useAppStore((s) => s.fetchPresets);

  useEffect(() => {
    initTheme();
    initAiMode();
    hydrateAuth();
    fetchSystemHealth();
    fetchPresets();

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchSystemHealth();
      }
    }, 30000);

    return () => window.clearInterval(interval);
  }, [initTheme, initAiMode, hydrateAuth, fetchSystemHealth, fetchPresets]);

  const handleCloseMobile = useCallback(() => setMobileOpen(false), []);
  const handleToggleMobile = useCallback(() => setMobileOpen((v) => !v), []);

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink-primary overflow-x-clip transition-colors duration-200">
      <Navbar
        mobileOpen={mobileOpen}
        onToggleMobile={handleToggleMobile}
        mobileToggleRef={mobileToggleRef}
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
