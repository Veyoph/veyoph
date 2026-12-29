import {
  DEFAULT_VEYOPH_TREASURY_WALLET,
  VEYOPH_STAKING_PROGRAM_ID,
  VEYOPH_STAKING_VAULT_PDA,
} from "@/lib/solana";

export const VEYOPH_STAKING_CONTRACT_ADDRESS = VEYOPH_STAKING_PROGRAM_ID;
export const VEYOPH_STAKING_VAULT_ADDRESS = VEYOPH_STAKING_VAULT_PDA;
export const VEYOPH_STAKING_OWNER_ADDRESS = DEFAULT_VEYOPH_TREASURY_WALLET;

export const GENESIS_BUYBACK_SEED_TOKENS = 0;
export const DEFAULT_GENESIS_DURATION_SECONDS = 5 * 86_400;

export interface BuybackLedgerEntry {
  id: string;
  code: string;
  label: string;
  venue: string;
  amountWei: string;
  amountTokens: number;
  amountFormatted: string;
  supplySharePct: string;
  blockNumber: number;
  executedAtUtc: string;
  displayTimestampUtc: string;
  txHash: string;
  explorerUrl: string;
  destinationVault: string;
}

export const OPEN_MARKET_BUYBACK_LEDGER: readonly BuybackLedgerEntry[] = [];
