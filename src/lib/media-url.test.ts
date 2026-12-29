import { describe, expect, it } from "vitest";
import { getPlatformFromUrl } from "./media-url";

describe("getPlatformFromUrl", () => {
  it.each([
    ["https://www.youtube.com/watch?v=abc", "youtube"],
    ["https://youtu.be/abc", "youtube"],
    ["https://music.youtube.com/watch?v=abc", "youtube"],
    ["https://www.instagram.com/reel/abc/", "instagram"],
    ["https://instagr.am/p/abc/", "instagram"],
  ] as const)("accepts supported URL %s", (url, platform) => {
    expect(getPlatformFromUrl(url)).toBe(platform);
  });

  it.each([
    "http://www.youtube.com/watch?v=abc",
    "https://youtube.com.evil.example/watch?v=abc",
    "https://instagram.com.evil.example/reel/abc",
    "https://user:pass@youtube.com/watch?v=abc",
    "https://youtube.com:8443/watch?v=abc",
    "https://example.com/video.mp4",
    "not a URL",
  ])("rejects unsupported or unsafe URL %s", (url) => {
    expect(getPlatformFromUrl(url)).toBeNull();
  });
});
