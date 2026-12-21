import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
});
import nextConfig from "../next.config";
import {
  commitHeaders,
  READER_PAGE_HEADERS,
  SECURITY_HEADERS,
} from "./security-headers";

function header(key: string) {
  return SECURITY_HEADERS.find((h) => h.key === key)?.value;
}

describe("security headers", () => {
  it("apply to every path", async () => {
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "");
    const rules = await nextConfig.headers!();
    expect(rules[0]).toEqual({ source: "/:path*", headers: SECURITY_HEADERS });
  });

  it("let browsers keep the versioned reading models for a year", async () => {
    const rules = await nextConfig.headers!();
    expect(rules).toContainEqual({
      source: "/ocr/:version/:file",
      headers: [
        { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
      ],
    });
  });

  it("isolate only the timetable editor and its reader files", async () => {
    const rules = await nextConfig.headers!();
    const isolating = rules.filter((rule) =>
      rule.headers.some((h) => h.key === "Cross-Origin-Opener-Policy"),
    );
    expect(isolating).toEqual([
      {
        source: "/timetable",
        has: [{ type: "query", key: "edit" }],
        headers: READER_PAGE_HEADERS,
      },
      { source: "/ocr/:path*", headers: READER_PAGE_HEADERS },
    ]);
    expect(SECURITY_HEADERS.map((h) => h.key)).not.toContain(
      "Cross-Origin-Embedder-Policy",
    );
  });

  it("forbid framing", () => {
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("Content-Security-Policy")).toContain(
      "frame-ancestors 'none'",
    );
  });

  it("leave scripts and form targets to Next.js and Google sign-in", () => {
    const csp = header("Content-Security-Policy")!;
    expect(csp).not.toMatch(/script-src|default-src|form-action/);
  });

  it("stop type sniffing and full-URL referrers", () => {
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  });
});

describe("commit header", () => {
  it("names the deployed commit when the build knows it", async () => {
    vi.stubEnv(
      "VERCEL_GIT_COMMIT_SHA",
      "48ab3b144e1234258597144e15363f8f706d7aaf",
    );
    const [rule] = await nextConfig.headers!();
    expect(rule.headers).toContainEqual({
      key: "X-SlotSync-Commit",
      value: "48ab3b144e1234258597144e15363f8f706d7aaf",
    });
  });

  it("is left out locally and for anything but a commit hash", () => {
    expect(commitHeaders(undefined)).toEqual([]);
    expect(commitHeaders("")).toEqual([]);
    expect(commitHeaders("main\r\nSet-Cookie: x")).toEqual([]);
  });
});
