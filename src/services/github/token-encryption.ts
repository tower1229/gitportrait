/**
 * AES-256-GCM encryption for OAuth tokens at rest (Cloudflare Workers Web Crypto).
 *
 * Formats:
 * - enc:v2:<base64(iv || ciphertext)>  -> HKDF-SHA-256 derived AES-256-GCM key with domain separation
 * - enc:v1:<base64(iv || ciphertext)>  -> Legacy SHA-256 derived AES-256-GCM key (decrypt-compatible)
 * - plaintext                           -> Legacy unencrypted value (decrypt-compatible)
 */

const ENC_V1_PREFIX = "enc:v1:";
const ENC_V2_PREFIX = "enc:v2:";

const HKDF_SALT = new TextEncoder().encode(
  "gitportrait:oauth-token-encryption:v2:salt"
);
const HKDF_INFO = new TextEncoder().encode(
  "gitportrait:oauth-token-encryption:v2:aes-256-gcm"
);

function getEncryptionKeyMaterial(env: {
  TOKEN_ENCRYPTION_KEY?: string;
  BETTER_AUTH_SECRET: string;
}): string {
  return env.TOKEN_ENCRYPTION_KEY?.trim() || env.BETTER_AUTH_SECRET;
}

async function importAesKeyV1(keyMaterial: string): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const digest = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(keyMaterial)
  );
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function importAesKeyV2(keyMaterial: string): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(keyMaterial),
    { name: "HKDF" },
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: HKDF_SALT,
      info: HKDF_INFO,
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isEncryptedToken(value: string | null | undefined): boolean {
  return (
    typeof value === "string" &&
    (value.startsWith(ENC_V2_PREFIX) || value.startsWith(ENC_V1_PREFIX))
  );
}

export async function encryptToken(
  plaintext: string,
  env: { TOKEN_ENCRYPTION_KEY?: string; BETTER_AUTH_SECRET: string }
): Promise<string> {
  if (!plaintext) {
    return plaintext;
  }
  if (isEncryptedToken(plaintext)) {
    return plaintext;
  }

  const key = await importAesKeyV2(getEncryptionKeyMaterial(env));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded
  );
  const payload = new Uint8Array(iv.length + ciphertext.byteLength);
  payload.set(iv, 0);
  payload.set(new Uint8Array(ciphertext), iv.length);
  return `${ENC_V2_PREFIX}${bytesToBase64(payload)}`;
}

export async function decryptToken(
  stored: string | null | undefined,
  env: { TOKEN_ENCRYPTION_KEY?: string; BETTER_AUTH_SECRET: string }
): Promise<string | null> {
  if (!stored) {
    return null;
  }

  let prefix: string;
  let key: CryptoKey;

  if (stored.startsWith(ENC_V2_PREFIX)) {
    prefix = ENC_V2_PREFIX;
    key = await importAesKeyV2(getEncryptionKeyMaterial(env));
  } else if (stored.startsWith(ENC_V1_PREFIX)) {
    prefix = ENC_V1_PREFIX;
    key = await importAesKeyV1(getEncryptionKeyMaterial(env));
  } else {
    return stored;
  }

  const payload = base64ToBytes(stored.slice(prefix.length));
  const iv = payload.slice(0, 12);
  const ciphertext = payload.slice(12);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    ciphertext
  );
  return new TextDecoder().decode(decrypted);
}
