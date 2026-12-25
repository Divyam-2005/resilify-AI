/**
 * Resilify AI — Dual-Theme CodeDiffViewer Component (v2)
 * Fixes the invalid `bg-green-955/25` Tailwind typo and uses semantic dual-theme diff tokens.
 */
import React from "react";

export default function CodeDiffViewer({
  original = "",
  proposed = "",
  filename = "index.js",
}) {
  const originalLines = original.split("\n");
  const proposedLines = proposed.split("\n");

  const maxLines = Math.max(originalLines.length, proposedLines.length);
  const alignedOriginal = [...originalLines];
  const alignedProposed = [...proposedLines];

  while (alignedOriginal.length < maxLines) alignedOriginal.push("");
  while (alignedProposed.length < maxLines) alignedProposed.push("");

  return (
    <div className="border border-subtle rounded-xl overflow-hidden bg-surface w-full text-left font-mono shadow-calm">
      {/* Header Bar */}
      <div className="bg-elevated px-4 py-2.5 border-b border-subtle flex items-center justify-between gap-3 text-xs text-ink-secondary">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-accent-secondary flex-shrink-0" />
          <span className="font-semibold tracking-wide text-ink-primary truncate">{filename}</span>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0 text-[11px]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-sm bg-status-error/50 border border-status-error" />
            removed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-sm bg-accent-primary/50 border border-accent-primary" />
            added
          </span>
        </div>
      </div>

      {/* Side-by-Side Content */}
      <div className="grid md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border-subtle">
        {/* Original Code */}
        <div className="min-w-0">
          <div className="bg-elevated/50 px-3 py-1.5 border-b border-subtle text-[10px] uppercase font-bold text-status-error tracking-wider">
            Original Code
          </div>
          <div className="py-2 overflow-auto max-h-[400px] surface-code border-0">
            {alignedOriginal.map((line, index) => {
              const isEmpty = line.trim() === "";
              const isDiff = !isEmpty && proposedLines[index] !== line;

              return (
                <div
                  key={`orig-${index}`}
                  style={
                    isDiff
                      ? {
                          backgroundColor: "var(--diff-del-bg)",
                          borderLeft: "2px solid var(--diff-del-border)",
                        }
                      : undefined
                  }
                  className={`flex items-start px-2.5 py-0.5 leading-relaxed text-xs ${
                    isDiff ? "text-ink-primary" : "text-ink-secondary"
                  }`}
                >
                  <span className="w-8 text-right pr-3 select-none text-ink-secondary/60 text-[10px] flex-shrink-0">
                    {index + 1}
                  </span>
                  <pre className="flex-1 whitespace-pre font-mono">{line || " "}</pre>
                </div>
              );
            })}
          </div>
        </div>

        {/* Proposed Fix */}
        <div className="min-w-0">
          <div className="bg-elevated/50 px-3 py-1.5 border-b border-subtle text-[10px] uppercase font-bold text-accent-primary tracking-wider">
            Proposed Fix
          </div>
          <div className="py-2 overflow-auto max-h-[400px] surface-code border-0">
            {alignedProposed.map((line, index) => {
              const isEmpty = line.trim() === "";
              const isDiff = !isEmpty && originalLines[index] !== line;

              return (
                <div
                  key={`prop-${index}`}
                  style={
                    isDiff
                      ? {
                          backgroundColor: "var(--diff-add-bg)",
                          borderLeft: "2px solid var(--diff-add-border)",
                        }
                      : undefined
                  }
                  className={`flex items-start px-2.5 py-0.5 leading-relaxed text-xs ${
                    isDiff ? "text-ink-primary" : "text-ink-secondary"
                  }`}
                >
                  <span className="w-8 text-right pr-3 select-none text-ink-secondary/60 text-[10px] flex-shrink-0">
                    {index + 1}
                  </span>
                  <pre className="flex-1 whitespace-pre font-mono">{line || " "}</pre>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
