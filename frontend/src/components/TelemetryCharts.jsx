/**
 * Resilify AI — Dual-Theme Telemetry Visualizations (TelemetryCharts.jsx)
 *
 * Zero-clutter, interactive SVG/HTML charts styled exclusively with semantic CSS
 * custom properties (`--accent-primary`, `--accent-secondary`, `--status-warn`,
 * `--status-error`, `--border-subtle`, `--text-primary`, `--text-secondary`)
 * guaranteeing WCAG AA legibility in both Dark (#07090F) and Light (#EEF2F6) modes.
 */
import React, { useState } from "react";
import { Cpu } from "lucide-react";

const SEVERITY_SERIES = [
  { key: "CRITICAL", label: "Critical", colorVar: "var(--status-error)" },
  { key: "HIGH", label: "High", colorVar: "var(--status-warn)" },
  { key: "MEDIUM", label: "Medium", colorVar: "var(--accent-secondary)" },
  { key: "LOW", label: "Low", colorVar: "var(--accent-primary)" },
];

const STAGE_SERIES = [
  { key: "parserMs", index: "01", label: "Log Parser", colorVar: "var(--accent-secondary)" },
  { key: "rcaMs", index: "02", label: "Root Cause", colorVar: "var(--accent-primary)" },
  { key: "patchMs", index: "03", label: "Patch Synthesis", colorVar: "var(--accent-secondary)" },
  { key: "sandboxMs", index: "04", label: "Sandbox Verify", colorVar: "var(--accent-primary)" },
];

export function formatDurationMs(ms) {
  if (typeof ms !== "number" || ms <= 0) return "0ms";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

// ─── 1. Severity Distribution Donut & Breakdown ───────────────────────────────

export function SeverityDistributionChart({ bySeverity = {}, total = 0 }) {
  const [hoveredKey, setHoveredKey] = useState(null);

  const items = SEVERITY_SERIES.map((s) => {
    const count = Number(bySeverity[s.key] || 0);
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    return { ...s, count, pct };
  });

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let runningOffset = 0;

  const activeItem = items.find((i) => i.key === hoveredKey) || null;

  return (
    <div className="rounded-2xl border border-subtle bg-surface p-5 shadow-calm h-full flex flex-col justify-between">
      <div className="flex items-center justify-between mb-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-secondary">
            Distribution
          </p>
          <h3 className="font-display font-medium text-base text-ink-primary mt-0.5">
            Severity Breakdown
          </h3>
        </div>
        <span className="font-mono text-[11px] text-ink-secondary">{total} total</span>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-6 my-auto">
        {/* Interactive SVG Ring */}
        <div className="relative w-36 h-36 flex-shrink-0">
          <svg
            viewBox="0 0 140 140"
            className="w-full h-full -rotate-90"
            role="img"
            aria-label="Incident severity distribution chart"
          >
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth="12"
            />
            {total > 0 &&
              items.map((seg) => {
                if (seg.count <= 0) return null;
                const segLength = (seg.count / total) * circumference;
                const dashOffset = -runningOffset;
                runningOffset += segLength;
                const dimmed = hoveredKey && hoveredKey !== seg.key;

                return (
                  <circle
                    key={seg.key}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={seg.colorVar}
                    strokeWidth={hoveredKey === seg.key ? "14" : "12"}
                    strokeDasharray={`${Math.max(segLength - 2, 1)} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                    opacity={dimmed ? 0.35 : 1}
                    className="transition-all duration-200 cursor-pointer"
                    onMouseEnter={() => setHoveredKey(seg.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                  />
                );
              })}
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
            <span className="font-display font-medium text-2xl text-ink-primary leading-none">
              {activeItem ? activeItem.count : total}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-ink-secondary mt-1">
              {activeItem ? `${activeItem.label} · ${activeItem.pct}%` : "Incidents"}
            </span>
          </div>
        </div>

        {/* Interactive Legend */}
        <div className="flex-1 w-full space-y-2.5">
          {items.map((item) => {
            const isActive = hoveredKey === item.key;
            return (
              <div
                key={item.key}
                onMouseEnter={() => setHoveredKey(item.key)}
                onMouseLeave={() => setHoveredKey(null)}
                className={`rounded-lg px-2.5 py-1.5 transition-colors cursor-default ${
                  isActive ? "bg-elevated/80" : "hover:bg-elevated/40"
                }`}
              >
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="inline-flex items-center gap-2 text-ink-primary font-medium">
                    <span
                      className="w-2 h-2 rounded-full flex-shrink-0"
                      style={{ backgroundColor: item.colorVar }}
                    />
                    {item.label}
                  </span>
                  <span className="font-mono text-[11px] text-ink-secondary">
                    {item.count} <span className="opacity-70">({item.pct}%)</span>
                  </span>
                </div>
                <div className="h-1 rounded-full bg-elevated overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${item.pct}%`,
                      backgroundColor: item.colorVar,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── 2. 7-Day Resolution Trend SVG Chart ──────────────────────────────────────

export function ResolutionTrendChart({ trend = [] }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const safeData =
    Array.isArray(trend) && trend.length > 0
      ? trend
      : [
          { date: "d1", label: "Day 1", total: 0, resolved: 0 },
          { date: "d2", label: "Day 2", total: 0, resolved: 0 },
          { date: "d3", label: "Day 3", total: 0, resolved: 0 },
          { date: "d4", label: "Day 4", total: 0, resolved: 0 },
          { date: "d5", label: "Day 5", total: 0, resolved: 0 },
          { date: "d6", label: "Day 6", total: 0, resolved: 0 },
          { date: "d7", label: "Today", total: 0, resolved: 0 },
        ];

  const width = 560;
  const height = 210;
  const pad = { top: 18, right: 18, bottom: 32, left: 32 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(
    4,
    ...safeData.map((d) => Math.max(d.total || 0, d.resolved || 0))
  );
  const yTicks = [0, Math.ceil(maxVal / 2), maxVal];

  const xFor = (i) =>
    pad.left + (safeData.length > 1 ? (i / (safeData.length - 1)) * plotW : plotW / 2);
  const yFor = (val) => pad.top + plotH - (Math.max(0, val) / maxVal) * plotH;

  const totalPoints = safeData.map((d, i) => `${xFor(i)},${yFor(d.total || 0)}`).join(" ");
  const resolvedPoints = safeData.map((d, i) => `${xFor(i)},${yFor(d.resolved || 0)}`).join(" ");

  const resolvedAreaPath =
    safeData.length > 0
      ? `M ${xFor(0)},${pad.top + plotH} ${safeData
          .map((d, i) => `L ${xFor(i)},${yFor(d.resolved || 0)}`)
          .join(" ")} L ${xFor(safeData.length - 1)},${pad.top + plotH} Z`
      : "";

  const hoveredPoint = hoveredIdx != null ? safeData[hoveredIdx] : null;

  return (
    <div className="rounded-2xl border border-subtle bg-surface p-5 shadow-calm h-full flex flex-col justify-between">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-secondary">
            7-Day Velocity
          </p>
          <h3 className="font-display font-medium text-base text-ink-primary mt-0.5">
            Incident Resolution Trend
          </h3>
        </div>

        <div className="flex items-center gap-4 text-[11px] text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-[2px] rounded-full bg-accent-secondary" />
            Diagnosed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-[2px] rounded-full bg-accent-primary" />
            Resolved
          </span>
        </div>
      </div>

      <div className="relative w-full">
        {/* Floating Accessible Hover Tooltip */}
        {hoveredPoint && (
          <div className="absolute right-2 top-1 z-10 rounded-xl border border-subtle bg-surface/95 backdrop-blur-md px-3 py-2 shadow-glass text-[11px] pointer-events-none">
            <p className="font-mono text-[10px] text-ink-secondary mb-1">
              {hoveredPoint.label}
            </p>
            <div className="flex items-center gap-3 font-mono">
              <span className="text-accent-secondary">
                {hoveredPoint.total} diagnosed
              </span>
              <span className="text-accent-primary">
                {hoveredPoint.resolved} resolved
              </span>
            </div>
          </div>
        )}

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto overflow-visible"
          role="img"
          aria-label="7-day incident resolution trend chart"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id="resilify-trend-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal Hairline Gridlines & Y Labels */}
          {yTicks.map((tick) => {
            const y = yFor(tick);
            return (
              <g key={tick}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke="var(--border-subtle)"
                  strokeWidth="1"
                />
                <text
                  x={pad.left - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="var(--text-secondary)"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Hover Vertical Crosshair */}
          {hoveredIdx != null && (
            <line
              x1={xFor(hoveredIdx)}
              y1={pad.top}
              x2={xFor(hoveredIdx)}
              y2={pad.top + plotH}
              stroke="var(--border-hover)"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          )}

          {/* Resolved Area Fill */}
          <path d={resolvedAreaPath} fill="url(#resilify-trend-area)" />

          {/* Diagnosed Polyline */}
          <polyline
            fill="none"
            stroke="var(--accent-secondary)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={totalPoints}
          />

          {/* Resolved Polyline */}
          <polyline
            fill="none"
            stroke="var(--accent-primary)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={resolvedPoints}
          />

          {/* Points & X-Axis Labels + Wide Hover Hit Columns */}
          {safeData.map((d, i) => {
            const cx = xFor(i);
            const colW = plotW / Math.max(safeData.length, 1);
            const active = hoveredIdx === i;

            return (
              <g key={d.date || i}>
                <circle
                  cx={cx}
                  cy={yFor(d.total || 0)}
                  r={active ? 4.5 : 2.8}
                  fill="var(--bg-surface)"
                  stroke="var(--accent-secondary)"
                  strokeWidth="2"
                />
                <circle
                  cx={cx}
                  cy={yFor(d.resolved || 0)}
                  r={active ? 4.5 : 2.8}
                  fill="var(--bg-surface)"
                  stroke="var(--accent-primary)"
                  strokeWidth="2"
                />
                <text
                  x={cx}
                  y={height - 8}
                  textAnchor="middle"
                  fill={active ? "var(--text-primary)" : "var(--text-secondary)"}
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {d.label}
                </text>
                <rect
                  x={cx - colW / 2}
                  y={pad.top}
                  width={colW}
                  height={plotH + 22}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(i)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

// ─── 3. 4-Stage Latency Breakdown & Model Telemetry ───────────────────────────

export function StageLatencyChart({ avgStageLatencies = {}, modelBreakdown = [] }) {
  const [hoveredKey, setHoveredKey] = useState(null);

  const stages = STAGE_SERIES.map((s) => ({
    ...s,
    ms: Number(avgStageLatencies[s.key] || 0),
  }));

  const maxStageMs = Math.max(1, ...stages.map((s) => s.ms));
  const sumStageMs = stages.reduce((acc, s) => acc + s.ms, 0) || 1;

  return (
    <div className="rounded-2xl border border-subtle bg-surface p-5 shadow-calm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-secondary">
            Pipeline Profiling
          </p>
          <h3 className="font-display font-medium text-base text-ink-primary mt-0.5">
            Average Stage Latency Breakdown
          </h3>
        </div>
        <span className="font-mono text-xs text-ink-secondary">
          Total MTTD: <strong className="text-ink-primary font-medium">{formatDurationMs(avgStageLatencies.totalMs || 0)}</strong>
        </span>
      </div>

      <div className="space-y-3.5">
        {stages.map((stage) => {
          const widthPct = stage.ms > 0 ? Math.max(4, Math.round((stage.ms / maxStageMs) * 100)) : 0;
          const sharePct = stage.ms > 0 ? Math.round((stage.ms / sumStageMs) * 100) : 0;
          const isHovered = hoveredKey === stage.key;

          return (
            <div
              key={stage.key}
              onMouseEnter={() => setHoveredKey(stage.key)}
              onMouseLeave={() => setHoveredKey(null)}
              className={`rounded-xl px-3 py-2 transition-colors ${
                isHovered ? "bg-elevated/75" : "bg-elevated/30"
              }`}
            >
              <div className="flex items-center justify-between text-xs mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] text-ink-secondary">{stage.index}</span>
                  <span className="font-medium text-ink-primary">{stage.label}</span>
                </div>
                <div className="flex items-center gap-2.5 font-mono text-[11px]">
                  <span className="text-ink-secondary">{sharePct}% share</span>
                  <span className="text-ink-primary font-medium">{formatDurationMs(stage.ms)}</span>
                </div>
              </div>
              <div className="h-1.5 rounded-full bg-surface overflow-hidden border border-subtle">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${widthPct}%`,
                    backgroundColor: stage.colorVar,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {Array.isArray(modelBreakdown) && modelBreakdown.length > 0 && (
        <div className="pt-4 border-t border-subtle">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-secondary mb-2.5">
            Local Model Performance
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {modelBreakdown.map((m) => (
              <div
                key={m.model}
                className="rounded-xl border border-subtle bg-elevated/35 px-3 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Cpu className="w-3.5 h-3.5 text-accent-secondary flex-shrink-0" />
                  <span className="font-mono text-[11px] text-ink-primary truncate">{m.model}</span>
                </div>
                <span className="font-mono text-[10px] text-ink-secondary flex-shrink-0">
                  {m.count}× · {formatDurationMs(m.avgLatencyMs)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
