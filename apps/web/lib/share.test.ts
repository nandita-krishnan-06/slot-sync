import { describe, expect, it } from "vitest";
import type { SearchResult } from "./find";
import {
  buildShareText,
  buildWindowShareText,
  MAX_SHARED_WINDOWS,
  whatsAppHref,
  zoneName,
} from "./share";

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
  lanes: [],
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

describe("buildWindowShareText", () => {
  const window = { start: "2027-01-11T04:30:00Z", end: "2027-01-11T05:30:00Z" };
  const three: SearchResult = {
    ...BASE,
    participants: [
      { username: "asha_k", display_name: "Asha", me: true },
      { username: "meera_d", display_name: "Meera", me: false },
      { username: "rohan_i", display_name: "Rohan", me: false },
    ],
  };

  it("names everyone, with I for you, only when asked (requirement 4)", () => {
    expect(buildWindowShareText(three, window, { includeNames: true })).toBe(
      "Meera, Rohan and I are all free on Mon, 11 Jan, 10:00 to 11:00 (India Standard Time).\n" +
        "Found with SlotSync at Sun, 10 Jan, 15:30. Schedules may change. Just a time, not an invitation.",
    );
    const plain = buildWindowShareText(three, window, { includeNames: false });
    expect(plain.split("\n")[0]).toBe(
      "3 of us are all free on Mon, 11 Jan, 10:00 to 11:00 (India Standard Time).",
    );
    for (const hidden of ["Meera", "Rohan", "asha_k", "meera_d"]) {
      expect(plain).not.toContain(hidden);
    }
  });

  it("says both for two, and never a username", () => {
    const text = buildWindowShareText(BASE, window, { includeNames: true });
    expect(text).toMatch(/^Riya and I are both free on /);
    expect(text).not.toContain("riya_s");
  });

  it("speaks for people without you when you are not picked", () => {
    const others = { ...three, participants: three.participants.slice(1) };
    expect(
      buildWindowShareText(others, window, { includeNames: true }),
    ).toMatch(/^Meera and Rohan are both free/);
    expect(
      buildWindowShareText(others, window, { includeNames: false }),
    ).toMatch(/^2 people are both free/);
    const alone = { ...three, participants: three.participants.slice(0, 1) };
    expect(
      buildWindowShareText(alone, window, { includeNames: false }),
    ).toMatch(/^I am free on/);
  });

  it("falls back to the zone's name when it has no long name", () => {
    expect(zoneName("Asia/Kolkata", window.start)).toBe("India Standard Time");
    expect(zoneName("Etc/UTC", window.start)).toMatch(/UTC|Coordinated/);
  });
});

describe("whatsAppHref", () => {
  it("encodes the whole text for wa.me", () => {
    const href = whatsAppHref("a b&c\n- d");
    expect(href).toBe("https://wa.me/?text=a%20b%26c%0A-%20d");
  });
});
