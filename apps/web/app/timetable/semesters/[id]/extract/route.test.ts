import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getViewer: vi.fn(),
  extractFromImage: vi.fn(),
}));
vi.mock("@/lib/session", () => ({ getViewer: mocks.getViewer }));
vi.mock("@/lib/env", () => ({
  publicEnv: () => ({ apiBaseUrl: "http://api.test" }),
}));
vi.mock("@/lib/extraction", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/extraction")>()),
  extractFromImage: mocks.extractFromImage,
}));

import { POST } from "./route";

const ID = "0b6a3f7e-8f6c-4d8e-9a51-6f0e6b1f2c3d";
const URL_ = `http://localhost:3000/timetable/semesters/${ID}/extract`;
const READY = { state: "ready", accessToken: "tok", me: {} };

function post(body: BodyInit, headers: Record<string, string> = {}, id = ID) {
  const request = new NextRequest(URL_, {
    method: "POST",
    body,
    headers: {
      host: "localhost:3000",
      origin: "http://localhost:3000",
      "content-type": "image/png",
      ...headers,
    },
    duplex: "half",
  });
  return POST(request, { params: Promise.resolve({ id }) });
}

afterEach(() => vi.clearAllMocks());

describe("POST /timetable/semesters/[id]/extract", () => {
  it("forwards the image with the viewer's token", async () => {
    mocks.getViewer.mockResolvedValue(READY);
    mocks.extractFromImage.mockResolvedValue({ ok: false, code: "too_large" });
    const response = await post(new Uint8Array([1, 2, 3]));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: false, code: "too_large" });
    const [api, token, id, bytes, type] = mocks.extractFromImage.mock.calls[0];
    expect([api, token, id, type]).toEqual([
      "http://api.test",
      "tok",
      ID,
      "image/png",
    ]);
    expect(Array.from(bytes as Uint8Array)).toEqual([1, 2, 3]);
  });

  it("refuses another site's request (CSRF)", async () => {
    const response = await post(new Uint8Array([1]), {
      origin: "https://evil.example",
    });
    expect(response.status).toBe(403);
    const missing = await post(new Uint8Array([1]), { origin: "" });
    expect(missing.status).toBe(403);
    expect(mocks.getViewer).not.toHaveBeenCalled();
  });

  it("refuses a malformed semester id and signed-out visitors", async () => {
    expect((await post(new Uint8Array([1]), {}, "nope")).status).toBe(404);
    mocks.getViewer.mockResolvedValue({ state: "signed-out" });
    expect((await post(new Uint8Array([1]))).status).toBe(401);
    expect(mocks.extractFromImage).not.toHaveBeenCalled();
  });

  it("cuts off an upload over 8 MB without forwarding it", async () => {
    mocks.getViewer.mockResolvedValue(READY);
    const big = new Uint8Array(8 * 1024 * 1024 + 1);
    const response = await post(big);
    expect(response.status).toBe(413);
    expect(mocks.extractFromImage).not.toHaveBeenCalled();
  });

  it("does not pass on an untrusted content type", async () => {
    mocks.getViewer.mockResolvedValue(READY);
    mocks.extractFromImage.mockResolvedValue({ ok: false, code: "x" });
    await post(new Uint8Array([1]), { "content-type": "text/html" });
    expect(mocks.extractFromImage.mock.calls[0][4]).toBe(
      "application/octet-stream",
    );
  });
});
