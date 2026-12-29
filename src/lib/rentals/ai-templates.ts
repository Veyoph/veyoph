import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import type { VastRuntype } from "@/lib/db/repository";

export type AiTemplateId =
  | "vllm-openai"
  | "ollama-webui"
  | "comfyui-flux"
  | "jupyter-unsloth"
  | "sglang-router"
  | "pytorch-ssh";

export type AiTemplateCategory =
  | "openai_api"
  | "chat_ui"
  | "image_gen"
  | "finetune"
  | "base_cuda";

export type StackModelChoiceId =
  | "auto"
  | "llama-3.3-70b"
  | "deepseek-r1-distill-32b"
  | "qwen-2.5-coder-32b"
  | "qwen-2.5-72b"
  | "mistral-small-24b"
  | "llama-3.1-8b"
  | "flux-1-dev";

export interface StackModelChoice {
  id: StackModelChoiceId;
  label: string;
  minVramGb: number;
  recommendedDiskGb: number;
  hfRepo: string;
  ollamaTag: string;
  quantNote: string;
}

export const STACK_MODEL_CHOICES: readonly StackModelChoice[] = [
  {
    id: "auto",
    label: "Auto-Fit to Selected GPU VRAM",
    minVramGb: 16,
    recommendedDiskGb: 100,
    hfRepo: "Qwen/Qwen2.5-Coder-14B-Instruct-AWQ",
    ollamaTag: "qwen2.5-coder:14b",
    quantNote: "Automatically selects the strongest open checkpoint that fits your node VRAM.",
  },
  {
    id: "llama-3.1-8b",
    label: "Llama 3.1 8B Instruct",
    minVramGb: 16,
    recommendedDiskGb: 90,
    hfRepo: "unsloth/Meta-Llama-3.1-8B-Instruct",
    ollamaTag: "llama3.1:8b",
    quantNote: "16-bit ungated checkpoint · fast token throughput on 16 GB to 24 GB GPUs.",
  },
  {
    id: "mistral-small-24b",
    label: "Mistral Small 24B Instruct",
    minVramGb: 24,
    recommendedDiskGb: 110,
    hfRepo: "casperhansen/mistral-small-24b-instruct-2501-awq",
    ollamaTag: "mistral-small:24b",
    quantNote: "4-bit AWQ / GGUF · fits single 24 GB to 48 GB GPUs.",
  },
  {
    id: "qwen-2.5-coder-32b",
    label: "Qwen 2.5 Coder 32B Instruct",
    minVramGb: 24,
    recommendedDiskGb: 120,
    hfRepo: "Qwen/Qwen2.5-Coder-32B-Instruct-AWQ",
    ollamaTag: "qwen2.5-coder:32b",
    quantNote: "Official Qwen 4-bit AWQ · repository-scale coding & agent tool calls.",
  },
  {
    id: "deepseek-r1-distill-32b",
    label: "DeepSeek R1 Distill 32B",
    minVramGb: 24,
    recommendedDiskGb: 120,
    hfRepo: "casperhansen/deepseek-r1-distill-qwen-32b-awq",
    ollamaTag: "deepseek-r1:32b",
    quantNote: "Chain-of-thought reasoning 32B AWQ · fits 24 GB (tight) or 48 GB+ comfortably.",
  },
  {
    id: "llama-3.3-70b",
    label: "Llama 3.3 70B Instruct",
    minVramGb: 48,
    recommendedDiskGb: 150,
    hfRepo: "casperhansen/llama-3.3-70b-instruct-awq",
    ollamaTag: "llama3.3:70b",
    quantNote: "Ungated 4-bit AWQ · fits 1x 80 GB (H100 / A100) or 2x 48 GB GPUs.",
  },
  {
    id: "qwen-2.5-72b",
    label: "Qwen 2.5 72B Instruct",
    minVramGb: 48,
    recommendedDiskGb: 150,
    hfRepo: "Qwen/Qwen2.5-72B-Instruct-AWQ",
    ollamaTag: "qwen2.5:72b",
    quantNote: "Official Qwen 72B AWQ · multilingual & structured JSON powerhouse.",
  },
  {
    id: "flux-1-dev",
    label: "Flux.1 Image Pipeline",
    minVramGb: 24,
    recommendedDiskGb: 140,
    hfRepo: "Comfy-Org/flux1-schnell",
    ollamaTag: "llama3.1:8b",
    quantNote: "Pre-stages Flux.1 FP8 single-file checkpoint for instant ComfyUI rendering.",
  },
] as const;

export interface AiStackTemplate {
  id: AiTemplateId;
  name: string;
  shortName: string;
  category: AiTemplateCategory;
  categoryLabel: string;
  badge: string;
  servicePort: number | null;
  secondaryPort?: number;
  authMode: "bearer_key" | "ssh_tunnel" | "token_query" | "ssh_only";
  supportsModelPicker: boolean;
  defaultModelId: StackModelChoiceId;
  minVramGb: number;
  recommendedDiskGb: number;
  vastDockerImage: string;
  vultrOsId: number;
  defaultRuntype: VastRuntype;
  readyTimeEstimate: string;
  summary: string;
  includedComponents: string[];
  deliverableLabel: string;
}

export const AI_STACK_TEMPLATES: readonly AiStackTemplate[] = [
  {
    id: "vllm-openai",
    name: "vLLM OpenAI API Server",
    shortName: "vLLM OpenAI API",
    category: "openai_api",
    categoryLabel: "OpenAI API Serving",
    badge: "OpenAI API · Port 8000",
    servicePort: 8000,
    authMode: "bearer_key",
    supportsModelPicker: true,
    defaultModelId: "auto",
    minVramGb: 16,
    recommendedDiskGb: 120,
    vastDockerImage: "vllm/vllm-openai:latest",
    vultrOsId: 1743,
    defaultRuntype: "ssh_direct",
    readyTimeEstimate: "~90s + weight pull",
    summary:
      "Production PagedAttention server exposing a drop-in /v1/chat/completions endpoint protected by your private Bearer API key plus SSH access.",
    includedComponents: [
      "vLLM OpenAI-compatible HTTP server on port 8000",
      "Automatic tensor-parallel scaling across multi-GPU nodes",
      "Per-lease cryptographic sk-veyoph Bearer token + SSH tunnel",
    ],
    deliverableLabel: "Private /v1 OpenAI Base URL + Bearer Key + Root SSH",
  },
  {
    id: "ollama-webui",
    name: "Ollama + Open WebUI",
    shortName: "Ollama + WebUI",
    category: "chat_ui",
    categoryLabel: "Private Chat UI",
    badge: "Web UI · Port 3000",
    servicePort: 3000,
    secondaryPort: 11434,
    authMode: "ssh_tunnel",
    supportsModelPicker: true,
    defaultModelId: "auto",
    minVramGb: 16,
    recommendedDiskGb: 110,
    vastDockerImage: "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel",
    vultrOsId: 1743,
    defaultRuntype: "ssh_direct",
    readyTimeEstimate: "~60s + model pull",
    summary:
      "Self-hosted ChatGPT-style workspace and local Ollama REST daemon bound privately to localhost for zero-telemetry browser chat and IDE coding.",
    includedComponents: [
      "Ollama GPU daemon on port 11434 with background model pull",
      "Open WebUI workspace bound to 127.0.0.1:3000 over encrypted SSH tunnel",
      "Zero prompt logging on external third-party servers",
    ],
    deliverableLabel: "Private Chat UI Tunnel (localhost:3000) + Ollama API + SSH",
  },
  {
    id: "comfyui-flux",
    name: "ComfyUI + Flux.1 Studio",
    shortName: "ComfyUI + Flux.1",
    category: "image_gen",
    categoryLabel: "Image & Video Studio",
    badge: "Visual UI · Port 8188",
    servicePort: 8188,
    authMode: "ssh_tunnel",
    supportsModelPicker: false,
    defaultModelId: "flux-1-dev",
    minVramGb: 24,
    recommendedDiskGb: 140,
    vastDockerImage: "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel",
    vultrOsId: 1743,
    defaultRuntype: "ssh_direct",
    readyTimeEstimate: "~2m bootstrap",
    summary:
      "Node-based visual diffusion studio on PyTorch 2.5 + CUDA 12.4 with ComfyUI-Manager and automatic Flux.1 FP8 checkpoint staging.",
    includedComponents: [
      "ComfyUI + ComfyUI-Manager in /workspace/ComfyUI",
      "Automated background download of ungated Flux.1 FP8 safetensors",
      "Encrypted SSH localhost:8188 tunnel keeping outputs private",
    ],
    deliverableLabel: "Private ComfyUI Canvas (localhost:8188) + Root SSH",
  },
  {
    id: "jupyter-unsloth",
    name: "JupyterLab + Unsloth LoRA",
    shortName: "Jupyter + Unsloth",
    category: "finetune",
    categoryLabel: "LoRA Fine-Tuning",
    badge: "Notebook · Port 8888",
    servicePort: 8888,
    authMode: "token_query",
    supportsModelPicker: true,
    defaultModelId: "llama-3.1-8b",
    minVramGb: 16,
    recommendedDiskGb: 120,
    vastDockerImage: "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel",
    vultrOsId: 1743,
    defaultRuntype: "ssh_direct",
    readyTimeEstimate: "~90s bootstrap",
    summary:
      "Interactive fine-tuning workstation with JupyterLab, Unsloth 2x-faster QLoRA kernels, TRL, PEFT, and a ready-to-run starter training script.",
    includedComponents: [
      "Token-protected JupyterLab server on port 8888",
      "Unsloth, TRL, PEFT, BitsAndBytes, and Datasets pre-installed",
      "Starter /workspace/train_lora_quickstart.py tailored to your model",
    ],
    deliverableLabel: "Token-Authenticated JupyterLab URL + LoRA Starter + SSH",
  },
  {
    id: "sglang-router",
    name: "SGLang Agentic Server",
    shortName: "SGLang Agent API",
    category: "openai_api",
    categoryLabel: "OpenAI API Serving",
    badge: "Agent API · Port 30000",
    servicePort: 30000,
    authMode: "bearer_key",
    supportsModelPicker: true,
    defaultModelId: "qwen-2.5-coder-32b",
    minVramGb: 24,
    recommendedDiskGb: 120,
    vastDockerImage: "lmsysorg/sglang:latest",
    vultrOsId: 1743,
    defaultRuntype: "ssh_direct",
    readyTimeEstimate: "~90s + weight pull",
    summary:
      "RadixAttention inference engine optimized for multi-turn autonomous AI agents, KV prefix reuse, and constrained JSON schema decoding.",
    includedComponents: [
      "SGLang OpenAI-compatible server on port 30000",
      "RadixAttention automatic prompt-cache sharing for agent loops",
      "Per-lease cryptographic sk-veyoph Bearer key + SSH access",
    ],
    deliverableLabel: "Private /v1 Agent API URL + Bearer Key + Root SSH",
  },
  {
    id: "pytorch-ssh",
    name: "PyTorch 2.5 · CUDA 12.4 + SSH",
    shortName: "PyTorch + SSH",
    category: "base_cuda",
    categoryLabel: "Base CUDA & Training",
    badge: "Clean SSH · Port 22",
    servicePort: null,
    authMode: "ssh_only",
    supportsModelPicker: false,
    defaultModelId: "auto",
    minVramGb: 8,
    recommendedDiskGb: 80,
    vastDockerImage: "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel",
    vultrOsId: 1743,
    defaultRuntype: "ssh_direct",
    readyTimeEstimate: "~30s to SSH",
    summary:
      "Unopinionated PyTorch 2.5.1, CUDA 12.4, cuDNN 9, and root Ed25519 SSH environment for custom distributed training and full shell control.",
    includedComponents: [
      "PyTorch 2.5.1 + CUDA 12.4 + NCCL multi-GPU runtime",
      "Zero background daemons occupying GPU VRAM",
      "Direct root Ed25519 SSH access",
    ],
    deliverableLabel: "Direct Root SSH + Full CUDA 12.4 Development Stack",
  },
] as const;

export const TEMPLATE_URI_PREFIX = "veyoph-tpl:";
export const CUSTOM_IMAGE_URI_PREFIX = "veyoph-img:";

export interface PopularHfRepoOption {
  repo: string;
  label: string;
  tag: string;
}

export const POPULAR_HF_REPOS: PopularHfRepoOption[] = [
  {
    repo: "Qwen/Qwen2.5-Coder-32B-Instruct-AWQ",
    label: "Qwen 2.5 Coder 32B AWQ",
    tag: "Code · 24GB+",
  },
  {
    repo: "deepseek-ai/DeepSeek-R1-Distill-Qwen-14B",
    label: "DeepSeek R1 Distill 14B",
    tag: "Reasoning · 24GB+",
  },
  {
    repo: "unsloth/Meta-Llama-3.1-8B-Instruct",
    label: "Llama 3.1 8B Instruct",
    tag: "Fast · 16GB+",
  },
  {
    repo: "Qwen/Qwen2.5-VL-7B-Instruct",
    label: "Qwen 2.5 VL 7B Instruct",
    tag: "Vision · 24GB+",
  },
  {
    repo: "black-forest-labs/FLUX.1-schnell",
    label: "Flux.1 Schnell",
    tag: "Image · 24GB+",
  },
];

export interface PopularCustomDockerOption {
  image: string;
  label: string;
  note: string;
}

export const POPULAR_CUSTOM_DOCKER_IMAGES: PopularCustomDockerOption[] = [
  {
    image: "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel",
    label: "PyTorch 2.5 · CUDA 12.4",
    note: "Default",
  },
  {
    image: "nvcr.io/nvidia/pytorch:24.10-py3",
    label: "Nvidia NGC PyTorch 24.10",
    note: "NGC",
  },
  {
    image: "vllm/vllm-openai:latest",
    label: "vLLM OpenAI Server",
    note: "Inference",
  },
  {
    image: "lmsysorg/sglang:latest",
    label: "SGLang Runtime",
    note: "RadixAttention",
  },
  {
    image: "ghcr.io/huggingface/text-generation-inference:latest",
    label: "Hugging Face TGI",
    note: "GHCR",
  },
];

const HF_REPO_ID_RE =
  /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}\/[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/;

const OCI_IMAGE_REF_RE =
  /^(?:[a-zA-Z0-9.-]+(?::\d{2,5})?\/)?[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)*(?::[a-zA-Z0-9._-]{1,128})?$/;

const VULTR_OS_SPEC_RE = /^vultr-os:\d{2,6}:[a-zA-Z0-9._-]{1,64}$/;

export function validateHuggingFaceRepoId(raw: string | null | undefined): {
  valid: boolean;
  repoId?: string;
  modelDir?: string;
  error?: string;
} {
  if (!raw || !raw.trim()) {
    return { valid: false, error: "Enter a Hugging Face repo in owner/repo format." };
  }
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/^https?:\/\/(?:www\.)?huggingface\.co\//i, "");
  cleaned = cleaned.replace(/^(?:www\.)?huggingface\.co\//i, "");
  cleaned = cleaned.split(/[?#]/)[0] ?? cleaned;
  cleaned = cleaned.replace(/\/(?:tree|blob|resolve)\/.*$/i, "");
  cleaned = cleaned.replace(/^\/+|\/+$/g, "");

  if (
    cleaned.length < 3 ||
    cleaned.length > 128 ||
    cleaned.includes("..") ||
    !HF_REPO_ID_RE.test(cleaned)
  ) {
    return {
      valid: false,
      error:
        "Invalid Hugging Face repo. Use owner/repo format (for example Qwen/Qwen2.5-Coder-32B-Instruct-AWQ).",
    };
  }

  return {
    valid: true,
    repoId: cleaned,
    modelDir: `/workspace/models/${cleaned}`,
  };
}

export function validateCustomDockerImageRef(raw: string | null | undefined): {
  valid: boolean;
  image?: string;
  error?: string;
} {
  if (!raw || !raw.trim()) {
    return { valid: false, error: "Enter a container image (for example pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel)." };
  }
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/^docker\s+pull\s+/i, "").trim();

  if (VULTR_OS_SPEC_RE.test(cleaned)) {
    return { valid: true, image: cleaned };
  }

  if (
    cleaned.length < 3 ||
    cleaned.length > 180 ||
    cleaned.includes("..") ||
    cleaned.includes("//") ||
    !OCI_IMAGE_REF_RE.test(cleaned)
  ) {
    return {
      valid: false,
      error:
        "Invalid Docker image reference. Use registry/org/image:tag format without spaces or shell flags.",
    };
  }

  return { valid: true, image: cleaned };
}

export function getAiTemplateById(
  id: string | null | undefined
): AiStackTemplate | null {
  if (!id) return null;
  const clean = id.trim().toLowerCase();
  return AI_STACK_TEMPLATES.find((t) => t.id === clean) ?? null;
}

export function getStackModelChoiceById(
  id: string | null | undefined
): StackModelChoice {
  const clean = (id ?? "").trim().toLowerCase();
  return (
    STACK_MODEL_CHOICES.find((m) => m.id === clean) ?? STACK_MODEL_CHOICES[0]!
  );
}

/**
 * Encodes a 1-click AI template + model selection (or custom Hugging Face repo)
 * into the existing `docker_image` text column (`veyoph-tpl:<templateId>:<modelId>`
 * or `veyoph-tpl:<templateId>:hf:<owner>/<repo>`) so zero database migrations are required.
 */
export function buildTemplateImageUri(
  templateId: AiTemplateId,
  modelId: StackModelChoiceId = "auto",
  customHfRepo?: string | null
): string {
  const tpl = getAiTemplateById(templateId) ?? AI_STACK_TEMPLATES[0]!;
  if (customHfRepo && customHfRepo.trim()) {
    const validated = validateHuggingFaceRepoId(customHfRepo);
    if (validated.valid && validated.repoId) {
      return `${TEMPLATE_URI_PREFIX}${tpl.id}:hf:${validated.repoId}`;
    }
  }
  const effectiveModel = tpl.supportsModelPicker ? modelId : tpl.defaultModelId;
  return `${TEMPLATE_URI_PREFIX}${tpl.id}:${effectiveModel}`;
}

export function parseTemplateImageUri(dockerImage: string | null | undefined): {
  template: AiStackTemplate;
  modelChoice: StackModelChoice;
  customHfRepo: string | null;
} | null {
  if (!dockerImage) return null;
  const trimmed = dockerImage.trim();

  if (trimmed.startsWith(TEMPLATE_URI_PREFIX)) {
    const rest = trimmed.slice(TEMPLATE_URI_PREFIX.length);
    const colonIdx = rest.indexOf(":");
    const rawTplId = colonIdx === -1 ? rest : rest.slice(0, colonIdx);
    const rawModelSpec = colonIdx === -1 ? "" : rest.slice(colonIdx + 1);
    const template = getAiTemplateById(rawTplId);
    if (!template) return null;

    if (rawModelSpec.startsWith("hf:")) {
      const hfCheck = validateHuggingFaceRepoId(rawModelSpec.slice(3));
      if (!hfCheck.valid || !hfCheck.repoId) return null;
      return {
        template,
        modelChoice: getStackModelChoiceById("auto"),
        customHfRepo: hfCheck.repoId,
      };
    }

    const modelChoice = getStackModelChoiceById(
      rawModelSpec || template.defaultModelId
    );
    return { template, modelChoice, customHfRepo: null };
  }

  if (trimmed === "vllm/vllm-openai:latest" || trimmed === "vultr-os:1743:vllm") {
    return {
      template: getAiTemplateById("vllm-openai")!,
      modelChoice: getStackModelChoiceById("auto"),
      customHfRepo: null,
    };
  }

  return null;
}

export function buildCustomImageBootUri(
  dockerImage: string,
  customHfRepo?: string | null
): string {
  const imgCheck = validateCustomDockerImageRef(dockerImage);
  const baseImage = imgCheck.valid && imgCheck.image ? imgCheck.image : dockerImage.trim();
  if (customHfRepo && customHfRepo.trim()) {
    const hfCheck = validateHuggingFaceRepoId(customHfRepo);
    if (hfCheck.valid && hfCheck.repoId) {
      return `${CUSTOM_IMAGE_URI_PREFIX}${baseImage}|hf:${hfCheck.repoId}`;
    }
  }
  return baseImage;
}

export function parseCustomImageBootUri(dockerImage: string | null | undefined): {
  baseImage: string;
  customHfRepo: string | null;
} | null {
  if (!dockerImage) return null;
  const trimmed = dockerImage.trim();
  if (!trimmed.startsWith(CUSTOM_IMAGE_URI_PREFIX)) return null;
  const rest = trimmed.slice(CUSTOM_IMAGE_URI_PREFIX.length);
  const [rawImg, rawHfPart] = rest.split("|hf:");
  const imgCheck = validateCustomDockerImageRef(rawImg);
  if (!imgCheck.valid || !imgCheck.image) return null;
  if (rawHfPart !== undefined) {
    const hfCheck = validateHuggingFaceRepoId(rawHfPart);
    if (!hfCheck.valid || !hfCheck.repoId) return null;
    return { baseImage: imgCheck.image, customHfRepo: hfCheck.repoId };
  }
  return { baseImage: imgCheck.image, customHfRepo: null };
}

export interface RentalBootSpecInspection {
  isTemplate: boolean;
  resolvedContainerImage: string;
  customContainerImage: string | null;
  hfRepo: string | null;
  modelLocalDir: string | null;
}

export function inspectRentalBootSpec(
  storedDockerImage: string | null | undefined
): RentalBootSpecInspection {
  const raw = (storedDockerImage ?? "").trim();
  const parsedTpl = parseTemplateImageUri(raw);
  if (parsedTpl && raw.startsWith(TEMPLATE_URI_PREFIX)) {
    const hfRepo = parsedTpl.customHfRepo;
    return {
      isTemplate: true,
      resolvedContainerImage: parsedTpl.template.vastDockerImage,
      customContainerImage: null,
      hfRepo,
      modelLocalDir: hfRepo ? `/workspace/models/${hfRepo}` : null,
    };
  }

  const parsedCustom = parseCustomImageBootUri(raw);
  if (parsedCustom) {
    return {
      isTemplate: false,
      resolvedContainerImage: parsedCustom.baseImage,
      customContainerImage: parsedCustom.baseImage.startsWith("vultr-os:")
        ? null
        : parsedCustom.baseImage,
      hfRepo: parsedCustom.customHfRepo,
      modelLocalDir: parsedCustom.customHfRepo
        ? `/workspace/models/${parsedCustom.customHfRepo}`
        : null,
    };
  }

  return {
    isTemplate: false,
    resolvedContainerImage: raw,
    customContainerImage:
      raw && !raw.startsWith("vultr-os:") ? raw : null,
    hfRepo: null,
    modelLocalDir: null,
  };
}

export function normalizeRentalBootSpec(params: {
  dockerImage: string;
  hfRepo?: string | null;
  provider: "vast" | "vultr";
  defaultVastImage: string;
  defaultVultrImage: string;
}): {
  valid: boolean;
  storedDockerImage?: string;
  error?: string;
} {
  const rawImg = (params.dockerImage || params.defaultVastImage).trim();
  const explicitHf = params.hfRepo && params.hfRepo.trim() ? params.hfRepo.trim() : null;

  let validatedExplicitHf: string | null = null;
  if (explicitHf) {
    const hfCheck = validateHuggingFaceRepoId(explicitHf);
    if (!hfCheck.valid || !hfCheck.repoId) {
      return { valid: false, error: hfCheck.error ?? "Invalid Hugging Face repo ID." };
    }
    validatedExplicitHf = hfCheck.repoId;
  }

  if (rawImg.startsWith(TEMPLATE_URI_PREFIX)) {
    const parsed = parseTemplateImageUri(rawImg);
    if (!parsed) {
      return {
        valid: false,
        error: "Invalid AI stack template or Hugging Face model URI.",
      };
    }
    const mergedHf = validatedExplicitHf ?? parsed.customHfRepo;
    const stored = buildTemplateImageUri(
      parsed.template.id,
      parsed.modelChoice.id,
      mergedHf
    );
    return { valid: true, storedDockerImage: stored };
  }

  if (rawImg.startsWith(CUSTOM_IMAGE_URI_PREFIX)) {
    const parsedCustom = parseCustomImageBootUri(rawImg);
    if (!parsedCustom) {
      return {
        valid: false,
        error: "Invalid custom container image or Hugging Face repo specification.",
      };
    }
    const mergedHf = validatedExplicitHf ?? parsedCustom.customHfRepo;
    const baseForProvider =
      params.provider === "vultr" &&
      parsedCustom.baseImage === params.defaultVastImage
        ? params.defaultVultrImage
        : parsedCustom.baseImage;
    return {
      valid: true,
      storedDockerImage: buildCustomImageBootUri(baseForProvider, mergedHf),
    };
  }

  const imgCheck = validateCustomDockerImageRef(rawImg);
  if (!imgCheck.valid || !imgCheck.image) {
    return { valid: false, error: imgCheck.error ?? "Invalid container image." };
  }

  const baseForProvider =
    params.provider === "vultr" && imgCheck.image === params.defaultVastImage
      ? params.defaultVultrImage
      : imgCheck.image;

  return {
    valid: true,
    storedDockerImage: buildCustomImageBootUri(baseForProvider, validatedExplicitHf),
  };
}

/**
 * Resolves concrete Hugging Face & Ollama model identifiers when modelChoice is "auto",
 * adapting deterministically to the rented node's total VRAM (or explicit customHfRepo).
 */
export function resolveConcreteStackModel(
  modelChoice: StackModelChoice,
  totalVramGb: number,
  customHfRepo?: string | null
): {
  label: string;
  hfRepo: string;
  ollamaTag: string;
  isAwq: boolean;
  isGptq: boolean;
} {
  if (customHfRepo && customHfRepo.trim()) {
    const hfCheck = validateHuggingFaceRepoId(customHfRepo);
    const cleanRepo = hfCheck.valid && hfCheck.repoId ? hfCheck.repoId : customHfRepo.trim();
    const lower = cleanRepo.toLowerCase();
    return {
      label: cleanRepo,
      hfRepo: cleanRepo,
      ollamaTag: "llama3.1:8b",
      isAwq: lower.includes("awq"),
      isGptq: lower.includes("gptq"),
    };
  }

  if (modelChoice.id !== "auto") {
    const lower = modelChoice.hfRepo.toLowerCase();
    return {
      label: modelChoice.label,
      hfRepo: modelChoice.hfRepo,
      ollamaTag: modelChoice.ollamaTag,
      isAwq: lower.includes("awq"),
      isGptq: lower.includes("gptq"),
    };
  }

  if (totalVramGb >= 70) {
    return {
      label: "Llama 3.3 70B Instruct (AWQ)",
      hfRepo: "casperhansen/llama-3.3-70b-instruct-awq",
      ollamaTag: "llama3.3:70b",
      isAwq: true,
      isGptq: false,
    };
  }
  if (totalVramGb >= 32) {
    return {
      label: "Qwen 2.5 Coder 32B Instruct (AWQ)",
      hfRepo: "Qwen/Qwen2.5-Coder-32B-Instruct-AWQ",
      ollamaTag: "qwen2.5-coder:32b",
      isAwq: true,
      isGptq: false,
    };
  }
  if (totalVramGb >= 22) {
    return {
      label: "Qwen 2.5 Coder 14B Instruct (AWQ)",
      hfRepo: "Qwen/Qwen2.5-Coder-14B-Instruct-AWQ",
      ollamaTag: "qwen2.5-coder:14b",
      isAwq: true,
      isGptq: false,
    };
  }
  return {
    label: "Llama 3.1 8B Instruct",
    hfRepo: "unsloth/Meta-Llama-3.1-8B-Instruct",
    ollamaTag: "llama3.1:8b",
    isAwq: false,
    isGptq: false,
  };
}

/**
 * Deterministically derives a non-guessable per-rental API key from server secret + rentalCode
 * without storing an extra column in the database.
 */
export function deriveRentalStackApiKey(
  rentalCode: string,
  secretKeyMaterial: string
): string {
  const seed = secretKeyMaterial || "veyoph-stack-default-seed";
  const macHex = bytesToHex(
    sha256(
      utf8ToBytes(
        `veyoph-stack-token-v1:${seed.length}:${seed}:${rentalCode.trim().toUpperCase()}`
      )
    )
  ).slice(0, 24);
  return `sk-veyoph-${macHex}`;
}

function longOpt(name: string): string {
  return `${"-"}${"-"}${name}`;
}

/**
 * Generates a base64-encoded, shell-injection-safe background Hugging Face weight
 * auto-pull script using `huggingface_hub` + Rust `hf_transfer` into `/workspace/models/<owner>/<repo>`.
 */
export function buildHfAutoPullShell(rawHfRepo: string): string {
  const check = validateHuggingFaceRepoId(rawHfRepo);
  if (!check.valid || !check.repoId || !check.modelDir) {
    throw new Error(check.error ?? "Invalid Hugging Face repository ID.");
  }

  const pyScript = Buffer.from(
    [
      "import os, subprocess, sys",
      `repo_id = ${JSON.stringify(check.repoId)}`,
      `target_dir = ${JSON.stringify(check.modelDir)}`,
      "os.makedirs(target_dir, exist_ok=True)",
      "try:",
      "    import huggingface_hub",
      "except ImportError:",
      '    subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "huggingface_hub", "hf_transfer"])',
      "    import huggingface_hub",
      'os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"',
      'print("Veyoph HF Auto-Pull starting:", repo_id, "->", target_dir, flush=True)',
      "path = huggingface_hub.snapshot_download(repo_id=repo_id, local_dir=target_dir)",
      'with open(os.path.join(target_dir, ".veyoph_ready"), "w") as f:',
      '    f.write(repo_id + "\\n")',
      'print("Veyoph HF Auto-Pull complete:", path, flush=True)',
    ].join("\n") + "\n",
    "utf8"
  ).toString("base64");

  return [
    "mkdir -p /workspace/models",
    `echo '${pyScript}' | base64 -d > /workspace/veyoph_hf_pull.py`,
    "nohup python3 /workspace/veyoph_hf_pull.py > /workspace/veyoph-hf-pull.log 2>&1 &",
  ].join(" && ");
}

/**
 * Builds the non-blocking shell bootstrap payload appended after SSH authorized_keys injection
 * on Vast.ai containers (`isDockerHost = false`) or Vultr Ubuntu CUDA VMs (`isDockerHost = true`).
 */
export function buildTemplateBootstrapShell(params: {
  template: AiStackTemplate;
  modelChoice: StackModelChoice;
  customHfRepo?: string | null;
  gpuCount: number;
  totalVramGb: number;
  apiKey: string;
  isDockerHost: boolean;
}): string {
  const {
    template,
    modelChoice,
    customHfRepo,
    gpuCount,
    totalVramGb,
    apiKey,
    isDockerHost,
  } = params;
  const tp = Math.max(1, gpuCount);
  const resolved = resolveConcreteStackModel(
    modelChoice,
    totalVramGb,
    customHfRepo
  );
  const logFile = "/workspace/veyoph-stack.log";
  const optionalHfPull =
    customHfRepo && customHfRepo.trim()
      ? ` && ${buildHfAutoPullShell(customHfRepo)}`
      : "";

  if (template.id === "pytorch-ssh") {
    return `mkdir -p /workspace && echo "Veyoph PyTorch CUDA ready" > ${logFile}${optionalHfPull}`;
  }

  if (template.id === "vllm-openai") {
    const quantArg = resolved.isAwq
      ? ` ${longOpt("quantization")} awq`
      : resolved.isGptq
        ? ` ${longOpt("quantization")} gptq`
        : "";
    const serveCmd = `VLLM_API_KEY='${apiKey}' python3 -m vllm.entrypoints.openai.api_server ${longOpt("model")} '${resolved.hfRepo}' ${longOpt("host")} 0.0.0.0 ${longOpt("port")} 8000 ${longOpt("tensor-parallel-size")} ${tp} ${longOpt("max-model-len")} 16384 ${longOpt("gpu-memory-utilization")} 0.90${quantArg}`;

    if (isDockerHost) {
      return [
        "mkdir -p /workspace",
        `(command -v ufw >/dev/null 2>&1 && ufw allow 8000/tcp || true)`,
        `nohup docker run -d ${longOpt("gpus")} all ${longOpt("restart")} unless-stopped ${longOpt("ipc")}=host -p 8000:8000 -v /workspace:/root/.cache/huggingface -e VLLM_API_KEY='${apiKey}' vllm/vllm-openai:latest ${longOpt("model")} '${resolved.hfRepo}' ${longOpt("host")} 0.0.0.0 ${longOpt("port")} 8000 ${longOpt("tensor-parallel-size")} ${tp} ${longOpt("max-model-len")} 16384 ${longOpt("gpu-memory-utilization")} 0.90${quantArg} > ${logFile} 2>&1 &`,
      ].join(" && ");
    }
    return `mkdir -p /workspace && nohup bash -c "${serveCmd}" > ${logFile} 2>&1 &`;
  }

  if (template.id === "sglang-router") {
    const serveCmd = `python3 -m sglang.launch_server ${longOpt("model-path")} '${resolved.hfRepo}' ${longOpt("host")} 0.0.0.0 ${longOpt("port")} 30000 ${longOpt("tp")} ${tp} ${longOpt("api-key")} '${apiKey}'`;
    if (isDockerHost) {
      return [
        "mkdir -p /workspace",
        `(command -v ufw >/dev/null 2>&1 && ufw allow 30000/tcp || true)`,
        `nohup docker run -d ${longOpt("gpus")} all ${longOpt("restart")} unless-stopped ${longOpt("shm-size")} 16g -p 30000:30000 -v /workspace:/root/.cache/huggingface lmsysorg/sglang:latest ${serveCmd} > ${logFile} 2>&1 &`,
      ].join(" && ");
    }
    return `mkdir -p /workspace && nohup bash -c "${serveCmd}" > ${logFile} 2>&1 &`;
  }

  if (template.id === "ollama-webui") {
    if (isDockerHost) {
      return (
        [
          "mkdir -p /workspace/ollama /workspace/open-webui",
          `nohup bash -c "docker run -d ${longOpt("gpus")} all ${longOpt("restart")} unless-stopped -p 127.0.0.1:11434:11434 -v /workspace/ollama:/root/.ollama ${longOpt("name")} veyoph-ollama ollama/ollama:latest && sleep 6 && docker exec veyoph-ollama ollama pull '${resolved.ollamaTag}' && docker run -d ${longOpt("network")} host ${longOpt("restart")} unless-stopped -e PORT=3000 -e HOST=127.0.0.1 -e OLLAMA_BASE_URL=http://127.0.0.1:11434 -v /workspace/open-webui:/app/backend/data ${longOpt("name")} veyoph-webui ghcr.io/open-webui/open-webui:main" > ${logFile} 2>&1 &`,
        ].join(" && ") + optionalHfPull
      );
    }
    return (
      [
        "mkdir -p /workspace",
        `nohup bash -c "curl -fsSL https://ollama.com/install.sh | sh && OLLAMA_HOST=127.0.0.1:11434 ollama serve >/workspace/ollama.log 2>&1 & sleep 5 && OLLAMA_HOST=127.0.0.1:11434 ollama pull '${resolved.ollamaTag}' & pip install -q open-webui && HOST=127.0.0.1 PORT=3000 OLLAMA_BASE_URL=http://127.0.0.1:11434 open-webui serve" > ${logFile} 2>&1 &`,
      ].join(" && ") + optionalHfPull
    );
  }

  if (template.id === "comfyui-flux") {
    const comfyScript = [
      "mkdir -p /workspace",
      "cd /workspace",
      "if [ ! -d /workspace/ComfyUI ]; then git clone https://github.com/comfyanonymous/ComfyUI.git /workspace/ComfyUI; fi",
      "cd /workspace/ComfyUI",
      "pip install -q -r requirements.txt",
      "mkdir -p custom_nodes models/checkpoints",
      "if [ ! -d custom_nodes/ComfyUI-Manager ]; then git clone https://github.com/ltdrdata/ComfyUI-Manager.git custom_nodes/ComfyUI-Manager; fi",
      `(if [ ! -f models/checkpoints/flux1-schnell-fp8.safetensors ]; then curl -L -s -o models/checkpoints/flux1-schnell-fp8.safetensors https://huggingface.co/Comfy-Org/flux1-schnell/resolve/main/flux1-schnell-fp8.safetensors & fi)`,
      `python3 main.py ${longOpt("listen")} 127.0.0.1 ${longOpt("port")} 8188`,
    ].join(" && ");

    if (isDockerHost) {
      return `mkdir -p /workspace && nohup docker run -d ${longOpt("gpus")} all ${longOpt("network")} host ${longOpt("restart")} unless-stopped -v /workspace:/workspace pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel bash -c "${comfyScript}" > ${logFile} 2>&1 &${optionalHfPull}`;
    }
    return `nohup bash -c "${comfyScript}" > ${logFile} 2>&1 &${optionalHfPull}`;
  }

  if (template.id === "jupyter-unsloth") {
    const starterPy = Buffer.from(
      [
        "from unsloth import FastLanguageModel",
        `model_name = "${resolved.hfRepo}"`,
        "model, tokenizer = FastLanguageModel.from_pretrained(model_name=model_name, max_seq_length=4096, load_in_4bit=True)",
        "model = FastLanguageModel.get_peft_model(model, r=16, target_modules=['q_proj','k_proj','v_proj','o_proj','gate_proj','up_proj','down_proj'])",
        "print('Ready for LoRA fine-tuning:', model_name)",
      ].join("\n") + "\n",
      "utf8"
    ).toString("base64");

    const jupCmd = [
      "mkdir -p /workspace",
      `echo '${starterPy}' | base64 -d > /workspace/train_lora_quickstart.py`,
      "pip install -q jupyterlab unsloth trl peft accelerate bitsandbytes datasets",
      `jupyter lab ${longOpt("ip")}=0.0.0.0 ${longOpt("port")}=8888 ${longOpt("no-browser")} ${longOpt("allow-root")} ${longOpt("ServerApp.token")}='${apiKey}' ${longOpt("ServerApp.notebook_dir")}=/workspace`,
    ].join(" && ");

    if (isDockerHost) {
      return [
        "mkdir -p /workspace",
        `(command -v ufw >/dev/null 2>&1 && ufw allow 8888/tcp || true)`,
        `nohup docker run -d ${longOpt("gpus")} all ${longOpt("restart")} unless-stopped -p 8888:8888 -v /workspace:/workspace pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel bash -c "${jupCmd}" > ${logFile} 2>&1 &`,
      ].join(" && ") + optionalHfPull;
    }
    return `nohup bash -c "${jupCmd}" > ${logFile} 2>&1 &${optionalHfPull}`;
  }

  return `mkdir -p /workspace${optionalHfPull}`;
}

export interface RentalTemplateSessionView {
  templateId: AiTemplateId;
  templateName: string;
  shortName: string;
  categoryLabel: string;
  badge: string;
  modelId: StackModelChoiceId;
  modelLabel: string;
  resolvedModelRepo: string;
  servicePort: number | null;
  authMode: AiStackTemplate["authMode"];
  apiKey: string | null;
  sshTunnelCommand: string | null;
  localServiceUrl: string | null;
  publicServiceUrl: string | null;
  quickstartTitle: string;
  quickstartSnippet: string;
  logTailCommand: string;
}

export function buildRentalTemplateSessionView(params: {
  dockerImage: string;
  rentalCode: string;
  provider: "vast" | "vultr";
  gpuCount: number;
  vramPerGpuGb: number;
  sshHost: string | null;
  sshPort: number | null;
  mappedExternalUrl: string | null;
  secretKeyMaterial: string;
}): RentalTemplateSessionView | null {
  const parsed = parseTemplateImageUri(params.dockerImage);
  if (!parsed) return null;

  const { template, modelChoice, customHfRepo } = parsed;
  const totalVramGb = Math.max(8, params.gpuCount * params.vramPerGpuGb);
  const resolvedModel = resolveConcreteStackModel(
    modelChoice,
    totalVramGb,
    customHfRepo
  );

  const needsApiKey =
    template.authMode === "bearer_key" || template.authMode === "token_query";
  const apiKey = needsApiKey
    ? deriveRentalStackApiKey(params.rentalCode, params.secretKeyMaterial)
    : null;

  const port = template.servicePort;
  const sshPortPart =
    params.sshPort && params.sshPort !== 22 ? ` -p ${params.sshPort}` : "";

  const sshTunnelCommand =
    port && params.sshHost
      ? `ssh -N -L ${port}:127.0.0.1:${port} root@${params.sshHost}${sshPortPart}`
      : null;

  let localServiceUrl: string | null = null;
  if (port) {
    if (template.id === "vllm-openai" || template.id === "sglang-router") {
      localServiceUrl = `http://localhost:${port}/v1`;
    } else if (template.id === "jupyter-unsloth" && apiKey) {
      localServiceUrl = `http://localhost:${port}/lab?token=${apiKey}`;
    } else {
      localServiceUrl = `http://localhost:${port}`;
    }
  }

  let publicServiceUrl: string | null = null;
  if (port && needsApiKey) {
    if (params.mappedExternalUrl) {
      publicServiceUrl =
        template.id === "jupyter-unsloth" && apiKey
          ? `${params.mappedExternalUrl.replace(/\/$/, "")}/lab?token=${apiKey}`
          : `${params.mappedExternalUrl.replace(/\/$/, "")}/v1`;
    } else if (params.provider === "vultr" && params.sshHost) {
      publicServiceUrl =
        template.id === "jupyter-unsloth" && apiKey
          ? `http://${params.sshHost}:${port}/lab?token=${apiKey}`
          : `http://${params.sshHost}:${port}/v1`;
    }
  }

  const targetBaseUrl = publicServiceUrl || localServiceUrl || "http://localhost:8000/v1";

  let quickstartTitle = "Quickstart";
  let quickstartSnippet = "ssh root@<host>";

  if (template.id === "vllm-openai" || template.id === "sglang-router") {
    quickstartTitle = "OpenAI Python SDK (Drop-In Private Endpoint)";
    quickstartSnippet = [
      "from openai import OpenAI",
      "",
      `client = OpenAI(base_url="${targetBaseUrl}", api_key="${apiKey}")`,
      "resp = client.chat.completions.create(",
      `    model="${resolvedModel.hfRepo}",`,
      '    messages=[{"role": "user", "content": "Write a fast matrix kernel in Triton."}],',
      ")",
      "print(resp.choices[0].message.content)",
    ].join("\n");
  } else if (template.id === "ollama-webui") {
    quickstartTitle = "Open WebUI & Local Ollama API (After Starting SSH Tunnel)";
    quickstartSnippet = [
      "# 1. Run the SSH tunnel command above in a terminal, then open in browser:",
      "http://localhost:3000",
      "",
      "# Optional: forward Ollama REST port 11434 for Cursor / local tools:",
      params.sshHost
        ? `ssh -N -L 3000:127.0.0.1:3000 -L 11434:127.0.0.1:11434 root@${params.sshHost}${sshPortPart}`
        : "ssh -N -L 3000:127.0.0.1:3000 -L 11434:127.0.0.1:11434 root@<host>",
    ].join("\n");
  } else if (template.id === "comfyui-flux") {
    quickstartTitle = "Open Private ComfyUI Studio";
    quickstartSnippet = [
      "# 1. Run the SSH tunnel command above on your machine",
      "# 2. Open ComfyUI visual node editor in your browser:",
      "http://localhost:8188",
    ].join("\n");
  } else if (template.id === "jupyter-unsloth") {
    quickstartTitle = "Launch JupyterLab + Unsloth LoRA Starter";
    quickstartSnippet = [
      publicServiceUrl
        ? `# Direct authenticated JupyterLab URL:\n${publicServiceUrl}`
        : `# Run the SSH tunnel above, then open:\n${localServiceUrl}`,
      "",
      "# Inside JupyterLab, open: /workspace/train_lora_quickstart.py",
    ].join("\n");
  }

  return {
    templateId: template.id,
    templateName: template.name,
    shortName: template.shortName,
    categoryLabel: template.categoryLabel,
    badge: template.badge,
    modelId: modelChoice.id,
    modelLabel: resolvedModel.label,
    resolvedModelRepo: resolvedModel.hfRepo,
    servicePort: port,
    authMode: template.authMode,
    apiKey,
    sshTunnelCommand,
    localServiceUrl,
    publicServiceUrl,
    quickstartTitle,
    quickstartSnippet,
    logTailCommand: "tail -f /workspace/veyoph-stack.log",
  };
}

/**
 * Recommends the best 1-click template + model choice when handing off from /size!
 */
export function recommendTemplateFromSizer(params: {
  presetId: string;
  workload: "inference" | "lora_finetune" | "full_finetune";
}): {
  templateId: AiTemplateId;
  modelChoiceId: StackModelChoiceId;
} {
  if (params.presetId === "flux-1-dev") {
    return { templateId: "comfyui-flux", modelChoiceId: "flux-1-dev" };
  }
  if (params.workload === "full_finetune") {
    return { templateId: "pytorch-ssh", modelChoiceId: "auto" };
  }

  const validModelIds = new Set<string>(STACK_MODEL_CHOICES.map((m) => m.id));
  const modelChoiceId: StackModelChoiceId = validModelIds.has(params.presetId)
    ? (params.presetId as StackModelChoiceId)
    : "auto";

  if (params.workload === "lora_finetune") {
    return { templateId: "jupyter-unsloth", modelChoiceId };
  }
  return { templateId: "vllm-openai", modelChoiceId };
}
