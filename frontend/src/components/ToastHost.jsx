/**
 * Resilify AI — Subtle Dual-Theme Toast Host (ToastHost.jsx)
 *
 * Non-intrusive bottom-right notification stack wired to Zustand `useAppStore`:
 * - Unified Diff copied
 * - Pipeline run cancelled
 * - Sandbox verification passed / failed
 * - Ollama offline / Demo Mode notice
 */
import React from "react";
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from "lucide-react";
import { useAppStore } from "../store/useAppStore";

const VARIANT_META = {
  success: {
    icon: CheckCircle2,
    iconClass: "text-accent-primary",
    accentBar: "bg-accent-primary",
  },
  info: {
    icon: Info,
    iconClass: "text-accent-secondary",
    accentBar: "bg-accent-secondary",
  },
  warn: {
    icon: AlertTriangle,
    iconClass: "text-status-warn",
    accentBar: "bg-status-warn",
  },
  error: {
    icon: XCircle,
    iconClass: "text-status-error",
    accentBar: "bg-status-error",
  },
};

export default function ToastHost() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="System notifications"
      className="fixed bottom-5 right-5 z-[70] flex flex-col gap-2.5 w-[calc(100vw-2.5rem)] max-w-sm pointer-events-none"
    >
      {toasts.map((toast) => {
        const meta = VARIANT_META[toast.variant] || VARIANT_META.info;
        const Icon = meta.icon;

        return (
          <div
            key={toast.id}
            role="status"
            className="pointer-events-auto relative overflow-hidden rounded-xl border border-subtle bg-surface/95 backdrop-blur-xl shadow-glass px-3.5 py-3 flex items-start gap-3 animate-slide-up"
          >
            <span
              aria-hidden="true"
              className={`absolute left-0 top-0 bottom-0 w-[2px] ${meta.accentBar}`}
            />
            <Icon className={`w-4 h-4 flex-shrink-0 mt-0.5 ${meta.iconClass}`} strokeWidth={1.85} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-ink-primary leading-snug">{toast.title}</p>
              {toast.description && (
                <p className="text-[11px] text-ink-secondary mt-0.5 leading-relaxed">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="text-ink-secondary hover:text-ink-primary rounded-md p-0.5 transition-colors flex-shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
