/**
 * Resilify AI — Responsive Mobile & Tablet Navigation Drawer (< 1024px)
 * Aligned with Phase 4 whisper-quiet typography and monochrome contrast CTAs.
 */
import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import {
  X,
  Sun,
  Moon,
  Search,
  Cpu,
  Database,
  HardDrive,
  LogOut,
  LogIn,
  ArrowRight,
} from "lucide-react";
import ResilifyLogo from "./ResilifyLogo";
import AiModeSwitch from "./AiModeSwitch";
import { NAV_ITEMS } from "./Navbar";
import { getEffectiveRuntimeStatus, useAppStore } from "../store/useAppStore";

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
  const aiMode = useAppStore((s) => s.aiMode);
  const cloudPreset = useAppStore((s) => s.cloudPreset);
  const cloudModel = useAppStore((s) => s.cloudModel);
  const cloudApiKey = useAppStore((s) => s.cloudApiKey);
  const cloudKeyVerified = useAppStore((s) => s.cloudKeyVerified);
  const cloudModels = useAppStore((s) => s.cloudModels);
  const selectedModel = useAppStore((s) => s.selectedModel);
  const user = useAppStore((s) => s.user);
  const clearAuth = useAppStore((s) => s.clearAuth);

  useEffect(() => {
    const handleRouteChange = () => onClose();
    router.events.on("routeChangeStart", handleRouteChange);
    return () => router.events.off("routeChangeStart", handleRouteChange);
  }, [router.events, onClose]);

  useEffect(() => {
    if (!open) return undefined;

    const prevOverflow = document.body.style.overflow;
    const returnTarget = returnFocusRef?.current;
    document.body.style.overflow = "hidden";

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
      <div
        onClick={onClose}
        className="absolute inset-0 bg-canvas/75 backdrop-blur-sm"
        aria-hidden="true"
      />

      <div
        ref={drawerRef}
        className={`absolute right-0 top-0 bottom-0 w-full max-w-[320px] bg-surface border-l border-subtle shadow-glass flex flex-col transition-transform duration-300 ease-out ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-5 h-16 border-b border-subtle">
          <Link href="/" onClick={onClose} className="inline-flex items-center">
            <ResilifyLogo size={24} showWordmark />
          </Link>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="w-8 h-8 rounded-full flex items-center justify-center text-ink-secondary hover:text-ink-primary hover:bg-ink-primary/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* Mirrored Local <-> Cloud AI Mode Switch & BYOK Settings */}
          <div className="rounded-xl border border-subtle bg-elevated/40 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-ink-secondary mb-2">
              AI Mode &amp; BYOK
            </p>
            <AiModeSwitch inline onActionDone={onClose} />
          </div>

          <button
            type="button"
            onClick={handleOpenSearch}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated/55 text-xs text-ink-secondary hover:text-ink-primary hover:border-subtle-hover transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <Search className="w-3.5 h-3.5" />
              Command Palette…
            </span>
            <kbd className="font-mono text-[10px] text-ink-secondary">⌘K</kbd>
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
                  className={`flex items-center justify-between py-2.5 px-2 text-[15px] transition-opacity ${
                    active
                      ? "text-ink-primary opacity-100 font-medium"
                      : "text-ink-primary opacity-65 hover:opacity-100"
                  }`}
                >
                  <span>{item.label}</span>
                  {active && <span className="w-1.5 h-1.5 rounded-full bg-accent-primary" />}
                </Link>
              );
            })}
          </nav>

          <div className="rounded-xl border border-subtle bg-elevated/45 p-3.5 space-y-2">
            <p className="text-[10px] font-medium uppercase tracking-wider text-ink-secondary">
              Runtime Status
            </p>
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                <Cpu className="w-3.5 h-3.5 text-accent-secondary" />
                AI Provider
              </span>
              <span
                className={
                  effective.mode === "ollama" || effective.mode === "cloud"
                    ? "text-accent-primary font-medium truncate max-w-[150px]"
                    : "text-ink-secondary"
                }
              >
                {effective.providerLabel}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                <StorageIcon className="w-3.5 h-3.5 text-accent-primary" />
                {effective.storageLabel}
              </span>
              <span
                className={
                  effective.storageConnected ? "text-accent-primary font-medium" : "text-ink-secondary"
                }
              >
                {effective.storageConnected ? "Connected" : "Degraded"}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            <Link
              href="/console"
              onClick={onClose}
              className="btn-contrast w-full flex items-center justify-center gap-2 text-xs py-2.5"
            >
              Launch Console
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/console?action=ingest"
              onClick={onClose}
              className="btn-glass w-full flex items-center justify-center text-xs py-2.5"
            >
              Ingest Log
            </Link>
          </div>
        </div>

        <div className="px-5 py-4 border-t border-subtle flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-ink-secondary hover:text-ink-primary transition-colors"
          >
            {theme === "dark" ? (
              <>
                <Sun className="w-3.5 h-3.5" />
                Light Mode
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5" />
                Dark Mode
              </>
            )}
          </button>

          {user ? (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs text-status-error hover:opacity-80 transition-opacity"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          ) : (
            <Link
              href="/login"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs text-ink-secondary hover:text-ink-primary transition-colors"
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
