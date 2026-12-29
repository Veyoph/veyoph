import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { jsonAgent, jsonError } from "@/lib/http";
import {
  AI_STACK_TEMPLATES,
  buildTemplateImageUri,
  POPULAR_CUSTOM_DOCKER_IMAGES,
  POPULAR_HF_REPOS,
  STACK_MODEL_CHOICES,
} from "@/lib/rentals/ai-templates";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { rateLimit: rl, tierHeaders, holderTier } =
    await checkAgentTieredRateLimit({
      request,
      namespace: "agent:templates",
      endpointKind: "read",
    });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message:
        "Agent API rate limit exceeded. Pass X-Veyoph-Wallet (Base58 Solana address) for authenticated throughput.",
      status: 429,
      rateLimit: rl,
    });
  }

  return jsonAgent(
    {
      object: "ai_stack_templates",
      caller_holder_tier: holderTier,
      supported_providers: ["vast", "vultr"],
      usage_note:
        "Pass example_docker_image_uri (or any public OCI container image) in dockerImage and any optional Hugging Face owner/repo in hfRepo when calling POST /api/rentals, POST /api/rentals/trial, or POST /api/v1/agent/execute.",
      custom_hf_auto_pull: {
        supported: true,
        parameter: "hfRepo",
        format: "owner/repo (or full https://huggingface.co/owner/repo URL)",
        target_directory: "/workspace/models/<owner>/<repo>",
        engine: "huggingface_hub + Rust hf_transfer background staging",
        example_template_uri:
          "veyoph-tpl:vllm-openai:hf:Qwen/Qwen2.5-Coder-32B-Instruct-AWQ",
      },
      popular_hf_repos: POPULAR_HF_REPOS,
      popular_custom_docker_images: POPULAR_CUSTOM_DOCKER_IMAGES,
      templates: AI_STACK_TEMPLATES.map((tpl) => ({
        id: tpl.id,
        name: tpl.name,
        category: tpl.category,
        category_label: tpl.categoryLabel,
        badge: tpl.badge,
        service_port: tpl.servicePort,
        auth_mode: tpl.authMode,
        min_vram_gb: tpl.minVramGb,
        recommended_disk_gb: tpl.recommendedDiskGb,
        supports_model_picker: tpl.supportsModelPicker,
        default_model_id: tpl.defaultModelId,
        example_docker_image_uri: buildTemplateImageUri(
          tpl.id,
          tpl.defaultModelId
        ),
        deliverable: tpl.deliverableLabel,
        summary: tpl.summary,
      })),
      model_choices: STACK_MODEL_CHOICES.map((m) => ({
        id: m.id,
        label: m.label,
        min_vram_gb: m.minVramGb,
        recommended_disk_gb: m.recommendedDiskGb,
        hf_repo: m.hfRepo,
        ollama_tag: m.ollamaTag,
      })),
    },
    200,
    rl,
    tierHeaders
  );
}
