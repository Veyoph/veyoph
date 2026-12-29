import { ed25519 } from "@noble/curves/ed25519";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  decodeBase58,
  encodeBase58,
  SOLANA_DEFAULT_RPC_URL,
} from "@/lib/solana";

export const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";
export const SPL_TOKEN_PROGRAM_ID =
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const ASSOCIATED_TOKEN_PROGRAM_ID =
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

const PDA_MARKER = new TextEncoder().encode("ProgramDerivedAddress");

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i]!.toString(16).padStart(2, "0");
  }
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function encodeCompactU16(value: number): Uint8Array {
  const bytes: number[] = [];
  let rem = value & 0xffff;
  for (;;) {
    let elem = rem & 0x7f;
    rem >>= 7;
    if (rem === 0) {
      bytes.push(elem);
      break;
    }
    elem |= 0x80;
    bytes.push(elem);
  }
  return new Uint8Array(bytes);
}

function encodeU64LE(value: bigint): Uint8Array {
  const buf = new Uint8Array(8);
  let v = value;
  for (let i = 0; i < 8; i++) {
    buf[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return buf;
}

function isOnEd25519Curve(pubkey32: Uint8Array): boolean {
  if (pubkey32.length !== 32) return false;
  try {
    ed25519.ExtendedPoint.fromHex(bytesToHex(pubkey32));
    return true;
  } catch {
    return false;
  }
}

/**
 * Deterministically derives a Solana Program Derived Address (PDA).
 */
export function findSolanaProgramAddress(
  seeds: Uint8Array[],
  programIdBase58: string
): { address: string; bump: number } {
  const programBytes = decodeBase58(programIdBase58);
  if (!programBytes || programBytes.length !== 32) {
    throw new Error(`Invalid Solana program ID: ${programIdBase58}`);
  }

  for (let bump = 255; bump >= 0; bump -= 1) {
    const candidate = sha256(
      concatBytes([
        ...seeds,
        new Uint8Array([bump]),
        programBytes,
        PDA_MARKER,
      ])
    );
    if (!isOnEd25519Curve(candidate)) {
      return {
        address: encodeBase58(candidate),
        bump,
      };
    }
  }
  throw new Error("Unable to derive off-curve Solana Program Derived Address.");
}

/**
 * Derives the canonical Associated Token Account (ATA) for (owner, mint).
 */
export function deriveAssociatedTokenAddress(
  ownerBase58: string,
  mintBase58: string,
  tokenProgramId: string = SPL_TOKEN_PROGRAM_ID
): string {
  const ownerBytes = decodeBase58(ownerBase58);
  const mintBytes = decodeBase58(mintBase58);
  const tokenProgBytes = decodeBase58(tokenProgramId);
  if (
    !ownerBytes ||
    ownerBytes.length !== 32 ||
    !mintBytes ||
    mintBytes.length !== 32 ||
    !tokenProgBytes ||
    tokenProgBytes.length !== 32
  ) {
    throw new Error("Invalid Solana owner or mint public key.");
  }

  return findSolanaProgramAddress(
    [ownerBytes, tokenProgBytes, mintBytes],
    ASSOCIATED_TOKEN_PROGRAM_ID
  ).address;
}

export interface SolanaAccountMeta {
  pubkey: string;
  isSigner: boolean;
  isWritable: boolean;
}

export interface SolanaInstructionSpec {
  programId: string;
  keys: SolanaAccountMeta[];
  data: Uint8Array;
}

export interface WireVersionedTransaction {
  readonly version: 0;
  serialize(): Uint8Array;
}

/**
 * Compiles instructions into a Solana v0 VersionedTransaction wire payload.
 * Injected wallets (Phantom, Solflare, Backpack) inspect `version === 0` and
 * invoke `serialize()` directly to sign and broadcast the transaction.
 */
export function compileV0Transaction(params: {
  payer: string;
  recentBlockhash: string;
  instructions: SolanaInstructionSpec[];
}): WireVersionedTransaction {
  const accountMap = new Map<
    string,
    { pubkey: string; isSigner: boolean; isWritable: boolean }
  >();

  const upsert = (pubkey: string, isSigner: boolean, isWritable: boolean) => {
    const existing = accountMap.get(pubkey);
    if (existing) {
      existing.isSigner = existing.isSigner || isSigner;
      existing.isWritable = existing.isWritable || isWritable;
    } else {
      accountMap.set(pubkey, { pubkey, isSigner, isWritable });
    }
  };

  upsert(params.payer, true, true);
  for (const ix of params.instructions) {
    for (const k of ix.keys) {
      upsert(k.pubkey, k.isSigner, k.isWritable);
    }
    upsert(ix.programId, false, false);
  }

  const allAccounts = Array.from(accountMap.values());
  allAccounts.sort((a, b) => {
    if (a.pubkey === params.payer) return -1;
    if (b.pubkey === params.payer) return 1;
    if (a.isSigner !== b.isSigner) return a.isSigner ? -1 : 1;
    if (a.isWritable !== b.isWritable) return a.isWritable ? -1 : 1;
    return a.pubkey.localeCompare(b.pubkey);
  });

  const numRequiredSignatures = allAccounts.filter((a) => a.isSigner).length;
  const numReadonlySigned = allAccounts.filter(
    (a) => a.isSigner && !a.isWritable
  ).length;
  const numReadonlyUnsigned = allAccounts.filter(
    (a) => !a.isSigner && !a.isWritable
  ).length;

  const indexByPubkey = new Map<string, number>();
  allAccounts.forEach((a, idx) => indexByPubkey.set(a.pubkey, idx));

  const blockhashBytes = decodeBase58(params.recentBlockhash);
  if (!blockhashBytes || blockhashBytes.length !== 32) {
    throw new Error("Invalid Solana recentBlockhash.");
  }

  const staticKeyBytes = allAccounts.map((a) => {
    const raw = decodeBase58(a.pubkey);
    if (!raw || raw.length !== 32) {
      throw new Error(`Invalid account key in transaction: ${a.pubkey}`);
    }
    return raw;
  });

  const compiledIxs = params.instructions.map((ix) => {
    const progIdx = indexByPubkey.get(ix.programId);
    if (progIdx === undefined) {
      throw new Error(`Missing program index for ${ix.programId}`);
    }
    const keyIndices = new Uint8Array(
      ix.keys.map((k) => {
        const idx = indexByPubkey.get(k.pubkey);
        if (idx === undefined) {
          throw new Error(`Missing key index for ${k.pubkey}`);
        }
        return idx;
      })
    );
    return concatBytes([
      new Uint8Array([progIdx]),
      encodeCompactU16(keyIndices.length),
      keyIndices,
      encodeCompactU16(ix.data.length),
      ix.data,
    ]);
  });

  const messageV0 = concatBytes([
    new Uint8Array([
      0x80, // v0 message prefix
      numRequiredSignatures,
      numReadonlySigned,
      numReadonlyUnsigned,
    ]),
    encodeCompactU16(staticKeyBytes.length),
    ...staticKeyBytes,
    blockhashBytes,
    encodeCompactU16(compiledIxs.length),
    ...compiledIxs,
    new Uint8Array([0]), // 0 address table lookups
  ]);

  const emptySignatures = concatBytes([
    encodeCompactU16(numRequiredSignatures),
    new Uint8Array(64 * numRequiredSignatures),
  ]);

  const wireBytes = concatBytes([emptySignatures, messageV0]);

  return {
    version: 0,
    serialize: () => wireBytes.slice(),
  };
}

export async function fetchSolanaLatestBlockhash(
  rpcUrl: string = process.env.NEXT_PUBLIC_SOLANA_MAINNET_RPC_URL ||
    SOLANA_DEFAULT_RPC_URL
): Promise<string> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getLatestBlockhash",
      params: [{ commitment: "confirmed" }],
    }),
  });
  const json = (await res.json()) as {
    result?: { value?: { blockhash?: string } };
    error?: { message?: string };
  };
  const blockhash = json.result?.value?.blockhash;
  if (!blockhash) {
    throw new Error(
      json.error?.message || "Failed to fetch latest Solana blockhash."
    );
  }
  return blockhash;
}

export async function buildNativeSolTransferTx(params: {
  payer: string;
  recipient: string;
  lamports: bigint;
  rpcUrl?: string;
}): Promise<WireVersionedTransaction> {
  const recentBlockhash = await fetchSolanaLatestBlockhash(params.rpcUrl);
  // SystemInstruction::Transfer = u32 LE (2) + u64 LE (lamports)
  const data = concatBytes([
    new Uint8Array([2, 0, 0, 0]),
    encodeU64LE(params.lamports),
  ]);

  return compileV0Transaction({
    payer: params.payer,
    recentBlockhash,
    instructions: [
      {
        programId: SYSTEM_PROGRAM_ID,
        keys: [
          { pubkey: params.payer, isSigner: true, isWritable: true },
          { pubkey: params.recipient, isSigner: false, isWritable: true },
        ],
        data,
      },
    ],
  });
}

export async function buildSplTokenTransferTx(params: {
  payer: string;
  recipientOwner: string;
  mint: string;
  amountAtomic: bigint;
  decimals: number;
  rpcUrl?: string;
}): Promise<WireVersionedTransaction> {
  const recentBlockhash = await fetchSolanaLatestBlockhash(params.rpcUrl);
  const sourceAta = deriveAssociatedTokenAddress(params.payer, params.mint);
  const destinationAta = deriveAssociatedTokenAddress(
    params.recipientOwner,
    params.mint
  );

  // 1. AssociatedTokenAccountInstruction::CreateIdempotent = [1]
  const createAtaIx: SolanaInstructionSpec = {
    programId: ASSOCIATED_TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: params.payer, isSigner: true, isWritable: true },
      { pubkey: destinationAta, isSigner: false, isWritable: true },
      { pubkey: params.recipientOwner, isSigner: false, isWritable: false },
      { pubkey: params.mint, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SPL_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: new Uint8Array([1]),
  };

  // 2. TokenInstruction::TransferChecked = [12, ...u64LE(amount), u8(decimals)]
  const transferCheckedData = concatBytes([
    new Uint8Array([12]),
    encodeU64LE(params.amountAtomic),
    new Uint8Array([params.decimals & 0xff]),
  ]);

  const transferCheckedIx: SolanaInstructionSpec = {
    programId: SPL_TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: sourceAta, isSigner: false, isWritable: true },
      { pubkey: params.mint, isSigner: false, isWritable: false },
      { pubkey: destinationAta, isSigner: false, isWritable: true },
      { pubkey: params.payer, isSigner: true, isWritable: false },
    ],
    data: transferCheckedData,
  };

  return compileV0Transaction({
    payer: params.payer,
    recentBlockhash,
    instructions: [createAtaIx, transferCheckedIx],
  });
}
