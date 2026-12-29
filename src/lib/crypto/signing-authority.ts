import { ed25519 } from "@noble/curves/ed25519";
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils";
import { getServerConfig } from "@/lib/env";

export interface AuthorityKeyDescriptor {
  algorithm: "Ed25519";
  keyId: string;
  publicKeyHex: string;
  mode: "production_derived" | "ephemeral_dev";
}

interface DerivedKeypair extends AuthorityKeyDescriptor {
  privateSeed: Uint8Array;
}

let customSeedForTesting: string | null = null;

export function setSigningAuthoritySeedForTesting(seed: string | null): void {
  customSeedForTesting = seed;
}

function resolveAuthorityKeypair(domainPurpose: string): DerivedKeypair {
  const cfg = getServerConfig();
  const rawMaterial =
    customSeedForTesting ||
    cfg.fieldEncryptionKey ||
    cfg.sessionSigningSecret ||
    cfg.dbGatewaySecret ||
    "";

  const mode: DerivedKeypair["mode"] = rawMaterial
    ? "production_derived"
    : "ephemeral_dev";
  const effectiveMaterial =
    rawMaterial || "veyoph-dev-fallback-authority-seed-do-not-use-in-prod";

  const privateSeed = sha256(
    utf8ToBytes(`veyoph:ed25519-authority:v1|${domainPurpose}|${effectiveMaterial}`)
  );
  const publicKeyBytes = ed25519.getPublicKey(privateSeed);
  const publicKeyHex = `0x${bytesToHex(publicKeyBytes)}`;
  const keyFingerprint = bytesToHex(sha256(publicKeyBytes)).slice(0, 16);

  return {
    algorithm: "Ed25519",
    keyId: `veyoph-${domainPurpose}-${keyFingerprint}`,
    publicKeyHex,
    mode,
    privateSeed,
  };
}

export function getAuthorityPublicKey(
  domainPurpose: "compute-receipt" | "liquidity-attestation"
): AuthorityKeyDescriptor {
  const kp = resolveAuthorityKeypair(domainPurpose);
  return {
    algorithm: kp.algorithm,
    keyId: kp.keyId,
    publicKeyHex: kp.publicKeyHex,
    mode: kp.mode,
  };
}

export function signWithAuthority(
  domainPurpose: "compute-receipt" | "liquidity-attestation",
  canonicalMessage: string
): {
  keyId: string;
  publicKeyHex: string;
  signatureHex: string;
  mode: AuthorityKeyDescriptor["mode"];
} {
  const kp = resolveAuthorityKeypair(domainPurpose);
  const msgBytes = utf8ToBytes(canonicalMessage);
  const sigBytes = ed25519.sign(msgBytes, kp.privateSeed);
  return {
    keyId: kp.keyId,
    publicKeyHex: kp.publicKeyHex,
    signatureHex: `0x${bytesToHex(sigBytes)}`,
    mode: kp.mode,
  };
}

export function verifyEd25519HexSignature(params: {
  canonicalMessage: string;
  signatureHex: string;
  publicKeyHex: string;
}): boolean {
  try {
    const cleanSig = params.signatureHex.trim().replace(/^0x/i, "");
    const cleanPub = params.publicKeyHex.trim().replace(/^0x/i, "");
    if (cleanSig.length !== 128 || cleanPub.length !== 64) {
      return false;
    }
    const sigBytes = hexToBytes(cleanSig);
    const pubBytes = hexToBytes(cleanPub);
    const msgBytes = utf8ToBytes(params.canonicalMessage);
    return ed25519.verify(sigBytes, msgBytes, pubBytes);
  } catch {
    return false;
  }
}
