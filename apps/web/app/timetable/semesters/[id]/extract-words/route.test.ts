import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getViewer: vi.fn(),
  extractFromWords: vi.fn(),
}));
vi.mock("@/lib/session", () => ({ getViewer: mocks.getViewer }));
vi.mock("@/lib/env", () => ({
  publicEnv: () => ({ apiBaseUrl: "http://api.test" }),
}));
vi.mock("@/lib/extraction", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/extraction")>()),
  extractFromWords: mocks.extractFromWords,
}));

import { POST } from "./route";

const ID = "0b6a3f7e-8f6c-4d8e-9a51-6f0e6b1f2c3d";
const URL_ = `http://localhost:3000/timetable/semesters/${ID}/extract-words`;
const READY = { state: "ready", accessToken: "tok", me: {} };

function post(body: BodyInit, headers: Record<string, string> = {}, id = ID) {
  const request = new NextRequest(URL_, {
    method: "POST",
    body,
    headers: {
      host: "localhost:3000",
      origin: "http://localhost:3000",
      "content-type": "application/json",
      ...headers,
    },
    duplex: "half",
  });
  return POST(request, { params: Promise.resolve({ id }) });
}

afterEach(() => vi.clearAllMocks());

describe("POST /timetable/semesters/[id]/extract-words", () => {
  it("forwards the words as they came, with the viewer's token", async () => {
    mocks.getViewer.mockResolvedValue(READY);
    mocks.extractFromWords.mockResolvedValue({ ok: false, code: "invalid" });
    const body = '{"image":"aGk=","width":1,"height":1,"words":[]}';
    const response = await post(body);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: false, code: "invalid" });
    const [api, token, id, bytes] = mocks.extractFromWords.mock.calls[0];
    expect([api, token, id]).toEqual(["http://api.test", "tok", ID]);
    expect(new TextDecoder().decode(bytes as Uint8Array)).toBe(body);
  });

  it("refuses another site's request (CSRF)", async () => {
    const response = await post("{}", { origin: "https://evil.example" });
    expect(response.status).toBe(403);
    expect(mocks.getViewer).not.toHaveBeenCalled();
  });

  it("refuses a malformed semester id and signed-out visitors", async () => {
    expect((await post("{}", {}, "nope")).status).toBe(404);
    mocks.getViewer.mockResolvedValue({ state: "signed-out" });
    expect((await post("{}")).status).toBe(401);
    expect(mocks.extractFromWords).not.toHaveBeenCalled();
  });

  it("cuts off a body over Vercel's limit without forwarding it", async () => {
    mocks.getViewer.mockResolvedValue(READY);
    const response = await post(new Uint8Array(4_400_001));
    expect(response.status).toBe(413);
    expect(mocks.extractFromWords).not.toHaveBeenCalled();
  });
});
