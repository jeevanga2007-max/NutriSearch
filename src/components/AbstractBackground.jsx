import { useEffect } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { useReducedMotionPref } from "@/components/MotionPrimitives";

export default function AbstractBackground() {
  const reduced = useReducedMotionPref();

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const smoothX = useSpring(rawX, { stiffness: 45, damping: 22 });
  const smoothY = useSpring(rawY, { stiffness: 45, damping: 22 });
  const geoX = useTransform(smoothX, (v) => v * 8);
  const geoY = useTransform(smoothY, (v) => v * 6);

  useEffect(() => {
    if (reduced) return;
    const onMove = (e) => {
      if (e.pointerType && e.pointerType !== "mouse") return;
      const nx = e.clientX / (window.innerWidth || 1) - 0.5;
      const ny = e.clientY / (window.innerHeight || 1) - 0.5;
      rawX.set(nx);
      rawY.set(ny);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [reduced, rawX, rawY]);

  return (
    <div className="abstract-bg-layer" aria-hidden="true">
      {/* Gentle emerald / sage gradient patches near outer corners */}
      <div className="abstract-bg-patch abstract-bg-patch-tl" />
      <div className="abstract-bg-patch abstract-bg-patch-br" />

      {/* Ultra-subtle outer-edge abstract food geometry SVG (center kept clear) */}
      <motion.div
        className="abstract-bg-parallax"
        style={reduced ? undefined : { x: geoX, y: geoY }}
      >
        <svg
          className="abstract-bg-svg"
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
        >
          <defs>
            <pattern id="nutriDotGrid" width="28" height="28" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.2" className="abstract-dot" />
            </pattern>
            <radialGradient id="dotFadeTL" cx="0%" cy="0%" r="68%">
              <stop offset="0%" stopColor="white" stopOpacity="0.85" />
              <stop offset="100%" stopColor="white" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="dotFadeBR" cx="100%" cy="100%" r="68%">
              <stop offset="0%" stopColor="white" stopOpacity="0.8" />
              <stop offset="100%" stopColor="white" stopOpacity="0" />
            </radialGradient>
            <mask id="maskDotTL">
              <rect x="0" y="0" width="360" height="300" fill="url(#dotFadeTL)" />
            </mask>
            <mask id="maskDotBR">
              <rect x="1080" y="600" width="360" height="300" fill="url(#dotFadeBR)" />
            </mask>
          </defs>

          {/* Sparse dotted patterns in outer corners */}
          <rect x="0" y="0" width="360" height="300" fill="url(#nutriDotGrid)" mask="url(#maskDotTL)" />
          <rect x="1080" y="600" width="360" height="300" fill="url(#nutriDotGrid)" mask="url(#maskDotBR)" />

          {/* Top-left oversized translucent circle & subtle leaf arc */}
          <g className="abstract-float-slow">
            <circle cx="45" cy="120" r="175" className="abstract-shape-soft" />
            <circle cx="120" cy="80" r="84" className="abstract-ring" />
            <path
              d="M22 230 C28 175, 76 142, 118 154 C104 202, 66 228, 22 230 Z"
              className="abstract-shape-pale"
            />
          </g>

          {/* Top-right oversized circle & citrus slice outline */}
          <g className="abstract-float-rev">
            <circle cx="1395" cy="150" r="190" className="abstract-shape-soft" />
            <path d="M1265 65 A 130 130 0 0 1 1430 230" className="abstract-line-accent" />
            <path
              d="M1310 120 C1354 116, 1396 146, 1402 196 C1356 200, 1316 170, 1310 120 Z"
              className="abstract-shape-pale"
            />
          </g>

          {/* Thin curved flowing lines framing outer bottom edges */}
          <path
            d="M-30 560 C115 520, 200 635, 340 770 C385 815, 440 865, 520 910"
            className="abstract-line"
          />
          <path
            d="M1470 470 C1315 510, 1235 610, 1150 725 C1095 795, 1025 855, 945 910"
            className="abstract-line"
          />

          {/* Bottom-left soft organic grain/seed shape */}
          <g className="abstract-float-rev">
            <circle cx="85" cy="815" r="150" className="abstract-shape-soft" />
            <ellipse
              cx="135"
              cy="785"
              rx="40"
              ry="72"
              transform="rotate(-26 135 785)"
              className="abstract-shape-pale"
            />
          </g>

          {/* Bottom-right oversized circle & leaf silhouette */}
          <g className="abstract-float-slow">
            <circle cx="1365" cy="810" r="180" className="abstract-shape-soft" />
            <path
              d="M1260 845 C1270 785, 1326 742, 1378 756 C1358 808, 1312 842, 1260 845 Z"
              className="abstract-shape-pale"
            />
            <circle cx="1200" cy="805" r="40" className="abstract-ring" />
          </g>
        </svg>
      </motion.div>
    </div>
  );
}
