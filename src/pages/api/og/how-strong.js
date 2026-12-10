/**
 * The picture a shared How Strong Am I link unfurls as: the percentile, the
 * group, the lifts behind it, and the question back to whoever sees it.
 *
 * The percentile is worked out here from the lifts in the query (see
 * lib/strength-circles/how-strong-share.js), never read from it. A result
 * never changes, so the CDN keeps each image for a year and a chat app's
 * repeat unfurls cost nothing. Edge runtime, because ImageResponse is a web
 * Response and the Pages Router only returns those from edge routes.
 */

import { ImageResponse } from "next/og";

import {
  getHowStrongShareResult,
  parseHowStrongShare,
} from "@/lib/strength-circles/how-strong-share";

export const config = { runtime: "edge" };

export default function handler(req) {
  const { searchParams } = new URL(req.url);
  const query = Object.fromEntries(searchParams.entries());
  const result = getHowStrongShareResult(parseHowStrongShare(query));

  const headline = result
    ? `Stronger than ${result.percentile}%`
    : "How strong are you?";

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "72px 80px",
        background: "linear-gradient(135deg, #111827 0%, #1f2937 100%)",
        color: "#f9fafb",
        fontFamily: "sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          fontSize: 30,
          color: "#9ca3af",
          letterSpacing: 1,
        }}
      >
        How Strong Am I?
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div
          style={{
            display: "flex",
            fontSize: 104,
            fontWeight: 700,
            lineHeight: 1.05,
          }}
        >
          {headline}
        </div>
        {result && (
          <div style={{ display: "flex", fontSize: 52, color: "#d1d5db" }}>
            {result.ofLabel}
          </div>
        )}
        {result && (
          <div
            style={{
              display: "flex",
              marginTop: 36,
              fontSize: 38,
              color: "#fbbf24",
            }}
          >
            {result.liftLine}
          </div>
        )}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          fontSize: 32,
        }}
      >
        <div style={{ display: "flex", color: "#f9fafb" }}>
          How strong are you?
        </div>
        <div style={{ display: "flex", color: "#9ca3af" }}>
          strengthjourneys.xyz
        </div>
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
      headers: {
        "Cache-Control":
          "public, immutable, no-transform, max-age=31536000, s-maxage=31536000",
      },
    },
  );
}
