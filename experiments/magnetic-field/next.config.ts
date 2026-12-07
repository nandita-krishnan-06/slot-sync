import type { NextConfig } from "next";

const reference = process.env.SLOTSYNC_NATIVE_REFERENCE === "1";
const config: NextConfig = {
  turbopack: {
    root: process.cwd(),
    ...(reference && {
      resolveAlias: { "motion/react": "./verification/native-motion.tsx" },
    }),
  },
  devIndicators: false,
};

export default config;
