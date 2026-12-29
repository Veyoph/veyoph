import type { VastPaymentAsset } from "@/lib/db/repository";
import {
  anchorInstructionDiscriminatorHex,
  VEYOPH_COMPUTE_ESCROW_ADDRESS,
} from "@/lib/rentals/escrow-abi";
import {
  isValidSolanaAddress,
  SOLANA_MEMO_PROGRAM_ID,
  SOLANA_SPL_TOKEN_PROGRAM_ID,
  SOLANA_SYSTEM_PROGRAM_ID,
} from "@/lib/solana";

export interface EscrowPreviewQuoteShape {
  walletAddress: string;
  escrowContract: string | null;
  escrowLeaseId: `0x${string}`;
  treasuryWallet: string;
  durationHours: number;
  platformFeeBps: number;
  paymentAmountRaw: string;
  isNativePayment: boolean;
  paymentAsset: VastPaymentAsset;
  paymentTokenAddress: string;
}

export interface SolanaTxPreviewPayload {
  network: "solana-mainnet";
  programId: string;
  feePayer: string;
  instructions: Array<{
    programId: string;
    instructionName: string;
    dataHex: string;
    accounts: Array<{
      pubkey: string;
      isSigner: boolean;
      isWritable: boolean;
    }>;
  }>;
}

function encodeU64LeHex(value: bigint): string {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(value, 0);
  return buf.toString("hex");
}

function encodeU16LeHex(value: number): string {
  const buf = Buffer.alloc(2);
  buf.writeUInt16LE(value & 0xffff, 0);
  return buf.toString("hex");
}

export function buildSolanaLeaseTxPreview(
  quote: EscrowPreviewQuoteShape,
  buyerWallet?: string | null
): SolanaTxPreviewPayload | null {
  const payer = (buyerWallet || quote.walletAddress || "").trim();
  if (!isValidSolanaAddress(payer)) {
    return null;
  }

  const escrowProgram = (
    quote.escrowContract || VEYOPH_COMPUTE_ESCROW_ADDRESS
  ).trim();
  const leaseHex = quote.escrowLeaseId.replace(/^0x/, "");
  if (!/^[a-fA-F0-9]{64}$/.test(leaseHex)) {
    return null;
  }

  const supplier = quote.treasuryWallet.trim();
  if (!isValidSolanaAddress(supplier)) {
    return null;
  }

  const durationSeconds = BigInt(Math.max(600, Math.round(quote.durationHours * 3600)));
  const feeBps = Math.max(0, Math.min(1000, Math.round(quote.platformFeeBps)));
  const amountBn = BigInt(quote.paymentAmountRaw);

  const instructions: SolanaTxPreviewPayload["instructions"] = [];

  if (quote.isNativePayment || quote.paymentAsset === "SOL") {
    const disc = anchorInstructionDiscriminatorHex("lock_native_lease");
    const dataHex = `${disc}${leaseHex}${encodeU64LeHex(amountBn)}${encodeU64LeHex(
      durationSeconds
    )}${encodeU16LeHex(feeBps)}`;

    instructions.push({
      programId: escrowProgram,
      instructionName: "lock_native_lease",
      dataHex,
      accounts: [
        { pubkey: payer, isSigner: true, isWritable: true },
        { pubkey: supplier, isSigner: false, isWritable: true },
        { pubkey: SOLANA_SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
    });
  } else if (quote.paymentTokenAddress && isValidSolanaAddress(quote.paymentTokenAddress)) {
    const disc = anchorInstructionDiscriminatorHex("lock_spl_lease");
    const dataHex = `${disc}${leaseHex}${encodeU64LeHex(amountBn)}${encodeU64LeHex(
      durationSeconds
    )}${encodeU16LeHex(feeBps)}`;

    instructions.push({
      programId: escrowProgram,
      instructionName: "lock_spl_lease",
      dataHex,
      accounts: [
        { pubkey: payer, isSigner: true, isWritable: true },
        { pubkey: quote.paymentTokenAddress, isSigner: false, isWritable: false },
        { pubkey: supplier, isSigner: false, isWritable: true },
        { pubkey: SOLANA_SPL_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SOLANA_SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
    });
  } else {
    return null;
  }

  instructions.push({
    programId: SOLANA_MEMO_PROGRAM_ID,
    instructionName: "memo",
    dataHex: Buffer.from(`veyoph:${quote.escrowLeaseId.slice(0, 18)}`, "utf8").toString("hex"),
    accounts: [{ pubkey: payer, isSigner: true, isWritable: false }],
  });

  return {
    network: "solana-mainnet",
    programId: escrowProgram,
    feePayer: payer,
    instructions,
  };
}

export const buildQuoteAutonomoTxPreview = buildSolanaLeaseTxPreview;
