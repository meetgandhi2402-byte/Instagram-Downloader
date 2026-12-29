import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createDownloadToken,
  DOWNLOAD_TOKEN_LIFETIME_MS,
  verifyDownloadToken,
} from "../../shared/download-token.js";

const keys = generateKeyPairSync("ed25519");
const privateKey = keys.privateKey.export({
  type: "pkcs8",
  format: "pem",
}).toString();
const publicKey = keys.publicKey.export({
  type: "spki",
  format: "pem",
}).toString();

describe("download tokens", () => {
  it("verifies a valid token and its rights attestation", () => {
    const token = createDownloadToken(
      "https://www.youtube.com/watch?v=abc",
      privateKey,
      100_000,
    );

    expect(verifyDownloadToken(token, publicKey, 100_001)).toMatchObject({
      url: "https://www.youtube.com/watch?v=abc",
      rightsConfirmed: true,
    });
  });

  it("rejects a token after it expires", () => {
    const token = createDownloadToken(
      "https://www.instagram.com/reel/abc/",
      privateKey,
      100_000,
    );

    expect(
      verifyDownloadToken(
        token,
        publicKey,
        100_000 + DOWNLOAD_TOKEN_LIFETIME_MS,
      ),
    ).toBeNull();
  });

  it("rejects tampered tokens and signatures from another key", () => {
    const token = createDownloadToken(
      "https://youtu.be/abc",
      privateKey,
      100_000,
    );
    const [payload, signature] = token.split(".");
    const changedToken = `${payload.slice(0, -1)}A.${signature}`;

    expect(verifyDownloadToken(changedToken, publicKey, 100_001)).toBeNull();
    expect(
      verifyDownloadToken(token, "-----BEGIN PUBLIC KEY-----\ninvalid"),
    ).toBeNull();
  });
});
