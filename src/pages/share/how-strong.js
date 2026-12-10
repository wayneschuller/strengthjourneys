/**
 * The link a How Strong Am I result is shared as. A chat app or social site
 * that unfurls it reads this page's tags and shows the result as a picture
 * ("Stronger than 73% of Gym-Goers"); a person who opens it is sent straight
 * on to /how-strong-am-i with the same query, which opens that exact result.
 *
 * Rendered per request because the tags depend on the query, but the response
 * is cached on Vercel's CDN per URL, and How Strong Am I itself stays static.
 * Not for search: noindex, canonical to the real page.
 */

import Head from "next/head";
import { NextSeo } from "next-seo";

import {
  getHowStrongShareResult,
  parseHowStrongShare,
} from "@/lib/strength-circles/how-strong-share";

const SITE_URL = "https://www.strengthjourneys.xyz";
const PAGE_PATH = "/how-strong-am-i";

export async function getServerSideProps({ query, res }) {
  const queryString = new URLSearchParams(
    Object.entries(query).flatMap(([key, value]) =>
      Array.isArray(value) ? value.map((v) => [key, v]) : [[key, value]],
    ),
  ).toString();
  const result = getHowStrongShareResult(parseHowStrongShare(query));

  // A shared result never changes, so the CDN can answer every later unfurl.
  res.setHeader(
    "Cache-Control",
    "public, s-maxage=31536000, stale-while-revalidate=86400",
  );

  return {
    props: {
      targetUrl: `${PAGE_PATH}${queryString ? `?${queryString}` : ""}`,
      imageUrl: result
        ? `${SITE_URL}/api/og/how-strong${queryString ? `?${queryString}` : ""}`
        : `${SITE_URL}/strength_journeys_how_strong_am_i_og.png`,
      title: result
        ? `Stronger than ${result.percentile}% ${result.ofLabel}`
        : "How Strong Am I?",
      description: result
        ? `${result.liftLine}. How strong are you? Find out in seconds.`
        : "See how your squat, bench and deadlift rank. How strong are you?",
    },
  };
}

export default function HowStrongSharePage({
  targetUrl,
  imageUrl,
  title,
  description,
}) {
  return (
    <>
      <NextSeo
        title={title}
        description={description}
        noindex
        canonical={`${SITE_URL}${PAGE_PATH}`}
        openGraph={{
          url: `${SITE_URL}${targetUrl}`,
          title,
          description,
          type: "website",
          images: [{ url: imageUrl, width: 1200, height: 630, alt: title }],
          siteName: "Strength Journeys",
        }}
        twitter={{ cardType: "summary_large_image" }}
      />
      <Head>
        <meta httpEquiv="refresh" content={`0;url=${targetUrl}`} />
      </Head>
      <p className="p-6 text-center">
        <a href={targetUrl} className="underline">
          Open this result on Strength Journeys
        </a>
      </p>
    </>
  );
}
