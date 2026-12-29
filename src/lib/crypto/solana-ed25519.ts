import { createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import { decodeBase58, encodeBase58 } from "@/lib/solana";

/**
 * ASN.1 DER SubjectPublicKeyInfo prefix for a raw 32-byte Ed25519 public key (RFC 8410).
 */
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

/**
 * Decodes a 64-byte Ed25519 signature encoded as Base58, Base64, or 0x-prefixed hex.
 */
export function decodeEd25519SignatureBytes(rawSignature: string): Buffer | null {
  const trimmed = rawSignature.trim();
  if (!trimmed) return null;

  if (/^0x[0-9a-fA-F]{128}$/.test(trimmed)) {
    return Buffer.from(trimmed.slice(2), "hex");
  }
  if (/^[0-9a-fA-F]{128}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }

  const b58 = decodeBase58(trimmed);
  if (b58 && b58.length === 64) {
    return Buffer.from(b58);
  }

  try {
    const b64 = Buffer.from(trimmed, "base64");
    if (b64.length === 64) {
      return b64;
    }
  } catch {
    /* ignore */
  }

  return null;
}

/**
 * Verifies a UTF-8 message signature produced by a Solana Ed25519 wallet
 * (Phantom, Solflare, Backpack, or autonomous Ed25519 keypair).
 */
export function verifySolanaMessageSignature(params: {
  address: string;
  message: string;
  signature: string;
}): boolean {
  const pubKeyRaw = decodeBase58(params.address);
  if (!pubKeyRaw || pubKeyRaw.length !== 32) {
    return false;
  }

  const sigBytes = decodeEd25519SignatureBytes(params.signature);
  if (!sigBytes || sigBytes.length !== 64) {
    return false;
  }

  try {
    const spkiDer = Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(pubKeyRaw)]);
    const publicKey = createPublicKey({
      key: spkiDer,
      format: "der",
      type: "spki",
    });
    return verify(null, Buffer.from(params.message, "utf8"), publicKey, sigBytes);
  } catch {
    return false;
  }
}

/**
 * Generates an ephemeral Ed25519 Solana wallet keypair + signer for deterministic unit tests.
 */
export function createSolanaKeypairForTesting(): {
  address: string;
  publicKeyBytes: Uint8Array;
  signMessageBase58: (message: string) => string;
  signMessageHex: (message: string) => `0x${string}`;
} {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spkiDer = publicKey.export({ format: "der", type: "spki" }) as Buffer;
  const rawPub = new Uint8Array(spkiDer.subarray(spkiDer.length - 32));
  const address = encodeBase58(rawPub);

  return {
    address,
    publicKeyBytes: rawPub,
    signMessageBase58(message: string): string {
      const sig = sign(null, Buffer.from(message, "utf8"), privateKey);
      return encodeBase58(new Uint8Array(sig));
    },
    signMessageHex(message: string): `0x${string}` {
      const sig = sign(null, Buffer.from(message, "utf8"), privateKey);
      return `0x${sig.toString("hex")}`;
    },
  };
}
