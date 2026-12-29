import type { VastRuntype } from "@/lib/db/repository";
import {
  buildHfAutoPullShell,
  buildTemplateBootstrapShell,
  parseCustomImageBootUri,
  parseTemplateImageUri,
} from "@/lib/rentals/ai-templates";

const VAST_API_BASE = "https://console.vast.ai/api/v0";

export interface VastImagePreset {
  id: string;
  label: string;
  image: string;
  defaultRuntype: VastRuntype;
  description: string;
}

export const VAST_IMAGE_PRESETS: readonly VastImagePreset[] = [
  {
    id: "pytorch_cuda124",
    label: "PyTorch 2.5 · CUDA 12.4 Devel",
    image: "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel",
    defaultRuntype: "ssh_direct",
    description: "Preloaded PyTorch 2.5.1, CUDA 12.4, cuDNN 9, and direct SSH access.",
  },
  {
    id: "vllm_openai",
    label: "vLLM OpenAI Server · Latest",
    image: "vllm/vllm-openai:latest",
    defaultRuntype: "ssh_direct",
    description: "High-throughput OpenAI-compatible LLM serving engine with SSH.",
  },
  {
    id: "ubuntu_cuda124",
    label: "Ubuntu 22.04 · CUDA 12.4 Clean",
    image: "nvidia/cuda:12.4.1-devel-ubuntu22.04",
    defaultRuntype: "ssh_direct",
    description: "Minimal Nvidia CUDA 12.4 development environment on Ubuntu 22.04.",
  },
] as const;

const SSH_PUBKEY_RE =
  /^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp256|ecdsa-sha2-nistp384|ecdsa-sha2-nistp521)\s+[A-Za-z0-9+/=]{32,}(?:\s+[A-Za-z0-9._@+-]{1,120})?$/;

export function validateSshPublicKey(raw: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      error: "Provide an OpenSSH public key (ssh-ed25519 or ssh-rsa) or generate one in browser.",
    };
  }
  if (/[\r\n'"`$;|&<>\\]/.test(trimmed)) {
    return {
      valid: false,
      error: "SSH public key contains invalid control or shell characters.",
    };
  }
  if (trimmed.length > 1200) {
    return {
      valid: false,
      error: "SSH public key exceeds maximum supported length.",
    };
  }
  if (!SSH_PUBKEY_RE.test(trimmed)) {
    return {
      valid: false,
      error: "Invalid SSH public key format. Expected ssh-ed25519 AAAA... or ssh-rsa AAAA...",
    };
  }
  return { valid: true, normalized: trimmed };
}

export function buildSafeAuthorizedKeysOnstart(normalizedSshPubKey: string): string {
  const b64 = Buffer.from(`${normalizedSshPubKey}\n`, "utf8").toString("base64");
  return `mkdir -p /root/.ssh && chmod 700 /root/.ssh && echo '${b64}' | base64 -d >> /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys`;
}

export interface ProvisionVastInput {
  apiKey: string;
  vastAskId: string;
  dockerImage: string;
  diskGb: number;
  runtype: VastRuntype;
  sshPublicKey: string;
  rentalCode: string;
  gpuCount?: number;
  vramPerGpuGb?: number;
  stackApiKey?: string;
}

export interface ProvisionVastOutput {
  ok: boolean;
  instanceId?: string;
  errorCode?: string;
  errorMessage?: string;
}

export interface InspectVastOutput {
  ok: boolean;
  actualStatus: string | null;
  sshHost: string | null;
  sshPort: number | null;
  jupyterUrl: string | null;
  errorMessage?: string;
}

export interface VastGatewayAdapter {
  provisionInstance(input: ProvisionVastInput): Promise<ProvisionVastOutput>;
  inspectInstance(params: { apiKey: string; instanceId: string }): Promise<InspectVastOutput>;
  destroyInstance(params: { apiKey: string; instanceId: string }): Promise<{ ok: boolean; errorMessage?: string }>;
}

function extractDirectSshEndpoint(inst: Record<string, unknown>): {
  sshHost: string | null;
  sshPort: number | null;
} {
  const publicIp = typeof inst.public_ipaddr === "string" ? inst.public_ipaddr.trim() : "";
  const ports = inst.ports as Record<string, Array<{ HostPort?: string | number }>> | undefined;
  const tcp22 = ports?.["22/tcp"]?.[0]?.HostPort;
  if (publicIp && tcp22 !== undefined && Number(tcp22) > 0) {
    return {
      sshHost: publicIp,
      sshPort: Number(tcp22),
    };
  }

  const proxyHost = typeof inst.ssh_host === "string" ? inst.ssh_host.trim() : "";
  const proxyPort =
    typeof inst.ssh_port === "number"
      ? inst.ssh_port
      : typeof inst.ssh_port === "string"
        ? Number(inst.ssh_port)
        : 0;

  if (proxyHost && proxyPort > 0) {
    return {
      sshHost: proxyHost,
      sshPort: proxyPort,
    };
  }

  return { sshHost: null, sshPort: null };
}

class LiveVastGatewayAdapter implements VastGatewayAdapter {
  async provisionInstance(input: ProvisionVastInput): Promise<ProvisionVastOutput> {
    const cleanAskId = input.vastAskId.trim();
    if (!/^\d+$/.test(cleanAskId)) {
      return {
        ok: false,
        errorCode: "INVALID_VAST_ASK_ID",
        errorMessage: "Vast.ai offer ask ID must be numeric.",
      };
    }

    const keyCheck = validateSshPublicKey(input.sshPublicKey);
    if (!keyCheck.valid || !keyCheck.normalized) {
      return {
        ok: false,
        errorCode: "INVALID_SSH_KEY",
        errorMessage: keyCheck.error || "Invalid SSH public key.",
      };
    }

    const sshOnstart = buildSafeAuthorizedKeysOnstart(keyCheck.normalized);
    const parsedTpl = parseTemplateImageUri(input.dockerImage);
    const parsedCustom = parseCustomImageBootUri(input.dockerImage);
    const effectiveDockerImage = parsedTpl
      ? parsedTpl.template.vastDockerImage
      : parsedCustom
        ? parsedCustom.baseImage
        : input.dockerImage;

    const gpuCount = Math.max(1, input.gpuCount ?? 1);
    const totalVramGb = gpuCount * Math.max(8, input.vramPerGpuGb ?? 24);
    const stackOnstart = parsedTpl
      ? buildTemplateBootstrapShell({
          template: parsedTpl.template,
          modelChoice: parsedTpl.modelChoice,
          customHfRepo: parsedTpl.customHfRepo,
          gpuCount,
          totalVramGb,
          apiKey: input.stackApiKey || `sk-veyoph-${input.rentalCode.toLowerCase()}`,
          isDockerHost: false,
        })
      : parsedCustom?.customHfRepo
        ? buildHfAutoPullShell(parsedCustom.customHfRepo)
        : "";
    const onstart = stackOnstart ? `${sshOnstart} && ${stackOnstart}` : sshOnstart;

    const envPorts: Record<string, string> = {};
    if (
      parsedTpl?.template.servicePort &&
      (parsedTpl.template.authMode === "bearer_key" ||
        parsedTpl.template.authMode === "token_query")
    ) {
      const p = parsedTpl.template.servicePort;
      envPorts[`-p ${p}:${p}`] = "1";
    }

    try {
      const requestBody: Record<string, unknown> = {
        client_id: "me",
        image: effectiveDockerImage,
        disk: input.diskGb,
        runtype: input.runtype,
        label: `veyoph-${input.rentalCode.toLowerCase()}`,
        target_state: "running",
        cancel_unavail: true,
        onstart,
      };
      if (Object.keys(envPorts).length > 0) {
        requestBody.env = envPorts;
      }

      const res = await fetch(`${VAST_API_BASE}/asks/${cleanAskId}/`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${input.apiKey.trim()}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(15_000),
      });

      const rawText = await res.text();
      let payload: Record<string, unknown> = {};
      try {
        payload = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
      } catch {
        payload = {};
      }

      if (!res.ok || payload.success === false || !payload.new_contract) {
        const msg =
          typeof payload.msg === "string"
            ? payload.msg
            : typeof payload.error === "string"
              ? payload.error
              : `Vast.ai HTTP ${res.status}`;
        return {
          ok: false,
          errorCode: `VAST_CREATE_${res.status}`,
          errorMessage: msg,
        };
      }

      const instanceId = String(payload.new_contract);

      // Attach SSH public key via Vast's native instance SSH key endpoint as well
      try {
        await fetch(`${VAST_API_BASE}/instances/${encodeURIComponent(instanceId)}/ssh/`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${input.apiKey.trim()}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ ssh_key: keyCheck.normalized }),
          signal: AbortSignal.timeout(6_000),
        });
      } catch {
        // Non-fatal: key is also injected via base64 onstart into /root/.ssh/authorized_keys
      }

      return {
        ok: true,
        instanceId,
      };
    } catch (err) {
      return {
        ok: false,
        errorCode: "VAST_NETWORK_ERROR",
        errorMessage: err instanceof Error ? err.message : "Unable to reach Vast.ai API.",
      };
    }
  }

  async inspectInstance(params: {
    apiKey: string;
    instanceId: string;
  }): Promise<InspectVastOutput> {
    try {
      const res = await fetch(
        `${VAST_API_BASE}/instances/${encodeURIComponent(params.instanceId)}/`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${params.apiKey.trim()}`,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(10_000),
        }
      );

      if (!res.ok) {
        return {
          ok: false,
          actualStatus: null,
          sshHost: null,
          sshPort: null,
          jupyterUrl: null,
          errorMessage: `Vast.ai status HTTP ${res.status}`,
        };
      }

      const json = (await res.json()) as {
        instances?: Record<string, unknown> | Array<Record<string, unknown>>;
      };

      const inst = Array.isArray(json.instances)
        ? json.instances[0]
        : json.instances && typeof json.instances === "object"
          ? json.instances
          : (json as unknown as Record<string, unknown>);

      if (!inst) {
        return {
          ok: true,
          actualStatus: "terminated",
          sshHost: null,
          sshPort: null,
          jupyterUrl: null,
        };
      }

      const actualStatus =
        typeof inst.actual_status === "string"
          ? inst.actual_status
          : typeof inst.cur_state === "string"
            ? inst.cur_state
            : "loading";

      const { sshHost, sshPort } = extractDirectSshEndpoint(inst);

      let jupyterUrl: string | null = null;
      const publicIp = typeof inst.public_ipaddr === "string" ? inst.public_ipaddr.trim() : "";
      const ports = inst.ports as Record<string, Array<{ HostPort?: string | number }>> | undefined;
      const jupyterPort = ports?.["8080/tcp"]?.[0]?.HostPort;
      const jupyterToken = typeof inst.jupyter_token === "string" ? inst.jupyter_token : "";
      if (publicIp && jupyterPort) {
        jupyterUrl = jupyterToken
          ? `https://${publicIp}:${jupyterPort}/?token=${encodeURIComponent(jupyterToken)}`
          : `https://${publicIp}:${jupyterPort}/`;
      } else if (publicIp && ports) {
        for (const candidateKey of ["8000/tcp", "8888/tcp", "30000/tcp"]) {
          const hostPort = ports[candidateKey]?.[0]?.HostPort;
          if (hostPort !== undefined && Number(hostPort) > 0) {
            jupyterUrl = `http://${publicIp}:${Number(hostPort)}`;
            break;
          }
        }
      }

      return {
        ok: true,
        actualStatus,
        sshHost,
        sshPort,
        jupyterUrl,
      };
    } catch (err) {
      return {
        ok: false,
        actualStatus: null,
        sshHost: null,
        sshPort: null,
        jupyterUrl: null,
        errorMessage: err instanceof Error ? err.message : "Failed to inspect Vast.ai instance",
      };
    }
  }

  async destroyInstance(params: {
    apiKey: string;
    instanceId: string;
  }): Promise<{ ok: boolean; errorMessage?: string }> {
    try {
      const res = await fetch(
        `${VAST_API_BASE}/instances/${encodeURIComponent(params.instanceId)}/`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${params.apiKey.trim()}`,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(12_000),
        }
      );

      if (!res.ok && res.status !== 404) {
        return {
          ok: false,
          errorMessage: `Vast.ai DELETE returned HTTP ${res.status}`,
        };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        errorMessage: err instanceof Error ? err.message : "Failed to destroy Vast.ai instance",
      };
    }
  }
}

let activeVastAdapter: VastGatewayAdapter = new LiveVastGatewayAdapter();

export function getVastGatewayAdapter(): VastGatewayAdapter {
  return activeVastAdapter;
}

export function setVastGatewayAdapterForTesting(adapter: VastGatewayAdapter | null): void {
  activeVastAdapter = adapter ?? new LiveVastGatewayAdapter();
}
