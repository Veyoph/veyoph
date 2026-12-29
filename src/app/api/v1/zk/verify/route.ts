import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { getAuthorityPublicKey } from "@/lib/crypto/signing-authority";
import { jsonAgent, jsonError } from "@/lib/http";
import { SOLANA_MAINNET_CHAIN_ID } from "@/lib/solana";
import {
  generateZkBudgetSolvabilityProof,
  getPedersenGeneratorH,
  verifyZkBudgetSolvabilityProof,
  ZK_RANGE_BITS,
  ZK_SOLVABILITY_SCHEME,
  type ZkSolvabilityProofV1,
} from "@/lib/zk/solvability";
import { verifyServerLiquidityAttestation } from "@/lib/zk/wallet-liquidity";

export async function GET(request: Request) {
  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:zk:spec",
    endpointKind: "read",
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Rate limit exceeded.",
      status: 429,
      rateLimit: rl,
    });
  }

  const url = new URL(request.url);
  const includeSample = url.searchParams.get("sample") === "1";

  const genH = getPedersenGeneratorH();
  const authority = getAuthorityPublicKey("liquidity-attestation");

  let sampleProof: ZkSolvabilityProofV1 | undefined;
  if (includeSample) {
    const generated = generateZkBudgetSolvabilityProof({
      maxBudgetUsd: 12_500,
      floorUsd: 5_000,
      scopeContext: "veyoph-reference-rfq",
      chainId: SOLANA_MAINNET_CHAIN_ID,
    });
    sampleProof = generated.proof;
  }

  return jsonAgent(
    {
      object: "zk_solvability_protocol_spec",
      scheme: ZK_SOLVABILITY_SCHEME,
      curve: "secp256k1",
      rangeBits: ZK_RANGE_BITS,
      generatorGCompressedHex:
        "0x0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798",
      generatorHCompressedHex: genH.hex,
      generatorHDerivationCounter: genH.counter,
      generatorHDerivationSeedPrefix:
        "Veyoph:PedersenGeneratorH:secp256k1:v1|",
      liquidityAttestationAuthority: authority,
      ...(sampleProof ? { sampleProof } : {}),
    },
    200,
    rl,
    tierHeaders
  );
}

export async function POST(request: Request) {
  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:zk:verify",
    endpointKind: "calculate",
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Rate limit exceeded.",
      status: 429,
      rateLimit: rl,
    });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError({
      code: "INVALID_JSON",
      message: "Expected JSON body containing a ZkSolvabilityProofV1 object.",
      status: 400,
      rateLimit: rl,
    });
  }

  const candidate =
    body && typeof body === "object" && "proof" in body
      ? ((body as { proof: unknown }).proof as ZkSolvabilityProofV1)
      : (body as ZkSolvabilityProofV1);

  const verification = verifyZkBudgetSolvabilityProof(candidate, {
    verifyAttestationFn: verifyServerLiquidityAttestation,
  });

  return jsonAgent(
    {
      object: "zk_solvability_verification",
      verification,
    },
    verification.valid ? 200 : 422,
    rl,
    tierHeaders
  );
}
