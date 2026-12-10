import { describe, expect, it } from "vitest";
import {
  AFTER_CHANGE_MS,
  BACKOFF_MS,
  describeRemaining,
  describeUntil,
  expired,
  nextRefreshIn,
  parseFreeNow,
  PERIODIC_MS,
  stillFree,
  summary,
  type FreeFriend,
  type FreeNow,
} from "./free-now";

const ZONE = "Asia/Kolkata";
// 10:00 on Monday 11 January 2027 in Kolkata.
const OBSERVED = "2027-01-11T04:30:00Z";
const MIN = 60_000;

function friend(overrides: Partial<FreeFriend> = {}): FreeFriend {
  return {
    username: "farah",
    display_name: "Farah",
    free_until: "2027-01-11T04:45:00Z", // 10:15
    reason: "busy",
    ...overrides,
  };
}

function data(overrides: Partial<FreeNow> = {}): FreeNow {
  return {
    observed_at: OBSERVED,
    friend_count: 1,
    free: [friend()],
    next_check_at: "2027-01-11T04:45:00Z",
    ...overrides,
  };
}

describe("parseFreeNow", () => {
  it("accepts a valid answer and refuses malformed ones", () => {
    expect(parseFreeNow(data())).toEqual(data());
    expect(parseFreeNow(data({ next_check_at: null }))).not.toBeNull();
    expect(parseFreeNow({ ...data(), observed_at: "soon" })).toBeNull();
    expect(parseFreeNow({ ...data(), friend_count: -1 })).toBeNull();
    expect(parseFreeNow({ ...data(), free: [{ username: "x" }] })).toBeNull();
    expect(
      parseFreeNow({ ...data(), free: [{ ...friend(), reason: "online" }] }),
    ).toBeNull();
    expect(parseFreeNow(null)).toBeNull();
  });
});

describe("timing", () => {
  it("drops a friend at their free-until without a refresh (AC-21)", () => {
    expect(stillFree(data(), 14 * MIN)).toHaveLength(1);
    expect(stillFree(data(), 15 * MIN)).toEqual([]);
  });

  it("refreshes just after the next change, at most every 5 minutes", () => {
    const soon = data({ next_check_at: "2027-01-11T04:32:00Z" });
    expect(nextRefreshIn(soon, 0, 0)).toBe(2 * MIN + AFTER_CHANGE_MS);
    expect(nextRefreshIn(soon, 30_000, 0)).toBe(90_000 + AFTER_CHANGE_MS);
    expect(nextRefreshIn(data(), 0, 0)).toBe(PERIODIC_MS); // 15 min away
    expect(nextRefreshIn(data({ next_check_at: null }), 0, 0)).toBe(
      PERIODIC_MS,
    );
    expect(nextRefreshIn(null, 0, 0)).toBe(PERIODIC_MS);
    // A change already passed: look again almost at once.
    expect(nextRefreshIn(soon, 10 * MIN, 0)).toBe(AFTER_CHANGE_MS);
  });

  it("backs off after failures", () => {
    expect([1, 2, 3, 4, 9].map((n) => nextRefreshIn(data(), 0, n))).toEqual([
      ...BACKOFF_MS,
      PERIODIC_MS,
    ]);
  });

  it("expires after 10 minutes without a success", () => {
    expect(expired(10 * MIN - 1)).toBe(false);
    expect(expired(10 * MIN)).toBe(true);
  });
});

describe("wording", () => {
  const now = Date.parse(OBSERVED);

  it("names the time, and the day when it is not today", () => {
    expect(describeUntil(friend(), now, ZONE)).toBe("Free until 10:15");
    expect(
      describeUntil(friend({ free_until: "2027-01-12T03:30:00Z" }), now, ZONE),
    ).toBe("Free until Tue 09:00");
    expect(describeUntil(friend({ reason: "horizon" }), now, ZONE)).toBe(
      "Free for at least the next 7 days",
    );
  });

  it("counts what is left", () => {
    const left = (until: string) =>
      describeRemaining(friend({ free_until: until }), now);
    expect(left("2027-01-11T04:30:30Z")).toBe("less than a minute left");
    expect(left("2027-01-11T04:45:00Z")).toBe("15 min left");
    expect(left("2027-01-11T06:30:00Z")).toBe("2 h left");
    expect(left("2027-01-11T06:35:00Z")).toBe("2 h 5 min left");
    expect(left("2027-01-12T07:30:00Z")).toBe("1 day 3 h left");
  });

  it("summarises without telling busy from unknown", () => {
    expect(summary(0, 0)).toBe("Add friends to see who's free right now.");
    expect(summary(1, 0)).toBe("Your friend isn't known to be free right now.");
    expect(summary(12, 0)).toBe(
      "None of your 12 friends is known to be free right now.",
    );
    expect(summary(12, 1)).toBe("1 friend is free right now.");
    expect(summary(12, 3)).toBe("3 friends are free right now.");
  });
});
