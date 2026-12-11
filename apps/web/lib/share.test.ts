import { describe, expect, it } from "vitest";
import type { SearchResult } from "./find";
import { buildShareText, MAX_SHARED_WINDOWS, whatsAppHref } from "./share";

const BASE: SearchResult = {
  outcome: "windows_with_incomplete_coverage",
  unknown_present: true,
  windows: [
    { start: "2027-01-11T06:30:00Z", end: "2027-01-11T08:30:00Z" },
    { start: "2027-01-11T04:30:00Z", end: "2027-01-11T05:30:00Z" },
  ],
  participants: [
    { username: "asha_k", display_name: "Asha", me: true },
    { username: "riya_s", display_name: "Riya", me: false },
  ],
  unknown_participants: ["riya_s"],
  unknown_spans: [
    { start: "2027-01-11T05:30:00Z", end: "2027-01-11T06:30:00Z" },
  ],
  searched: { start: "2027-01-11T04:30:00Z", end: "2027-01-18T04:30:00Z" },
  timezone: "Asia/Kolkata",
  minimum_minutes: 60,
  time_filter: [],
  generated_at: "2027-01-10T10:00:00Z",
};

describe("buildShareText", () => {
  it("lists confirmed windows earliest first with the zone and a notice", () => {
    const text = buildShareText(BASE, { includeNames: false });
    expect(text).toContain("Free times for 2 people");
    expect(text).toContain("Times in Asia/Kolkata");
    expect(text.indexOf("10:00 to 11:00")).toBeLessThan(
      text.indexOf("12:00 to 14:00"),
    );
    expect(text).toContain("There may be more times.");
    expect(text).toContain("Schedules may change. This is not an invitation.");
    expect(text).toContain("Sun, 10 Jan, 15:30");
  });

  it("leaves out names, usernames and Unknown time unless names are chosen", () => {
    const text = buildShareText(BASE, { includeNames: false });
    for (const secret of ["Asha", "Riya", "asha_k", "riya_s", "you"]) {
      expect(text).not.toContain(secret);
    }
    // The Unknown span (11:00 to 12:00 local) is never written out.
    expect(text).not.toContain("11:00 to 12:00");
  });

  it("adds display names, never usernames, when the requester opts in", () => {
    const text = buildShareText(BASE, { includeNames: true });
    expect(text).toContain("(you and Riya)");
    expect(text).not.toContain("riya_s");
    expect(text).not.toContain("asha_k");
  });

  it("carries nothing a class or busy block could leak", () => {
    const planted = {
      ...BASE,
      participants: [
        ...BASE.participants,
        { username: "x_y", display_name: "Dentist", me: false },
      ],
      // Fields the API never sends: if one ever appeared, it must not be written.
      busy_label: "Therapy at 10",
      subject: "Organic Chemistry",
    } as SearchResult;
    const text = buildShareText(planted, { includeNames: false });
    expect(text).not.toMatch(/Therapy|Organic|Dentist/);
  });

  it("caps the list and says how many more are in SlotSync", () => {
    const windows = Array.from({ length: 13 }, (_, i) => ({
      start: new Date(Date.UTC(2027, 0, 11 + i, 4)).toISOString(),
      end: new Date(Date.UTC(2027, 0, 11 + i, 5)).toISOString(),
    }));
    const text = buildShareText(
      { ...BASE, windows, outcome: "windows" },
      { includeNames: false },
    );
    expect(text.split("\n").filter((l) => l.startsWith("- "))).toHaveLength(
      MAX_SHARED_WINDOWS,
    );
    expect(text).toContain("and 3 more times in SlotSync");
    expect(text).not.toContain("There may be more times.");
  });

  it("reads a day that crosses a daylight-saving change in the display zone", () => {
    const text = buildShareText(
      {
        ...BASE,
        timezone: "Europe/London",
        windows: [
          { start: "2027-03-28T00:30:00Z", end: "2027-03-28T02:30:00Z" },
        ],
        searched: {
          start: "2027-03-28T00:00:00Z",
          end: "2027-03-29T23:00:00Z",
        },
      },
      { includeNames: false },
    );
    // Clocks went forward at 01:00 UTC: 00:30 GMT to 03:30 BST.
    expect(text).toContain("Sun, 28 Mar, 00:30 to 03:30");
    expect(text).toContain("Sun, 28 Mar to Mon, 29 Mar");
  });
});

describe("whatsAppHref", () => {
  it("encodes the whole text for wa.me", () => {
    const href = whatsAppHref("a b&c\n- d");
    expect(href).toBe("https://wa.me/?text=a%20b%26c%0A-%20d");
  });
});
