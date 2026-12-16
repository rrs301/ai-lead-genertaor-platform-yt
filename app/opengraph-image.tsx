import { ImageResponse } from "next/og";
import { SITE_TAGLINE } from "@/lib/seo/site";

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
                d="M10.5 31.4L8.5 23C8 20.5 9.8 18.8 9.8 18.8L17.8 11.4Q20.2 9.2 23.5 9.6L39 11.8Q43.2 12.4 46.8 14.5L53.8 18.8Q57.5 21.1 57.5 25.4V28.4Q57.5 30.6 55.3 31.3L46.8 33.8Q43.5 34.8 40.2 33.5L33.8 31Q30.5 29.8 27 30.6L22.8 31.6Q20.5 32.2 18 32.2H11.6Q10.6 32.2 10.5 31.4ZM23.5 16.5Q22.3 16.7 22 18L21.2 21.6Q20.8 23.5 22.4 24.5L25.4 26.4Q27.2 27.5 29 26.5L33.1 24.1Q34.7 23.1 34.4 21.2L33.8 17.6Q33.4 15.4 31.2 15.6L23.5 16.5ZM50.2 20.6C49.5 20.6 49 21.1 48.8 22C48.5 23.3 49 24.6 50.3 25C51.6 25.4 52.8 24.8 53 23.5C53.2 21.9 52 20.6 50.2 20.6Z"
                fill="#A3E635"
                fillRule="evenodd"
              />
              <path
                d="M11.6 35.2H24.2Q26 35.2 27 36.7L31.4 43.2L34.4 39.4L35.6 45.6L39.2 46.7L42 40.2L43.6 47.9L46.8 48.1L49.4 41L50.8 47.4Q51.5 47.6 50.8 48.9L48.8 52.4Q47.2 55 43.8 54.4L24.5 50.6Q21.5 50 19.2 48L11.2 41.2Q9.6 39.8 10 37.6L10.4 36Q10.6 35.2 11.6 35.2ZM50.8 32L55.4 30.8L52.6 39.4L50.8 32ZM43.4 33.4L48 32.4L45 40.2L43.4 33.4ZM36.2 31.6L40.2 33L37.4 38.4L36.2 31.6Z"
                fill="#ffffff"
              />
            </svg>
          </div>
          <div style={{ display: "flex", alignItems: "baseline" }}>
            <svg width="19" height="25" viewBox="0 0 15 20" fill="none" style={{ marginRight: 2 }}>
              <rect x="0" y="0" width="14.2" height="2.8" rx="0.5" fill="#A3E635" />
              <path d="M0 7.6H12V10.4H2.9V20H0V7.6Z" fill="#ffffff" />
            </svg>
            <span>lowmuse</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 900 }}>
          <div style={{ fontSize: 64, lineHeight: 1.1, fontWeight: 700 }}>Find buyers in public conversations.</div>
          <div style={{ fontSize: 30, color: "#d4d4d4" }}>{SITE_TAGLINE}</div>
        </div>
        <div style={{ fontSize: 24, color: "#A3E635" }}>Discover intent. Qualify leads. Draft outreach for review.</div>
      </div>
    ),
    size
  );
}
