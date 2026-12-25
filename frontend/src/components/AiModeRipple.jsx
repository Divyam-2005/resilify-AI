/**
 * Resilify AI — Unmistakable GPU-Composited Radial Shockwave Ripple (AiModeRipple.jsx)
 *
 * Mounted directly on `document.body` via React Portal (`position: fixed; inset: 0;
 * z-index: 9999; pointer-events: none; overflow: hidden`) so no header stacking
 * context or backdrop-filter can clip or obscure the wave.
 *
 * Renders a two-layer GPU-composited (`transform: scale(...)` + `opacity`) expanding wave:
 *   1. Crisp luminous leading shockwave ring (`2.5px` glowing border + bloom)
 *   2. Fast-fading radial tint wash trailing right behind the ring crest
 * Supports rapid re-toggling cleanly via unique `ripple.id` keys.
 */
import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useAppStore } from "../store/useAppStore";

function RippleWave({ ripple, onDone }) {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onDone(ripple.id);
    }, 780);
    return () => window.clearTimeout(timer);
  }, [ripple.id, onDone]);

  // Freeze geometry at creation so window resizing mid-ripple never shifts or restarts the wave
  const sharedBox = useMemo(() => {
    const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
    const vh = typeof window !== "undefined" ? window.innerHeight : 900;
    const maxRadius = Math.ceil(
      Math.hypot(Math.max(ripple.x, vw - ripple.x), Math.max(ripple.y, vh - ripple.y)) + 48
    );
    const diameter = maxRadius * 2;
    return {
      left: `${ripple.x - maxRadius}px`,
      top: `${ripple.y - maxRadius}px`,
      width: `${diameter}px`,
      height: `${diameter}px`,
    };
  }, [ripple.x, ripple.y]);

  const isCloud = ripple.targetMode === "cloud";
  const isLight = ripple.theme === "light";

  // Contrast-tuned dual-theme shockwave palettes (clear on both #07090F Dark & #EEF2F6 Light)
  const palette = isCloud
    ? isLight
      ? {
          ringBorder: "rgba(91, 68, 204, 0.82)",
          ringShadow:
            "0 0 24px 3px rgba(91, 68, 204, 0.34), inset 0 0 22px 0 rgba(79, 98, 212, 0.22)",
          wash:
            "radial-gradient(circle, transparent 42%, rgba(91, 68, 204, 0.08) 66%, rgba(88, 71, 194, 0.22) 91%, rgba(63, 91, 196, 0.14) 98%, transparent 100%)",
        }
      : {
          ringBorder: "rgba(160, 139, 255, 0.90)",
          ringShadow:
            "0 0 28px 4px rgba(139, 114, 255, 0.45), inset 0 0 24px 0 rgba(111, 140, 245, 0.26)",
          wash:
            "radial-gradient(circle, transparent 40%, rgba(149, 130, 246, 0.09) 65%, rgba(149, 130, 246, 0.26) 90%, rgba(108, 140, 248, 0.16) 98%, transparent 100%)",
        }
    : isLight
    ? {
        ringBorder: "rgba(21, 128, 110, 0.80)",
        ringShadow:
          "0 0 24px 3px rgba(21, 128, 110, 0.32), inset 0 0 20px 0 rgba(36, 138, 130, 0.22)",
        wash:
          "radial-gradient(circle, transparent 42%, rgba(24, 122, 109, 0.08) 66%, rgba(24, 122, 109, 0.22) 91%, rgba(45, 118, 168, 0.13) 98%, transparent 100%)",
      }
    : {
        ringBorder: "rgba(94, 196, 182, 0.90)",
        ringShadow:
          "0 0 28px 4px rgba(94, 196, 182, 0.44), inset 0 0 24px 0 rgba(94, 196, 182, 0.26)",
        wash:
          "radial-gradient(circle, transparent 40%, rgba(94, 196, 182, 0.09) 65%, rgba(94, 196, 182, 0.26) 90%, rgba(100, 184, 212, 0.16) 98%, transparent 100%)",
      };

  return (
    <>
      {/* Layer 2: Soft fast-fading radial tint wash trailing right behind crest */}
      <div
        className="ai-shockwave-wash"
        style={{
          ...sharedBox,
          background: palette.wash,
        }}
      />
      {/* Layer 1: Crisp luminous leading shockwave ring */}
      <div
        className="ai-shockwave-ring"
        onAnimationEnd={() => onDone(ripple.id)}
        style={{
          ...sharedBox,
          border: `2.5px solid ${palette.ringBorder}`,
          boxShadow: palette.ringShadow,
        }}
      />
    </>
  );
}

export default function AiModeRipple() {
  const [mounted, setMounted] = useState(false);
  const modeRipples = useAppStore((s) => s.modeRipples);
  const clearModeRipple = useAppStore((s) => s.clearModeRipple);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || !modeRipples || modeRipples.length === 0) return null;

  return createPortal(
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        pointerEvents: "none",
        overflow: "hidden",
      }}
    >
      {modeRipples.map((ripple) => (
        <RippleWave key={ripple.id} ripple={ripple} onDone={clearModeRipple} />
      ))}
    </div>,
    document.body
  );
}
