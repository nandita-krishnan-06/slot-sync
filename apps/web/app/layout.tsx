import type { Metadata } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { MOTION_COOKIE, parseMotion } from "@/lib/motion";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";
import "./globals.css";

// Self-hosted OFL fonts from the Common Ground experiments (Task 034 plan
// D2). Licences sit beside the files in app/fonts. Fraunces is a narrowed
// subset made by scripts/subset-fonts.py and is only used for titles,
// the wordmark and large numerals.
const manrope = localFont({
  src: "./fonts/manrope.woff2",
  weight: "200 800",
  display: "swap",
  variable: "--font-manrope",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});

const fraunces = localFont({
  src: "./fonts/fraunces-display.woff2",
  weight: "400 800",
  display: "swap",
  variable: "--font-fraunces",
  // Titles are not needed for first paint, so this face is not preloaded.
  preload: false,
  fallback: ["Georgia", "ui-serif", "serif"],
});

export const metadata: Metadata = {
  title: "SlotSync",
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const motion = parseMotion(jar.get(MOTION_COOKIE)?.value);
  return (
    <html
      lang="en"
      data-theme={theme}
      data-motion={motion}
      className={`${manrope.variable} ${fraunces.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
