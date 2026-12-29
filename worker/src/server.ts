import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { createRequire } from "node:module";
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createPublicKey } from "node:crypto";
import {
  isRateLimitError,
  sanitizeErrorMessage,
} from "./error-message.js";
import { verifyDownloadToken } from "../../shared/download-token.js";
import { getPlatformFromUrl } from "../../shared/media-url.js";

const MAX_TOKEN_BODY_BYTES = 16_384;
const MAX_CONCURRENT_DOWNLOADS = 2;
const FORMAT = "best[ext=mp4]/best";
const FORMAT_CONTENT_TYPES: Record<string, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
};

const require = createRequire(import.meta.url);
const extractorDirectory = join(
  require.resolve("youtube-dl-exec/package.json"),
  "..",
  "bin",
);
const extractorPath = join(
  extractorDirectory,
  process.platform === "linux"
    ? "yt-dlp_linux"
    : process.platform === "win32"
      ? "yt-dlp.exe"
      : "yt-dlp",
);
const publicKeyPath = join(process.cwd(), "download-token-public.pem");
const activeNonces = new Set<string>();
const usedNonces = new Map<string, number>();

function sendJson(
  response: ServerResponse,
  statusCode: number,
  payload: { error?: string; status?: string },
) {
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(JSON.stringify(payload));
}

function readFormBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    let size = 0;
    let tooLarge = false;

    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      size += Buffer.byteLength(chunk);
      if (size > MAX_TOKEN_BODY_BYTES) {
        tooLarge = true;
      } else if (!tooLarge) {
        body += chunk;
      }
    });
    request.on("end", () => {
      if (tooLarge) reject(new Error("Request body is too large."));
      else resolve(body);
    });
    request.on("error", reject);
  });
}

function runExtractor(args: string[], maxOutputBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const process = spawn(extractorPath, args, { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    let outputSize = 0;
    let errorOutput = "";

    process.stdout.setEncoding("utf8");
    process.stderr.setEncoding("utf8");
    process.stdout.on("data", (chunk: string) => {
      outputSize += Buffer.byteLength(chunk);
      if (outputSize > maxOutputBytes) {
        process.kill("SIGKILL");
        reject(new Error("Extractor metadata exceeded the allowed size."));
        return;
      }
      output += chunk;
    });
    process.stderr.on("data", (chunk: string) => {
      if (errorOutput.length < 8_192) errorOutput += chunk;
    });
    process.on("error", reject);
    process.on("close", (code) => {
      if (code === 0) {
        resolve(output);
      } else {
        reject(new Error(errorOutput.trim() || "The source video could not be read."));
      }
    });
  });
}

async function getVideoExtension(url: string): Promise<string> {
  const output = await runExtractor(
    [
      "--ignore-config",
      "--no-cache-dir",
      "--no-playlist",
      "--remote-components",
      "ejs:github",
      "--format",
      FORMAT,
      "--dump-single-json",
      "--skip-download",
      url,
    ],
    1_000_000,
  );
  const videoInfo = JSON.parse(output) as { ext?: unknown };
  if (
    typeof videoInfo.ext !== "string" ||
    !/^[a-z0-9]{2,5}$/i.test(videoInfo.ext)
  ) {
    throw new Error("The extractor did not report a valid output type.");
  }
  return videoInfo.ext.toLowerCase();
}

async function startDownload(
  request: IncomingMessage,
  response: ServerResponse,
  url: string,
  extension: string,
) {
  const contentType = FORMAT_CONTENT_TYPES[extension] ?? "application/octet-stream";
  const extractor = spawn(
    extractorPath,
    [
      "--ignore-config",
      "--no-cache-dir",
      "--no-playlist",
      "--remote-components",
      "ejs:github",
      "--format",
      FORMAT,
      "--output",
      "-",
      url,
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  await once(extractor, "spawn");
  response.writeHead(200, {
    "content-type": contentType,
    "content-disposition": `attachment; filename="download-anything.${extension}"`,
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });

  extractor.stdout.pipe(response);
  extractor.stderr.resume();
  await new Promise<void>((resolve, reject) => {
    extractor.on("error", (error) => {
      if (!response.headersSent) {
        sendJson(response, 502, { error: "The source video could not be downloaded." });
      } else {
        response.destroy();
      }
      reject(error);
    });
    extractor.on("close", (code) => {
      if (code !== 0) {
        if (!response.destroyed) response.destroy();
        reject(new Error("The extractor did not complete successfully."));
      } else {
        resolve();
      }
    });
    response.on("close", () => {
      if (!response.writableFinished) extractor.kill("SIGTERM");
    });
    request.on("close", () => {
      if (!request.complete) extractor.kill("SIGTERM");
    });
  });
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  publicKey: string,
) {
  const requestUrl = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);

  if (request.method === "GET" && requestUrl.pathname === "/healthz") {
    sendJson(response, 200, { status: "ok" });
    return;
  }
  if (request.method !== "POST" || requestUrl.pathname !== "/download") {
    sendJson(response, 404, { error: "Not found." });
    return;
  }

  if (!process.env.WEB_ORIGIN || request.headers.origin !== process.env.WEB_ORIGIN) {
    sendJson(response, 403, { error: "This download request is not authorized." });
    return;
  }

  let form: URLSearchParams;
  try {
    form = new URLSearchParams(await readFormBody(request));
  } catch {
    sendJson(response, 400, { error: "The download request is invalid." });
    return;
  }

  const token = form.get("token");
  const claims = token ? verifyDownloadToken(token, publicKey) : null;
  if (!claims) {
    sendJson(response, 403, { error: "The download authorization is invalid or expired." });
    return;
  }
  if (!getPlatformFromUrl(claims.url)) {
    sendJson(response, 403, { error: "This video link is not supported." });
    return;
  }
  if (activeNonces.size >= MAX_CONCURRENT_DOWNLOADS) {
    sendJson(response, 429, { error: "The service is busy. Try again shortly." });
    return;
  }

  for (const [nonce, expiry] of usedNonces) {
    if (expiry <= Date.now()) usedNonces.delete(nonce);
  }
  if (usedNonces.has(claims.nonce)) {
    sendJson(response, 409, { error: "This download authorization has already been used." });
    return;
  }

  usedNonces.set(claims.nonce, claims.expiresAt);
  activeNonces.add(claims.nonce);
  try {
    const extension = await getVideoExtension(claims.url);
    await startDownload(request, response, claims.url, extension);
  } catch (error) {
    console.error(
      "Download request failed:",
      sanitizeErrorMessage(
        error instanceof Error ? error.message : "Unknown failure.",
        claims.url,
      ),
    );
    if (!response.headersSent) {
      if (isRateLimitError(error)) {
        sendJson(response, 429, {
          error:
            "The video platform is temporarily rate-limiting this server. Try the direct video URL or try again later.",
        });
      } else {
        sendJson(response, 502, {
          error: "The source video could not be prepared.",
        });
      }
    } else {
      response.destroy();
    }
  } finally {
    activeNonces.delete(claims.nonce);
  }
}

const webOrigin = process.env.WEB_ORIGIN;
if (!webOrigin || new URL(webOrigin).protocol !== "https:") {
  throw new Error("WEB_ORIGIN must be set to the HTTPS frontend origin.");
}
const publicKey = await readFile(publicKeyPath, "utf8");
createPublicKey(publicKey);
await access(extractorPath);
const port = Number(process.env.PORT ?? 10000);
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error("PORT must be a valid TCP port.");
}
const server = createServer((request, response) => {
  void handleRequest(request, response, publicKey).catch(() => {
    if (!response.headersSent) {
      sendJson(response, 500, { error: "The download service encountered an error." });
    } else {
      response.destroy();
    }
  });
});

server.requestTimeout = 30_000;
server.timeout = 0;
server.listen(port, "0.0.0.0");
