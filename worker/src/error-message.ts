const MAX_LOG_ERROR_LENGTH = 1_000;

export function sanitizeErrorMessage(message: string, videoUrl: string): string {
  const redactedVideoUrl = videoUrl
    ? message.replaceAll(videoUrl, "[redacted video URL]")
    : message;

  return redactedVideoUrl
    .replace(/https?:\/\/[^\s"'<>]+/gi, "[redacted URL]")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .trim()
    .slice(0, MAX_LOG_ERROR_LENGTH);
}

export function isRateLimitError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /\bHTTP Error 429\b|\b429 Too Many Requests\b/i.test(error.message)
  );
}
