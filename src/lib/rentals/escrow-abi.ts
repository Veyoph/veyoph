import { createHash } from "node:crypto";
import {
  SOLANA_SYSTEM_PROGRAM_ID,
  VEYOPH_COMPUTE_ESCROW_OPERATOR,
  VEYOPH_COMPUTE_ESCROW_PROGRAM_ID,
} from "@/lib/solana";

export const SYSTEM_PROGRAM_ADDRESS = SOLANA_SYSTEM_PROGRAM_ID;

export const VEYOPH_COMPUTE_ESCROW_ADDRESS = VEYOPH_COMPUTE_ESCROW_PROGRAM_ID;

export const VEYOPH_COMPUTE_ESCROW_OPERATOR_ADDRESS =
  VEYOPH_COMPUTE_ESCROW_OPERATOR;

/**
 * Anchor 8-byte instruction discriminators: sha256("global:<instruction_name>")[0..8]
 */
export function anchorInstructionDiscriminatorHex(ixName: string): string {
  return createHash("sha256")
    .update(`global:${ixName}`, "utf8")
    .digest("hex")
    .slice(0, 16);
}

export const VEYOPH_COMPUTE_ESCROW_IDL = {
  version: "1.0.0",
  name: "veyoph_compute_escrow",
  programId: VEYOPH_COMPUTE_ESCROW_PROGRAM_ID,
  instructions: [
    {
      name: "lock_native_lease",
      discriminatorHex: anchorInstructionDiscriminatorHex("lock_native_lease"),
      accounts: ["buyer", "leaseStatePda", "vaultPda", "supplier", "systemProgram"],
      args: [
        { name: "leaseId", type: "[u8; 32]" },
        { name: "lamports", type: "u64" },
        { name: "durationSeconds", type: "u64" },
        { name: "feeBps", type: "u16" },
      ],
    },
    {
      name: "lock_spl_lease",
      discriminatorHex: anchorInstructionDiscriminatorHex("lock_spl_lease"),
      accounts: [
        "buyer",
        "buyerTokenAccount",
        "mint",
        "leaseStatePda",
        "vaultTokenAccount",
        "supplier",
        "tokenProgram",
        "systemProgram",
      ],
      args: [
        { name: "leaseId", type: "[u8; 32]" },
        { name: "amount", type: "u64" },
        { name: "durationSeconds", type: "u64" },
        { name: "feeBps", type: "u16" },
      ],
    },
    {
      name: "confirm_delivery",
      discriminatorHex: anchorInstructionDiscriminatorHex("confirm_delivery"),
      accounts: ["operator", "leaseStatePda"],
      args: [
        { name: "leaseId", type: "[u8; 32]" },
        { name: "providerInstanceRef", type: "string" },
      ],
    },
    {
      name: "release_milestone",
      discriminatorHex: anchorInstructionDiscriminatorHex("release_milestone"),
      accounts: ["caller", "leaseStatePda", "vault", "supplier", "treasury"],
      args: [{ name: "leaseId", type: "[u8; 32]" }],
    },
    {
      name: "settle_pro_rata",
      discriminatorHex: anchorInstructionDiscriminatorHex("settle_pro_rata"),
      accounts: ["operator", "leaseStatePda", "vault", "buyer", "supplier", "treasury"],
      args: [
        { name: "leaseId", type: "[u8; 32]" },
        { name: "usedSeconds", type: "u64" },
      ],
    },
    {
      name: "refund_lease",
      discriminatorHex: anchorInstructionDiscriminatorHex("refund_lease"),
      accounts: ["operator", "leaseStatePda", "vault", "buyer"],
      args: [
        { name: "leaseId", type: "[u8; 32]" },
        { name: "reason", type: "string" },
      ],
    },
    {
      name: "claim_expired_lock_refund",
      discriminatorHex: anchorInstructionDiscriminatorHex("claim_expired_lock_refund"),
      accounts: ["buyer", "leaseStatePda", "vault"],
      args: [{ name: "leaseId", type: "[u8; 32]" }],
    },
  ],
} as const;

/**
 * Deterministic 32-byte lease seed (`0x<64-hex>`) derived via SHA-256 for Solana PDA seeds `[b"lease", lease_id]`.
 */
export function computeRentalLeaseId(rentalCode: string): `0x${string}` {
  const digest = createHash("sha256")
    .update(`veyoph:lease:${rentalCode.trim()}`, "utf8")
    .digest("hex");
  return `0x${digest}`;
}
