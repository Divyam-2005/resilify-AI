/**
 * Resilify AI — Dual-Contrast WebGL2 Cursor-Reactive Luminous Halo (LuminousHalo.jsx)
 *
 * - Authentic WebGL2 GLSL fragment shader with automatic high-DPI Canvas2D fallback.
 * - Completely decoupled from React re-renders via requestAnimationFrame & Zustand subscribe.
 * - Smoothly interpolates Dark (#07090F volumetric bloom) <-> Light (#EEF2F6 optical
 *   mineral refraction) shader uniforms in real time with zero canvas remount or flicker.
 * - Damped spring inertia pointer magnetism pulls the nearest arc, intensifies local
 *   specular sheen, and casts a subtle ambient cursor glow; touch devices get calm
 *   autonomous breathing + tap ripple.
 * - Exposes `variant` ("hero" | "orb") and `mode` ("idle" | "analyzing" | "synthesizing" | "verified").
 * - Caps DPR at 2, pauses off-screen via IntersectionObserver, honors prefers-reduced-motion.
 */
import React, { useEffect, useRef } from "react";
import { useAppStore } from "../store/useAppStore";

const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uThemeMix;       // 0.0 = Dark (#07090F), 1.0 = Light (#EEF2F6)
uniform float uAiModeMix;      // 0.0 = Local (emerald/cyan), 1.0 = Cloud (violet/indigo)
uniform vec2 uMouse;           // Aspect-corrected centered coords
uniform float uMouseActive;    // 0.0 -> 1.0 pointer engagement
uniform float uRipple;         // Touch ripple phase (0..1)
uniform float uRippleStrength; // Touch ripple decay (0..1)
uniform vec2 uModePulse;       // x: mode-switch shockwave phase, y: impulse strength (0..1)
uniform float uVariant;        // 0.0 = hero, 1.0 = orb
uniform vec4 uMode;            // x: energy, y: flowSpeed, z: cyanBias, w: verifiedGlow

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 centerOffset = vec2(0.0, mix(0.015, 0.0, uVariant));
  vec2 p = (vUv - 0.5 - centerOffset) * vec2(aspect, 1.0);

  float len = length(p);
  vec2 dir = p / max(len, 0.0001);
  float angle = atan(p.y, p.x);

  // Hero fills ~68% of viewport height (diameter = 2 * 0.34 = 0.68), clamping gracefully on mobile
  float heroR = min(0.34, aspect * 0.405);
  float orbR = min(0.365, aspect * 0.365);
  float R = mix(heroR, orbR, uVariant);

  // Autonomous serene breathing + organic angular harmonic undulation
  float t = uTime;
  float energy = uMode.x;
  float breathe =
    (sin(angle * 2.0 + t * 0.52) * 0.0042 +
     cos(angle * 3.0 - t * 0.36) * 0.0026 +
     sin(t * 0.65) * 0.0032) * energy;

  // Touch tap ripple along circumference
  float rippleBand = exp(-abs(len - R) * 16.0);
  float rippleOffset = sin(angle * 5.0 - uRipple * 10.0) * 0.009 * uRippleStrength * rippleBand;

  // 1-shot AI mode toggle swell + echo pulse synced with viewport shockwave
  float pulseWave = uModePulse.x;
  float pulseAmp = uModePulse.y;
  float modeSwell = sin(clamp(pulseWave, 0.0, 1.0) * 3.14159265) * mix(0.017, 0.028, uVariant) * pulseAmp;

  // Fluid cursor magnetism: pull nearest arc smoothly toward pointer & boost specular crest
  float mouseLen = length(uMouse);
  vec2 mouseDir = uMouse / max(mouseLen, 0.0001);
  float arcAlignment = pow(max(0.0, dot(dir, mouseDir)), 3.2);
  float mouseNearRing = exp(-pow(mouseLen - R, 2.0) * 4.2);
  float radialDelta = clamp(mouseLen - R, -0.22, 0.24);
  float magneticPull =
    (radialDelta * 0.145 + 0.011) *
    arcAlignment *
    uMouseActive *
    (0.45 + 0.55 * mouseNearRing);

  float rEff = R + breathe + rippleOffset + modeSwell + magneticPull;
  float d = len - rEff;

  // Concentric echo ring radiating briefly outward from the halo during mode toggle
  float echoDist = len - (R + pulseWave * mix(0.11, 0.15, uVariant));
  float modeEcho = exp(-abs(echoDist) * mix(46.0, 28.0, uVariant)) * pulseAmp * 0.55;

  // Local specular sheen focused along magnetized arc
  float specular =
    pow(max(0.0, dot(dir, mouseDir)), 5.8) *
    uMouseActive *
    (0.5 + 0.5 * mouseNearRing);

  // Organic orbital color flow blending mist-indigo and eucalyptus-cyan
  float flowNoise = valueNoise(dir * 2.2 + vec2(t * 0.12, -t * 0.09));
  float spectralWave = 0.5 + 0.5 * sin(angle * 2.0 - t * uMode.y + flowNoise * 1.35);
  float spectralMix = clamp(mix(spectralWave, 0.82, uMode.z), 0.0, 1.0);

  // Keep the calm interior center crystal-clear for >= 7:1 text legibility
  float centerClear = smoothstep(R * 0.34, R * 0.84, len);

  // Layered optical ring profiles
  float filament = exp(-abs(d) * mix(168.0, 92.0, uVariant));
  float innerRim = exp(-abs(d) * mix(44.0, 26.0, uVariant));
  float velvetAura = exp(-d * d * mix(124.0, 58.0, uVariant));
  float outerMist = exp(-d * d * mix(22.0, 14.0, uVariant)) * centerClear;
  float rippleGlow = exp(-abs(d) * 32.0) * uRippleStrength * 0.35;

  // Ambient cursor light across canvas
  float cursorDist = length(p - uMouse);
  float cursorAmbient = exp(-cursorDist * cursorDist * 2.9) * uMouseActive;

  // ── DARK MODE (#07090F): Additive / Screen Volumetric Bloom ───────────────
  vec3 darkCanvas = vec3(0.02745, 0.03529, 0.05882);   // #07090F
  // Local (cool emerald / arctic-cyan) <-> Cloud (luminous violet / electric-indigo)
  vec3 darkLocalA = vec3(0.45098, 0.61961, 0.89020);   // Mist-indigo-cyan
  vec3 darkLocalB = vec3(0.36863, 0.76863, 0.71373);   // #5EC4B6 Arctic-cyan / emerald
  vec3 darkCloudA = vec3(0.60784, 0.48235, 0.96863);   // #9B7BF7 Luminous violet
  vec3 darkCloudB = vec3(0.42353, 0.54902, 0.97255);   // #6C8CF8 Electric-indigo

  vec3 darkColorA = mix(darkLocalA, darkCloudA, uAiModeMix);
  vec3 darkColorB = mix(darkLocalB, darkCloudB, uAiModeMix);
  vec3 pearlCore  = mix(vec3(0.94902, 0.98039, 0.98824), vec3(0.96078, 0.94902, 1.00000), uAiModeMix);

  vec3 darkAura = mix(darkColorA, darkColorB, spectralMix);
  vec3 darkBloom =
    darkAura * (outerMist * (0.25 + pulseAmp * 0.16) + velvetAura * (0.48 + pulseAmp * 0.26) + rippleGlow + modeEcho) +
    mix(darkAura, pearlCore, 0.54) * innerRim * (0.48 + specular * 0.32 + uMode.w * 0.14 + pulseAmp * 0.34) +
    pearlCore * filament * (0.90 + specular * 0.65 + pulseAmp * 0.38) +
    darkAura * cursorAmbient * 0.075;

  // Soft filmic shoulder keeps pearl core luminous without harsh digital clipping
  vec3 darkCol = darkCanvas + darkBloom / (1.0 + darkBloom * 0.30);

  // ── LIGHT MODE (#EEF2F6): Translucent Atmospheric Refraction & Depth ──────
  vec3 lightCanvas     = vec3(0.93333, 0.94902, 0.96471); // #EEF2F6
  vec3 lightLocalA     = vec3(0.24706, 0.35686, 0.70980); // #3F5BB5 Mineral indigo
  vec3 lightLocalB     = vec3(0.09412, 0.47843, 0.42745); // #187A6D Deep eucalyptus
  vec3 lightLocalEdge  = vec3(0.16471, 0.27059, 0.46667); // #2A4577 Slate edge
  vec3 lightCloudA     = vec3(0.36863, 0.27451, 0.76863); // #5E46C4 Deep violet
  vec3 lightCloudB     = vec3(0.24706, 0.35686, 0.76863); // #3F5BC4 Electric mineral indigo
  vec3 lightCloudEdge  = vec3(0.20392, 0.17255, 0.43922); // #342C70 Deep indigo-violet edge

  vec3 lightColorA = mix(lightLocalA, lightCloudA, uAiModeMix);
  vec3 lightColorB = mix(lightLocalB, lightCloudB, uAiModeMix);
  vec3 slateEdge   = mix(lightLocalEdge, lightCloudEdge, uAiModeMix);

  vec3 lightAura = mix(lightColorA, lightColorB, spectralMix);
  vec3 lightCol = lightCanvas;

  // Whisper-soft cursor atmospheric tint
  lightCol = mix(lightCol, lightAura, clamp(cursorAmbient * 0.048, 0.0, 0.06));
  // Controlled outer atmospheric depth (center interior kept airy for >= 7:1 contrast)
  lightCol = mix(lightCol, lightAura, clamp(outerMist * 0.17, 0.0, 0.22));
  // Velvety mineral refraction band
  lightCol = mix(lightCol, lightAura, clamp(velvetAura * (0.36 + pulseAmp * 0.18) + rippleGlow * 0.32 + modeEcho * 0.42, 0.0, 0.52));
  // Crisp slate-indigo inner edge + core filament
  float edgeWeight = clamp(innerRim * (0.42 + pulseAmp * 0.18) + filament * (0.72 + specular * 0.22 + pulseAmp * 0.16), 0.0, 0.90);
  lightCol = mix(lightCol, slateEdge, edgeWeight);
  // Subtle optical sheen crest on magnetized arc
  lightCol += vec3(0.08, 0.11, 0.14) * filament * specular;

  // Smooth real-time crossfade between Dark and Light modes
  vec3 canvasBase = mix(darkCanvas, lightCanvas, uThemeMix);
  vec3 col = mix(darkCol, lightCol, uThemeMix);

  // Seamless outer edge fade so canvas bounds never show against page background
  float edgeDist = length((vUv - 0.5) * vec2(1.0, 1.0));
  float edgeMask = 1.0 - smoothstep(0.46, 0.72, edgeDist);
  col = mix(canvasBase, col, mix(edgeMask, 1.0, uVariant));

  fragColor = vec4(col, 1.0);
}
`;

const MODE_PARAMS = {
  idle: [1.0, 0.42, 0.0, 0.0],
  analyzing: [1.45, 0.95, 0.15, 0.0],
  synthesizing: [1.35, 1.15, 0.45, 0.1],
  verified: [0.85, 0.35, 0.85, 0.6],
};

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function initWebGL2(canvas) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    powerPreference: "high-performance",
    preserveDrawingBuffer: false,
  });
  if (!gl) return null;

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  const vao = gl.createVertexArray();
  const buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  // Full-screen oversized triangle covering NDC [-1, 1]
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW
  );

  const posLoc = gl.getAttribLocation(program, "aPos");
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const uniforms = {
    uResolution: gl.getUniformLocation(program, "uResolution"),
    uTime: gl.getUniformLocation(program, "uTime"),
    uThemeMix: gl.getUniformLocation(program, "uThemeMix"),
    uAiModeMix: gl.getUniformLocation(program, "uAiModeMix"),
    uMouse: gl.getUniformLocation(program, "uMouse"),
    uMouseActive: gl.getUniformLocation(program, "uMouseActive"),
    uRipple: gl.getUniformLocation(program, "uRipple"),
    uRippleStrength: gl.getUniformLocation(program, "uRippleStrength"),
    uModePulse: gl.getUniformLocation(program, "uModePulse"),
    uVariant: gl.getUniformLocation(program, "uVariant"),
    uMode: gl.getUniformLocation(program, "uMode"),
  };

  return {
    gl,
    program,
    vs,
    fs,
    vao,
    buffer,
    uniforms,
    dispose: () => {
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    },
  };
}

function drawCanvas2DFallback(ctx, width, height, state) {
  const aspect = width / Math.max(height, 1);
  const cx = width * 0.5;
  const cy = height * (state.variant === "hero" ? 0.485 : 0.5);
  const baseRadius =
    (state.variant === "hero"
      ? Math.min(height * 0.34, width * 0.405)
      : Math.min(width, height) * 0.365) *
    (1 + Math.sin(Math.min(state.modePulseWave, 1) * Math.PI) * 0.055 * state.modePulseAmp);

  const isLight = state.themeMix > 0.5;
  const isCloud = state.aiModeMix > 0.5;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = isLight ? "#EEF2F6" : "#07090F";
  ctx.fillRect(0, 0, width, height);

  // Subtle ambient cursor glow
  if (state.mouseActive > 0.01) {
    const mx = cx + (state.curX / Math.max(aspect, 0.01)) * width;
    const my = cy - state.curY * height;
    const ambGrad = ctx.createRadialGradient(mx, my, 0, mx, my, Math.max(width, height) * 0.35);
    ambGrad.addColorStop(
      0,
      isLight
        ? isCloud
          ? `rgba(88, 71, 194, ${0.06 * state.mouseActive})`
          : `rgba(63, 91, 181, ${0.06 * state.mouseActive})`
        : isCloud
        ? `rgba(155, 123, 247, ${0.09 * state.mouseActive})`
        : `rgba(123, 150, 232, ${0.08 * state.mouseActive})`
    );
    ambGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = ambGrad;
    ctx.fillRect(0, 0, width, height);
  }

  // Outer velvet ring aura
  const auraGrad = ctx.createRadialGradient(
    cx,
    cy,
    baseRadius * 0.72,
    cx,
    cy,
    baseRadius * 1.42
  );
  if (isLight) {
    auraGrad.addColorStop(0, "rgba(238, 242, 246, 0)");
    auraGrad.addColorStop(0.45, isCloud ? "rgba(94, 70, 196, 0.25)" : "rgba(63, 91, 181, 0.24)");
    auraGrad.addColorStop(0.62, isCloud ? "rgba(63, 91, 196, 0.16)" : "rgba(24, 122, 109, 0.16)");
    auraGrad.addColorStop(1, "rgba(238, 242, 246, 0)");
  } else {
    auraGrad.addColorStop(0, "rgba(7, 9, 15, 0)");
    auraGrad.addColorStop(0.46, isCloud ? "rgba(155, 123, 247, 0.40)" : "rgba(123, 150, 232, 0.38)");
    auraGrad.addColorStop(0.64, isCloud ? "rgba(108, 140, 248, 0.26)" : "rgba(94, 196, 182, 0.24)");
    auraGrad.addColorStop(1, "rgba(7, 9, 15, 0)");
  }
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, baseRadius * 1.42, 0, Math.PI * 2);
  ctx.fill();

  // Magnetized ring filament path
  const segments = 128;
  const mouseLen = Math.hypot(state.curX, state.curY);
  const mouseAngle = Math.atan2(state.curY, state.curX);

  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= segments; i += 1) {
    const theta = (i / segments) * Math.PI * 2;
    const align = Math.pow(Math.max(0, Math.cos(theta - mouseAngle)), 3);
    const pull = align * state.mouseActive * Math.min(baseRadius * 0.08, mouseLen * height * 0.08);
    const breathe =
      (Math.sin(theta * 2 + state.time * 0.5) * 0.004 +
        Math.cos(theta * 3 - state.time * 0.35) * 0.0025) *
      baseRadius;
    const r = baseRadius + breathe + pull;
    const x = cx + Math.cos(theta) * r;
    const y = cy - Math.sin(theta) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();

  const strokeGrad = ctx.createLinearGradient(
    cx - baseRadius,
    cy - baseRadius,
    cx + baseRadius,
    cy + baseRadius
  );
  if (isLight) {
    strokeGrad.addColorStop(0, isCloud ? "rgba(52, 44, 112, 0.84)" : "rgba(45, 69, 122, 0.82)");
    strokeGrad.addColorStop(0.5, isCloud ? "rgba(94, 70, 196, 0.76)" : "rgba(63, 91, 181, 0.72)");
    strokeGrad.addColorStop(1, isCloud ? "rgba(63, 91, 196, 0.78)" : "rgba(31, 125, 110, 0.78)");
  } else {
    strokeGrad.addColorStop(0, isCloud ? "rgba(245, 242, 255, 0.94)" : "rgba(242, 247, 255, 0.92)");
    strokeGrad.addColorStop(0.5, isCloud ? "rgba(155, 123, 247, 0.88)" : "rgba(123, 150, 232, 0.85)");
    strokeGrad.addColorStop(1, isCloud ? "rgba(108, 140, 248, 0.88)" : "rgba(94, 196, 182, 0.88)");
  }

  ctx.lineWidth = state.variant === "hero" ? 2.2 : 1.8;
  ctx.strokeStyle = strokeGrad;
  ctx.stroke();
  ctx.restore();
}

export default function LuminousHalo({
  variant = "hero",
  mode = "idle",
  className = "",
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const variantRef = useRef(variant);
  const modeRef = useRef(mode);
  const pendingSizeRef = useRef({ w: 0, h: 0 });

  variantRef.current = variant;
  modeRef.current = mode;

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || typeof window === "undefined") return undefined;

    const readDomTheme = () => {
      const domTheme = document.documentElement.getAttribute("data-theme");
      if (domTheme === "light") return 1;
      if (domTheme === "dark") return 0;
      return useAppStore.getState().theme === "light" ? 1 : 0;
    };

    const readDomAiMode = () => {
      const domAi = document.documentElement.getAttribute("data-ai-mode");
      if (domAi === "cloud") return 1;
      if (domAi === "local") return 0;
      return useAppStore.getState().aiMode === "cloud" ? 1 : 0;
    };

    const reducedMotionQuery = window.matchMedia
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

    const state = {
      time: 0,
      themeMix: readDomTheme(),
      targetTheme: readDomTheme(),
      aiModeMix: readDomAiMode(),
      targetAiMode: readDomAiMode(),
      targetX: 0,
      targetY: 0,
      curX: 0,
      curY: 0,
      vx: 0,
      vy: 0,
      mouseActive: 0,
      targetMouseActive: 0,
      ripple: 0,
      rippleStrength: 0,
      modePulseWave: 0,
      modePulseAmp: 0,
      lastPulseNonce: useAppStore.getState().modePulseNonce || 0,
      modeVec: [...(MODE_PARAMS[modeRef.current] || MODE_PARAMS.idle)],
      reducedMotion: Boolean(reducedMotionQuery?.matches),
      isVisible: true,
      variant: variantRef.current,
    };

    const triggerModeImpulse = () => {
      if (state.reducedMotion) return;
      state.modePulseWave = 0;
      state.modePulseAmp = 1;
    };

    // Subscribe to Zustand theme, aiMode & pulse nonce without causing React re-renders
    const unsubscribeStore = useAppStore.subscribe((storeState) => {
      state.targetTheme = storeState.theme === "light" ? 1 : 0;
      const nextAi = storeState.aiMode === "cloud" ? 1 : 0;
      const nonceChanged = storeState.modePulseNonce !== state.lastPulseNonce;
      if (nextAi !== state.targetAiMode || nonceChanged) {
        state.targetAiMode = nextAi;
        state.lastPulseNonce = storeState.modePulseNonce;
        triggerModeImpulse();
      }
    });

    // Also observe `<html data-theme>` and `<html data-ai-mode>` directly
    const htmlObserver = new MutationObserver(() => {
      state.targetTheme = readDomTheme();
      const domAi = readDomAiMode();
      if (domAi !== state.targetAiMode) {
        state.targetAiMode = domAi;
        triggerModeImpulse();
      }
    });
    htmlObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-ai-mode"],
    });

    const onReducedMotionChange = (e) => {
      state.reducedMotion = Boolean(e.matches);
    };
    if (reducedMotionQuery?.addEventListener) {
      reducedMotionQuery.addEventListener("change", onReducedMotionChange);
    }

    // Initialize WebGL2 once for component lifetime (fallback to Canvas2D)
    const webgl = initWebGL2(canvas);
    const ctx2d = webgl ? null : canvas.getContext("2d", { alpha: true });

    // Zero-flicker resize pattern:
    // ResizeObserver & window.resize ONLY record target dimensions into pendingSizeRef.
    // Backing buffer mutation (canvas.width / canvas.height) happens ONLY inside rAF
    // synchronously right before gl.drawArrays / 2D draw so no blank frame is ever painted.
    const measurePendingSize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      pendingSizeRef.current.w = w;
      pendingSizeRef.current.h = h;
    };

    measurePendingSize();
    const resizeObserver = new ResizeObserver(measurePendingSize);
    resizeObserver.observe(container);
    window.addEventListener("resize", measurePendingSize, { passive: true });

    // Pointer tracking with damped spring target + touch ripple fallback
    const updatePointerFromEvent = (clientX, clientY) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = (clientX - rect.left) / rect.width;
      const ny = (clientY - rect.top) / rect.height;
      const aspect = rect.width / Math.max(rect.height, 1);
      const centerYOffset = variantRef.current === "hero" ? 0.015 : 0.0;
      state.targetX = (nx - 0.5) * aspect;
      state.targetY = 0.5 - ny - centerYOffset;
    };

    const onPointerMove = (e) => {
      if (e.pointerType === "touch") return;
      const rect = container.getBoundingClientRect();
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      if (inside) {
        updatePointerFromEvent(e.clientX, e.clientY);
        state.targetMouseActive = 1;
      } else {
        state.targetMouseActive = 0;
      }
    };

    const onPointerDown = (e) => {
      const rect = container.getBoundingClientRect();
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      if (!inside) return;
      if (e.pointerType === "touch") {
        state.ripple = 0;
        state.rippleStrength = 1;
      } else {
        updatePointerFromEvent(e.clientX, e.clientY);
        state.ripple = 0;
        state.rippleStrength = 0.6;
      }
    };

    const onWindowBlur = () => {
      state.targetMouseActive = 0;
    };

    // Listen on window for hero so buttons/text over the canvas never block cursor magnetism
    const pointerTarget = variantRef.current === "hero" ? window : container;
    pointerTarget.addEventListener("pointermove", onPointerMove, { passive: true });
    pointerTarget.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("blur", onWindowBlur);

    // Pause animation off-screen
    let rafId = 0;
    let lastTs = performance.now();

    const renderFrame = (now) => {
      if (!state.isVisible) {
        rafId = 0;
        return;
      }

      const rawDt = (now - lastTs) / 1000;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      lastTs = now;

      state.variant = variantRef.current;

      // Smoothly interpolate Dark <-> Light theme mix without remounting
      state.themeMix += (state.targetTheme - state.themeMix) * Math.min(1, dt * 6.5);

      // Smoothly interpolate Local (emerald/cyan) <-> Cloud (violet/indigo) over ~600ms
      const aiLerp = state.reducedMotion ? 1 : 1 - Math.exp(-dt * 5.2);
      state.aiModeMix += (state.targetAiMode - state.aiModeMix) * aiLerp;

      // Smoothly interpolate operational mode parameters
      const targetMode = MODE_PARAMS[modeRef.current] || MODE_PARAMS.idle;
      for (let i = 0; i < 4; i += 1) {
        state.modeVec[i] += (targetMode[i] - state.modeVec[i]) * Math.min(1, dt * 4.5);
      }

      if (!state.reducedMotion) {
        state.time += dt;

        // Damped spring physics for silky pointer magnetism
        const stiffness = 62;
        const damping = 12.5;
        const ax = (state.targetX - state.curX) * stiffness - state.vx * damping;
        const ay = (state.targetY - state.curY) * stiffness - state.vy * damping;
        state.vx += ax * dt;
        state.vy += ay * dt;
        state.curX += state.vx * dt;
        state.curY += state.vy * dt;

        state.mouseActive +=
          (state.targetMouseActive - state.mouseActive) * Math.min(1, dt * 4.5);

        if (state.rippleStrength > 0.002) {
          state.ripple += dt * 1.15;
          state.rippleStrength *= Math.pow(0.18, dt);
        } else {
          state.rippleStrength = 0;
        }

        if (state.modePulseAmp > 0.003) {
          state.modePulseWave = Math.min(1.35, state.modePulseWave + dt * 1.55);
          state.modePulseAmp *= Math.pow(0.055, dt);
        } else {
          state.modePulseAmp = 0;
        }
      } else {
        state.mouseActive = 0;
        state.rippleStrength = 0;
        state.modePulseAmp = 0;
      }

      // Synchronously resize backing buffer ONLY inside rAF right before drawing
      const targetW = pendingSizeRef.current.w || 1;
      const targetH = pendingSizeRef.current.h || 1;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        if (webgl) {
          webgl.gl.viewport(0, 0, targetW, targetH);
        }
      }

      if (webgl) {
        const { gl, program, vao, uniforms } = webgl;
        gl.useProgram(program);
        gl.bindVertexArray(vao);
        gl.uniform2f(uniforms.uResolution, canvas.width, canvas.height);
        gl.uniform1f(uniforms.uTime, state.time);
        gl.uniform1f(uniforms.uThemeMix, state.themeMix);
        gl.uniform1f(uniforms.uAiModeMix, state.aiModeMix);
        gl.uniform2f(uniforms.uMouse, state.curX, state.curY);
        gl.uniform1f(uniforms.uMouseActive, state.mouseActive);
        gl.uniform1f(uniforms.uRipple, state.ripple);
        gl.uniform1f(uniforms.uRippleStrength, state.rippleStrength);
        gl.uniform2f(uniforms.uModePulse, state.modePulseWave, state.modePulseAmp);
        gl.uniform1f(uniforms.uVariant, state.variant === "orb" ? 1.0 : 0.0);
        gl.uniform4f(
          uniforms.uMode,
          state.modeVec[0],
          state.modeVec[1],
          state.modeVec[2],
          state.modeVec[3]
        );
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else if (ctx2d) {
        drawCanvas2DFallback(ctx2d, canvas.width, canvas.height, state);
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    const startLoop = () => {
      if (!rafId && state.isVisible) {
        lastTs = performance.now();
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        state.isVisible = Boolean(entry?.isIntersecting);
        if (state.isVisible) {
          startLoop();
        } else if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { threshold: 0.01 }
    );
    intersectionObserver.observe(container);

    startLoop();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      unsubscribeStore();
      htmlObserver.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("resize", measurePendingSize);
      intersectionObserver.disconnect();
      pointerTarget.removeEventListener("pointermove", onPointerMove);
      pointerTarget.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("blur", onWindowBlur);
      if (reducedMotionQuery?.removeEventListener) {
        reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
      }
      if (webgl) {
        webgl.dispose();
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      style={{ transition: "none" }}
      className={`pointer-events-none select-none overflow-hidden ${className}`}
    >
      <canvas
        ref={canvasRef}
        style={{ transition: "none" }}
        className="block w-full h-full"
      />
    </div>
  );
}
