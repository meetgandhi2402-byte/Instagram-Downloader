const INSTAGRAM_HOSTS = new Set([
  "instagram.com",
  "www.instagram.com",
  "m.instagram.com",
  "instagr.am",
]);
const SHARE_PATH = /^\/share\/[A-Za-z0-9_-]+\/?$/;
const VIDEO_PATH = /^\/(?:reel|p|tv)\/[A-Za-z0-9_-]+\/?$/;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 5;

export class InstagramShareResolutionError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "InstagramShareResolutionError";
  }
}

function isAllowedInstagramUrl(url: URL): boolean {
  return (
    url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    !url.port &&
    INSTAGRAM_HOSTS.has(url.hostname.toLowerCase())
  );
}

export async function resolveInstagramShareUrl(
  value: string,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const initialUrl = new URL(value);
  if (!isAllowedInstagramUrl(initialUrl)) {
    throw new InstagramShareResolutionError(
      400,
      "Use a valid HTTPS Instagram link.",
    );
  }
  if (!SHARE_PATH.test(initialUrl.pathname)) return value;

  let currentUrl = initialUrl;
  const signal = AbortSignal.timeout(5_000);

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    let response: Response;
    try {
      response = await fetcher(currentUrl, {
        method: "HEAD",
        redirect: "manual",
        signal,
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      throw new InstagramShareResolutionError(
        timedOut ? 504 : 502,
        timedOut
          ? "Instagram took too long to resolve this share link. Try the direct Reel URL."
          : "Could not resolve this Instagram share link. Try the direct Reel URL.",
      );
    }

    if (REDIRECT_STATUSES.has(response.status)) {
      const location = response.headers.get("location");
      if (!location || redirects === MAX_REDIRECTS) {
        throw new InstagramShareResolutionError(
          502,
          "Could not resolve this Instagram share link. Try the direct Reel URL.",
        );
      }

      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        throw new InstagramShareResolutionError(
          502,
          "Instagram returned an invalid share-link redirect.",
        );
      }
      if (!isAllowedInstagramUrl(nextUrl)) {
        throw new InstagramShareResolutionError(
          502,
          "Instagram redirected this share link to an unsupported address.",
        );
      }

      currentUrl = nextUrl;
      continue;
    }

    if (response.status === 429) {
      throw new InstagramShareResolutionError(
        429,
        "Instagram is temporarily rate-limiting this share link. Try the direct Reel URL or retry later.",
      );
    }
    if (!response.ok) {
      throw new InstagramShareResolutionError(
        502,
        "Could not resolve this Instagram share link. Try the direct Reel URL.",
      );
    }
    if (!VIDEO_PATH.test(currentUrl.pathname)) {
      throw new InstagramShareResolutionError(
        400,
        "This Instagram share link did not resolve to a public Reel or video post.",
      );
    }

    return `${currentUrl.origin}${currentUrl.pathname}`;
  }

  throw new InstagramShareResolutionError(
    502,
    "This Instagram share link has too many redirects.",
  );
}
