/**
 * Composes the global providers and app shell shared by every Pages Router page.
 * Provider order is intentional because downstream app state depends on auth and data.
 */

import "@/styles/globals.css";
import { Analytics } from "@vercel/analytics/next";
import { ThemeProvider } from "@/components/ui-shell/theme-provider";
import { Layout } from "@/components/ui-shell/layout";
import { Toaster } from "@/components/ui/toaster";
import { AnalyticsSession } from "@/components/ui-shell/analytics-session";
import { ResilientSession } from "@/components/ui-shell/resilient-session";
import { SessionProvider } from "next-auth/react";
import { MotionConfig } from "motion/react";
import { useEffect } from "react";
import { useRouter } from "next/router";
import Script from "next/script";
import { devLog } from "@/lib/processing-utils";
import { pageView, captureUtmFromUrl } from "@/lib/analytics/analytics";
import { listenForCoffeeClicks } from "@/lib/coffee-telemetry";
import {
  REDDIT_PIXEL_ID,
  isRedditPixelEnabled,
  rdtTrackPageVisit,
} from "@/lib/analytics/reddit-pixel";
import { TimerProvider } from "@/hooks/use-timer";
import { UserLiftingDataProvider } from "@/hooks/use-userlift-data";
import { LiftColorsProvider } from "@/hooks/use-lift-colors";
import { AthleteBioProvider } from "@/hooks/use-athlete-biodata";

// Fonts needed for themes defined in global.css
// Geist for light and dark, as one variable font: a single ~29 KB latin file
// covers every weight from 100 to 900, where the static package needed a ~34 KB
// file per weight (five on the landing page). The package names the family
// "Geist Variable", which the theme tokens in globals.css must match: until
// Dec 2026 they said "Geist", matched nothing, and both themes rendered in the
// system fallback font.
import "@fontsource-variable/geist";
//
// Every theme font needs its bold weights, or the browser fakes bold by smearing
// the regular one: until Dec 2026 Neo Brutalism, Retro Arcade, Blueprint and
// Evergreen loaded only 400 and every heading and button was faked. A variable
// file covers all weights in one download, so use one wherever it exists. The
// browser only fetches a font when text on screen uses it, so a theme's fonts
// cost nothing to lifters on other themes.
import "@fontsource-variable/dm-sans/wght.css"; // "DM Sans Variable": neo-brutalism, evergreen (body)
import "@fontsource-variable/outfit/wght.css"; // "Outfit Variable": retro-arcade
import "@fontsource/space-mono/latin-400.css"; // Scoreboard numbers in retro-arcade, retro-arcade-dark
import "@fontsource/space-mono/latin-700.css";
// No variable cut of the condensed Plex exists, so its weights come one file
// each. Medium (500) is left out and renders as regular.
import "@fontsource/ibm-plex-sans-condensed/index.css"; // Used in: blueprint, blueprint-dark
import "@fontsource/ibm-plex-sans-condensed/latin-600.css";
import "@fontsource/ibm-plex-sans-condensed/latin-700.css";
import "@fontsource-variable/libre-baskerville/wght.css"; // "Libre Baskerville Variable": starry-night
// Fraunces keeps its optical-size axis: Evergreen's large headings are where
// it earns its character.
import "@fontsource-variable/fraunces/opsz.css"; // Headings in: evergreen, evergreen-dark
// The coach's answers are body text, where the optical-size axis is all but
// invisible, so the weight-only files (~50 KB each) replace the opsz ones
// (~120 KB each).
import "@fontsource-variable/source-serif-4/wght.css"; // font-coach: AI coach answers in every theme
import "@fontsource-variable/source-serif-4/wght-italic.css";

export default function App({ Component, pageProps, session }) {
  const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS;
  const router = useRouter();

  useEffect(() => {
    captureUtmFromUrl(); // Google Analytics: persist UTM from URL for session
    // Shallow route changes are query-string updates on the same page (calculator
    // sliders sync their state into the URL via useStateFromQueryOrLocalStorage).
    // They are not navigations, so sending page_view for them inflates GA4 views
    // by 10-20x on the calculator pages.
    // This only works with GA4's own history tracking off (Admin > Data streams
    // > Enhanced measurement > Page views > "Page changes based on browser
    // history events"). While that is on, Google's tag counts every URL change
    // itself, slider moves included, whatever we skip here.
    const handleRouteChange = (url, { shallow } = {}) => {
      if (shallow) return;
      pageView(typeof window !== "undefined" ? window.location.href : ""); // Google Analytics: send page_view with full URL
      devLog(
        "Google Analytics pageView:",
        typeof window !== "undefined" ? window.location.href : "",
      );
      rdtTrackPageVisit(); // Reddit Ads: the base pixel only counts the landing page itself
    };
    router.events.on("routeChangeComplete", handleRouteChange);
    return () => router.events.off("routeChangeComplete", handleRouteChange);
  }, [router.events]);

  useEffect(() => listenForCoffeeClicks(), []);

  return (
    <>
      <MotionConfig reducedMotion="user">
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem={false}
          // New themes added to globals.css get added here.
          // Order matters twice over: the theme pickers render this list in
          // order, and it should match the reward ladder in lib/rewards/catalog.js
          // so an unlocked theme never sits below a locked one.
          themes={[
            "light",
            "dark",
            "blueprint",
            "blueprint-dark",
            "retro-arcade",
            "retro-arcade-dark",
            "evergreen",
            "evergreen-dark",
            "starry-night",
            "starry-night-dark",
            "neo-brutalism",
            "neo-brutalism-dark",
          ]}
          // Keep theme changes instant; transitions remain enabled for now.
          // disableTransitionOnChange
        >
          {/* No session refetch on every tab return. Lifters sign in once per
              device and stay signed in, so that request was always "yes, still
              you" and was ~45% of all function calls (Oct 29 2026). Full page
              loads still fetch the session, server routes renew the cookie and
              refresh the Google token through getServerSession, sign-out still
              reaches other tabs through next-auth's broadcast, and
              DrivePickerContainer refreshes the session before it opens, the
              one place the browser's own Google token is used. */}
          <SessionProvider session={session} refetchOnWindowFocus={false}>
            {/* Must stay first inside SessionProvider: every useSession()
                reads through it, so patchy data never looks like a sign-out. */}
            <ResilientSession>
              <AnalyticsSession />
              {/* A page that server-renders the demo sets demoAnchorDate in
                its getStaticProps; see UserLiftingDataProvider. */}
              <UserLiftingDataProvider
                demoAnchorDate={pageProps.demoAnchorDate}
              >
                <TimerProvider>
                  <LiftColorsProvider>
                    <AthleteBioProvider>
                      <Layout>
                        <Component {...pageProps} />
                        <Toaster />
                      </Layout>
                    </AthleteBioProvider>
                  </LiftColorsProvider>
                </TimerProvider>
              </UserLiftingDataProvider>
            </ResilientSession>
          </SessionProvider>
        </ThemeProvider>
      </MotionConfig>
      <Analytics />
      {/* The Google tag is the heaviest script on a signed-out page, so it
          loads once the browser is idle. The small snippet below still runs
          early and queues the first page view and any events until then. */}
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="lazyOnload"
      />
      <Script id="google-analytics" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${GA_MEASUREMENT_ID}');
        `}
      </Script>
      {/* Reddit Ads pixel. Reddit's own base snippet, verbatim apart from the
          pixel ID, so it keeps working if they change what pixel.js expects.
          Skipped entirely in development. See lib/analytics/reddit-pixel.js. */}
      {isRedditPixelEnabled() && (
        <Script id="reddit-pixel" strategy="afterInteractive">
          {`
            !function(w,d){if(!w.rdt){var p=w.rdt=function(){p.sendEvent?p.sendEvent.apply(p,arguments):p.callQueue.push(arguments)};p.callQueue=[];var t=d.createElement("script");t.src="https://www.redditstatic.com/ads/pixel.js",t.async=!0;var s=d.getElementsByTagName("script")[0];s.parentNode.insertBefore(t,s)}}(window,document);
            rdt('init','${REDDIT_PIXEL_ID}');
            rdt('track','PageVisit');
          `}
        </Script>
      )}
    </>
  );
}
