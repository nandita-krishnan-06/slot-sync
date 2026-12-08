import { describe, expect, it } from "vitest";
import { DEFAULT_AFTER_SIGN_IN, safeNextPath } from "./safe-redirect";

describe("safeNextPath", () => {
  it.each(["/home", "/home/settings?tab=privacy", "/people#friends"])(
    "keeps %s",
    (path) => {
      expect(safeNextPath(path)).toBe(path);
    },
  );

  it.each([
    undefined,
    null,
    42,
    "",
    "home",
    "https://evil.example/home",
    "//evil.example/home",
    "/\\evil.example",
    "/home\\..\\evil",
    "/home\n//evil.example",
    "javascript:alert(1)",
    `/${"a".repeat(600)}`,
  ])("rejects %j", (value) => {
    expect(safeNextPath(value)).toBe(DEFAULT_AFTER_SIGN_IN);
  });
});
