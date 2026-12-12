import { describe, expect, it, vi } from "vitest";
import {
  photoUrl,
  removePhoto,
  setPhotoVisibility,
  uploadPhoto,
} from "@/lib/photos";

const API = "http://127.0.0.1:8000";
const SUPABASE = "http://127.0.0.1:54321";
const SIGNED = `${SUPABASE}/storage/v1/object/sign/profile-photos/u/a.webp?token=t`;

function respond(status: number, body: unknown) {
  return vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

describe("photoUrl", () => {
  it("keeps signed URLs from this project's Storage", () => {
    expect(photoUrl(SIGNED, SUPABASE)).toBe(SIGNED);
  });

  it.each([
    null,
    undefined,
    42,
    "not a url",
    "https://evil.example/storage/v1/object/sign/x",
    `${SUPABASE}/storage/v1/object/public/profile-photos/u/a.webp`,
    "javascript:alert(1)",
  ])("refuses anything else: %s", (value) => {
    expect(photoUrl(value, SUPABASE)).toBeNull();
  });
});

describe("photo API calls", () => {
  it("uploads the bytes with the token and the declared type", async () => {
    const fetchImpl = respond(200, {
      photo_url: SIGNED,
      photo_visibility: "friends",
    });
    const bytes = new Uint8Array([1, 2, 3]);
    const result = await uploadPhoto(API, "tok", bytes, "image/png", fetchImpl);
    expect(result).toEqual({ ok: true, photoUrl: SIGNED });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`${API}/api/v1/me/photo`);
    expect(init.method).toBe("PUT");
    expect(init.body).toBe(bytes);
    const headers = init.headers;
    expect(headers.Authorization).toBe("Bearer tok");
    expect(headers["Content-Type"]).toBe("image/png");
    expect(init.cache).toBe("no-store");
  });

  it("does not forward an unexpected declared type", async () => {
    const fetchImpl = respond(200, { photo_url: null });
    await uploadPhoto(API, "tok", new Uint8Array([1]), "text/html", fetchImpl);
    const headers = fetchImpl.mock.calls[0][1].headers;
    expect(headers["Content-Type"]).toBe("application/octet-stream");
  });

  it.each([
    [413, "too_large", "too_large"],
    [415, "unsupported_type", "unsupported_type"],
    [422, "unreadable", "unreadable"],
    [429, "rate_limited", "rate_limited"],
    [503, "photo_storage_unavailable", "photo_storage_unavailable"],
    [500, "something_new", "unavailable"],
  ])("maps a %i %s to a notice code", async (status, sent, expected) => {
    const fetchImpl = respond(status, { detail: { code: sent } });
    expect(
      await uploadPhoto(
        API,
        "tok",
        new Uint8Array([1]),
        "image/png",
        fetchImpl,
      ),
    ).toEqual({ ok: false, code: expected });
  });

  it("treats a network failure as unavailable", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("network"));
    expect(await removePhoto(API, "tok", fetchImpl)).toEqual({
      ok: false,
      code: "unavailable",
    });
  });

  it("removes with DELETE and reports a missing photo", async () => {
    const fetchImpl = respond(404, { detail: { code: "photo_not_found" } });
    expect(await removePhoto(API, "tok", fetchImpl)).toEqual({
      ok: false,
      code: "photo_not_found",
    });
    expect(fetchImpl.mock.calls[0][1].method).toBe("DELETE");
  });

  it("saves who sees the photo", async () => {
    const fetchImpl = respond(200, {
      default_visibility: "full",
      photo_visibility: "no_one",
      groups: [],
      people: [],
    });
    const result = await setPhotoVisibility(API, "tok", "no_one", fetchImpl);
    expect(result.ok).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`${API}/api/v1/me/privacy/photo`);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({
      photo_visibility: "no_one",
    });
  });
});
