/**
 * Resilify AI — GPU-Composited Radial AI Mode Ripple Overlay (AiModeRipple.jsx)
 *
 * Expands a whisper-luminous radial wave from the exact `(x, y)` bounding-box
 * center of the Local <-> Cloud toggle whenever the user switches AI modes.
 * Respects `prefers-reduced-motion: reduce`.
 */
import React, { useEffect } from "react";
import { useAppStore } from "../store/useAppStore";

export default function AiModeRipple() {
  const modeRipple = useAppStore((s) => s.modeRipple);
  const clearModeRipple = useAppStore((s) => s.clearModeRipple);

  useEffect(() => {
    if (!modeRipple) return undefined;
    const timer = window.setTimeout(() => {
      clearModeRipple(modeRipple.id);
    }, 720);
    return () => window.clearTimeout(timer);
  }, [modeRipple, clearModeRipple]);

  if (!modeRipple) return null;

  const isCloud = modeRipple.targetMode === "cloud";
  const maxRadius = Math.ceil(
    Math.hypot(
      Math.max(modeRipple.x, (typeof window !== "undefined" ? window.innerWidth : 1440) - modeRipple.x),
      Math.max(modeRipple.y, (typeof window !== "undefined" ? window.innerHeight : 900) - modeRipple.y)
    ) + 40
  );

  // Subtle radial glow wave matching Local (emerald/cyan) or Cloud (luminous violet/indigo)
  const bgGradient = isCloud
    ? `radial-gradient(circle at ${modeRipple.x}px ${modeRipple.y}px, rgba(149, 130, 246, 0.24) 0%, rgba(111, 140, 245, 0.14) 38%, rgba(149, 130, 246, 0.04) 70%, transparent 100%)`
    : `radial-gradient(circle at ${modeRipple.x}px ${modeRipple.y}px, rgba(94, 196, 182, 0.24) 0%, rgba(100, 184, 212, 0.14) 38%, rgba(94, 196, 182, 0.04) 70%, transparent 100%)`;

  return (
    <div
      key={modeRipple.id}
      aria-hidden="true"
      className="ai-mode-ripple"
      style={{
        "--ripple-x": `${modeRipple.x}px`,
        "--ripple-y": `${modeRipple.y}px`,
        "--ripple-r": `${maxRadius}px`,
        background: bgGradient,
      }}
    />
  );
}
