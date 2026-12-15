import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";
import { SECURITY_HEADERS } from "./security-headers";

function header(key: string) {
  return SECURITY_HEADERS.find((h) => h.key === key)?.value;
}

describe("security headers", () => {
  it("apply to every path", async () => {
    const rules = await nextConfig.headers!();
    expect(rules).toEqual([{ source: "/:path*", headers: SECURITY_HEADERS }]);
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
