/**
 * Resilify AI — Dual-Theme Streaming Sandbox Terminal (SandboxTerminal.jsx)
 *
 * Shared across Operator Console (`/console`), Sandbox Studio (`/sandbox`), and
 * Incident Detail (`/incidents/[id]`).
 * - Streams live `sandbox:stdout` output cleanly with auto-scroll.
 * - Shows allowlisted command selector, PASS / FAIL / RUNNING status badge,
 *   exit code, assertion tally, and a "Re-run Sandbox Verification" button.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Terminal, Play, CheckCircle2, XCircle, Loader2, ShieldCheck } from "lucide-react";

const ALLOWLISTED_COMMANDS = [
  "sandbox:verify",
  "node --check",
  "node --test",
  "node -v",
];

export default function SandboxTerminal({
  streamingOutput = "",
  result = null,
  isRunning = false,
  suggestedCommands = [],
  canRerun = false,
  onRerun,
  error = "",
  title = "Sandbox Verification",
}) {
  const outputRef = useRef(null);

  const commandOptions = useMemo(() => {
    const allowedSet = new Set(ALLOWLISTED_COMMANDS);
    const merged = [...ALLOWLISTED_COMMANDS];
    (suggestedCommands || []).forEach((cmd) => {
      const cleaned = String(cmd || "").trim();
      if (cleaned && allowedSet.has(cleaned) && !merged.includes(cleaned)) {
        merged.push(cleaned);
      }
    });
    return merged;
  }, [suggestedCommands]);

  const [selectedCommand, setSelectedCommand] = useState(commandOptions[0] || "sandbox:verify");

  // Keep terminal scrolled to latest streamed output
  useEffect(() => {
    const el = outputRef.current;
    if (el && (isRunning || streamingOutput)) {
      el.scrollTop = el.scrollHeight;
    }
  }, [streamingOutput, isRunning, result]);

  const stdoutText = streamingOutput || result?.stdout || "";
  const stderrText = result?.stderr || "";
  const hasOutput = Boolean(stdoutText.trim() || stderrText.trim());

  let statusPill = (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-elevated text-ink-secondary border border-subtle">
      Idle
    </span>
  );

  if (isRunning) {
    statusPill = (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-accent-secondary/15 text-accent-secondary border border-accent-secondary/30">
        <Loader2 className="w-3 h-3 animate-spin" />
        Running
      </span>
    );
  } else if (result) {
    statusPill = result.success ? (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-accent-primary/15 text-accent-primary border border-accent-primary/30">
        <CheckCircle2 className="w-3 h-3" />
        PASS · exit {result.exitCode ?? 0}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-status-error/15 text-status-error border border-status-error/30">
        <XCircle className="w-3 h-3" />
        FAIL · exit {result.exitCode ?? 1}
      </span>
    );
  }

  return (
    <div className="rounded-2xl border border-subtle bg-surface overflow-hidden shadow-calm">
      {/* Terminal Header */}
      <div className="px-4 py-3 border-b border-subtle bg-elevated/45 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Terminal className="w-4 h-4 text-accent-primary flex-shrink-0" strokeWidth={1.75} />
          <span className="text-xs font-medium text-ink-primary">{title}</span>
          {statusPill}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Allowlisted verification command"
            value={selectedCommand}
            onChange={(e) => setSelectedCommand(e.target.value)}
            disabled={isRunning}
            className="h-8 rounded-full border border-subtle bg-surface px-3 font-mono text-[11px] text-ink-primary focus:outline-none focus:border-accent-secondary disabled:opacity-60"
          >
            {commandOptions.map((cmd) => (
              <option key={cmd} value={cmd}>
                $ {cmd}
              </option>
            ))}
          </select>

          {canRerun && typeof onRerun === "function" && (
            <button
              type="button"
              onClick={() => onRerun(selectedCommand)}
              disabled={isRunning}
              className="btn-glass inline-flex items-center gap-1.5 h-8 px-3.5 text-[11px] disabled:opacity-50"
            >
              {isRunning ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Verifying...
                </>
              ) : (
                <>
                  <Play className="w-3 h-3 text-accent-primary" />
                  Re-run Sandbox Verification
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Metadata Sub-bar */}
      {result && (
        <div className="px-4 py-2 border-b border-subtle bg-surface/60 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-ink-secondary">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>cmd: {result.command || selectedCommand}</span>
            {result.duration && <span>duration: {result.duration}</span>}
            {result.assertions && result.assertions.total > 0 && (
              <span className={result.assertions.failed === 0 ? "text-accent-primary" : "text-status-error"}>
                assertions: {result.assertions.passed}/{result.assertions.total} passed
              </span>
            )}
            {result.truncated && (
              <span className="text-status-warn">output capped (32KB)</span>
            )}
          </div>
          <span className="inline-flex items-center gap-1 text-[10px] text-ink-secondary">
            <ShieldCheck className="w-3 h-3 text-accent-primary" />
            shell: false · ephemeral tmpdir
          </span>
        </div>
      )}

      {/* Inline Error Alert */}
      {error && (
        <div
          role="alert"
          className="px-4 py-2.5 bg-status-error/12 border-b border-status-error/25 text-xs text-status-error"
        >
          {error}
        </div>
      )}

      {/* Terminal Output Viewport */}
      <div
        ref={outputRef}
        className="surface-code border-0 p-4 max-h-72 overflow-y-auto overflow-x-auto terminal text-xs"
      >
        {hasOutput ? (
          <div className="space-y-3">
            {stdoutText && (
              <pre className="whitespace-pre-wrap break-words text-ink-primary leading-relaxed">
                {stdoutText}
              </pre>
            )}
            {stderrText && (
              <pre className="whitespace-pre-wrap break-words text-status-error leading-relaxed border-t border-subtle pt-2.5">
                {stderrText}
              </pre>
            )}
          </div>
        ) : (
          <p className="text-ink-secondary text-xs">
            {isRunning
              ? "Awaiting isolated sandbox stdout stream..."
              : "No sandbox execution yet. Run diagnostics or trigger allowlisted patch verification above."}
          </p>
        )}
      </div>
    </div>
  );
}
