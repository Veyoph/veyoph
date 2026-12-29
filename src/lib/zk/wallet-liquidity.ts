import {
  getAuthorityPublicKey,
  signWithAuthority,
  verifyEd25519HexSignature,
} from "@/lib/crypto/signing-authority";
import { readSolanaWalletFunding } from "@/lib/rentals/free-trial-sybil";
import {
  fetchSolanaPaymentSpotPrices,
  SOLANA_CHAIN_ID,
} from "@/lib/rentals/spot-oracle";
import { getWalletTokenStanding } from "@/lib/token-utility";
import {
  buildCanonicalLiquidityAttestationMessage,
  type BlindedLiquidityAttestation,
} from "@/lib/zk/solvability";

const ATTESTATION_TTL_MS = 24 * 60 * 60 * 1000;

export interface WalletLiquiditySnapshot {
  walletAddress: string;
  chainId: number;
  usdcBalance: number;
  solBalance: number;
  solUsdValue: number;
  splCombinedTokens: number;
  splUsdValue: number;
  totalLiquidUsd: number;
  checkedAt: string;
  source: "onchain_rpc" | "test_override" | "fallback";
}

type WalletLiquidityReaderOverride = (walletAddress: string) => Promise<{
  usdcBalance: number;
  solBalance: number;
  splCombinedTokens: number;
  solSpotUsd: number;
  splSpotUsd: number;
}>;

let customLiquidityReader: WalletLiquidityReaderOverride | null = null;

export function setWalletLiquidityReaderForTesting(
  fn: WalletLiquidityReaderOverride | null
): void {
  customLiquidityReader = fn;
}

export async function inspectWalletSolanaLiquidity(
  walletAddress: string
): Promise<WalletLiquiditySnapshot> {
  const normalized = walletAddress.trim();
  const checkedAt = new Date().toISOString();

  if (customLiquidityReader) {
    const custom = await customLiquidityReader(normalized);
    const solUsdValue = Math.round(custom.solBalance * custom.solSpotUsd * 100) / 100;
    const splUsdValue =
      Math.round(custom.splCombinedTokens * custom.splSpotUsd * 100) / 100;
    const totalLiquidUsd =
      Math.round((custom.usdcBalance + solUsdValue + splUsdValue) * 100) / 100;

    return {
      walletAddress: normalized,
      chainId: SOLANA_CHAIN_ID,
      usdcBalance: Math.round(custom.usdcBalance * 100) / 100,
      solBalance: Number(custom.solBalance.toFixed(6)),
      solUsdValue,
      splCombinedTokens: Math.round(custom.splCombinedTokens * 100) / 100,
      splUsdValue,
      totalLiquidUsd,
      checkedAt,
      source: "test_override",
    };
  }

  if (process.env.NODE_ENV === "test") {
    return {
      walletAddress: normalized,
      chainId: SOLANA_CHAIN_ID,
      usdcBalance: 0,
      solBalance: 0,
      solUsdValue: 0,
      splCombinedTokens: 0,
      splUsdValue: 0,
      totalLiquidUsd: 0,
      checkedAt,
      source: "fallback",
    };
  }

  try {
    const [funding, standing, spots] = await Promise.all([
      readSolanaWalletFunding(normalized),
      getWalletTokenStanding(normalized),
      fetchSolanaPaymentSpotPrices(),
    ]);

    const usdcBalance = Number(funding.usdcBalanceRaw) / 1e6;
    const solBalance = Number(funding.solLamports) / 1e9;
    const solSpot = spots.SOL && spots.SOL > 0 ? spots.SOL : 165;
    const splSpot = spots.SPL && spots.SPL > 0 ? spots.SPL : 0;

    const solUsdValue = Math.round(solBalance * solSpot * 100) / 100;
    const splUsdValue = Math.round(standing.balanceTokens * splSpot * 100) / 100;
    const totalLiquidUsd =
      Math.round((usdcBalance + solUsdValue + splUsdValue) * 100) / 100;

    return {
      walletAddress: normalized,
      chainId: SOLANA_CHAIN_ID,
      usdcBalance: Math.round(usdcBalance * 100) / 100,
      solBalance: Number(solBalance.toFixed(6)),
      solUsdValue,
      splCombinedTokens: standing.balanceTokens,
      splUsdValue,
      totalLiquidUsd,
      checkedAt,
      source: "onchain_rpc",
    };
  } catch {
    return {
      walletAddress: normalized,
      chainId: SOLANA_CHAIN_ID,
      usdcBalance: 0,
      solBalance: 0,
      solUsdValue: 0,
      splCombinedTokens: 0,
      splUsdValue: 0,
      totalLiquidUsd: 0,
      checkedAt,
      source: "fallback",
    };
  }
}

/**
 * Issues a blinded Ed25519 Liquidity Attestation bound to a Pedersen commitment
 * if and only if the authenticated wallet holds >= floorUsd across USDC, SOL,
 * and ecosystem SPL holdings on Solana Mainnet.
 * Zero bytes of walletAddress or actual wallet net worth appear in the attestation.
 */
export async function issueBlindedLiquidityAttestationIfSolvent(params: {
  walletAddress: string;
  pedersenCommitmentHex: string;
  floorUsd: number;
}): Promise<{
  eligible: boolean;
  snapshot: WalletLiquiditySnapshot;
  attestation: BlindedLiquidityAttestation | null;
}> {
  const canonicalFloorUsd = Math.round(params.floorUsd * 100) / 100;
  const floorCents = Math.round(canonicalFloorUsd * 100);
  const snapshot = await inspectWalletSolanaLiquidity(params.walletAddress);
  const snapshotCents = Math.round(snapshot.totalLiquidUsd * 100);

  if (snapshotCents < floorCents || floorCents <= 0) {
    return {
      eligible: false,
      snapshot,
      attestation: null,
    };
  }

  const attestedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + ATTESTATION_TTL_MS).toISOString();
  const authority = getAuthorityPublicKey("liquidity-attestation");
  const assetsEvaluated: BlindedLiquidityAttestation["assetsEvaluated"] = [
    "USDC",
    "SOL",
    "SPL",
    "STAKED_SPL",
  ];

  const canonical = buildCanonicalLiquidityAttestationMessage({
    chainId: SOLANA_CHAIN_ID,
    floorCents,
    pedersenCommitmentHex: params.pedersenCommitmentHex,
    assetsEvaluated,
    attestedAt,
    expiresAt,
    issuerKeyId: authority.keyId,
  });

  const signed = signWithAuthority("liquidity-attestation", canonical);

  return {
    eligible: true,
    snapshot,
    attestation: {
      scheme: "veyoph-liquidity-attestation-ed25519-v1",
      chainId: SOLANA_CHAIN_ID,
      floorUsd: canonicalFloorUsd,
      floorCents,
      pedersenCommitmentHex: params.pedersenCommitmentHex.toLowerCase(),
      assetsEvaluated,
      attestedAt,
      expiresAt,
      issuerKeyId: signed.keyId,
      issuerPublicKeyHex: signed.publicKeyHex,
      signatureHex: signed.signatureHex,
    },
  };
}

export function verifyServerLiquidityAttestation(att: BlindedLiquidityAttestation): {
  valid: boolean;
  expired: boolean;
  keyMatchesServer: boolean;
} {
  const authority = getAuthorityPublicKey("liquidity-attestation");
  const canonical = buildCanonicalLiquidityAttestationMessage(att);
  const sigValid = verifyEd25519HexSignature({
    canonicalMessage: canonical,
    signatureHex: att.signatureHex,
    publicKeyHex: att.issuerPublicKeyHex,
  });
  const keyMatchesServer =
    att.issuerPublicKeyHex.toLowerCase() === authority.publicKeyHex.toLowerCase();
  const expired =
    Number.isFinite(Date.parse(att.expiresAt)) && Date.now() > Date.parse(att.expiresAt);

  return {
    valid: sigValid && keyMatchesServer,
    expired,
    keyMatchesServer,
  };
}
