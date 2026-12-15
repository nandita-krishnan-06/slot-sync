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
    ];
  },
};

export default nextConfig;
