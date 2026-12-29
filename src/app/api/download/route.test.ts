import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function makeRequest(origin = "https://download.test") {
  return new Request("https://download.test/api/download", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin,
    },
    body: new URLSearchParams({
      token: "signed-token",
      requestId: "123e4567-e89b-42d3-a456-426614174000",
    }),
  });
}

describe("POST /api/download", () => {
  it("streams successful downloads and forwards the browser origin", async () => {
    vi.stubEnv("RENDER_API_URL", "https://backend.test");
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("video bytes", {
        status: 200,
        headers: {
          "content-type": "video/mp4",
          "content-disposition": 'attachment; filename="video.mp4"',
        },
      }),
    );
    vi.stubGlobal("fetch", fetcher);

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("video/mp4");
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="video.mp4"',
    );
    expect(response.headers.get("set-cookie")).toContain(
      "download_started_123e4567-e89b-42d3-a456-426614174000=1",
    );
    await expect(response.text()).resolves.toBe("video bytes");
    expect(fetcher).toHaveBeenCalledWith(
      new URL("https://backend.test/download"),
      expect.objectContaining({
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: "https://download.test",
        },
        body: new URLSearchParams({ token: "signed-token" }),
      }),
    );
  });

  it("passes upstream errors through for the page to display", async () => {
    vi.stubEnv("RENDER_API_URL", "https://backend.test");
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        { error: "The service is busy." },
        { status: 429 },
      ),
    );
    vi.stubGlobal("fetch", fetcher);

    const response = await POST(makeRequest());

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({
      error: "The service is busy.",
    });
  });

  it("rejects requests without an origin", async () => {
    const fetcher = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetcher);

    const response = await POST(makeRequest(""));

    expect(response.status).toBe(403);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
