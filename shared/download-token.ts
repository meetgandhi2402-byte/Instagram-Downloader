import { randomUUID, sign, verify } from "node:crypto";

export type DownloadClaims = {
  url: string;
  rightsConfirmed: true;
  expiresAt: number;
  nonce: string;
};

export const DOWNLOAD_TOKEN_LIFETIME_MS = 5 * 60 * 1000;

export function createDownloadToken(
  url: string,
  privateKey: string,
  now = Date.now(),
) {
  const claims: DownloadClaims = {
    url,
    rightsConfirmed: true,
    expiresAt: now + DOWNLOAD_TOKEN_LIFETIME_MS,
    nonce: randomUUID(),
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = sign(null, Buffer.from(payload), privateKey).toString(
    "base64url",
  );

  return `${payload}.${signature}`;
}

export function verifyDownloadToken(
  token: string,
  publicKey: string,
  now = Date.now(),
): DownloadClaims | null {
  const [payload, encodedSignature, ...extraParts] = token.split(".");
  if (!payload || !encodedSignature || extraParts.length > 0) return null;

  try {
    const signature = Buffer.from(encodedSignature, "base64url");
    if (!verify(null, Buffer.from(payload), publicKey, signature)) return null;

    const claims = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as Partial<DownloadClaims>;

    if (
      typeof claims.url !== "string" ||
      claims.rightsConfirmed !== true ||
      typeof claims.expiresAt !== "number" ||
      claims.expiresAt <= now ||
      typeof claims.nonce !== "string" ||
      !claims.nonce
    ) {
      return null;
    }

    return claims as DownloadClaims;
  } catch {
    return null;
  }
}
