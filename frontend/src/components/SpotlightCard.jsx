/**
 * Resilify AI — Cursor-Tracking Radial Spotlight Card (SpotlightCard.jsx)
 *
 * Updates CSS custom properties directly on the DOM node during pointermove
 * (zero React re-renders) to illuminate razor-thin 1px borders and card surfaces
 * in both Dark (mist-indigo/eucalyptus) and Light (deep indigo/teal) themes.
 */
import React, { useRef } from "react";

export default function SpotlightCard({ children, className = "" }) {
  const cardRef = useRef(null);

  const handlePointerMove = (e) => {
    const el = cardRef.current;
    if (!el || e.pointerType === "touch") return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--spot-x", `${e.clientX - rect.left}px`);
    el.style.setProperty("--spot-y", `${e.clientY - rect.top}px`);
    el.style.setProperty("--spot-opacity", "1");
  };

  const handlePointerLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty("--spot-opacity", "0");
  };

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`spotlight-card ${className}`}
    >
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}
