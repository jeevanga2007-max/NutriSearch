import { useEffect, useState } from "react";
import { motion, useReducedMotion, useScroll, useSpring } from "framer-motion";
import Lenis from "lenis";

export function useReducedMotionPref() {
  const fmReduced = useReducedMotion();
  return Boolean(fmReduced);
}

export function ScrollProgressBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 220, damping: 30, restDelta: 0.001 });
  const reduced = useReducedMotionPref();
  if (reduced) return null;
  return <motion.div className="scroll-progress-bar" style={{ scaleX }} aria-hidden="true" />;
}

export function LenisSmoothScroll() {
  const reduced = useReducedMotionPref();

  useEffect(() => {
    if (reduced) return;
    const lenis = new Lenis({
      duration: 1.05,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.5
    });

    let rafId = 0;
    function raf(time) {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    }
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, [reduced]);

  return null;
}

export function PageTransition({ children }) {
  const reduced = useReducedMotionPref();
  return (
    <motion.div
      className="page-transition-shell"
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
      transition={{ duration: reduced ? 0.15 : 0.28, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function NutriBadge({ score, estimated = false, large = false, id }) {
  const letter = score ? String(score).toUpperCase() : "?";
  const classes = [
    "nutri-badge",
    large ? "nutri-lg" : "",
    score ? `nutri-${String(score).toLowerCase()}` : "nutri-unknown",
    estimated ? "nutri-est" : ""
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span id={id} className={classes} title={estimated ? "Estimated Nutri-Score" : undefined}>
      {letter}
    </span>
  );
}

export function AnimatedNumber({ value, decimals = 0, duration = 650, suffix = "" }) {
  const reduced = useReducedMotionPref();
  const target = Number(value);
  const [display, setDisplay] = useState(() => (Number.isFinite(target) ? target : 0));

  useEffect(() => {
    if (!Number.isFinite(target)) return;
    if (reduced) {
      setDisplay(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const from = 0;
    function tick(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(from + (target - from) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, reduced]);

  if (!Number.isFinite(target)) return <>—</>;
  const formatted = decimals > 0 ? display.toFixed(decimals) : Math.round(display).toLocaleString();
  return (
    <>
      {formatted}
      {suffix}
    </>
  );
}
