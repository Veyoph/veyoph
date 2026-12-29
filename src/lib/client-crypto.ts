/**
 * Browser-side Zero-Knowledge Budget Sealing & Salted SHA-256 Commitment
 * Uses standard WebCrypto API (crypto.subtle AES-256-GCM + SHA-256) so maximum
 * budget ceilings and confidential technical notes are encrypted in the user's
 * browser before leaving the client. The symmetric key remains exclusively in
 * client storage (and optional user recovery key) and is never sent to Veyoph.
 */

import { isValidSolanaAddress } from "@/lib/solana";

const CSEAL_PREFIX = "cseal:v1:";
const STORAGE_NAMESPACE = "veyoph:cseal:v1:";

export interface ClientBudgetSealResult {
  budgetCommitment: string;
  clientSealedBudget: string;
  clientSealedTechNotes: string | null;
  recoveryKeyB64: string;
}

export interface ClientBudgetUnsealResult {
  unsealed: boolean;
  maxBudgetUsd: number | null;
  technicalRequirements: string | null;
  commitmentVerified: boolean;
  recoveryKeyB64: string | null;
}

function getWebCrypto(): Crypto {
  if (typeof globalThis !== "undefined" && globalThis.crypto?.subtle) {
    return globalThis.crypto;
  }
  throw new Error("WebCrypto API (crypto.subtle) is unavailable in this environment.");
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += (bytes[i] ?? 0).toString(16).padStart(2, "0");
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function computeBudgetCommitmentHex(params: {
  walletClean: string;
  budgetCents: number;
  saltHex: string;
}): Promise<string> {
  const webCrypto = getWebCrypto();
  const preimage = `veyoph:budget-commit:v1|${params.walletClean}|${params.budgetCents}|${params.saltHex}`;
  const encoded = new TextEncoder().encode(preimage);
  const digest = await webCrypto.subtle.digest("SHA-256", toArrayBuffer(encoded));
  return `0x${bytesToHex(new Uint8Array(digest))}`;
}

async function aesGcmEncryptString(params: {
  plaintext: string;
  key: CryptoKey;
  aad: string;
}): Promise<string> {
  const webCrypto = getWebCrypto();
  const iv = new Uint8Array(12);
  webCrypto.getRandomValues(iv);
  const aadBytes = new TextEncoder().encode(params.aad);
  const ptBytes = new TextEncoder().encode(params.plaintext);

  const cipherBuf = await webCrypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aadBytes),
      tagLength: 128,
    },
    params.key,
    toArrayBuffer(ptBytes)
  );

  return `${CSEAL_PREFIX}${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuf))}`;
}

async function aesGcmDecryptString(params: {
  sealed: string;
  key: CryptoKey;
  aad: string;
}): Promise<string> {
  if (!params.sealed.startsWith(CSEAL_PREFIX)) {
    throw new Error("Unsupported client-sealed payload prefix.");
  }
  const rest = params.sealed.slice(CSEAL_PREFIX.length);
  const sep = rest.indexOf(":");
  if (sep <= 0) {
    throw new Error("Malformed client-sealed payload.");
  }

  const iv = base64ToBytes(rest.slice(0, sep));
  const cipherBytes = base64ToBytes(rest.slice(sep + 1));
  if (iv.byteLength !== 12 || cipherBytes.byteLength < 17) {
    throw new Error("Invalid client-sealed IV or authentication tag length.");
  }

  const webCrypto = getWebCrypto();
  const aadBytes = new TextEncoder().encode(params.aad);
  const plainBuf = await webCrypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aadBytes),
      tagLength: 128,
    },
    params.key,
    toArrayBuffer(cipherBytes)
  );

  return new TextDecoder().decode(plainBuf);
}

export function saveClientSealKeyLocally(
  walletAddress: string,
  budgetCommitment: string,
  recoveryKeyB64: string
): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const storageKey = `${STORAGE_NAMESPACE}${walletAddress.trim()}`;
    const existingRaw = window.localStorage.getItem(storageKey);
    const map: Record<string, string> = existingRaw ? JSON.parse(existingRaw) : {};
    map[budgetCommitment.toLowerCase()] = recoveryKeyB64;
    window.localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private-mode restrictions; caller also receives recoveryKeyB64
  }
}

export function readClientSealKeyLocally(
  walletAddress: string,
  budgetCommitment: string
): string | null {
  if (typeof window === "undefined" || !window.localStorage) return null;
  try {
    const storageKey = `${STORAGE_NAMESPACE}${walletAddress.trim()}`;
    const existingRaw = window.localStorage.getItem(storageKey);
    if (!existingRaw) return null;
    const map = JSON.parse(existingRaw) as Record<string, string>;
    return map[budgetCommitment.toLowerCase()] ?? null;
  } catch {
    return null;
  }
}

export async function sealDeskBudgetClientSide(params: {
  walletAddress: string;
  maxBudgetUsd: number;
  technicalRequirements?: string;
  sealTechnicalNotes?: boolean;
}): Promise<ClientBudgetSealResult> {
  const walletClean = params.walletAddress.trim();
  if (!isValidSolanaAddress(walletClean)) {
    throw new Error("Valid Solana wallet address required for client-side budget sealing.");
  }
  if (!Number.isFinite(params.maxBudgetUsd) || params.maxBudgetUsd <= 0) {
    throw new Error("Positive maximum budget in USD required.");
  }

  const webCrypto = getWebCrypto();
  const rawKey = new Uint8Array(32);
  const saltBytes = new Uint8Array(16);
  webCrypto.getRandomValues(rawKey);
  webCrypto.getRandomValues(saltBytes);

  const recoveryKeyB64 = bytesToBase64(rawKey);
  const saltHex = bytesToHex(saltBytes);
  const canonicalUsd = Math.round(params.maxBudgetUsd * 100) / 100;
  const budgetCents = Math.round(canonicalUsd * 100);

  const budgetCommitment = await computeBudgetCommitmentHex({
    walletClean,
    budgetCents,
    saltHex,
  });

  const cryptoKey = await webCrypto.subtle.importKey(
    "raw",
    toArrayBuffer(rawKey),
    { name: "AES-GCM" },
    false,
    ["encrypt"]
  );

  const clientSealedBudget = await aesGcmEncryptString({
    plaintext: JSON.stringify({
      v: 1,
      maxBudgetUsd: canonicalUsd,
      budgetCents,
      saltHex,
    }),
    key: cryptoKey,
    aad: `veyoph:cseal:budget:${walletClean}`,
  });

  const trimmedNotes = (params.technicalRequirements ?? "").trim();
  const clientSealedTechNotes =
    params.sealTechnicalNotes && trimmedNotes.length > 0
      ? await aesGcmEncryptString({
          plaintext: trimmedNotes,
          key: cryptoKey,
          aad: `veyoph:cseal:tech:${walletClean}`,
        })
      : null;

  saveClientSealKeyLocally(walletClean, budgetCommitment, recoveryKeyB64);

  return {
    budgetCommitment,
    clientSealedBudget,
    clientSealedTechNotes,
    recoveryKeyB64,
  };
}

export async function unsealDeskBudgetClientSide(params: {
  walletAddress: string;
  budgetCommitment: string;
  clientSealedBudget: string;
  clientSealedTechNotes?: string | null;
  overrideKeyB64?: string | null;
}): Promise<ClientBudgetUnsealResult> {
  const walletClean = params.walletAddress.trim();
  const keyB64 =
    params.overrideKeyB64?.trim() ||
    readClientSealKeyLocally(walletClean, params.budgetCommitment);

  if (!keyB64) {
    return {
      unsealed: false,
      maxBudgetUsd: null,
      technicalRequirements: null,
      commitmentVerified: false,
      recoveryKeyB64: null,
    };
  }

  try {
    const rawKey = base64ToBytes(keyB64);
    if (rawKey.byteLength !== 32) {
      throw new Error("Recovery key must decode to 32 bytes.");
    }

    const webCrypto = getWebCrypto();
    const cryptoKey = await webCrypto.subtle.importKey(
      "raw",
      toArrayBuffer(rawKey),
      { name: "AES-GCM" },
      false,
      ["decrypt"]
    );

    const budgetJsonRaw = await aesGcmDecryptString({
      sealed: params.clientSealedBudget,
      key: cryptoKey,
      aad: `veyoph:cseal:budget:${walletClean}`,
    });

    const parsed = JSON.parse(budgetJsonRaw) as {
      v?: number;
      maxBudgetUsd?: number;
      budgetCents?: number;
      saltHex?: string;
    };

    if (
      typeof parsed.maxBudgetUsd !== "number" ||
      typeof parsed.budgetCents !== "number" ||
      typeof parsed.saltHex !== "string"
    ) {
      throw new Error("Invalid unsealed budget payload.");
    }

    const expectedCommitment = await computeBudgetCommitmentHex({
      walletClean,
      budgetCents: parsed.budgetCents,
      saltHex: parsed.saltHex,
    });

    const commitmentVerified =
      expectedCommitment.toLowerCase() === params.budgetCommitment.toLowerCase();

    let technicalRequirements: string | null = null;
    if (params.clientSealedTechNotes) {
      technicalRequirements = await aesGcmDecryptString({
        sealed: params.clientSealedTechNotes,
        key: cryptoKey,
        aad: `veyoph:cseal:tech:${walletClean}`,
      });
    }

    if (params.overrideKeyB64) {
      saveClientSealKeyLocally(walletClean, params.budgetCommitment, keyB64);
    }

    return {
      unsealed: true,
      maxBudgetUsd: parsed.maxBudgetUsd,
      technicalRequirements,
      commitmentVerified,
      recoveryKeyB64: keyB64,
    };
  } catch {
    return {
      unsealed: false,
      maxBudgetUsd: null,
      technicalRequirements: null,
      commitmentVerified: false,
      recoveryKeyB64: null,
    };
  }
}
