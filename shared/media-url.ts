export type Platform = "youtube" | "instagram";

const PLATFORM_HOSTS: Record<Platform, string[]> = {
  youtube: ["youtube.com", "youtu.be"],
  instagram: ["instagram.com", "instagr.am"],
};

export function getPlatformFromUrl(value: string): Platform | null {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    return null;
  }

  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port
  ) {
    return null;
  }

  const hostname = url.hostname.toLowerCase();

  for (const [platform, hosts] of Object.entries(PLATFORM_HOSTS) as [
    Platform,
    string[],
  ][]) {
    if (
      hosts.some(
        (host) => hostname === host || hostname.endsWith(`.${host}`),
      )
    ) {
      return platform;
    }
  }

  return null;
}
