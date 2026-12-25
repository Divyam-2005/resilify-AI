/**
 * Resilify AI — Dual-Theme Interactive Code Diff Viewer (CodeDiffViewer.jsx)
 *
 * - True LCS line-level diff engine producing aligned Split and Unified views.
 * - PrismJS syntax highlighting styled via dual-theme WCAG AA CSS tokens.
 * - One-click "Copy Unified Diff" generating a standard Git unified patch.
 * - Zero horizontal clipping; clean mobile & desktop overflow handling.
 */
import React, { useMemo, useState } from "react";
import Prism from "prismjs";
import "prismjs/components/prism-javascript";
import { Check, Copy, Columns2, Rows3, FileCode2 } from "lucide-react";
import { useAppStore } from "../store/useAppStore";

const escapeHtml = (str) =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const highlightLine = (line) => {
  if (!line) return " ";
  try {
    const grammar = Prism.languages.javascript || Prism.languages.clike;
    if (grammar) {
      return Prism.highlight(line, grammar, "javascript");
    }
  } catch {
    // Fallback to plain escaped HTML if Prism throws on exotic input
  }
  return escapeHtml(line);
};

/**
 * Computes an LCS line-level diff between `original` and `proposed`.
 * Caps DP matrix gracefully for very large files while preserving exact small/medium diffs.
 */
function computeLineDiff(originalText = "", proposedText = "") {
  const a = String(originalText || "").replace(/\r\n/g, "\n").split("\n");
  const b = String(proposedText || "").replace(/\r\n/g, "\n").split("\n");

  const n = a.length;
  const m = b.length;

  // Guard against extreme pathological sizes (> 500 lines each)
  if (n * m > 250000) {
    const ops = [];
    const max = Math.max(n, m);
    for (let i = 0; i < max; i += 1) {
      if (i < n && i < m && a[i] === b[i]) {
        ops.push({ type: "context", oldNo: i + 1, newNo: i + 1, text: a[i] });
      } else {
        if (i < n) ops.push({ type: "del", oldNo: i + 1, newNo: null, text: a[i] });
        if (i < m) ops.push({ type: "add", oldNo: null, newNo: i + 1, text: b[i] });
      }
    }
    return ops;
  }

  // Standard LCS table
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const ops = [];
  let i = 0;
  let j = 0;
  let oldNo = 1;
  let newNo = 1;

  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ type: "context", oldNo: oldNo++, newNo: newNo++, text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: "del", oldNo: oldNo++, newNo: null, text: a[i] });
      i += 1;
    } else {
      ops.push({ type: "add", oldNo: null, newNo: newNo++, text: b[j] });
      j += 1;
    }
  }

  while (i < n) {
    ops.push({ type: "del", oldNo: oldNo++, newNo: null, text: a[i] });
    i += 1;
  }
  while (j < m) {
    ops.push({ type: "add", oldNo: null, newNo: newNo++, text: b[j] });
    j += 1;
  }

  return ops;
}

/**
 * Pairs contiguous del/add runs into aligned Split rows.
 */
function buildSplitRows(ops) {
  const rows = [];
  let idx = 0;

  while (idx < ops.length) {
    const op = ops[idx];
    if (op.type === "context") {
      rows.push({
        left: { type: "context", lineNo: op.oldNo, text: op.text },
        right: { type: "context", lineNo: op.newNo, text: op.text },
      });
      idx += 1;
      continue;
    }

    const dels = [];
    const adds = [];
    while (idx < ops.length && ops[idx].type !== "context") {
      if (ops[idx].type === "del") dels.push(ops[idx]);
      else adds.push(ops[idx]);
      idx += 1;
    }

    const count = Math.max(dels.length, adds.length);
    for (let k = 0; k < count; k += 1) {
      const d = dels[k];
      const a = adds[k];
      rows.push({
        left: d ? { type: "del", lineNo: d.oldNo, text: d.text } : { type: "empty", lineNo: null, text: "" },
        right: a ? { type: "add", lineNo: a.newNo, text: a.text } : { type: "empty", lineNo: null, text: "" },
      });
    }
  }

  return rows;
}

function buildUnifiedDiffText(ops, filename = "patch.js") {
  const cleanName = String(filename || "patch.js").replace(/^\/+/, "");
  const oldCount = ops.filter((o) => o.type !== "add").length;
  const newCount = ops.filter((o) => o.type !== "del").length;
  const header = [
    `--- a/${cleanName}`,
    `+++ b/${cleanName}`,
    `@@ -1,${oldCount} +1,${newCount} @@`,
  ];
  const body = ops.map((op) => {
    if (op.type === "del") return `-${op.text}`;
    if (op.type === "add") return `+${op.text}`;
    return ` ${op.text}`;
  });
  return [...header, ...body].join("\n");
}

function rowStyle(type) {
  if (type === "add") {
    return {
      backgroundColor: "var(--diff-add-bg)",
      boxShadow: "inset 2px 0 0 var(--diff-add-border)",
    };
  }
  if (type === "del") {
    return {
      backgroundColor: "var(--diff-del-bg)",
      boxShadow: "inset 2px 0 0 var(--diff-del-border)",
    };
  }
  return undefined;
}

export default function CodeDiffViewer({
  original = "",
  proposed = "",
  filename = "patch.js",
  defaultView = "split",
}) {
  const [viewMode, setViewMode] = useState(defaultView);
  const [copied, setCopied] = useState(false);
  const addToast = useAppStore((s) => s.addToast);

  const { ops, splitRows, addedCount, removedCount, unifiedPatch } = useMemo(() => {
    const computedOps = computeLineDiff(original, proposed);
    const added = computedOps.filter((o) => o.type === "add").length;
    const removed = computedOps.filter((o) => o.type === "del").length;
    return {
      ops: computedOps,
      splitRows: buildSplitRows(computedOps),
      addedCount: added,
      removedCount: removed,
      unifiedPatch: buildUnifiedDiffText(computedOps, filename),
    };
  }, [original, proposed, filename]);

  const handleCopyUnified = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(unifiedPatch);
      } else {
        const ta = document.createElement("textarea");
        ta.value = unifiedPatch;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      addToast({
        title: "Unified diff copied",
        description: `${filename} (+${addedCount} / −${removedCount}) ready to paste.`,
        variant: "success",
      });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard denial silently
    }
  };

  return (
    <div className="rounded-2xl border border-subtle bg-surface overflow-hidden w-full text-left shadow-calm">
      {/* Header Toolbar */}
      <div className="px-4 py-3 border-b border-subtle bg-elevated/45 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileCode2 className="w-4 h-4 text-accent-secondary flex-shrink-0" strokeWidth={1.75} />
          <span className="font-mono text-xs font-medium text-ink-primary truncate">
            {filename}
          </span>
          <div className="flex items-center gap-1.5 font-mono text-[11px] flex-shrink-0">
            <span className="text-accent-primary">+{addedCount}</span>
            <span className="text-status-error">−{removedCount}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {/* Split / Unified Segmented Control */}
          <div
            role="group"
            aria-label="Diff layout view"
            className="inline-flex items-center rounded-full border border-subtle bg-surface p-0.5 text-[11px]"
          >
            <button
              type="button"
              onClick={() => setViewMode("split")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium transition-colors ${
                viewMode === "split"
                  ? "bg-elevated text-ink-primary"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              <Columns2 className="w-3 h-3" />
              Split
            </button>
            <button
              type="button"
              onClick={() => setViewMode("unified")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium transition-colors ${
                viewMode === "unified"
                  ? "bg-elevated text-ink-primary"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              <Rows3 className="w-3 h-3" />
              Unified
            </button>
          </div>

          {/* Copy Unified Diff Button */}
          <button
            type="button"
            onClick={handleCopyUnified}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-subtle bg-surface hover:border-subtle-hover text-[11px] font-medium text-ink-primary transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-accent-primary" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3 h-3 text-ink-secondary" />
                Copy Unified Diff
              </>
            )}
          </button>
        </div>
      </div>

      {/* Diff Body */}
      {viewMode === "split" ? (
        <div className="grid md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border-subtle surface-code border-0">
          {/* Left Pane: Original */}
          <div className="min-w-0">
            <div className="px-3.5 py-1.5 border-b border-subtle bg-elevated/35 text-[10px] font-mono uppercase tracking-wider text-status-error">
              Original
            </div>
            <div className="py-1.5 overflow-x-auto max-h-[420px] overflow-y-auto prism-code terminal text-xs">
              {splitRows.map((row, idx) => (
                <div
                  key={`left-${idx}`}
                  style={rowStyle(row.left.type)}
                  className={`flex items-start min-w-max ${
                    row.left.type === "empty" ? "opacity-35 select-none" : ""
                  }`}
                >
                  <span className="w-9 text-right pr-2.5 pl-2 py-0.5 select-none text-[10px] text-ink-secondary/60 flex-shrink-0">
                    {row.left.lineNo ?? ""}
                  </span>
                  <span className="w-4 select-none py-0.5 text-[11px] flex-shrink-0 text-status-error">
                    {row.left.type === "del" ? "−" : " "}
                  </span>
                  <pre
                    className="pr-4 py-0.5 whitespace-pre font-mono text-ink-primary"
                    dangerouslySetInnerHTML={{ __html: highlightLine(row.left.text) }}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Right Pane: Proposed Fix */}
          <div className="min-w-0">
            <div className="px-3.5 py-1.5 border-b border-subtle bg-elevated/35 text-[10px] font-mono uppercase tracking-wider text-accent-primary">
              Proposed Patch
            </div>
            <div className="py-1.5 overflow-x-auto max-h-[420px] overflow-y-auto prism-code terminal text-xs">
              {splitRows.map((row, idx) => (
                <div
                  key={`right-${idx}`}
                  style={rowStyle(row.right.type)}
                  className={`flex items-start min-w-max ${
                    row.right.type === "empty" ? "opacity-35 select-none" : ""
                  }`}
                >
                  <span className="w-9 text-right pr-2.5 pl-2 py-0.5 select-none text-[10px] text-ink-secondary/60 flex-shrink-0">
                    {row.right.lineNo ?? ""}
                  </span>
                  <span className="w-4 select-none py-0.5 text-[11px] flex-shrink-0 text-accent-primary">
                    {row.right.type === "add" ? "+" : " "}
                  </span>
                  <pre
                    className="pr-4 py-0.5 whitespace-pre font-mono text-ink-primary"
                    dangerouslySetInnerHTML={{ __html: highlightLine(row.right.text) }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* Unified View */
        <div className="py-2 overflow-x-auto max-h-[460px] overflow-y-auto surface-code border-0 prism-code terminal text-xs">
          {ops.map((op, idx) => (
            <div key={`uni-${idx}`} style={rowStyle(op.type)} className="flex items-start min-w-max">
              <span className="w-9 text-right pr-2 pl-2 py-0.5 select-none text-[10px] text-ink-secondary/55 flex-shrink-0">
                {op.oldNo ?? ""}
              </span>
              <span className="w-9 text-right pr-2.5 py-0.5 select-none text-[10px] text-ink-secondary/55 flex-shrink-0 border-r border-subtle mr-2">
                {op.newNo ?? ""}
              </span>
              <span
                className={`w-4 select-none py-0.5 text-[11px] flex-shrink-0 ${
                  op.type === "add"
                    ? "text-accent-primary"
                    : op.type === "del"
                    ? "text-status-error"
                    : "text-ink-secondary/40"
                }`}
              >
                {op.type === "add" ? "+" : op.type === "del" ? "−" : " "}
              </span>
              <pre
                className="pr-4 py-0.5 whitespace-pre font-mono text-ink-primary"
                dangerouslySetInnerHTML={{ __html: highlightLine(op.text) }}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
