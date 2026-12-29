import { z } from "zod";
import {
  DEFAULT_VEYOPH_TREASURY_WALLET,
  isValidSolanaAddress,
  SOLANA_DEFAULT_RPC_URL,
  VEYOPH_COMPUTE_ESCROW_PROGRAM_ID,
  VEYOPH_STAKING_PROGRAM_ID,
  VEYOPH_STAKING_VAULT_PDA,
} from "@/lib/solana";

const PublicEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional().default(""),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().optional().default(""),
  NEXT_PUBLIC_SOLANA_MAINNET_RPC_URL: z
    .string()
    .url()
    .default(SOLANA_DEFAULT_RPC_URL),
  NEXT_PUBLIC_VEYOPH_TREASURY_WALLET: z
    .string()
    .refine((v) => isValidSolanaAddress(v), "Invalid Solana Base58 treasury address")
    .default(DEFAULT_VEYOPH_TREASURY_WALLET),
  NEXT_PUBLIC_VEYOPH_ESCROW_PROGRAM: z
    .string()
    .optional()
    .default(VEYOPH_COMPUTE_ESCROW_PROGRAM_ID),
  NEXT_PUBLIC_VEYOPH_STAKING_PROGRAM: z
    .string()
    .optional()
    .default(VEYOPH_STAKING_PROGRAM_ID),
  NEXT_PUBLIC_VEYOPH_STAKING_VAULT: z
    .string()
    .optional()
    .default(VEYOPH_STAKING_VAULT_PDA),
});

const ServerEnvSchema = PublicEnvSchema.extend({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(""),
  VEYOPH_DB_GATEWAY_SECRET: z.string().optional().default(""),
  SESSION_SIGNING_SECRET: z.string().optional().default(""),
  FIELD_ENCRYPTION_KEY: z.string().optional().default(""),
  RUNPOD_API_KEY: z.string().optional().default(""),
  VAST_API_KEY: z.string().optional().default(""),
  CUDO_API_KEY: z.string().optional().default(""),
  VULTR_API_KEY: z.string().optional().default(""),
  LAMBDA_API_KEY: z.string().optional().default(""),
  LLM_API_KEY: z.string().optional().default(""),
  LLM_BASE_URL: z.string().url().default("https://api.runmoth.ai/v1"),
  LLM_MODEL_ID: z.string().min(1).default("claude-haiku-5.5"),
  ADMIN_WALLET_ALLOWLIST: z.string().optional().default(""),
  CRON_SYNC_SECRET: z.string().optional().default(""),
  ESCROW_OPERATOR_PRIVATE_KEY: z.string().optional().default(""),
  FREE_TRIAL_ENABLED: z.string().optional().default("true"),
  FREE_TRIAL_DAILY_CAP_USD: z.coerce.number().min(0).max(100_000).default(20),
});

export interface RuntimeConfig {
  appUrl: string;
  nodeEnv: "development" | "test" | "production";
  supabaseUrl: string;
  supabasePublishableKey: string;
  supabaseServiceRoleKey: string;
  dbGatewaySecret: string;
  sessionSigningSecret: string;
  fieldEncryptionKey: string;
  solanaMainnetRpcUrl: string;
  treasuryWallet: string;
  escrowContract: string;
  stakingContract: string;
  stakingVault: string;
  runpodApiKey: string;
  vastApiKey: string;
  cudoApiKey: string;
  vultrApiKey: string;
  lambdaApiKey: string;
  llmApiKey: string;
  llmBaseUrl: string;
  llmModelId: string;
  adminWalletAllowlist: string[];
  cronSyncSecret: string;
  escrowOperatorPrivateKey: string;
  freeTrialEnabled: boolean;
  freeTrialDailyCapUsd: number;
  capabilities: {
    databaseConfigured: boolean;
    authConfigured: boolean;
    encryptionConfigured: boolean;
    runpodAuthenticated: boolean;
    vastAuthenticated: boolean;
    vultrAuthenticated: boolean;
    llmConfigured: boolean;
    walletConnectConfigured: boolean;
  };
}

export function getPublicConfig() {
  const parsed = PublicEnvSchema.safeParse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SOLANA_MAINNET_RPC_URL:
      process.env.NEXT_PUBLIC_SOLANA_MAINNET_RPC_URL,
    NEXT_PUBLIC_VEYOPH_TREASURY_WALLET:
      process.env.NEXT_PUBLIC_VEYOPH_TREASURY_WALLET,
    NEXT_PUBLIC_VEYOPH_ESCROW_PROGRAM:
      process.env.NEXT_PUBLIC_VEYOPH_ESCROW_PROGRAM,
    NEXT_PUBLIC_VEYOPH_STAKING_PROGRAM:
      process.env.NEXT_PUBLIC_VEYOPH_STAKING_PROGRAM,
    NEXT_PUBLIC_VEYOPH_STAKING_VAULT:
      process.env.NEXT_PUBLIC_VEYOPH_STAKING_VAULT,
  });

  if (!parsed.success) {
    return {
      appUrl: "http://localhost:3000",
      supabaseUrl: "",
      supabasePublishableKey: "",
      solanaMainnetRpcUrl: SOLANA_DEFAULT_RPC_URL,
      treasuryWallet: DEFAULT_VEYOPH_TREASURY_WALLET,
      escrowContract: VEYOPH_COMPUTE_ESCROW_PROGRAM_ID,
      stakingContract: VEYOPH_STAKING_PROGRAM_ID,
      stakingVault: VEYOPH_STAKING_VAULT_PDA,
    };
  }

  const rawEscrow = (parsed.data.NEXT_PUBLIC_VEYOPH_ESCROW_PROGRAM || "").trim();
  const validEscrow = isValidSolanaAddress(rawEscrow) ? rawEscrow : "";

  const rawStaking = (parsed.data.NEXT_PUBLIC_VEYOPH_STAKING_PROGRAM || "").trim();
  const validStaking = isValidSolanaAddress(rawStaking)
    ? rawStaking
    : VEYOPH_STAKING_PROGRAM_ID;

  const rawVault = (parsed.data.NEXT_PUBLIC_VEYOPH_STAKING_VAULT || "").trim();
  const validVault = isValidSolanaAddress(rawVault)
    ? rawVault
    : VEYOPH_STAKING_VAULT_PDA;

  return {
    appUrl: parsed.data.NEXT_PUBLIC_APP_URL,
    supabaseUrl: parsed.data.NEXT_PUBLIC_SUPABASE_URL,
    supabasePublishableKey: parsed.data.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    solanaMainnetRpcUrl: parsed.data.NEXT_PUBLIC_SOLANA_MAINNET_RPC_URL,
    treasuryWallet: parsed.data.NEXT_PUBLIC_VEYOPH_TREASURY_WALLET,
    escrowContract: validEscrow,
    stakingContract: validStaking,
    stakingVault: validVault,
  };
}

export function getServerConfig(overrides?: Partial<Record<string, string>>): RuntimeConfig {
  const envSource = {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    VEYOPH_DB_GATEWAY_SECRET: process.env.VEYOPH_DB_GATEWAY_SECRET,
    SESSION_SIGNING_SECRET: process.env.SESSION_SIGNING_SECRET,
    FIELD_ENCRYPTION_KEY: process.env.FIELD_ENCRYPTION_KEY,
    NEXT_PUBLIC_SOLANA_MAINNET_RPC_URL:
      process.env.NEXT_PUBLIC_SOLANA_MAINNET_RPC_URL,
    NEXT_PUBLIC_VEYOPH_TREASURY_WALLET:
      process.env.NEXT_PUBLIC_VEYOPH_TREASURY_WALLET,
    NEXT_PUBLIC_VEYOPH_ESCROW_PROGRAM:
      process.env.NEXT_PUBLIC_VEYOPH_ESCROW_PROGRAM,
    NEXT_PUBLIC_VEYOPH_STAKING_PROGRAM:
      process.env.NEXT_PUBLIC_VEYOPH_STAKING_PROGRAM,
    NEXT_PUBLIC_VEYOPH_STAKING_VAULT:
      process.env.NEXT_PUBLIC_VEYOPH_STAKING_VAULT,
    RUNPOD_API_KEY: process.env.RUNPOD_API_KEY,
    VAST_API_KEY: process.env.VAST_API_KEY,
    CUDO_API_KEY: process.env.CUDO_API_KEY,
    VULTR_API_KEY: process.env.VULTR_API_KEY,
    LAMBDA_API_KEY: process.env.LAMBDA_API_KEY,
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_MODEL_ID: process.env.LLM_MODEL_ID,
    ADMIN_WALLET_ALLOWLIST: process.env.ADMIN_WALLET_ALLOWLIST,
    CRON_SYNC_SECRET: process.env.CRON_SYNC_SECRET,
    ESCROW_OPERATOR_PRIVATE_KEY: process.env.ESCROW_OPERATOR_PRIVATE_KEY,
    FREE_TRIAL_ENABLED: process.env.FREE_TRIAL_ENABLED,
    FREE_TRIAL_DAILY_CAP_USD: process.env.FREE_TRIAL_DAILY_CAP_USD,
    ...overrides,
  };

  const parsed = ServerEnvSchema.safeParse(envSource);
  const data = parsed.success
    ? parsed.data
    : ServerEnvSchema.parse({
        NODE_ENV:
          envSource.NODE_ENV === "production"
            ? "production"
            : envSource.NODE_ENV === "test"
              ? "test"
              : "development",
      });

  const allowlist = data.ADMIN_WALLET_ALLOWLIST.split(",")
    .map((addr) => addr.trim())
    .filter((addr) => isValidSolanaAddress(addr));

  const hasSupabaseUrl = Boolean(
    data.NEXT_PUBLIC_SUPABASE_URL &&
      !data.NEXT_PUBLIC_SUPABASE_URL.includes("your-project-ref")
  );
  const hasDbAuth = Boolean(
    (data.SUPABASE_SERVICE_ROLE_KEY && data.SUPABASE_SERVICE_ROLE_KEY.length >= 20) ||
      (data.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
        data.VEYOPH_DB_GATEWAY_SECRET &&
        data.VEYOPH_DB_GATEWAY_SECRET.length >= 32)
  );

  let encryptionValid = false;
  if (data.FIELD_ENCRYPTION_KEY) {
    try {
      const buf = Buffer.from(data.FIELD_ENCRYPTION_KEY, "base64");
      encryptionValid = buf.length === 32;
    } catch {
      encryptionValid = false;
    }
  }

  const sessionConfigured = Boolean(
    data.SESSION_SIGNING_SECRET && data.SESSION_SIGNING_SECRET.length >= 32
  );

  return {
    appUrl: data.NEXT_PUBLIC_APP_URL,
    nodeEnv: data.NODE_ENV,
    supabaseUrl: data.NEXT_PUBLIC_SUPABASE_URL,
    supabasePublishableKey: data.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    supabaseServiceRoleKey: data.SUPABASE_SERVICE_ROLE_KEY,
    dbGatewaySecret: data.VEYOPH_DB_GATEWAY_SECRET,
    sessionSigningSecret: data.SESSION_SIGNING_SECRET,
    fieldEncryptionKey: data.FIELD_ENCRYPTION_KEY,
    solanaMainnetRpcUrl: data.NEXT_PUBLIC_SOLANA_MAINNET_RPC_URL,
    treasuryWallet: data.NEXT_PUBLIC_VEYOPH_TREASURY_WALLET,
    escrowContract: isValidSolanaAddress((data.NEXT_PUBLIC_VEYOPH_ESCROW_PROGRAM || "").trim())
      ? data.NEXT_PUBLIC_VEYOPH_ESCROW_PROGRAM.trim()
      : "",
    stakingContract: isValidSolanaAddress((data.NEXT_PUBLIC_VEYOPH_STAKING_PROGRAM || "").trim())
      ? data.NEXT_PUBLIC_VEYOPH_STAKING_PROGRAM.trim()
      : VEYOPH_STAKING_PROGRAM_ID,
    stakingVault: isValidSolanaAddress((data.NEXT_PUBLIC_VEYOPH_STAKING_VAULT || "").trim())
      ? data.NEXT_PUBLIC_VEYOPH_STAKING_VAULT.trim()
      : VEYOPH_STAKING_VAULT_PDA,
    runpodApiKey: data.RUNPOD_API_KEY,
    vastApiKey: data.VAST_API_KEY,
    cudoApiKey: data.CUDO_API_KEY,
    vultrApiKey: data.VULTR_API_KEY,
    lambdaApiKey: data.LAMBDA_API_KEY,
    llmApiKey: data.LLM_API_KEY,
    llmBaseUrl: data.LLM_BASE_URL.replace(/\/+$/, ""),
    llmModelId: data.LLM_MODEL_ID,
    adminWalletAllowlist: allowlist,
    cronSyncSecret: data.CRON_SYNC_SECRET,
    escrowOperatorPrivateKey: data.ESCROW_OPERATOR_PRIVATE_KEY,
    freeTrialEnabled: !["false", "0", "no", "off"].includes(
      (data.FREE_TRIAL_ENABLED || "true").trim().toLowerCase()
    ),
    freeTrialDailyCapUsd: Number.isFinite(data.FREE_TRIAL_DAILY_CAP_USD)
      ? Math.max(0, data.FREE_TRIAL_DAILY_CAP_USD)
      : 20,
    capabilities: {
      databaseConfigured: hasSupabaseUrl && hasDbAuth,
      authConfigured: hasSupabaseUrl && hasDbAuth && sessionConfigured,
      encryptionConfigured: encryptionValid,
      runpodAuthenticated: Boolean(data.RUNPOD_API_KEY && data.RUNPOD_API_KEY.length >= 10),
      vastAuthenticated: Boolean(data.VAST_API_KEY && data.VAST_API_KEY.length >= 10),
      vultrAuthenticated: Boolean(data.VULTR_API_KEY && data.VULTR_API_KEY.length >= 10),
      llmConfigured: Boolean(data.LLM_API_KEY && data.LLM_API_KEY.length >= 10),
      walletConnectConfigured: true,
    },
  };
}
