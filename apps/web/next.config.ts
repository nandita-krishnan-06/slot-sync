import type { NextConfig } from "next";
import {
  commitHeaders,
  READER_PAGE_HEADERS,
  SECURITY_HEADERS,
} from "./lib/security-headers";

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
      {
        // The timetable editor (/timetable?edit=1), where images are read
        // in the browser (Task 038c). Only full page loads get these, so
        // links into the editor are plain <a> links, not client navigation.
        source: "/timetable",
        has: [{ type: "query", key: "edit" }],
        headers: READER_PAGE_HEADERS,
      },
      {
        // The reader worker and its engine run inside that isolated page,
        // and browsers load a worker there only if it is isolated too.
        source: "/ocr/:path*",
        headers: READER_PAGE_HEADERS,
      },
    ];
  },
};

export default nextConfig;
