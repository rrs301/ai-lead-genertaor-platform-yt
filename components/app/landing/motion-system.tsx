"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { MotionConfig, motion } from "motion/react";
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
