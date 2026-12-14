"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import {
  MotionConfig,
  animate,
  motion,
  useInView,
  useMotionTemplate,
  useMotionValue,
  useScroll,
  useSpring,
} from "motion/react";
import { cn } from "@/lib/utils";

/* ---------- Motion Tokens ---------- */

export const MOTION_EASE = [0.16, 1, 0.3, 1] as const;
export const MOTION_EASE_SOFT = [0.22, 1, 0.36, 1] as const;
export const MOTION_EASE_QUICK = [0.2, 0, 0, 1] as const;

export const MOTION_DURATION = {
  micro: 0.16,
  control: 0.22,
  reveal: 0.56,
  preview: 0.68,
  hero: 0.85,
} as const;

export const MOTION_STAGGER = {
  tight: 0.05,
  normal: 0.08,
  relaxed: 0.11,
} as const;

/* ---------- Motion Primitives ---------- */

export function MotionRoot({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/**
 * Progressive scroll-reveal wrapper:
 * - Always renders visible (opacity: 1) in SSR HTML and when JS fails.
 * - Only animates elements that start below the initial viewport fold.
 * - Never leaves content permanently hidden.
 */
export function RevealBlock({
  children,
  className,
  delay = 0,
  distance = 20,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  distance?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "hidden" | "visible">("idle");

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const rect = el.getBoundingClientRect();
    if (rect.top <= window.innerHeight * 0.94) {
      return;
    }

    setState("hidden");

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setState("visible");
          observer.disconnect();
        }
      },
      { threshold: 0.06, rootMargin: "0px 0px -24px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const isHidden = state === "hidden";

  return (
    <div
      ref={ref}
      style={{
        opacity: isHidden ? 0 : 1,
        transform: isHidden ? `translateY(${distance}px) scale(0.988)` : "translateY(0) scale(1)",
        transitionProperty: state === "idle" ? "none" : "opacity, transform",
        transitionDuration: `${Math.round(MOTION_DURATION.reveal * 1000)}ms`,
        transitionTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)",
        transitionDelay: `${Math.round(delay * 1000)}ms`,
      }}
      className={cn(className)}
    >
      {children}
    </div>
  );
}

export function MotionButtonWrap({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.985 }}
      transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE_QUICK }}
      className={cn("inline-flex", className)}
    >
      {children}
    </motion.div>
  );
}

/* ---------- Scroll progress bar ---------- */

let reducedMotionQuery: MediaQueryList | null = null;
function getReducedMotionQuery() {
  if (typeof window === "undefined") return null;
  reducedMotionQuery ??= window.matchMedia("(prefers-reduced-motion: reduce)");
  return reducedMotionQuery;
}

export function usePrefersReducedMotion() {
  return useSyncExternalStore(
    (onStoreChange) => {
      const mq = getReducedMotionQuery();
      mq?.addEventListener("change", onStoreChange);
      return () => mq?.removeEventListener("change", onStoreChange);
    },
    () => getReducedMotionQuery()?.matches ?? false,
    () => false
  );
}

export function ScrollProgress() {
  const reduced = usePrefersReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 30, mass: 0.35, restDelta: 0.001 });
  if (reduced) return null;
  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX }}
      className="fixed inset-x-0 top-0 z-[60] h-[2px] origin-left bg-gradient-to-r from-lime-300 via-lime-400 to-lime-300 opacity-90"
    />
  );
}

/* ---------- Animated counters ---------- */

export function CountUp({ value, className }: { value: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const reduced = usePrefersReducedMotion();
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (!inView || reduced) return;
    const targets = [...value.matchAll(/\d+/g)].map((m) => parseInt(m[0], 10));
    if (!targets.length) return;
    const controls = animate(0, 1, {
      duration: 1.4,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (p) => {
        let i = 0;
        setDisplay(value.replace(/\d+/g, () => String(Math.round(targets[i++] * p))));
      },
    });
    return () => controls.stop();
  }, [inView, reduced, value]);

  return (
    <span ref={ref} className={className}>
      {display}
    </span>
  );
}

/* ---------- Card spotlight (cursor-following glow) ---------- */

export function useSpotlight() {
  const mx = useMotionValue(-400);
  const my = useMotionValue(-400);
  const background = useMotionTemplate`radial-gradient(280px circle at ${mx}px ${my}px, rgba(163,230,53,0.10), transparent 65%)`;
  const onMouseMove = (e: MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mx.set(e.clientX - rect.left);
    my.set(e.clientY - rect.top);
  };
  return { background, onMouseMove };
}
