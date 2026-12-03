"use client";

import { useEffect, useRef } from "react";
import Script from "next/script";
import { useTheme } from "next-themes";
import type { UserJotUser } from "@/types/userjot";

export function openUserJot(
  section: "feedback" | "roadmap" | "changelog" = "feedback",
  fallbackBoardUrl?: string | null
) {
  if (typeof window === "undefined") return;
  if (window.uj?.showWidget) {
    window.uj.showWidget({ section });
    return;
  }
  if (window.uj?.open) {
    window.uj.open({ to: section });
    return;
  }
  if (fallbackBoardUrl) {
    window.open(fallbackBoardUrl, "_blank", "noopener,noreferrer");
  }
}

export function clearUserJotIdentity() {
  if (typeof window === "undefined") return;
  try {
    window.uj?.identify?.(null);
  } catch {
    // Ignore if widget has not loaded yet.
  }
}

export function UserJotProvider({
  projectId,
  user,
}: {
  projectId: string | null;
  user: UserJotUser | null;
}) {
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "light" ? "light" : resolvedTheme === "dark" ? "dark" : "auto";
  const loadedRef = useRef(false);

  // Sync theme changes after the SDK has initialized.
  useEffect(() => {
    if (!projectId || !loadedRef.current || !window.uj) return;
    window.uj.init(projectId, {
      widget: true,
      trigger: "custom",
      position: "right",
      theme,
    });
  }, [projectId, theme]);

  // Sync authenticated user identity changes.
  useEffect(() => {
    if (!projectId || !loadedRef.current || !window.uj) return;
    window.uj.identify?.(user);
  }, [projectId, user]);

  if (!projectId) return null;

  return (
    <>
      <Script id="userjot-proxy" strategy="afterInteractive">
        {`window.uj ||= new Proxy({}, { get: (_, p) => p == 'then' ? 0 : (...a) => { (window.$ujq ||= []).push([p, ...a]); } });`}
      </Script>
      <Script
        id="userjot-sdk"
        src="https://cdn.userjot.com/sdk/v3/uj.js"
        type="module"
        strategy="afterInteractive"
        onLoad={() => {
          loadedRef.current = true;
          window.uj?.init(projectId, {
            widget: true,
            trigger: "custom",
            position: "right",
            theme,
          });
          if (user) window.uj?.identify?.(user);
        }}
      />
    </>
  );
}
