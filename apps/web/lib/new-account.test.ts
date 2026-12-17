import { describe, expect, it } from "vitest";
import { isJustCreated } from "./new-account";

describe("isJustCreated", () => {
  const now = Date.parse("2026-12-17T06:00:00Z");
  it("is true only for a user created in the last two minutes", () => {
    expect(isJustCreated({ created_at: "2026-12-17T05:59:30Z" }, now)).toBe(
      true,
    );
    expect(isJustCreated({ created_at: "2026-12-17T05:50:00Z" }, now)).toBe(
      false,
    );
    expect(isJustCreated({ created_at: null }, now)).toBe(false);
    expect(isJustCreated(null, now)).toBe(false);
  });
});
