import { beforeEach, describe, expect, it } from "vitest";
import {
  AuthError,
  issueServerNonce,
  resolveSessionFromCookieValue,
  verifySiweAndEstablishSession,
} from "@/lib/auth/siwe";
import { decryptSensitiveField, encryptSensitiveField } from "@/lib/crypto";
import { createSolanaKeypairForTesting } from "@/lib/crypto/solana-ed25519";
import { setRepositoryForTesting } from "@/lib/db/repository";
import {
  buildSiwsMessage,
  SOLANA_MAINNET_CHAIN_ID,
} from "@/lib/solana";
import { InMemoryTestRepository } from "./helpers/memory-repository";

const TEST_ENCRYPTION_KEY_B64 = Buffer.alloc(32, 9).toString("base64");

describe("Solana Ed25519 SIWS Authentication, Nonce Replay Defense & AES-256-GCM Encryption", () => {
  let repo: InMemoryTestRepository;
  const domain = "veyoph.fun";
  const origin = "https://veyoph.fun";

  beforeEach(() => {
    process.env.NEXT_PUBLIC_APP_URL = origin;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY =
      "sb_publishable_unit_test_key";
    process.env.VEYOPH_DB_GATEWAY_SECRET =
      "test_gateway_secret_with_at_least_32_characters_ok";
    process.env.SESSION_SIGNING_SECRET =
      "test_session_secret_with_at_least_32_characters_ok";
    process.env.FIELD_ENCRYPTION_KEY = TEST_ENCRYPTION_KEY_B64;
    process.env.ADMIN_WALLET_ALLOWLIST = "";

    repo = new InMemoryTestRepository();
    setRepositoryForTesting(repo);
  });

  it("verifies a Base58 Ed25519 Solana sign-in signature and preserves Base58 wallet casing", async () => {
    const wallet = createSolanaKeypairForTesting();
    const noncePayload = await issueServerNonce({
      domain,
      origin,
      walletAddress: wallet.address,
    });

    const message = buildSiwsMessage({
      domain,
      address: wallet.address,
      statement: "Sign in to Veyoph Private Compute Infrastructure on Solana.",
      uri: origin,
      version: "1",
      chainId: SOLANA_MAINNET_CHAIN_ID,
      nonce: noncePayload.nonce,
      issuedAt: noncePayload.issuedAt,
      expirationTime: noncePayload.expiresAt,
    });

    const signature = wallet.signMessageBase58(message);
    const established = await verifySiweAndEstablishSession({
      message,
      signature,
      expectedDomain: domain,
      expectedOrigin: origin,
    });

    expect(established.user.walletAddress).toBe(wallet.address);
    expect(established.user.chainId).toBe(SOLANA_MAINNET_CHAIN_ID);
    expect(established.user.isAdmin).toBe(false);

    const hydrated = await resolveSessionFromCookieValue(
      established.sessionCookieValue
    );
    expect(hydrated).not.toBeNull();
    expect(hydrated?.walletAddress).toBe(wallet.address);
  });

  it("rejects replayed nonces and forged signatures from another Solana keypair", async () => {
    const wallet = createSolanaKeypairForTesting();
    const attacker = createSolanaKeypairForTesting();

    const noncePayload = await issueServerNonce({
      domain,
      origin,
      walletAddress: wallet.address,
    });

    const message = buildSiwsMessage({
      domain,
      address: wallet.address,
      statement: "Sign in to Veyoph.",
      uri: origin,
      version: "1",
      chainId: SOLANA_MAINNET_CHAIN_ID,
      nonce: noncePayload.nonce,
      issuedAt: noncePayload.issuedAt,
      expirationTime: noncePayload.expiresAt,
    });

    await expect(
      verifySiweAndEstablishSession({
        message,
        signature: attacker.signMessageBase58(message),
        expectedDomain: domain,
        expectedOrigin: origin,
      })
    ).rejects.toBeInstanceOf(AuthError);

    const validSig = wallet.signMessageBase58(message);
    await verifySiweAndEstablishSession({
      message,
      signature: validSig,
      expectedDomain: domain,
      expectedOrigin: origin,
    });

    await expect(
      verifySiweAndEstablishSession({
        message,
        signature: validSig,
        expectedDomain: domain,
        expectedOrigin: origin,
      })
    ).rejects.toThrow(/already used/i);
  });

  it("encrypts and decrypts private RFQ fields with authenticated AES-256-GCM", () => {
    const secret = "8x Nvidia H200 SXM · max $14,500 · InfiniBand NDR";
    const cipher = encryptSensitiveField(secret, TEST_ENCRYPTION_KEY_B64);
    expect(cipher).not.toContain("14,500");
    expect(decryptSensitiveField(cipher, TEST_ENCRYPTION_KEY_B64)).toBe(secret);
  });
});
