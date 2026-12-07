import { describe, expect, it } from "vitest";
import {
  bounds,
  contains,
  day,
  durationText,
  position,
  readFixture,
  scenarioKeys,
  scenarios,
} from "./fixtures";

describe("Time Canvas fixture display", () => {
  it("places both endpoints on a linear axis and clips only the drawing", () => {
    expect(position(780, day)).toBe(50);
    expect(bounds([660, 780], day)).toEqual([25, 50]);
    expect(bounds([735, 840], [745, 1020])).toEqual([0, (95 / 275) * 100]);
    expect(bounds([600, 660], [660, 840])).toBeNull();
  });

  it("applies half-open boundaries at busy and coverage changes", () => {
    expect(contains([725, 810], 725)).toBe(true);
    expect(contains([725, 810], 810)).toBe(false);
    expect(readFixture("complete", 809).friends[0].state).toBe("free");
    expect(readFixture("complete", 810).friends[0].state).toBe("busy");
    expect(readFixture("coverageEnding", 787).currentFree?.boundary).toBe(
      "coverage",
    );
    expect(readFixture("coverageEnding", 788).currentFree).toBeUndefined();
    expect(readFixture("coverageEnding", 790).friends[0].state).toBe("unknown");
    expect(durationText(95)).toBe("1h 35m");
  });

  it("keeps empty, unconfirmed and mixed scenarios distinct", () => {
    expect(scenarioKeys).toHaveLength(10);
    expect(readFixture("unconfirmed", 700).currentClass?.title).toBe(
      "Interaction Design",
    );
    expect(readFixture("unconfirmed", 745).currentFree).toBeUndefined();
    expect(readFixture("confirmedEmpty", 600).currentFree?.span).toEqual([
      600, 945,
    ]);
    expect(readFixture("confirmedEmpty", 945).currentFree).toBeUndefined();
    expect(readFixture("mixed", 745).friends.map(({ state }) => state)).toEqual(
      ["free", "unknown", "busy"],
    );
    expect(readFixture("noFriends", 745).friends).toEqual([]);
    expect(readFixture("noFriends", 745).eligibleIds).toContain(5);
    expect(
      readFixture("noFreeFriends", 745).friends.map(({ state }) => state),
    ).toEqual(["busy", "unknown"]);
    expect(readFixture("inClass", 702).laterFree?.span[0]).toBe(735);
  });

  it("expires stale windows and keeps revoked data outside the display model", () => {
    expect(readFixture("stale", 745).friends[0].state).toBe("stale");
    expect(readFixture("stale", 810).friends[0]).toEqual({
      id: 1,
      state: "unavailable",
      window: undefined,
    });
    expect(readFixture("stale", 745, true).friends[0].state).toBe("free");
    const revoked = readFixture("revoked", scenarios.revoked.now, true);
    expect(revoked.friends.map(({ id }) => id)).not.toContain(1);
    expect(revoked.eligibleIds).not.toContain(1);
    expect(revoked.friends.map(({ id }) => id)).not.toContain(5);
  });
});
