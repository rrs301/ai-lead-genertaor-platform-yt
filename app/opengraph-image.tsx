import { ImageResponse } from "next/og";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/seo/site";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px",
          background: "linear-gradient(135deg, #000000 0%, #0a0a0a 55%, #1a1a1a 100%)",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 34, fontWeight: 700 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: "#c3f432" }} />
          {SITE_NAME}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 900 }}>
          <div style={{ fontSize: 64, lineHeight: 1.1, fontWeight: 700 }}>Find buyers in public conversations.</div>
          <div style={{ fontSize: 30, color: "#d4d4d4" }}>{SITE_TAGLINE}</div>
        </div>
        <div style={{ fontSize: 24, color: "#c3f432" }}>Discover intent. Qualify leads. Draft outreach for review.</div>
      </div>
    ),
    size
  );
}
