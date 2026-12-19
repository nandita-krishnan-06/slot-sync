import type { NextConfig } from "next";
import { commitHeaders, SECURITY_HEADERS } from "./lib/security-headers";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          ...SECURITY_HEADERS,
          ...commitHeaders(process.env.VERCEL_GIT_COMMIT_SHA),
        ],
      },
      {
        // Text-reading models for image import (Task 038a). The folder is
        // named after the model version, so a new version is a new URL and
        // browsers may keep these ~31 MB for a year.
        source: "/ocr/:version/:file",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
