/**
 * AES-GCM encryption for OAuth tokens at rest (Cloudflare Workers Web Crypto).
 */

const ENC_PREFIX = "enc:v1:";

function getEncryptionKeyMaterial(env: { TOKEN_ENCRYPTION_KEY?: string; BETTER_AUTH_SECRET: string }): string {
  return env.TOKEN_ENCRYPTION_KEY?.trim() || env.BETTER_AUTH_SECRET;
}

async function importAesKey(keyMaterial: string): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(keyMaterial));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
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
  return typeof value === "string" && value.startsWith(ENC_PREFIX);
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

  const key = await importAesKey(getEncryptionKeyMaterial(env));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
  const payload = new Uint8Array(iv.length + ciphertext.byteLength);
  payload.set(iv, 0);
  payload.set(new Uint8Array(ciphertext), iv.length);
  return `${ENC_PREFIX}${bytesToBase64(payload)}`;
}

export async function decryptToken(
  stored: string | null | undefined,
  env: { TOKEN_ENCRYPTION_KEY?: string; BETTER_AUTH_SECRET: string }
): Promise<string | null> {
  if (!stored) {
    return null;
  }
  if (!isEncryptedToken(stored)) {
    return stored;
  }

  const payload = base64ToBytes(stored.slice(ENC_PREFIX.length));
  const iv = payload.slice(0, 12);
  const ciphertext = payload.slice(12);
  const key = await importAesKey(getEncryptionKeyMaterial(env));
  const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return new TextDecoder().decode(decrypted);
}
