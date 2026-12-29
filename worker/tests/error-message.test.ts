import { describe, expect, it } from "vitest";
import { sanitizeErrorMessage } from "../src/error-message";

describe("sanitizeErrorMessage", () => {
  it("redacts video URLs and flattens untrusted log text", () => {
    const videoUrl = "https://www.instagram.com/share/abc?token=secret";

    const result = sanitizeErrorMessage(
      `ERROR: Could not read ${videoUrl}\nSee https://cdn.example/video?sig=secret`,
      videoUrl,
    );

    expect(result).toBe(
      "ERROR: Could not read [redacted video URL] See [redacted URL]",
    );
    expect(result).not.toContain("secret");
  });

  it("limits the logged error length", () => {
    expect(
      sanitizeErrorMessage("x".repeat(1_100), "https://example.com/video"),
    ).toHaveLength(1_000);
  });
});
