import { describe, expect, it } from "vitest";
import {
  createSolanaKeypairForTesting,
  verifySolanaMessageSignature,
} from "@/lib/crypto/solana-ed25519";
import {
  buildSiwsMessage,
  decodeBase58,
  DEFAULT_VEYOPH_TREASURY_WALLET,
  encodeBase58,
  isValidSolanaAddress,
  isValidSolanaTxSignature,
  parseSiwsMessage,
  SOLANA_MAINNET_CHAIN_ID,
  SOLANA_NVDAX_MINT,
  SOLANA_USDC_MINT,
  SOLANA_WSOL_MINT,
  VEYOPH_COMPUTE_ESCROW_PROGRAM_ID,
  VEYOPH_STAKING_PROGRAM_ID,
} from "@/lib/solana";
import {
  compileV0Transaction,
  deriveAssociatedTokenAddress,
  findSolanaProgramAddress,
  SYSTEM_PROGRAM_ID,
} from "@/lib/solana-tx-builder";

describe("Solana Mainnet Primitives, PDA/ATA Derivation & v0 Wire Transactions", () => {
  it("validates canonical 32-byte Base58 Solana mints and Veyoph program IDs", () => {
    expect(isValidSolanaAddress(SOLANA_WSOL_MINT)).toBe(true);
    expect(isValidSolanaAddress(SOLANA_USDC_MINT)).toBe(true);
    expect(isValidSolanaAddress(SOLANA_NVDAX_MINT)).toBe(true);
    expect(isValidSolanaAddress(DEFAULT_VEYOPH_TREASURY_WALLET)).toBe(true);
    expect(isValidSolanaAddress(VEYOPH_COMPUTE_ESCROW_PROGRAM_ID)).toBe(true);
    expect(isValidSolanaAddress(VEYOPH_STAKING_PROGRAM_ID)).toBe(true);
    expect(isValidSolanaAddress("0x1111111111111111111111111111111111111111")).toBe(
      false
    );
  });

  it("round-trips Base58 payloads and validates 64-byte Ed25519 signatures", () => {
    const wallet = createSolanaKeypairForTesting();
    expect(isValidSolanaAddress(wallet.address)).toBe(true);

    const decoded = decodeBase58(wallet.address);
    expect(decoded).not.toBeNull();
    expect(decoded?.length).toBe(32);
    expect(encodeBase58(decoded!)).toBe(wallet.address);

    const sig = wallet.signMessageBase58("Veyoph Solana verification");
    expect(isValidSolanaTxSignature(sig)).toBe(true);
    expect(
      verifySolanaMessageSignature({
        address: wallet.address,
        message: "Veyoph Solana verification",
        signature: sig,
      })
    ).toBe(true);
  });

  it("deterministically derives off-curve PDAs and Associated Token Accounts", () => {
    const owner = createSolanaKeypairForTesting();
    const leaseSeed = new TextEncoder().encode("lease:test-001");
    const pda1 = findSolanaProgramAddress(
      [leaseSeed],
      VEYOPH_COMPUTE_ESCROW_PROGRAM_ID
    );
    const pda2 = findSolanaProgramAddress(
      [leaseSeed],
      VEYOPH_COMPUTE_ESCROW_PROGRAM_ID
    );

    expect(pda1.address).toBe(pda2.address);
    expect(pda1.bump).toBeGreaterThanOrEqual(0);
    expect(pda1.bump).toBeLessThanOrEqual(255);
    expect(isValidSolanaAddress(pda1.address)).toBe(true);

    const usdcAta = deriveAssociatedTokenAddress(owner.address, SOLANA_USDC_MINT);
    expect(isValidSolanaAddress(usdcAta)).toBe(true);
    expect(usdcAta).not.toBe(owner.address);
  });

  it("compiles a Solana v0 VersionedTransaction wire buffer and parses SIWS messages", () => {
    const payer = createSolanaKeypairForTesting();
    const blockhash = encodeBase58(new Uint8Array(32).fill(7));

    const v0 = compileV0Transaction({
      payer: payer.address,
      recentBlockhash: blockhash,
      instructions: [
        {
          programId: SYSTEM_PROGRAM_ID,
          keys: [
            { pubkey: payer.address, isSigner: true, isWritable: true },
            {
              pubkey: DEFAULT_VEYOPH_TREASURY_WALLET,
              isSigner: false,
              isWritable: true,
            },
          ],
          data: new Uint8Array([2, 0, 0, 0, 100, 0, 0, 0, 0, 0, 0, 0]),
        },
      ],
    });

    expect(v0.version).toBe(0);
    const bytes = v0.serialize();
    expect(bytes.byteLength).toBeGreaterThan(100);

    const issuedAt = new Date().toISOString();
    const siws = buildSiwsMessage({
      domain: "veyoph.fun",
      address: payer.address,
      statement: "Sign in to Veyoph Private Compute Infrastructure on Solana.",
      uri: "https://veyoph.fun",
      version: "1",
      chainId: SOLANA_MAINNET_CHAIN_ID,
      nonce: "nonce1234567890abcdef",
      issuedAt,
    });

    const parsed = parseSiwsMessage(siws);
    expect(parsed).not.toBeNull();
    expect(parsed?.domain).toBe("veyoph.fun");
    expect(parsed?.address).toBe(payer.address);
    expect(parsed?.chainId).toBe(SOLANA_MAINNET_CHAIN_ID);
    expect(parsed?.nonce).toBe("nonce1234567890abcdef");
  });
});
