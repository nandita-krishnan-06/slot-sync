import { describe, expect, it, vi } from "vitest";
import {
  checkImageFile,
  extractFromImage,
  extractFromText,
  importError,
  parseProposal,
  toImportedDrafts,
} from "./extraction";

const API = "http://api.test";
const ID = "0b6a3f7e-8f6c-4d8e-9a51-6f0e6b1f2c3d";
const ROW = {
  weekday: 1,
  start: "09:00",
  end: "09:50",
  subject: "Physics",
  classroom: null,
  flags: ["classroom_missing"],
};

function fakeFetch(status: number, body: unknown, headers = {}) {
  return vi.fn(async () => Response.json(body, { status, headers }));
}

describe("parseProposal", () => {
  it("accepts the API's shape and drops unknown flags", () => {
    const parsed = parseProposal({
      layout: "list",
      words_read: 4,
      classes: [{ ...ROW, flags: ["classroom_missing", "from_the_future"] }],
    });
    expect(parsed?.classes[0].flags).toEqual(["classroom_missing"]);
  });

  it("refuses anything else", () => {
    expect(parseProposal(null)).toBeNull();
    expect(
      parseProposal({ layout: "poem", words_read: 1, classes: [] }),
    ).toBeNull();
    expect(
      parseProposal({
        layout: "list",
        words_read: 1,
        classes: [{ ...ROW, start: "9am" }],
      }),
    ).toBeNull();
    expect(
      parseProposal({
        layout: "list",
        words_read: 1,
        classes: [{ ...ROW, weekday: 8 }],
      }),
    ).toBeNull();
  });
});

describe("checkImageFile", () => {
  it("catches problems before upload", () => {
    expect(checkImageFile({ name: "IMG_1.heic", type: "", size: 10 })).toBe(
      "heic",
    );
    expect(
      checkImageFile({ name: "a.pdf", type: "application/pdf", size: 10 }),
    ).toBe("unsupported_type");
    expect(
      checkImageFile({
        name: "a.jpg",
        type: "image/jpeg",
        size: 8 * 1024 * 1024 + 1,
      }),
    ).toBe("too_large");
    expect(checkImageFile({ name: "a.png", type: "image/png", size: 0 })).toBe(
      "unreadable",
    );
    expect(
      checkImageFile({ name: "a.webp", type: "image/webp", size: 100 }),
    ).toBeNull();
  });
});

describe("importError", () => {
  it("explains known codes and falls back for unknown ones", () => {
    expect(importError({ ok: false, code: "too_large" })).toContain("8 MB");
    expect(importError({ ok: false, code: "whatever" })).toContain("Try again");
    expect(
      importError({ ok: false, code: "rate_limited", retryAfter: 30 }),
    ).toContain("1 minute.");
  });
});

describe("extract calls", () => {
  it("sends the image bytes with the token", async () => {
    const fetchImpl = fakeFetch(200, {
      layout: "list",
      words_read: 3,
      classes: [ROW],
    });
    const bytes = new Uint8Array([1, 2, 3]);
    const result = await extractFromImage(
      API,
      "tok",
      ID,
      bytes,
      "image/png",
      fetchImpl,
    );
    expect(result.ok).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      URL,
      RequestInit,
    ];
    expect(url.toString()).toBe(`${API}/api/v1/me/semesters/${ID}/extract`);
    expect(init.body).toBe(bytes);
    expect(init.headers).toMatchObject({
      Authorization: "Bearer tok",
      "Content-Type": "image/png",
    });
  });

  it("sends pasted text as JSON", async () => {
    const fetchImpl = fakeFetch(200, {
      layout: "not_recognised",
      words_read: 1,
      classes: [],
    });
    await extractFromText(API, "tok", ID, "hello", fetchImpl);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      URL,
      RequestInit,
    ];
    expect(url.toString()).toBe(
      `${API}/api/v1/me/semesters/${ID}/extract-text`,
    );
    expect(init.body).toBe(JSON.stringify({ text: "hello" }));
  });

  it("maps refusals to their codes, with Retry-After", async () => {
    const limited = await extractFromText(
      API,
      "tok",
      ID,
      "x",
      fakeFetch(
        429,
        { detail: { code: "rate_limited" } },
        { "Retry-After": "120" },
      ),
    );
    expect(limited).toEqual({
      ok: false,
      code: "rate_limited",
      retryAfter: 120,
    });
    for (const [status, code] of [
      [413, "too_large"],
      [415, "unsupported_type"],
      [409, "semester_ended"],
      [503, "extraction_timeout"],
      [503, "extraction_unavailable"],
    ] as const) {
      const result = await extractFromImage(
        API,
        "tok",
        ID,
        new Uint8Array(1),
        "image/png",
        fakeFetch(status, { detail: { code } }),
      );
      expect(result).toEqual({ ok: false, code });
    }
    expect(
      await extractFromText(API, "tok", ID, "x", fakeFetch(401, {})),
    ).toEqual({ ok: false, code: "unauthorized" });
    expect(
      await extractFromText(API, "tok", ID, "x", fakeFetch(500, {})),
    ).toEqual({ ok: false, code: "unavailable" });
    expect(
      await extractFromText(API, "tok", ID, "x", fakeFetch(200, { bad: 1 })),
    ).toEqual({ ok: false, code: "unavailable" });
  });

  it("reports a network failure as unavailable", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("network");
    });
    expect(await extractFromText(API, "tok", ID, "x", fetchImpl)).toEqual({
      ok: false,
      code: "unavailable",
    });
  });
});

describe("toImportedDrafts", () => {
  it("makes unsaved rows with flags and empty text for missing fields", () => {
    let n = 0;
    const drafts = toImportedDrafts(
      [{ ...ROW, subject: null, flags: ["subject_missing"] }],
      () => `k${++n}`,
    );
    expect(drafts).toEqual([
      {
        key: "k1",
        id: null,
        weekday: 1,
        start: "09:00",
        end: "09:50",
        subject: "",
        classroom: "",
        flags: ["subject_missing"],
      },
    ]);
  });
});
