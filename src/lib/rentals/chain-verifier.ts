import type { VastPaymentAsset } from "@/lib/db/repository";
import { getPublicConfig } from "@/lib/env";
import { NATIVE_SOL_SENTINEL } from "@/lib/rentals/spot-oracle";
import {
  isValidSolanaAddress,
  isValidSolanaTxSignature,
  SOLANA_DEFAULT_RPC_URL,
} from "@/lib/solana";

export interface VerifyRentalPaymentParams {
  txHash: string;
  expectedPayerWallet: string;
  expectedTreasuryWallet: string;
  expectedEscrowContract?: string | null;
  expectedRentalCode?: string | null;
  paymentAsset: VastPaymentAsset;
  expectedTokenAddress: string;
  expectedAmountRaw: bigint;
}

export interface VerifyRentalPaymentResult {
  verified: boolean;
  code?: string;
  message?: string;
  blockNumber?: number;
  paidAmountRaw?: string;
  settlementMode?: "escrow" | "direct_treasury";
}

type PaymentVerifierFn = (
  params: VerifyRentalPaymentParams
) => Promise<VerifyRentalPaymentResult>;

let customVerifierForTesting: PaymentVerifierFn | null = null;

export function setPaymentVerifierForTesting(fn: PaymentVerifierFn | null): void {
  customVerifierForTesting = fn;
}

interface SolanaTokenBalanceEntry {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount?: {
    amount?: string;
  };
}

interface SolanaAccountKeyEntry {
  pubkey: string;
  signer?: boolean;
  writable?: boolean;
}

interface SolanaParsedTransaction {
  slot: number;
  meta: {
    err: unknown;
    preBalances?: number[];
    postBalances?: number[];
    preTokenBalances?: SolanaTokenBalanceEntry[];
    postTokenBalances?: SolanaTokenBalanceEntry[];
    logMessages?: string[];
  } | null;
  transaction: {
    message: {
      accountKeys: Array<string | SolanaAccountKeyEntry>;
      instructions?: Array<{
        programId?: string;
        parsed?: {
          type?: string;
          info?: Record<string, unknown>;
        };
      }>;
    };
  };
}

async function rpcCall<T>(rpcUrl: string, method: string, params: unknown[]): Promise<T | null> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params,
    }),
    signal: AbortSignal.timeout(5_000),
  });

  if (!res.ok) {
    throw new Error(`Solana RPC HTTP ${res.status}`);
  }

  const json = (await res.json()) as {
    result?: T | null;
    error?: { message?: string };
  };
  if (json.error) {
    throw new Error(json.error.message || "Solana RPC error");
  }
  return json.result ?? null;
}

function extractPubkey(entry: string | SolanaAccountKeyEntry): string {
  return typeof entry === "string" ? entry : entry.pubkey;
}

export async function verifySolanaRentalPayment(
  params: VerifyRentalPaymentParams
): Promise<VerifyRentalPaymentResult> {
  if (customVerifierForTesting) {
    return customVerifierForTesting(params);
  }

  const cleanSig = params.txHash.trim();
  if (!isValidSolanaTxSignature(cleanSig)) {
    return {
      verified: false,
      code: "INVALID_TX_SIGNATURE",
      message: "Transaction signature must be a valid 64-byte Base58 Solana signature.",
    };
  }

  const pubCfg = getPublicConfig();
  const rpcCandidates = Array.from(
    new Set([
      pubCfg.solanaMainnetRpcUrl || SOLANA_DEFAULT_RPC_URL,
      "https://api.mainnet-beta.solana.com",
      "https://solana.drpc.org",
    ])
  );

  let tx: SolanaParsedTransaction | null = null;
  let lastError = "Transaction signature not yet confirmed on Solana Mainnet.";

  for (let attempt = 1; attempt <= 8; attempt += 1) {
    for (const rpcUrl of rpcCandidates) {
      try {
        const fetched = await rpcCall<SolanaParsedTransaction>(
          rpcUrl,
          "getTransaction",
          [
            cleanSig,
            {
              encoding: "jsonParsed",
              commitment: "confirmed",
              maxSupportedTransactionVersion: 0,
            },
          ]
        );
        if (fetched) {
          tx = fetched;
          break;
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Solana RPC connection error";
      }
    }
    if (tx) break;
    if (attempt < 8) {
      await new Promise((r) => setTimeout(r, 2_000));
    }
  }

  if (!tx || !tx.meta) {
    return {
      verified: false,
      code: "TX_NOT_CONFIRMED_YET",
      message: `${lastError} Wait a few seconds and click Verify again.`,
    };
  }

  if (tx.meta.err !== null) {
    return {
      verified: false,
      code: "TX_FAILED",
      message: "On-chain Solana transaction failed execution and did not settle funds.",
    };
  }

  const expectedPayer = params.expectedPayerWallet.trim();
  const expectedTreasury = params.expectedTreasuryWallet.trim();
  const expectedMint = params.expectedTokenAddress.trim();
  const isNative = params.paymentAsset === "SOL" || expectedMint === NATIVE_SOL_SENTINEL;
  const slot = Number(tx.slot || 0);

  const accountKeys = tx.transaction.message.accountKeys.map(extractPubkey);
  const feePayer = accountKeys[0] || "";
  const payerSigned = tx.transaction.message.accountKeys.some((entry, idx) => {
    const pk = extractPubkey(entry);
    if (pk !== expectedPayer) return false;
    if (typeof entry === "object" && typeof entry.signer === "boolean") {
      return entry.signer;
    }
    return idx === 0;
  });

  if (!payerSigned && feePayer !== expectedPayer) {
    return {
      verified: false,
      code: "PAYER_MISMATCH",
      message: "Solana transaction signer does not match your authenticated wallet.",
    };
  }

  const configuredEscrow = (
    params.expectedEscrowContract ??
    pubCfg.escrowContract ??
    ""
  ).trim();
  const invokedEscrow =
    isValidSolanaAddress(configuredEscrow) &&
    accountKeys.includes(configuredEscrow);

  if (isNative) {
    const pre = tx.meta.preBalances ?? [];
    const post = tx.meta.postBalances ?? [];

    const recipientCandidates = [expectedTreasury];
    if (invokedEscrow) {
      recipientCandidates.push(configuredEscrow);
    }

    let creditedLamports = 0n;
    for (let idx = 0; idx < accountKeys.length; idx += 1) {
      const pk = accountKeys[idx]!;
      if (!recipientCandidates.includes(pk)) continue;
      const before = BigInt(pre[idx] ?? 0);
      const after = BigInt(post[idx] ?? 0);
      if (after > before) {
        creditedLamports += after - before;
      }
    }

    if (creditedLamports <= 0n) {
      return {
        verified: false,
        code: "TREASURY_RECIPIENT_MISMATCH",
        message: "SOL lamport transfer recipient does not match the Veyoph treasury or escrow vault.",
      };
    }

    if (creditedLamports < params.expectedAmountRaw) {
      return {
        verified: false,
        code: "INSUFFICIENT_PAYMENT_AMOUNT",
        message: `Paid ${creditedLamports.toString()} lamports, expected at least ${params.expectedAmountRaw.toString()} lamports.`,
      };
    }

    return {
      verified: true,
      blockNumber: slot,
      paidAmountRaw: creditedLamports.toString(),
      settlementMode: invokedEscrow ? "escrow" : "direct_treasury",
    };
  }

  const preTokens = tx.meta.preTokenBalances ?? [];
  const postTokens = tx.meta.postTokenBalances ?? [];
  const preByIndex = new Map<number, bigint>();
  for (const item of preTokens) {
    if (item.mint !== expectedMint) continue;
    const raw = item.uiTokenAmount?.amount;
    if (raw && /^\d+$/.test(raw)) {
      preByIndex.set(item.accountIndex, BigInt(raw));
    }
  }

  const validOwners = new Set([expectedTreasury]);
  if (invokedEscrow) {
    validOwners.add(configuredEscrow);
  }

  let creditedTokens = 0n;
  for (const item of postTokens) {
    if (item.mint !== expectedMint) continue;
    if (!item.owner || !validOwners.has(item.owner)) continue;
    const after =
      item.uiTokenAmount?.amount && /^\d+$/.test(item.uiTokenAmount.amount)
        ? BigInt(item.uiTokenAmount.amount)
        : 0n;
    const before = preByIndex.get(item.accountIndex) ?? 0n;
    if (after > before) {
      creditedTokens += after - before;
    }
  }

  if (creditedTokens <= 0n) {
    return {
      verified: false,
      code: "SPL_TRANSFER_NOT_FOUND",
      message: `No matching ${params.paymentAsset} SPL token transfer to Veyoph treasury or escrow vault found in transaction.`,
    };
  }

  if (creditedTokens < params.expectedAmountRaw) {
    return {
      verified: false,
      code: "INSUFFICIENT_PAYMENT_AMOUNT",
      message: `Transferred ${creditedTokens.toString()} atomic units, expected at least ${params.expectedAmountRaw.toString()}.`,
    };
  }

  return {
    verified: true,
    blockNumber: slot,
    paidAmountRaw: creditedTokens.toString(),
    settlementMode: invokedEscrow ? "escrow" : "direct_treasury",
  };
}
