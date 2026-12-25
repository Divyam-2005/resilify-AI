/**
 * Resilify AI — Responsive Mobile & Tablet Navigation Drawer (< 1024px)
 *
 * Features:
 * - Smooth slide-over transition with frosted backdrop
 * - Escape-key dismissal
 * - Full keyboard Tab / Shift+Tab focus trapping & focus restoration
 */
import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import {
  X,
  Sun,
  Moon,
  Search,
  Terminal,
  Cpu,
  Database,
  LogOut,
  LogIn,
  ArrowRight,
} from "lucide-react";
import ResilifyLogo from "./ResilifyLogo";
import { NAV_ITEMS } from "./Navbar";
import { useAppStore } from "../store/useAppStore";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function MobileDrawer({ open, onClose, returnFocusRef }) {
  const router = useRouter();
  const drawerRef = useRef(null);
  const closeBtnRef = useRef(null);

  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const openCommandPalette = useAppStore((s) => s.openCommandPalette);
  const systemHealth = useAppStore((s) => s.systemHealth);
  const user = useAppStore((s) => s.user);
  const clearAuth = useAppStore((s) => s.clearAuth);

  // Close drawer automatically on route navigation
  useEffect(() => {
    const handleRouteChange = () => onClose();
    router.events.on("routeChangeStart", handleRouteChange);
    return () => router.events.off("routeChangeStart", handleRouteChange);
  }, [router.events, onClose]);

  // Body scroll lock, Escape handling, and focus trap
  useEffect(() => {
    if (!open) return undefined;

    const prevOverflow = document.body.style.overflow;
    const returnTarget = returnFocusRef?.current;
    document.body.style.overflow = "hidden";

    // Move initial focus inside drawer
    const rafId = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === "Tab" && drawerRef.current) {
        const focusables = Array.from(
          drawerRef.current.querySelectorAll(FOCUSABLE_SELECTOR)
        );
        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      returnTarget?.focus();
    };
  }, [open, onClose, returnFocusRef]);

  const ollama = systemHealth?.ollama || {};
  const mongo = systemHealth?.mongodb || {};
  const modelCount = Array.isArray(ollama.models) ? ollama.models.length : 0;

  const handleLogout = () => {
    clearAuth();
    onClose();
    router.push("/login");
  };

  const handleOpenSearch = () => {
    onClose();
    window.setTimeout(() => openCommandPalette(), 60);
  };

  return (
    <div
      id="resilify-mobile-drawer"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile navigation"
      aria-hidden={!open}
      className={`fixed inset-0 z-50 lg:hidden transition-opacity duration-300 ${
        open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
      }`}
    >
      {/* Frosted Backdrop */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-canvas/70 backdrop-blur-sm"
        aria-hidden="true"
      />

      {/* Slide-over Panel */}
      <div
        ref={drawerRef}
        className={`absolute right-0 top-0 bottom-0 w-full max-w-[320px] bg-surface border-l border-subtle shadow-glass flex flex-col transition-transform duration-300 ease-out ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 h-16 border-b border-subtle">
          <Link href="/" onClick={onClose} className="inline-flex items-center">
            <ResilifyLogo size={26} showWordmark />
          </Link>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="w-8 h-8 rounded-full border border-subtle bg-elevated/70 flex items-center justify-center text-ink-secondary hover:text-ink-primary transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto px-4 py-5 space-y-6">
          <button
            type="button"
            onClick={handleOpenSearch}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated/60 text-xs text-ink-secondary hover:text-ink-primary hover:border-subtle-hover transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <Search className="w-3.5 h-3.5" />
              Jump, switch model, or load preset…
            </span>
            <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface border border-subtle">
              ⌘K
            </kbd>
          </button>

          <nav aria-label="Mobile routes" className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const active = item.match(router);
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={onClose}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? "bg-elevated text-ink-primary border border-subtle"
                      : "text-ink-secondary hover:text-ink-primary hover:bg-elevated/50"
                  }`}
                >
                  <span>{item.label}</span>
                  {active && <span className="w-1.5 h-1.5 rounded-full bg-accent-primary" />}
                </Link>
              );
            })}
          </nav>

          {/* Runtime Health Snapshot */}
          <div className="rounded-xl border border-subtle bg-elevated/50 p-3.5 space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-secondary">
              Local Stack Status
            </p>
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                <Cpu className="w-3.5 h-3.5 text-accent-secondary" />
                Ollama
              </span>
              <span className={ollama.connected ? "text-accent-primary font-medium" : "text-status-warn"}>
                {ollama.connected ? `Online (${modelCount})` : "Offline (Demo)"}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                <Database className="w-3.5 h-3.5 text-accent-primary" />
                MongoDB
              </span>
              <span className={mongo.connected ? "text-accent-primary font-medium" : "text-status-warn"}>
                {mongo.connected ? "Connected" : "Degraded"}
              </span>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="space-y-2.5">
            <Link
              href="/console"
              onClick={onClose}
              className="btn-primary w-full flex items-center justify-center gap-2 text-xs py-2.5"
            >
              Launch Console
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/console?action=ingest"
              onClick={onClose}
              className="btn-secondary w-full flex items-center justify-center gap-2 text-xs py-2.5"
            >
              <Terminal className="w-3.5 h-3.5 text-accent-secondary" />
              Ingest Log
            </Link>
          </div>
        </div>

        {/* Footer: Theme & Account */}
        <div className="px-4 py-4 border-t border-subtle flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-subtle bg-elevated/70 text-xs text-ink-primary hover:border-subtle-hover transition-colors"
          >
            {theme === "dark" ? (
              <>
                <Sun className="w-3.5 h-3.5 text-status-warn" />
                Light Mode
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-accent-secondary" />
                Dark Mode
              </>
            )}
          </button>

          {user ? (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs text-status-error hover:bg-status-error/10 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          ) : (
            <Link
              href="/login"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs text-accent-secondary hover:bg-accent-secondary/10 transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
