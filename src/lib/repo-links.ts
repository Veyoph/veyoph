import {
  solscanAccountUrl,
  VEYOPH_COMPUTE_ESCROW_PROGRAM_ID,
  VEYOPH_STAKING_PROGRAM_ID,
} from "@/lib/solana";

/**
 * Centralized Veyoph public repository, social, and Solana program links.
 */
export const VEYOPH_GITHUB_ORG_URL = "https://github.com/Veyoph" as const;
export const VEYOPH_GITHUB_REPO_URL = "https://github.com/Veyoph/veyoph" as const;
export const VEYOPH_X_URL = "https://x.com/Veyoph" as const;
export const VEYOPH_ANCHOR_ESCROW_PUBLIC_URL =
  "https://github.com/Veyoph/veyoph/tree/main/programs/veyoph-compute-escrow" as const;
export const VEYOPH_MCP_PUBLIC_URL =
  "https://github.com/Veyoph/veyoph/blob/main/scripts/mcp-readonly-server.ts" as const;

export const VEYOPH_CONTRACTS_PUBLIC_URL = solscanAccountUrl(
  VEYOPH_COMPUTE_ESCROW_PROGRAM_ID
);

export const VEYOPH_STAKING_CONTRACT_CODE_URL = solscanAccountUrl(
  VEYOPH_STAKING_PROGRAM_ID
);
