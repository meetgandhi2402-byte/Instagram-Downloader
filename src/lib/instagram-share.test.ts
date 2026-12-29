import { describe, expect, it, vi } from "vitest";
import {
  InstagramShareResolutionError,
  resolveInstagramShareUrl,
} from "./instagram-share";

describe("resolveInstagramShareUrl", () => {
  it("resolves share links to a canonical Reel URL", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: {
            location:
              "https://www.instagram.com/reel/abc123/?utm_source=ig_web_copy_link",
          },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }));

    await expect(
      resolveInstagramShareUrl(
        "https://www.instagram.com/share/abc_123",
        fetcher,
      ),
    ).resolves.toBe("https://www.instagram.com/reel/abc123/");
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe("HEAD");
  });

  it("does not fetch an already canonical Reel URL", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const reelUrl = "https://www.instagram.com/reel/abc123/";

    await expect(resolveInstagramShareUrl(reelUrl, fetcher)).resolves.toBe(
      reelUrl,
    );
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("rejects redirects outside Instagram", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { location: "https://example.com/video" },
      }),
    );

    await expect(
      resolveInstagramShareUrl(
        "https://www.instagram.com/share/abc_123",
        fetcher,
      ),
    ).rejects.toMatchObject({
      statusCode: 502,
      name: "InstagramShareResolutionError",
    } satisfies Partial<InstagramShareResolutionError>);
  });

  it("surfaces Instagram rate limits", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 429 }));

    await expect(
      resolveInstagramShareUrl(
        "https://www.instagram.com/share/abc_123",
        fetcher,
      ),
    ).rejects.toMatchObject({
      statusCode: 429,
      name: "InstagramShareResolutionError",
    } satisfies Partial<InstagramShareResolutionError>);
  });
});
