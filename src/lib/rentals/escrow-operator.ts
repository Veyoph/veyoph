import { getServerConfig } from "@/lib/env";
import { computeRentalLeaseId } from "@/lib/rentals/escrow-abi";
import { isValidSolanaAddress } from "@/lib/solana";

function isEscrowOperatorConfigured(): boolean {
  if (process.env.VITEST) return false;
  const cfg = getServerConfig();
  const rawKey = (cfg.escrowOperatorPrivateKey || "").trim();
  const escrowProgram = (cfg.escrowContract || "").trim();
  return rawKey.length >= 44 && isValidSolanaAddress(escrowProgram);
}

export async function confirmEscrowDeliveryBestEffort(params: {
  rentalCode: string;
  providerInstanceRef: string;
}): Promise<string | null> {
  if (!isEscrowOperatorConfigured()) return null;
  void computeRentalLeaseId(params.rentalCode);
  void params.providerInstanceRef;
  return null;
}

export async function refundEscrowLeaseBestEffort(params: {
  rentalCode: string;
  reason: string;
}): Promise<string | null> {
  if (!isEscrowOperatorConfigured()) return null;
  void computeRentalLeaseId(params.rentalCode);
  void params.reason;
  return null;
}

export async function settleOrReleaseEscrowBestEffort(params: {
  rentalCode: string;
  usedSeconds?: number;
  earlyProRata?: boolean;
}): Promise<string | null> {
  if (!isEscrowOperatorConfigured()) return null;
  void computeRentalLeaseId(params.rentalCode);
  void params.usedSeconds;
  void params.earlyProRata;
  return null;
}
