import { describe, expect, it } from "vitest";
import {
  decryptToken,
  encryptToken,
  isEncryptedToken,
} from "@/services/github/token-encryption";

const env = {
  BETTER_AUTH_SECRET: "test-secret-key-for-token-encryption",
};

async function encryptLegacyV1(plaintext: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
  const key = await crypto.subtle.importKey(
    "raw",
    digest,
    { name: "AES-GCM" },
    false,
    ["encrypt"]
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(plaintext)
  );
  const payload = new Uint8Array(iv.length + ciphertext.byteLength);
  payload.set(iv, 0);
  payload.set(new Uint8Array(ciphertext), iv.length);
  let binary = "";
  for (const byte of payload) {
    binary += String.fromCharCode(byte);
  }
  return `enc:v1:${btoa(binary)}`;
}

describe("token encryption", () => {
  it("encrypts with HKDF enc:v2: format and round-trips plaintext tokens", async () => {
    const plaintext = "gho_test_access_token_value";
    const encrypted1 = await encryptToken(plaintext, env);
    const encrypted2 = await encryptToken(plaintext, env);

    expect(encrypted1).not.toBe(plaintext);
    expect(encrypted1.startsWith("enc:v2:")).toBe(true);
    expect(encrypted2.startsWith("enc:v2:")).toBe(true);
    expect(encrypted1).not.toBe(encrypted2);
    expect(isEncryptedToken(encrypted1)).toBe(true);

    expect(await decryptToken(encrypted1, env)).toBe(plaintext);
    expect(await decryptToken(encrypted2, env)).toBe(plaintext);
  });

  it("returns encrypted values unchanged when already encrypted (v2 and v1)", async () => {
    const plaintext = "gho_refresh_token_value";
    const encryptedV2 = await encryptToken(plaintext, env);
    expect(await encryptToken(encryptedV2, env)).toBe(encryptedV2);

    const encryptedV1 = await encryptLegacyV1(plaintext, env.BETTER_AUTH_SECRET);
    expect(isEncryptedToken(encryptedV1)).toBe(true);
    expect(await encryptToken(encryptedV1, env)).toBe(encryptedV1);
  });

  it("maintains backward-compatible decryption for enc:v1: tokens and legacy plaintext", async () => {
    const legacyV1 = await encryptLegacyV1(
      "gho_legacy_v1_token",
      env.BETTER_AUTH_SECRET
    );
    expect(await decryptToken(legacyV1, env)).toBe("gho_legacy_v1_token");

    expect(isEncryptedToken("gho_legacy_plaintext")).toBe(false);
    expect(await decryptToken("gho_legacy_plaintext", env)).toBe(
      "gho_legacy_plaintext"
    );
    expect(await decryptToken(null, env)).toBeNull();
    expect(await decryptToken(undefined, env)).toBeNull();
  });

  it("prefers TOKEN_ENCRYPTION_KEY over BETTER_AUTH_SECRET when configured", async () => {
    const customEnv = {
      ...env,
      TOKEN_ENCRYPTION_KEY: "dedicated-token-encryption-secret",
    };
    const encrypted = await encryptToken("gho_dedicated_key_token", customEnv);
    expect(encrypted.startsWith("enc:v2:")).toBe(true);
    expect(await decryptToken(encrypted, customEnv)).toBe(
      "gho_dedicated_key_token"
    );
    await expect(decryptToken(encrypted, env)).rejects.toThrow();
  });
});
