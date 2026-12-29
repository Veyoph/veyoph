import { secp256k1 } from "@noble/curves/secp256k1";
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils";

/**
 * Veyoph Phase 04: Zero-Knowledge Budget Solvability Proofs (v1)
 *
 * Proves in zero knowledge that a buyer's sealed ceiling budget B (in USD cents)
 * satisfies B >= T (a public minimum solvability floor in USD cents) and
 * B - T < 2^32 cents ($42,949,672.96) without revealing B or B - T.
 *
 * Construction:
 *   1. Curve: secp256k1 (prime order N) with standard base generator G and
 *      nothing-up-my-sleeve generator H derived deterministically via SHA-256
 *      try-and-increment point lifting so log_G(H) is unknown.
 *   2. Pedersen commitment to secret ceiling budget: C_B = B*G + r_B*H.
 *   3. Excess commitment computed homomorphically by any verifier:
 *      C_d = C_B - T*G = (B - T)*G + r_B*H.
 *   4. Bit decomposition of d = B - T into 32 Pedersen bit commitments
 *      C_i = b_i*G + r_i*H with sum(2^i * r_i) = r_B (mod N), paired with
 *      compact Borromean 2-ring Schnorr OR-proofs (e0, s0, s1) proving b_i in {0, 1}.
 */

export const ZK_SOLVABILITY_SCHEME = "veyoph-zk-pedersen-borromean-secp256k1-v1" as const;
export const ZK_RANGE_BITS = 32 as const;
export const MAX_RANGE_EXCESS_CENTS = 2 ** ZK_RANGE_BITS - 1;

const Point = secp256k1.ProjectivePoint;
type CurvePoint = ReturnType<typeof Point.fromHex>;
const CURVE_N = secp256k1.CURVE.n;
const GEN_G = Point.BASE;

function modN(value: bigint): bigint {
  const r = value % CURVE_N;
  return r >= 0n ? r : r + CURVE_N;
}

function bytesToBigIntBE(bytes: Uint8Array): bigint {
  let acc = 0n;
  for (let i = 0; i < bytes.length; i++) {
    acc = (acc << 8n) | BigInt(bytes[i] ?? 0);
  }
  return acc;
}

function scalarToHex(s: bigint): string {
  return modN(s).toString(16).padStart(64, "0");
}

function hexToScalar(hex: string): bigint {
  const clean = hex.trim().replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{64}$/.test(clean)) {
    throw new Error("Invalid 32-byte scalar hex.");
  }
  const val = BigInt(`0x${clean}`);
  if (val >= CURVE_N) {
    throw new Error("Scalar exceeds secp256k1 group order.");
  }
  return val;
}

function safeScalarMul(P: CurvePoint, scalar: bigint): CurvePoint {
  const k = modN(scalar);
  if (k === 0n) {
    return Point.ZERO;
  }
  return P.multiply(k);
}

function randomNonZeroScalar(): bigint {
  const raw = new Uint8Array(32);
  if (typeof globalThis !== "undefined" && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(raw);
  } else {
    throw new Error("Secure CSPRNG (crypto.getRandomValues) is unavailable.");
  }
  const candidate = modN(bytesToBigIntBE(raw));
  return candidate === 0n ? 1n : candidate;
}

let cachedGenH: { point: CurvePoint; hex: string; counter: number } | null = null;

/**
 * Deterministically derives the nothing-up-my-sleeve second Pedersen generator H
 * on secp256k1 via SHA-256("Veyoph:PedersenGeneratorH:secp256k1:v1|" + counter).
 */
export function getPedersenGeneratorH(): {
  point: CurvePoint;
  hex: string;
  counter: number;
} {
  if (cachedGenH) return cachedGenH;

  for (let counter = 0; counter < 256; counter++) {
    const seed = utf8ToBytes(
      `Veyoph:PedersenGeneratorH:secp256k1:v1|${counter}`
    );
    const xHex = bytesToHex(sha256(seed));
    const compressedHex = `02${xHex}`;
    try {
      const pt = Point.fromHex(compressedHex);
      pt.assertValidity();
      if (!pt.equals(Point.ZERO) && !pt.equals(GEN_G)) {
        cachedGenH = {
          point: pt,
          hex: `0x${compressedHex}`,
          counter,
        };
        return cachedGenH;
      }
    } catch {
      /* X coordinate is not a quadratic residue on secp256k1; increment counter */
    }
  }
  throw new Error("Failed to derive Pedersen generator H on secp256k1.");
}

export interface BlindedLiquidityAttestation {
  scheme: "veyoph-liquidity-attestation-ed25519-v1";
  chainId: number;
  floorUsd: number;
  floorCents: number;
  pedersenCommitmentHex: string;
  assetsEvaluated: Array<"USDC" | "SOL" | "SPL" | "STAKED_SPL">;
  attestedAt: string;
  expiresAt: string;
  issuerKeyId: string;
  issuerPublicKeyHex: string;
  signatureHex: string;
}

export interface ZkSolvabilityProofV1 {
  scheme: typeof ZK_SOLVABILITY_SCHEME;
  version: 1;
  chainId: number;
  floorUsd: number;
  floorCents: number;
  rangeBits: typeof ZK_RANGE_BITS;
  scopeContext: string;
  generatorHHex: string;
  pedersenCommitmentHex: string;
  excessCommitmentHex: string;
  bitCommitmentsHex: string[];
  borromeanRings: Array<{
    e0: string;
    s0: string;
    s1: string;
  }>;
  proofDigestHex: string;
  createdAt: string;
  liquidityAttestation: BlindedLiquidityAttestation | null;
}

export interface ZkSolvabilityProofBundle {
  proof: ZkSolvabilityProofV1;
  /** Secret opening kept strictly in the buyer's browser / recovery envelope */
  secretOpening: {
    maxBudgetUsd: number;
    budgetCents: number;
    blindingScalarHex: string;
  };
}

export interface ZkSolvabilityVerificationResult {
  valid: boolean;
  rangeProofValid: boolean;
  homomorphicSumValid: boolean;
  generatorHValid: boolean;
  bitRingsVerified: number;
  floorUsd: number;
  floorCents: number;
  maxProvableUsd: number;
  pedersenCommitmentHex: string;
  proofDigestHex: string;
  onChainLiquidityAttested: boolean;
  liquidityAttestationValid: boolean | null;
  liquidityAttestationExpired: boolean;
  issuerKeyMatchesServer?: boolean;
  errorCode?: string;
  errorMessage?: string;
}

function buildFiatShamirContextHash(params: {
  chainId: number;
  floorCents: number;
  scopeContext: string;
  pedersenCommitmentHex: string;
  bitCommitmentsHex: string[];
}): Uint8Array {
  const canonical = [
    ZK_SOLVABILITY_SCHEME,
    String(params.chainId),
    String(params.floorCents),
    params.scopeContext.trim(),
    params.pedersenCommitmentHex.toLowerCase(),
    ...params.bitCommitmentsHex.map((c) => c.toLowerCase()),
  ].join("|");
  return sha256(utf8ToBytes(canonical));
}

function ringChallengeScalar(
  ctxHash: Uint8Array,
  bitIndex: number,
  branch: 0 | 1,
  noncePoint: CurvePoint
): bigint {
  const pointHex = noncePoint.equals(Point.ZERO)
    ? "00"
    : noncePoint.toHex(true);
  const payload = utf8ToBytes(
    `veyoph:borromean:v1|${bytesToHex(ctxHash)}|${bitIndex}|${branch}|${pointHex}`
  );
  const digest = sha256(payload);
  const scalar = modN(bytesToBigIntBE(digest));
  return scalar === 0n ? 1n : scalar;
}

export function computeZkProofDigest(proof: Omit<ZkSolvabilityProofV1, "proofDigestHex" | "liquidityAttestation">): string {
  const canonical = JSON.stringify({
    scheme: proof.scheme,
    version: proof.version,
    chainId: proof.chainId,
    floorCents: proof.floorCents,
    rangeBits: proof.rangeBits,
    scopeContext: proof.scopeContext,
    pedersenCommitmentHex: proof.pedersenCommitmentHex.toLowerCase(),
    bitCommitmentsHex: proof.bitCommitmentsHex.map((h) => h.toLowerCase()),
    borromeanRings: proof.borromeanRings,
  });
  return `0x${bytesToHex(sha256(utf8ToBytes(canonical)))}`;
}

export function buildCanonicalLiquidityAttestationMessage(att: {
  chainId: number;
  floorCents: number;
  pedersenCommitmentHex: string;
  assetsEvaluated: string[];
  attestedAt: string;
  expiresAt: string;
  issuerKeyId: string;
}): string {
  return [
    "veyoph:liquidity-attestation:v1",
    `chain:${att.chainId}`,
    `floor_cents:${att.floorCents}`,
    `commitment:${att.pedersenCommitmentHex.toLowerCase()}`,
    `assets:${att.assetsEvaluated.join(",")}`,
    `attested_at:${att.attestedAt}`,
    `expires_at:${att.expiresAt}`,
    `key_id:${att.issuerKeyId}`,
  ].join("|");
}

/**
 * Generates a complete non-interactive Zero-Knowledge Budget Solvability Proof
 * in the browser or Node/Worker runtime. Plaintext maxBudgetUsd never leaves the caller.
 */
export function generateZkBudgetSolvabilityProof(params: {
  maxBudgetUsd: number;
  floorUsd: number;
  scopeContext?: string;
  chainId?: number;
  blindingScalarHex?: string;
}): ZkSolvabilityProofBundle {
  const chainId = params.chainId ?? 101;
  const scopeContext = (params.scopeContext ?? "veyoph-private-desk").trim() || "veyoph-private-desk";

  if (!Number.isFinite(params.maxBudgetUsd) || params.maxBudgetUsd <= 0) {
    throw new Error("Maximum ceiling budget must be a positive USD figure.");
  }
  if (!Number.isFinite(params.floorUsd) || params.floorUsd <= 0) {
    throw new Error("Solvability floor must be a positive USD figure.");
  }

  const canonicalBudgetUsd = Math.round(params.maxBudgetUsd * 100) / 100;
  const canonicalFloorUsd = Math.round(params.floorUsd * 100) / 100;
  const budgetCents = Math.round(canonicalBudgetUsd * 100);
  const floorCents = Math.round(canonicalFloorUsd * 100);

  if (budgetCents < floorCents) {
    throw new Error(
      `Cannot generate ZK solvability proof: ceiling budget ($${canonicalBudgetUsd.toFixed(2)}) is below the public solvability floor ($${canonicalFloorUsd.toFixed(2)}).`
    );
  }

  const diffCents = budgetCents - floorCents;
  if (diffCents > MAX_RANGE_EXCESS_CENTS) {
    throw new Error("Budget excess exceeds 32-bit cent range ($42.9M).");
  }

  const genH = getPedersenGeneratorH();
  const H = genH.point;

  const rBudget = params.blindingScalarHex
    ? hexToScalar(params.blindingScalarHex)
    : randomNonZeroScalar();
  if (rBudget === 0n) {
    throw new Error("Blinding scalar must be non-zero.");
  }

  const CB = safeScalarMul(GEN_G, BigInt(budgetCents)).add(
    safeScalarMul(H, rBudget)
  );
  const Cd = CB.subtract(safeScalarMul(GEN_G, BigInt(floorCents)));

  const bits: Array<0 | 1> = [];
  const bitBlindings: bigint[] = [];
  let weightedBlindingSum = 0n;

  for (let i = 0; i < ZK_RANGE_BITS; i++) {
    const bit = ((BigInt(diffCents) >> BigInt(i)) & 1n) === 1n ? 1 : 0;
    bits.push(bit);

    if (i < ZK_RANGE_BITS - 1) {
      const ri = randomNonZeroScalar();
      bitBlindings.push(ri);
      weightedBlindingSum = modN(weightedBlindingSum + modN(ri * (1n << BigInt(i))));
    } else {
      /* Solve r_{31} * 2^31 = rBudget - sum_{i=0}^{30} r_i * 2^i (mod N) */
      const remaining = modN(rBudget - weightedBlindingSum);
      const invPow = modPow(1n << BigInt(ZK_RANGE_BITS - 1), CURVE_N - 2n, CURVE_N);
      const rLast = modN(remaining * invPow);
      bitBlindings.push(rLast);
    }
  }

  const bitPoints: CurvePoint[] = [];
  const bitCommitmentsHex: string[] = [];

  for (let i = 0; i < ZK_RANGE_BITS; i++) {
    const b = bits[i]!;
    const ri = bitBlindings[i]!;
    const Ci = safeScalarMul(GEN_G, BigInt(b)).add(safeScalarMul(H, ri));
    bitPoints.push(Ci);
    bitCommitmentsHex.push(`0x${Ci.toHex(true)}`);
  }

  const pedersenCommitmentHex = `0x${CB.toHex(true)}`;
  const excessCommitmentHex = `0x${Cd.toHex(true)}`;

  const ctxHash = buildFiatShamirContextHash({
    chainId,
    floorCents,
    scopeContext,
    pedersenCommitmentHex,
    bitCommitmentsHex,
  });

  const borromeanRings: Array<{ e0: string; s0: string; s1: string }> = [];

  for (let i = 0; i < ZK_RANGE_BITS; i++) {
    const b = bits[i]!;
    const ri = bitBlindings[i]!;
    const Ci = bitPoints[i]!;
    const P0 = Ci;
    const P1 = Ci.subtract(GEN_G);
    const k = randomNonZeroScalar();

    if (b === 0) {
      const R0 = safeScalarMul(H, k);
      const e1 = ringChallengeScalar(ctxHash, i, 1, R0);
      const s1 = randomNonZeroScalar();
      const R1 = safeScalarMul(H, s1).add(safeScalarMul(P1, e1));
      const e0 = ringChallengeScalar(ctxHash, i, 0, R1);
      const s0 = modN(k - modN(e0 * ri));
      borromeanRings.push({
        e0: scalarToHex(e0),
        s0: scalarToHex(s0),
        s1: scalarToHex(s1),
      });
    } else {
      const R1 = safeScalarMul(H, k);
      const e0 = ringChallengeScalar(ctxHash, i, 0, R1);
      const s0 = randomNonZeroScalar();
      const R0 = safeScalarMul(H, s0).add(safeScalarMul(P0, e0));
      const e1 = ringChallengeScalar(ctxHash, i, 1, R0);
      const s1 = modN(k - modN(e1 * ri));
      borromeanRings.push({
        e0: scalarToHex(e0),
        s0: scalarToHex(s0),
        s1: scalarToHex(s1),
      });
    }
  }

  const createdAt = new Date().toISOString();
  const unsignedProof = {
    scheme: ZK_SOLVABILITY_SCHEME,
    version: 1 as const,
    chainId,
    floorUsd: canonicalFloorUsd,
    floorCents,
    rangeBits: ZK_RANGE_BITS,
    scopeContext,
    generatorHHex: genH.hex,
    pedersenCommitmentHex,
    excessCommitmentHex,
    bitCommitmentsHex,
    borromeanRings,
    createdAt,
  };

  const proofDigestHex = computeZkProofDigest(unsignedProof);

  return {
    proof: {
      ...unsignedProof,
      proofDigestHex,
      liquidityAttestation: null,
    },
    secretOpening: {
      maxBudgetUsd: canonicalBudgetUsd,
      budgetCents,
      blindingScalarHex: `0x${scalarToHex(rBudget)}`,
    },
  };
}

/**
 * Verifies a secret Pedersen commitment opening locally for the buyer in /dashboard.
 */
export function verifyPedersenBudgetOpening(params: {
  pedersenCommitmentHex: string;
  budgetCents: number;
  blindingScalarHex: string;
}): boolean {
  try {
    if (!Number.isInteger(params.budgetCents) || params.budgetCents <= 0) {
      return false;
    }
    const genH = getPedersenGeneratorH();
    const r = hexToScalar(params.blindingScalarHex);
    const expected = safeScalarMul(GEN_G, BigInt(params.budgetCents)).add(
      safeScalarMul(genH.point, r)
    );
    const cleanHex = params.pedersenCommitmentHex.trim().replace(/^0x/i, "");
    const actual = Point.fromHex(cleanHex);
    return expected.equals(actual);
  } catch {
    return false;
  }
}

const ZK_OPENING_STORAGE_NS = "veyoph:zk-opening:v1:";

export function saveZkOpeningLocally(
  walletAddress: string,
  pedersenCommitmentHex: string,
  opening: { maxBudgetUsd: number; budgetCents: number; blindingScalarHex: string }
): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const key = `${ZK_OPENING_STORAGE_NS}${walletAddress.trim()}`;
    const raw = window.localStorage.getItem(key);
    const map: Record<string, typeof opening> = raw ? JSON.parse(raw) : {};
    map[pedersenCommitmentHex.toLowerCase()] = opening;
    window.localStorage.setItem(key, JSON.stringify(map));
  } catch {
    /* Ignore private-mode storage restrictions */
  }
}

export function readZkOpeningLocally(
  walletAddress: string,
  pedersenCommitmentHex: string
): { maxBudgetUsd: number; budgetCents: number; blindingScalarHex: string } | null {
  if (typeof window === "undefined" || !window.localStorage) return null;
  try {
    const key = `${ZK_OPENING_STORAGE_NS}${walletAddress.trim()}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<
      string,
      { maxBudgetUsd: number; budgetCents: number; blindingScalarHex: string }
    >;
    return map[pedersenCommitmentHex.toLowerCase()] ?? null;
  } catch {
    return null;
  }
}

/**
 * Public Zero-Knowledge Solvability Verifier (runs identically in Browser, Node, and Workers).
 * Verifies:
 *   1. Generator H matches the canonical nothing-up-my-sleeve secp256k1 point.
 *   2. Every bit commitment C_i satisfies its 2-ring Borromean Schnorr OR-proof (b_i in {0,1}).
 *   3. Homomorphic sum(2^i * C_i) == C_B - floorCents * G (proving B >= floorCents).
 *   4. Optional Ed25519 Blinded Solana Mainnet Liquidity Attestation signature & binding.
 */
export function verifyZkBudgetSolvabilityProof(
  proof: ZkSolvabilityProofV1,
  options?: {
    expectedFloorCents?: number;
    expectedScopeContext?: string;
    verifyAttestationFn?: (att: BlindedLiquidityAttestation) => {
      valid: boolean;
      expired: boolean;
      keyMatchesServer?: boolean;
    };
  }
): ZkSolvabilityVerificationResult {
  const baseFail = (
    errorCode: string,
    errorMessage: string,
    partial?: Partial<ZkSolvabilityVerificationResult>
  ): ZkSolvabilityVerificationResult => ({
    valid: false,
    rangeProofValid: false,
    homomorphicSumValid: false,
    generatorHValid: false,
    bitRingsVerified: 0,
    floorUsd: Number(proof?.floorUsd ?? 0),
    floorCents: Number(proof?.floorCents ?? 0),
    maxProvableUsd: Number(((proof?.floorCents ?? 0) + MAX_RANGE_EXCESS_CENTS) / 100),
    pedersenCommitmentHex: String(proof?.pedersenCommitmentHex ?? ""),
    proofDigestHex: String(proof?.proofDigestHex ?? ""),
    onChainLiquidityAttested: false,
    liquidityAttestationValid: null,
    liquidityAttestationExpired: false,
    errorCode,
    errorMessage,
    ...partial,
  });

  try {
    if (!proof || proof.scheme !== ZK_SOLVABILITY_SCHEME || proof.version !== 1) {
      return baseFail("UNSUPPORTED_SCHEME", "Unsupported ZK solvability proof scheme.");
    }

    if (
      !Number.isInteger(proof.floorCents) ||
      proof.floorCents <= 0 ||
      proof.rangeBits !== ZK_RANGE_BITS
    ) {
      return baseFail("INVALID_PARAMETERS", "Invalid solvability floor or range bit width.");
    }

    if (
      options?.expectedFloorCents !== undefined &&
      proof.floorCents !== options.expectedFloorCents
    ) {
      return baseFail("FLOOR_MISMATCH", "Proof solvability floor does not match expected floor.");
    }

    if (
      options?.expectedScopeContext !== undefined &&
      proof.scopeContext !== options.expectedScopeContext
    ) {
      return baseFail("SCOPE_MISMATCH", "Proof scope context binding mismatch.");
    }

    const genH = getPedersenGeneratorH();
    if (proof.generatorHHex.toLowerCase() !== genH.hex.toLowerCase()) {
      return baseFail("INVALID_GENERATOR_H", "Generator H does not match canonical NUMS point.");
    }

    if (
      !Array.isArray(proof.bitCommitmentsHex) ||
      proof.bitCommitmentsHex.length !== ZK_RANGE_BITS ||
      !Array.isArray(proof.borromeanRings) ||
      proof.borromeanRings.length !== ZK_RANGE_BITS
    ) {
      return baseFail(
        "MALFORMED_BIT_VECTORS",
        `Expected ${ZK_RANGE_BITS} bit commitments and Borromean rings.`,
        { generatorHValid: true }
      );
    }

    const expectedDigest = computeZkProofDigest(proof);
    if (expectedDigest.toLowerCase() !== proof.proofDigestHex.toLowerCase()) {
      return baseFail("DIGEST_MISMATCH", "Proof integrity digest does not match canonical payload.", {
        generatorHValid: true,
      });
    }

    const CB = Point.fromHex(proof.pedersenCommitmentHex.replace(/^0x/i, ""));
    CB.assertValidity();

    const expectedCd = CB.subtract(safeScalarMul(GEN_G, BigInt(proof.floorCents)));
    const claimedCdHex = proof.excessCommitmentHex.replace(/^0x/i, "");
    const claimedCd = claimedCdHex === "00" ? Point.ZERO : Point.fromHex(claimedCdHex);
    if (!expectedCd.equals(claimedCd)) {
      return baseFail(
        "EXCESS_COMMITMENT_MISMATCH",
        "Excess commitment C_d does not equal C_B - floorCents * G.",
        { generatorHValid: true }
      );
    }

    const ctxHash = buildFiatShamirContextHash({
      chainId: proof.chainId,
      floorCents: proof.floorCents,
      scopeContext: proof.scopeContext,
      pedersenCommitmentHex: proof.pedersenCommitmentHex,
      bitCommitmentsHex: proof.bitCommitmentsHex,
    });

    const H = genH.point;
    let homomorphicAcc: CurvePoint = Point.ZERO;
    let bitRingsVerified = 0;

    for (let i = 0; i < ZK_RANGE_BITS; i++) {
      const ciHex = proof.bitCommitmentsHex[i]!.replace(/^0x/i, "");
      const Ci = Point.fromHex(ciHex);
      Ci.assertValidity();

      const ring = proof.borromeanRings[i]!;
      const e0 = hexToScalar(ring.e0);
      const s0 = hexToScalar(ring.s0);
      const s1 = hexToScalar(ring.s1);

      const P0 = Ci;
      const P1 = Ci.subtract(GEN_G);

      const R0Prime = safeScalarMul(H, s0).add(safeScalarMul(P0, e0));
      const e1Prime = ringChallengeScalar(ctxHash, i, 1, R0Prime);
      const R1Prime = safeScalarMul(H, s1).add(safeScalarMul(P1, e1Prime));
      const e0Check = ringChallengeScalar(ctxHash, i, 0, R1Prime);

      if (e0Check !== e0) {
        return baseFail(
          "BIT_RING_INVALID",
          `Borromean 2-ring OR-proof failed at bit index ${i}.`,
          { generatorHValid: true, bitRingsVerified }
        );
      }

      bitRingsVerified += 1;
      const weight = 1n << BigInt(i);
      homomorphicAcc = homomorphicAcc.add(safeScalarMul(Ci, weight));
    }

    const homomorphicSumValid = homomorphicAcc.equals(expectedCd);
    if (!homomorphicSumValid) {
      return baseFail(
        "HOMOMORPHIC_SUM_INVALID",
        "Weighted sum of bit commitments does not equal C_B - floorCents * G.",
        {
          generatorHValid: true,
          rangeProofValid: false,
          bitRingsVerified,
        }
      );
    }

    let liquidityAttestationValid: boolean | null = null;
    let liquidityAttestationExpired = false;
    let issuerKeyMatchesServer: boolean | undefined = undefined;
    let onChainLiquidityAttested = false;

    if (proof.liquidityAttestation) {
      const att = proof.liquidityAttestation;
      const bindingMatches =
        att.pedersenCommitmentHex.toLowerCase() ===
          proof.pedersenCommitmentHex.toLowerCase() &&
        att.floorCents >= proof.floorCents &&
        att.chainId === proof.chainId;

      if (!bindingMatches) {
        liquidityAttestationValid = false;
      } else if (options?.verifyAttestationFn) {
        const res = options.verifyAttestationFn(att);
        liquidityAttestationValid = res.valid;
        liquidityAttestationExpired = res.expired;
        issuerKeyMatchesServer = res.keyMatchesServer;
        onChainLiquidityAttested = res.valid;
      } else {
        liquidityAttestationValid = verifyStandaloneLiquidityAttestation(att);
        liquidityAttestationExpired =
          Number.isFinite(Date.parse(att.expiresAt)) &&
          Date.now() > Date.parse(att.expiresAt);
        onChainLiquidityAttested = liquidityAttestationValid;
      }
    }

    return {
      valid: true,
      rangeProofValid: true,
      homomorphicSumValid: true,
      generatorHValid: true,
      bitRingsVerified,
      floorUsd: proof.floorUsd,
      floorCents: proof.floorCents,
      maxProvableUsd: Number(((proof.floorCents + MAX_RANGE_EXCESS_CENTS) / 100).toFixed(2)),
      pedersenCommitmentHex: proof.pedersenCommitmentHex,
      proofDigestHex: expectedDigest,
      onChainLiquidityAttested,
      liquidityAttestationValid,
      liquidityAttestationExpired,
      issuerKeyMatchesServer,
    };
  } catch (err) {
    return baseFail(
      "VERIFICATION_EXCEPTION",
      err instanceof Error ? err.message : "Failed to parse cryptographic points or scalars."
    );
  }
}

function verifyStandaloneLiquidityAttestation(att: BlindedLiquidityAttestation): boolean {
  try {
    /* Inline Ed25519 verification via @noble/curves/ed25519 so browser bundles stay synchronous */
    const canonical = buildCanonicalLiquidityAttestationMessage(att);
    const cleanSig = att.signatureHex.trim().replace(/^0x/i, "");
    const cleanPub = att.issuerPublicKeyHex.trim().replace(/^0x/i, "");
    if (cleanSig.length !== 128 || cleanPub.length !== 64) return false;
    return ed25519VerifySync(canonical, cleanSig, cleanPub);
  } catch {
    return false;
  }
}

import { ed25519 } from "@noble/curves/ed25519";

function ed25519VerifySync(message: string, sigHex: string, pubHex: string): boolean {
  return ed25519.verify(hexToBytes(sigHex), utf8ToBytes(message), hexToBytes(pubHex));
}

function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n;
  let b = ((base % mod) + mod) % mod;
  let e = exp;
  while (e > 0n) {
    if ((e & 1n) === 1n) {
      result = (result * b) % mod;
    }
    e >>= 1n;
    b = (b * b) % mod;
  }
  return result;
}
