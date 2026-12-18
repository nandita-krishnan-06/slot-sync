import { afterEach, describe, expect, it, vi } from "vitest";
import { googleClientId } from "./env";

const ID =
  "123456789012-abc123def456ghi789jkl012mno345pq.apps.googleusercontent.com";

afterEach(() => vi.unstubAllEnvs());

describe("googleClientId", () => {
  it("accepts a web client id, trimming spaces and quotes", () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", ` "${ID}"\n`);
    expect(googleClientId()).toBe(ID);
  });

  it("falls back to the redirect flow for anything else", () => {
    for (const value of [
      "",
      "GOCSPX-secret",
      "my-project-123",
      "123456789012",
    ]) {
      vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", value);
      expect(googleClientId()).toBeUndefined();
    }
  });
});
