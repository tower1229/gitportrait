import { describe, expect, it } from "vitest";
import { encryptToken, decryptToken } from "@/services/github/token-encryption";

const env = {
  BETTER_AUTH_SECRET: "test-secret-key-for-token-encryption",
};

describe("token encryption", () => {
  it("round-trips plaintext tokens", async () => {
    const plaintext = "gho_test_access_token_value";
    const encrypted = await encryptToken(plaintext, env);
    expect(encrypted).not.toBe(plaintext);
    expect(encrypted.startsWith("enc:v1:")).toBe(true);

    const decrypted = await decryptToken(encrypted, env);
    expect(decrypted).toBe(plaintext);
  });

  it("returns encrypted value unchanged when already encrypted", async () => {
    const plaintext = "gho_refresh_token_value";
    const encrypted = await encryptToken(plaintext, env);
    const encryptedAgain = await encryptToken(encrypted, env);
    expect(encryptedAgain).toBe(encrypted);
  });
});
