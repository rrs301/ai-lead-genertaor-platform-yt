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
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 12,
              background: "#0a0a0c",
              border: "1px solid rgba(255,255,255,0.14)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <svg width="40" height="40" viewBox="0 0 64 64" fill="none">
              <path
                d="M50.5 13H33C22 13 15.8 21.5 14.2 38.5C15.6 34.2 17.2 30.2 19 27C25.5 26.2 26.5 19.5 26.5 19.5C26.5 19.5 27.5 26.2 34 27C32.4 25.2 31.8 23.6 32.2 22H46.5L50.5 13Z"
                fill="#c3f432"
              />
              <path
                d="M19 27C25.5 27.8 26.5 34.5 26.5 34.5C26.5 34.5 27.5 27.8 34 27H44L40.5 35.5H29.8C27.6 35.5 26.2 38.5 24.5 51H12.5C12.9 46.2 13.5 42 14.2 38.5C15.6 34.2 17.2 30.2 19 27Z"
                fill="#ffffff"
              />
            </svg>
          </div>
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
