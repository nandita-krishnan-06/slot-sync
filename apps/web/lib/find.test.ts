import { describe, expect, it, vi } from "vitest";
import {
  describeWindow,
  durationText,
  findHref,
  getSearchPeople,
  parseFindQuery,
  parseSearchResult,
  searchAvailability,
  sortWindows,
  toSearchBody,
  type SearchResult,
} from "./find";

const API = "http://127.0.0.1:8000";

function respond(status: number, body?: unknown, headers: HeadersInit = {}) {
  return vi.fn().mockResolvedValue(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json", ...headers },
    }),
  );
}

const RESULT: SearchResult = {
  outcome: "windows_with_incomplete_coverage",
  unknown_present: true,
  windows: [
    { start: "2027-01-11T04:30:00Z", end: "2027-01-11T05:30:00Z" },
    { start: "2027-01-11T06:30:00Z", end: "2027-01-11T08:30:00Z" },
  ],
  participants: [
    { username: "asha", display_name: "Asha", me: true },
    { username: "riya", display_name: "Riya", me: false },
  ],
  unknown_participants: ["riya"],
  unknown_spans: [
    { start: "2027-01-11T05:30:00Z", end: "2027-01-11T06:30:00Z" },
  ],
  searched: { start: "2027-01-11T04:30:00Z", end: "2027-01-11T07:30:00Z" },
  timezone: "Asia/Kolkata",
  minimum_minutes: 30,
  time_filter: [],
  generated_at: "2027-01-10T10:00:00Z",
};

describe("parseFindQuery", () => {
  it("defaults to you, the next 7 days and an hour on a fresh visit", () => {
    const query = parseFindQuery({});
    expect(query).toMatchObject({
      people: [],
      includeMe: true,
      preset: "next_7_days",
      minimum: 60,
      sort: "earliest",
      run: false,
    });
  });

  it("merges and cleans picked usernames", () => {
    const query = parseFindQuery({
      with: ["Riya", "riya,omar_k", " omar_k ", "not valid!", "x"],
    });
    expect(query.people).toEqual(["riya", "omar_k"]);
  });

  it("includes you after a submit only when ticked", () => {
    expect(parseFindQuery({ run: "1" }).includeMe).toBe(false);
    expect(parseFindQuery({ run: "1", me: "1" }).includeMe).toBe(true);
    expect(parseFindQuery({ me: "0" }).includeMe).toBe(false);
  });

  it("prefers a custom duration and ignores bad values", () => {
    expect(parseFindQuery({ min: "120", minc: "45" }).minimum).toBe(45);
    expect(parseFindQuery({ min: "120", minc: "" }).minimum).toBe(120);
    expect(parseFindQuery({ min: "4" }).minimum).toBe(60);
    expect(parseFindQuery({ minc: "1441" }).minimum).toBe(60);
  });

  it("drops malformed dates, times, zones and presets", () => {
    const query = parseFindQuery({
      range: "fortnight",
      from: "11/01/2027",
      start: "9am",
      tz: "<script>",
      sort: "random",
    });
    expect(query).toMatchObject({
      preset: "next_7_days",
      startDate: null,
      startTime: null,
      timezone: null,
      sort: "earliest",
    });
  });
});

describe("toSearchBody and findHref", () => {
  it("sends dates only for a custom range, and the end defaults to the start", () => {
    const custom = parseFindQuery({
      run: "1",
      me: "1",
      with: "riya",
      range: "custom",
      from: "2027-01-11",
      start: "23:45",
      fs: "09:00",
      fe: "18:00",
      tz: "Asia/Kolkata",
    });
    expect(toSearchBody(custom)).toEqual({
      people: ["riya"],
      include_me: true,
      preset: "custom",
      start_date: "2027-01-11",
      end_date: "2027-01-11",
      start_time: "23:45",
      end_time: null,
      timezone: "Asia/Kolkata",
      minimum_minutes: 60,
      time_filter: [{ start: "09:00", end: "18:00" }],
    });
    const preset = parseFindQuery({ range: "today", from: "2027-01-11" });
    expect(toSearchBody(preset).start_date).toBeNull();
  });

  it("round-trips through the address", () => {
    const query = parseFindQuery({
      run: "1",
      me: "1",
      with: ["riya", "omar_k"],
      range: "custom",
      from: "2027-01-11",
      to: "2027-01-12",
      min: "90",
      sort: "longest",
    });
    const href = findHref(query);
    const again = parseFindQuery(
      Object.fromEntries(
        [...new URL(href, "http://x").searchParams.keys()].map((key) => [
          key,
          new URL(href, "http://x").searchParams.getAll(key),
        ]),
      ),
    );
    expect(again).toEqual(query);
  });
});

describe("searchAvailability", () => {
  const body = toSearchBody(parseFindQuery({}));

  it("posts the body with the token and parses the result", async () => {
    const fetchImpl = respond(200, RESULT);
    const result = await searchAvailability(API, "tok", body, fetchImpl);
    expect(result).toEqual({ ok: true, value: RESULT });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`${API}/api/v1/availability/search`);
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer tok");
    expect(init.cache).toBe("no-store");
  });

  it("reports who cannot be searched, distinct from other failures", async () => {
    const denied = respond(403, {
      detail: { code: "participants_unavailable", usernames: ["omar_k"] },
    });
    expect(await searchAvailability(API, "t", body, denied)).toEqual({
      ok: false,
      reason: "denied",
      usernames: ["omar_k"],
    });
    const profile = respond(403, { detail: { code: "profile_required" } });
    expect(await searchAvailability(API, "t", body, profile)).toMatchObject({
      reason: "unavailable",
    });
  });

  it("maps refusals, rate limits, failures and bad bodies", async () => {
    expect(
      await searchAvailability(
        API,
        "t",
        body,
        respond(422, { detail: { code: "range_in_past" } }),
      ),
    ).toEqual({ ok: false, reason: "invalid", code: "range_in_past" });
    expect(
      await searchAvailability(
        API,
        "t",
        body,
        respond(422, { detail: [{ loc: ["body"] }] }),
      ),
    ).toEqual({ ok: false, reason: "invalid", code: "invalid" });
    expect(
      await searchAvailability(
        API,
        "t",
        body,
        respond(
          429,
          { detail: { code: "rate_limited" } },
          { "Retry-After": "12" },
        ),
      ),
    ).toEqual({ ok: false, reason: "rate_limited", retryAfter: 12 });
    expect(await searchAvailability(API, "t", body, respond(401))).toEqual({
      ok: false,
      reason: "unauthorized",
    });
    expect(await searchAvailability(API, "t", body, respond(500))).toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(
      await searchAvailability(
        API,
        "t",
        body,
        respond(200, { outcome: "maybe" }),
      ),
    ).toEqual({ ok: false, reason: "unavailable" });
    const offline = vi.fn().mockRejectedValue(new TypeError("offline"));
    expect(await searchAvailability(API, "t", body, offline)).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});

describe("getSearchPeople", () => {
  it("parses the picker data", async () => {
    const data = {
      me: { username: "asha", display_name: "Asha", me: true },
      timezone: "Asia/Kolkata",
      people: [
        {
          username: "riya",
          display_name: "Riya",
          friend: true,
          group_ids: [],
        },
      ],
      groups: [{ id: "g1", name: "Lab", members: ["riya"] }],
    };
    const result = await getSearchPeople(API, "t", respond(200, data));
    expect(result).toEqual({ ok: true, value: data });
    const bad = await getSearchPeople(API, "t", respond(200, { me: {} }));
    expect(bad.ok).toBe(false);
  });
});

describe("presentation", () => {
  it("parses only well-formed results", () => {
    expect(parseSearchResult(RESULT)).toEqual(RESULT);
    expect(
      parseSearchResult({ ...RESULT, windows: [{ start: "x" }] }),
    ).toBeNull();
    expect(parseSearchResult({ ...RESULT, participants: [{}] })).toBeNull();
  });

  it("describes windows in the display zone, naming a second day", () => {
    expect(describeWindow(RESULT.windows[0], "Asia/Kolkata")).toBe(
      "Mon, 11 Jan, 10:00 to 11:00",
    );
    expect(
      describeWindow(
        { start: "2027-01-11T18:15:00Z", end: "2027-01-11T19:00:00Z" },
        "Asia/Kolkata",
      ),
    ).toBe("Mon, 11 Jan, 23:45 to Tue, 12 Jan, 00:30");
    expect(
      describeWindow(
        { start: "2027-01-11T12:30:00Z", end: "2027-01-11T18:30:00Z" },
        "Asia/Kolkata",
      ),
    ).toBe("Mon, 11 Jan, 18:00 to 24:00");
    // AC-13: 20:00 to 21:00 UTC reads as 01:30 to 02:30 the next day.
    expect(
      describeWindow(
        { start: "2027-01-10T20:00:00Z", end: "2027-01-10T21:00:00Z" },
        "Asia/Kolkata",
      ),
    ).toBe("Mon, 11 Jan, 01:30 to 02:30");
  });

  it("sorts earliest or longest first without changing the windows", () => {
    expect(sortWindows(RESULT.windows, "longest")).toEqual([
      RESULT.windows[1],
      RESULT.windows[0],
    ]);
    expect(sortWindows([...RESULT.windows].reverse(), "earliest")).toEqual(
      RESULT.windows,
    );
  });

  it("writes durations plainly", () => {
    expect(durationText(45)).toBe("45 min");
    expect(durationText(60)).toBe("1 hour");
    expect(durationText(120)).toBe("2 hours");
    expect(durationText(90)).toBe("1 h 30 min");
  });
});
