import { createDownloadToken } from "../../../../shared/download-token";
import { getPlatformFromUrl } from "@/lib/media-url";
import {
  InstagramShareResolutionError,
  resolveInstagramShareUrl,
} from "@/lib/instagram-share";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 10_000) {
    return Response.json({ error: "Request is too large." }, { status: 413 });
  }

  let payload: unknown;

  try {
    const raw = await request.text();
    if (raw.length > 10_000) {
      return Response.json({ error: "Request is too large." }, { status: 413 });
    }
    payload = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Send a valid request." }, { status: 400 });
  }

  if (
    typeof payload !== "object" ||
    payload === null ||
    !("url" in payload) ||
    typeof payload.url !== "string" ||
    !("rightsConfirmed" in payload) ||
    payload.rightsConfirmed !== true
  ) {
    return Response.json(
      {
        error:
          "Provide a video link and confirm that you have permission to download it.",
      },
      { status: 400 },
    );
  }

  const platform = getPlatformFromUrl(payload.url);
  if (!platform) {
    return Response.json(
      { error: "Use a valid HTTPS YouTube or Instagram video link." },
      { status: 400 },
    );
  }

  const encodedPrivateKey = process.env.DOWNLOAD_TOKEN_PRIVATE_KEY_BASE64;
  const renderApiUrl = process.env.RENDER_API_URL;
  if (!encodedPrivateKey || !renderApiUrl) {
    return Response.json(
      { error: "The download service is not configured yet." },
      { status: 503 },
    );
  }
  const privateKey = Buffer.from(encodedPrivateKey, "base64").toString("utf8");

  let downloadUrl: URL;
  try {
    const backendUrl = new URL(renderApiUrl);
    if (
      backendUrl.protocol !== "https:" ||
      backendUrl.username ||
      backendUrl.password
    ) {
      throw new Error("Invalid backend URL.");
    }
    downloadUrl = new URL("/download", backendUrl);
  } catch {
    return Response.json(
      { error: "The download service URL is invalid." },
      { status: 503 },
    );
  }

  let videoUrl = payload.url;
  if (platform === "instagram") {
    try {
      videoUrl = await resolveInstagramShareUrl(videoUrl);
    } catch (error) {
      if (error instanceof InstagramShareResolutionError) {
        return Response.json(
          { error: error.message },
          { status: error.statusCode },
        );
      }
      console.error(
        "Instagram share link resolution failed:",
        error instanceof Error ? error.name : "UnknownError",
      );
      return Response.json(
        { error: "Could not resolve this Instagram share link." },
        { status: 502 },
      );
    }
  }

  try {
    const token = createDownloadToken(videoUrl, privateKey);
    return Response.json({ token, downloadUrl: downloadUrl.toString() });
  } catch (error) {
    console.error(
      "Download token signing failed:",
      error instanceof Error ? error.name : "UnknownError",
    );
    return Response.json(
      { error: "The download service could not authorize this request." },
      { status: 503 },
    );
  }
}
