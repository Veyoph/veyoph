/**
 * Isomorphic Solana Mainnet primitives for Veyoph (browser + Cloudflare Worker safe).
 * Zero Node-only imports so client components can import freely.
 */

export const BASE58_ALPHABET =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

const BASE58_MAP = new Int16Array(128).fill(-1);
for (let i = 0; i < BASE58_ALPHABET.length; i += 1) {
  BASE58_MAP[BASE58_ALPHABET.charCodeAt(i)] = i;
}

export const SOLANA_MAINNET_CHAIN_ID = 101 as const;
export const SOLANA_CAIP2 = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp" as const;
export const SOLANA_GENESIS_HASH = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp" as const;
export const SOLANA_NETWORK_NAME = "Solana Mainnet" as const;
export const SOLANA_EXPLORER_BASE = "https://solscan.io" as const;
export const SOLANA_DEFAULT_RPC_URL = "https://solana-rpc.publicnode.com" as const;

export const SOLANA_SYSTEM_PROGRAM_ID = "11111111111111111111111111111111" as const;
export const SOLANA_SPL_TOKEN_PROGRAM_ID =
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as const;
export const SOLANA_ASSOCIATED_TOKEN_PROGRAM_ID =
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL" as const;
export const SOLANA_MEMO_PROGRAM_ID =
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr" as const;

/** Canonical Wrapped SOL / Native SOL sentinel on Solana Mainnet (9 decimals) */
export const SOLANA_WSOL_MINT =
  "So11111111111111111111111111111111111111112" as const;

/** Circle USD Coin (USDC) SPL Mint on Solana Mainnet (6 decimals) */
export const SOLANA_USDC_MINT =
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" as const;

/** Backed Finance Nvidia xStock (NVDAx) SPL Mint on Solana Mainnet (8 decimals) */
export const SOLANA_NVDAX_MINT =
  "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh" as const;

/** Veyoph Solana Mainnet program & vault addresses (deterministic 32-byte Base58 pubkeys) */
export const DEFAULT_VEYOPH_TREASURY_WALLET =
  "AAnTzTi166jwGtMUKQVxcYLbWmPEkTu9uzMfbhVncPbs" as const;
export const VEYOPH_COMPUTE_ESCROW_PROGRAM_ID =
  "DQvAhqSVGn2EESR4kKo3EedvQtFUeAGNwxDRVf5t2993" as const;
export const VEYOPH_COMPUTE_ESCROW_OPERATOR =
  "3SvZX1GTgTWhdPxJXweh7G98YwigK7tPiPNN4oDdnn3P" as const;
export const VEYOPH_STAKING_PROGRAM_ID =
  "F216CEWVQ3oaDavXyYavGBcG6WPo4WAZTbBBMPNz8Pue" as const;
export const VEYOPH_STAKING_VAULT_PDA =
  "3jFFmP5P4UfwTJrWkoSFW6cpzYjzDXQkzqGkBjheRg7Z" as const;

export function encodeBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";
  const digits = [0];
  for (let i = 0; i < bytes.length; i += 1) {
    let carry = bytes[i]!;
    for (let j = 0; j < digits.length; j += 1) {
      carry += digits[j]! << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let out = "";
  for (let k = 0; k < bytes.length && bytes[k] === 0; k += 1) {
    out += "1";
  }
  for (let q = digits.length - 1; q >= 0; q -= 1) {
    out += BASE58_ALPHABET[digits[q]!];
  }
  return out;
}

export function decodeBase58(input: string): Uint8Array | null {
  const clean = input.trim();
  if (!clean) return null;
  let leadingOnes = 0;
  while (leadingOnes < clean.length && clean[leadingOnes] === "1") {
    leadingOnes += 1;
  }
  if (leadingOnes === clean.length) {
    return new Uint8Array(leadingOnes);
  }
  const bytes = [0];
  for (let i = leadingOnes; i < clean.length; i += 1) {
    const code = clean.charCodeAt(i);
    if (code >= 128) return null;
    const val = BASE58_MAP[code]!;
    if (val < 0) return null;
    let carry = val;
    for (let j = 0; j < bytes.length; j += 1) {
      carry += bytes[j]! * 58;
      bytes[j] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (let k = 0; k < leadingOnes; k += 1) {
    bytes.push(0);
  }
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) {
    out[i] = bytes[bytes.length - 1 - i]!;
  }
  return out;
}

export function isValidSolanaAddress(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.length < 32 || trimmed.length > 44) return false;
  const decoded = decodeBase58(trimmed);
  return decoded !== null && decoded.length === 32;
}

export function isValidSolanaTxSignature(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.length < 64 || trimmed.length > 96) return false;
  const decoded = decodeBase58(trimmed);
  return decoded !== null && decoded.length === 64;
}

export function normalizeSolanaAddress(value: string): string {
  return value.trim();
}

export function shortenSolanaAddress(address: string, chars = 4): string {
  const clean = address.trim();
  if (clean.length <= chars * 2 + 3) return clean;
  return `${clean.slice(0, chars)}...${clean.slice(-chars)}`;
}

export function solscanTxUrl(signature: string): string {
  return `${SOLANA_EXPLORER_BASE}/tx/${encodeURIComponent(signature.trim())}`;
}

export function solscanTokenUrl(mint: string): string {
  return `${SOLANA_EXPLORER_BASE}/token/${encodeURIComponent(mint.trim())}`;
}

export function solscanAccountUrl(address: string): string {
  return `${SOLANA_EXPLORER_BASE}/account/${encodeURIComponent(address.trim())}`;
}

export interface SiwsMessageFields {
  domain: string;
  address: string;
  statement?: string;
  uri: string;
  version: string;
  chainId: number;
  nonce: string;
  issuedAt: string;
  expirationTime?: string;
}

/**
 * Builds canonical Sign-In With Solana (SIWS) UTF-8 message for Ed25519 wallet signing.
 */
export function buildSiwsMessage(fields: SiwsMessageFields): string {
  const lines: string[] = [
    `${fields.domain} wants you to sign in with your Solana account:`,
    fields.address.trim(),
    "",
  ];
  if (fields.statement) {
    lines.push(fields.statement.trim(), "");
  }
  lines.push(
    `URI: ${fields.uri}`,
    `Version: ${fields.version || "1"}`,
    `Chain ID: ${fields.chainId}`,
    `Nonce: ${fields.nonce}`,
    `Issued At: ${fields.issuedAt}`
  );
  if (fields.expirationTime) {
    lines.push(`Expiration Time: ${fields.expirationTime}`);
  }
  return lines.join("\n");
}

/**
 * Parses a canonical Sign-In With Solana (SIWS) message.
 */
export function parseSiwsMessage(rawMessage: string): Partial<SiwsMessageFields> {
  const lines = rawMessage.replace(/\r\n/g, "\n").split("\n");
  const headerMatch = lines[0]?.match(
    /^([^\s]+)\s+wants you to sign in with your Solana account:$/
  );
  if (!headerMatch) {
    throw new Error("Invalid SIWS header line.");
  }

  const domain = headerMatch[1]!.trim();
  const address = (lines[1] || "").trim();
  const result: Partial<SiwsMessageFields> = {
    domain,
    address,
  };

  let idx = 2;
  while (idx < lines.length && lines[idx] === "") idx += 1;

  const statementLines: string[] = [];
  while (
    idx < lines.length &&
    !/^(URI|Version|Chain ID|Nonce|Issued At|Expiration Time):/.test(lines[idx]!)
  ) {
    if (lines[idx] !== "") {
      statementLines.push(lines[idx]!);
    }
    idx += 1;
  }
  if (statementLines.length > 0) {
    result.statement = statementLines.join(" ");
  }

  for (; idx < lines.length; idx += 1) {
    const line = lines[idx]!;
    if (line.startsWith("URI: ")) {
      result.uri = line.slice(5).trim();
    } else if (line.startsWith("Version: ")) {
      result.version = line.slice(9).trim();
    } else if (line.startsWith("Chain ID: ")) {
      const rawChain = line.slice(10).trim();
      result.chainId = rawChain === "mainnet" || rawChain === "solana:mainnet"
        ? SOLANA_MAINNET_CHAIN_ID
        : Number(rawChain);
    } else if (line.startsWith("Nonce: ")) {
      result.nonce = line.slice(7).trim();
    } else if (line.startsWith("Issued At: ")) {
      result.issuedAt = line.slice(11).trim();
    } else if (line.startsWith("Expiration Time: ")) {
      result.expirationTime = line.slice(17).trim();
    }
  }

  return result;
}

export function generateSolanaNonce(length = 17): string {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += BASE58_ALPHABET[bytes[i]! % BASE58_ALPHABET.length];
  }
  return out;
}
