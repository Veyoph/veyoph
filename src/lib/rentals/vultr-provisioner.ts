import type { VastRuntype } from "@/lib/db/repository";
import {
  buildHfAutoPullShell,
  buildTemplateBootstrapShell,
  parseCustomImageBootUri,
  parseTemplateImageUri,
  validateCustomDockerImageRef,
} from "@/lib/rentals/ai-templates";
import { validateSshPublicKey } from "@/lib/rentals/vast-provisioner";

const VULTR_API_BASE = "https://api.vultr.com/v2";

export interface VultrImagePreset {
  id: string;
  label: string;
  image: string;
  osId: number;
  defaultRuntype: VastRuntype;
  description: string;
}

export const VULTR_IMAGE_PRESETS: readonly VultrImagePreset[] = [
  {
    id: "vultr_ubuntu22_cuda124",
    label: "Ubuntu 22.04 LTS · Nvidia CUDA 12.4 + Docker",
    image: "vultr-os:1743:cuda12.4",
    osId: 1743,
    defaultRuntype: "ssh_direct",
    description:
      "Ubuntu 22.04 LTS x64 with Nvidia GPU driver stack, Docker Engine, and root SSH on port 22.",
  },
  {
    id: "vultr_ubuntu24_pytorch",
    label: "Ubuntu 24.04 LTS · PyTorch 2.5 + CUDA",
    image: "vultr-os:2284:pytorch2.5",
    osId: 2284,
    defaultRuntype: "ssh_direct",
    description:
      "Ubuntu 24.04 LTS x64 configured for PyTorch distributed training and direct root SSH.",
  },
  {
    id: "vultr_ubuntu22_vllm",
    label: "Ubuntu 22.04 LTS · vLLM Inference Ready",
    image: "vultr-os:1743:vllm",
    osId: 1743,
    defaultRuntype: "ssh_direct",
    description:
      "Ubuntu 22.04 LTS x64 tuned for vLLM OpenAI-compatible inference workloads over SSH.",
  },
] as const;

const REGION_LABEL_TO_CODE: Record<string, string> = {
  "new jersey": "ewr",
  ewr: "ewr",
  chicago: "ord",
  ord: "ord",
  dallas: "dfw",
  dfw: "dfw",
  seattle: "sea",
  sea: "sea",
  "los angeles": "lax",
  lax: "lax",
  atlanta: "atl",
  atl: "atl",
  "silicon valley": "sjc",
  sjc: "sjc",
  miami: "mia",
  mia: "mia",
  toronto: "yto",
  yto: "yto",
  london: "lhr",
  lhr: "lhr",
  manchester: "man",
  man: "man",
  amsterdam: "ams",
  ams: "ams",
  frankfurt: "fra",
  fra: "fra",
  paris: "cdg",
  cdg: "cdg",
  warsaw: "waw",
  waw: "waw",
  madrid: "mad",
  mad: "mad",
  stockholm: "sto",
  sto: "sto",
  tokyo: "nrt",
  nrt: "nrt",
  osaka: "itm",
  itm: "itm",
  seoul: "icn",
  icn: "icn",
  singapore: "sgp",
  sgp: "sgp",
  sydney: "syd",
  syd: "syd",
  melbourne: "mel",
  mel: "mel",
  bangalore: "blr",
  blr: "blr",
  "delhi ncr": "del",
  delhi: "del",
  del: "del",
  "sao paulo": "gru",
  gru: "gru",
};

export function resolveVultrRegionCodeFromLabel(regionLabel: string): string | null {
  const clean = regionLabel.trim().toLowerCase();
  if (!clean) return null;
  if (/^[a-z]{3}$/.test(clean)) return clean;

  for (const [needle, code] of Object.entries(REGION_LABEL_TO_CODE)) {
    if (clean.includes(needle)) {
      return code;
    }
  }
  return null;
}

export function resolveVultrOsId(imageRef: string): number {
  const parsedTpl = parseTemplateImageUri(imageRef);
  if (parsedTpl) {
    return parsedTpl.template.vultrOsId;
  }
  const parsedCustom = parseCustomImageBootUri(imageRef);
  const candidate = (parsedCustom ? parsedCustom.baseImage : imageRef).trim();
  const match = /^vultr-os:(\d+):/i.exec(candidate);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  return 1743; // Ubuntu 22.04 LTS x64 default
}

export function buildVultrCloudInitBase64(
  normalizedSshPubKey: string,
  imageRef: string,
  extra?: {
    gpuCount?: number;
    vramPerGpuGb?: number;
    stackApiKey?: string;
    rentalCode?: string;
  }
): string {
  const keyB64 = Buffer.from(`${normalizedSshPubKey}\n`, "utf8").toString("base64");
  const lines = [
    "#!/bin/bash",
    "set -e",
    "mkdir -p /root/.ssh",
    "chmod 700 /root/.ssh",
    `echo '${keyB64}' | base64 -d >> /root/.ssh/authorized_keys`,
    "sort -u /root/.ssh/authorized_keys -o /root/.ssh/authorized_keys || true",
    "chmod 600 /root/.ssh/authorized_keys",
  ];
  const parsedTpl = parseTemplateImageUri(imageRef);
  if (parsedTpl) {
    const gpuCount = Math.max(1, extra?.gpuCount ?? 1);
    const totalVramGb = gpuCount * Math.max(8, extra?.vramPerGpuGb ?? 24);
    lines.push(
      buildTemplateBootstrapShell({
        template: parsedTpl.template,
        modelChoice: parsedTpl.modelChoice,
        customHfRepo: parsedTpl.customHfRepo,
        gpuCount,
        totalVramGb,
        apiKey:
          extra?.stackApiKey ||
          `sk-veyoph-${(extra?.rentalCode || "node").toLowerCase()}`,
        isDockerHost: true,
      })
    );
  } else {
    const parsedCustom = parseCustomImageBootUri(imageRef);
    const baseImage = parsedCustom ? parsedCustom.baseImage : imageRef.trim();
    const imgCheck = validateCustomDockerImageRef(baseImage);
    if (!baseImage.startsWith("vultr-os:") && imgCheck.valid && imgCheck.image) {
      lines.push(
        `(command -v docker >/dev/null 2>&1 && nohup docker pull '${imgCheck.image}' >/var/log/veyoph-docker-pull.log 2>&1 &) || true`
      );
    }
    if (parsedCustom?.customHfRepo) {
      lines.push(buildHfAutoPullShell(parsedCustom.customHfRepo));
    }
  }
  return Buffer.from(lines.join("\n") + "\n", "utf8").toString("base64");
}

export interface ProvisionVultrInput {
  apiKey: string;
  planId: string;
  isBareMetal?: boolean;
  regionLabel: string;
  imageRef: string;
  sshPublicKey: string;
  rentalCode: string;
  gpuCount?: number;
  vramPerGpuGb?: number;
  stackApiKey?: string;
}

export interface ProvisionVultrOutput {
  ok: boolean;
  instanceId?: string;
  errorCode?: string;
  errorMessage?: string;
}

export interface InspectVultrOutput {
  ok: boolean;
  actualStatus: string | null;
  sshHost: string | null;
  sshPort: number | null;
  jupyterUrl: string | null;
  errorMessage?: string;
}

export interface VultrGatewayAdapter {
  provisionInstance(input: ProvisionVultrInput): Promise<ProvisionVultrOutput>;
  inspectInstance(params: { apiKey: string; instanceId: string }): Promise<InspectVultrOutput>;
  destroyInstance(params: {
    apiKey: string;
    instanceId: string;
    rentalCode?: string;
  }): Promise<{ ok: boolean; errorMessage?: string }>;
}

class LiveVultrGatewayAdapter implements VultrGatewayAdapter {
  private async ensureSshKeyId(
    apiKey: string,
    rentalCode: string,
    normalizedSshKey: string
  ): Promise<string | null> {
    const authHeaders = {
      Authorization: `Bearer ${apiKey.trim()}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    };

    try {
      const createRes = await fetch(`${VULTR_API_BASE}/ssh-keys`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          name: `veyoph-${rentalCode.toLowerCase()}`,
          ssh_key: normalizedSshKey,
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (createRes.ok) {
        const created = (await createRes.json()) as { ssh_key?: { id?: string } };
        if (created.ssh_key?.id) return created.ssh_key.id;
      }

      /* If identical SSH public key already exists on account, reuse its ID */
      const listRes = await fetch(`${VULTR_API_BASE}/ssh-keys?per_page=100`, {
        method: "GET",
        headers: authHeaders,
        signal: AbortSignal.timeout(8_000),
      });
      if (listRes.ok) {
        const listed = (await listRes.json()) as {
          ssh_keys?: Array<{ id?: string; ssh_key?: string }>;
        };
        const keyMaterial = normalizedSshKey.split(/\s+/).slice(0, 2).join(" ");
        const match = (listed.ssh_keys ?? []).find((k) =>
          (k.ssh_key || "").includes(keyMaterial)
        );
        if (match?.id) return match.id;
      }
    } catch {
      // Cloud-init user_data still injects authorized_keys
    }
    return null;
  }

  private async pickLivePlanRegion(
    apiKey: string,
    planId: string,
    isBareMetal: boolean,
    preferredCode: string | null
  ): Promise<string> {
    const endpoint = isBareMetal
      ? `${VULTR_API_BASE}/plans-metal?per_page=500`
      : `${VULTR_API_BASE}/plans?per_page=500`;
    try {
      const res = await fetch(endpoint, {
        headers: {
          Authorization: `Bearer ${apiKey.trim()}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(8_000),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          plans?: Array<{ id?: string; locations?: string[] }>;
          plans_metal?: Array<{ id?: string; locations?: string[] }>;
        };
        const list = isBareMetal ? (json.plans_metal ?? []) : (json.plans ?? []);
        const found = list.find((p) => p.id === planId);
        const locs = found?.locations ?? [];
        if (locs.length > 0) {
          if (preferredCode && locs.includes(preferredCode)) {
            return preferredCode;
          }
          return locs[0]!;
        }
      }
    } catch {
      // Fall back to preferredCode or ewr
    }
    return preferredCode || "ewr";
  }

  async provisionInstance(input: ProvisionVultrInput): Promise<ProvisionVultrOutput> {
    const cleanPlan = input.planId.trim();
    if (!/^[a-zA-Z0-9_-]{3,80}$/.test(cleanPlan)) {
      return {
        ok: false,
        errorCode: "INVALID_VULTR_PLAN_ID",
        errorMessage: "Invalid Vultr GPU plan identifier.",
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

    const isBareMetal = Boolean(input.isBareMetal || cleanPlan.startsWith("vbm-"));
    const preferredRegion = resolveVultrRegionCodeFromLabel(input.regionLabel);
    const region = await this.pickLivePlanRegion(
      input.apiKey,
      cleanPlan,
      isBareMetal,
      preferredRegion
    );
    const osId = resolveVultrOsId(input.imageRef);
    const userData = buildVultrCloudInitBase64(
      keyCheck.normalized,
      input.imageRef,
      {
        gpuCount: input.gpuCount,
        vramPerGpuGb: input.vramPerGpuGb,
        stackApiKey: input.stackApiKey,
        rentalCode: input.rentalCode,
      }
    );
    const sshKeyId = await this.ensureSshKeyId(
      input.apiKey,
      input.rentalCode,
      keyCheck.normalized
    );

    const endpoint = isBareMetal
      ? `${VULTR_API_BASE}/bare-metals`
      : `${VULTR_API_BASE}/instances`;

    const payloadBody: Record<string, unknown> = {
      region,
      plan: cleanPlan,
      os_id: osId,
      label: `veyoph-${input.rentalCode.toLowerCase()}`,
      hostname: `veyoph-${input.rentalCode.toLowerCase()}`,
      user_data: userData,
      backups: "disabled",
    };
    if (sshKeyId) {
      payloadBody.sshkey_id = [sshKeyId];
    }

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${input.apiKey.trim()}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payloadBody),
        signal: AbortSignal.timeout(20_000),
      });

      const rawText = await res.text();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
      } catch {
        parsed = {};
      }

      const createdObj = (isBareMetal ? parsed.bare_metal : parsed.instance) as
        | { id?: string }
        | undefined;

      if (!res.ok || !createdObj?.id) {
        const msg =
          typeof parsed.error === "string"
            ? parsed.error
            : `Vultr API HTTP ${res.status}`;
        return {
          ok: false,
          errorCode: `VULTR_CREATE_${res.status}`,
          errorMessage: msg,
        };
      }

      const instanceId = isBareMetal ? `bm:${createdObj.id}` : String(createdObj.id);
      return {
        ok: true,
        instanceId,
      };
    } catch (err) {
      return {
        ok: false,
        errorCode: "VULTR_NETWORK_ERROR",
        errorMessage:
          err instanceof Error ? err.message : "Unable to reach Vultr API v2.",
      };
    }
  }

  async inspectInstance(params: {
    apiKey: string;
    instanceId: string;
  }): Promise<InspectVultrOutput> {
    const isBareMetal = params.instanceId.startsWith("bm:");
    const rawId = isBareMetal ? params.instanceId.slice(3) : params.instanceId;
    const endpoint = isBareMetal
      ? `${VULTR_API_BASE}/bare-metals/${encodeURIComponent(rawId)}`
      : `${VULTR_API_BASE}/instances/${encodeURIComponent(rawId)}`;

    try {
      const res = await fetch(endpoint, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${params.apiKey.trim()}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(10_000),
      });

      if (res.status === 404) {
        return {
          ok: true,
          actualStatus: "terminated",
          sshHost: null,
          sshPort: null,
          jupyterUrl: null,
        };
      }

      if (!res.ok) {
        return {
          ok: false,
          actualStatus: null,
          sshHost: null,
          sshPort: null,
          jupyterUrl: null,
          errorMessage: `Vultr status HTTP ${res.status}`,
        };
      }

      const json = (await res.json()) as {
        instance?: Record<string, unknown>;
        bare_metal?: Record<string, unknown>;
      };
      const inst = isBareMetal ? json.bare_metal : json.instance;
      if (!inst) {
        return {
          ok: true,
          actualStatus: "terminated",
          sshHost: null,
          sshPort: null,
          jupyterUrl: null,
        };
      }

      const rawStatus = typeof inst.status === "string" ? inst.status : "pending";
      const powerStatus =
        typeof inst.power_status === "string" ? inst.power_status : "running";
      const serverStatus =
        typeof inst.server_status === "string" ? inst.server_status : "ok";
      const mainIp =
        typeof inst.main_ip === "string" &&
        inst.main_ip.trim() !== "" &&
        inst.main_ip.trim() !== "0.0.0.0"
          ? inst.main_ip.trim()
          : null;

      let actualStatus = "loading";
      if (rawStatus === "active") {
        if (powerStatus === "stopped") {
          actualStatus = "stopped";
        } else if (mainIp && (isBareMetal || serverStatus === "ok" || serverStatus === "none")) {
          actualStatus = "running";
        } else {
          actualStatus = "installingbooting";
        }
      } else if (rawStatus === "halted" || rawStatus === "suspended") {
        actualStatus = "stopped";
      }

      return {
        ok: true,
        actualStatus,
        sshHost: mainIp,
        sshPort: mainIp ? 22 : null,
        jupyterUrl: null,
      };
    } catch (err) {
      return {
        ok: false,
        actualStatus: null,
        sshHost: null,
        sshPort: null,
        jupyterUrl: null,
        errorMessage:
          err instanceof Error ? err.message : "Failed to inspect Vultr instance.",
      };
    }
  }

  async destroyInstance(params: {
    apiKey: string;
    instanceId: string;
    rentalCode?: string;
  }): Promise<{ ok: boolean; errorMessage?: string }> {
    const isBareMetal = params.instanceId.startsWith("bm:");
    const rawId = isBareMetal ? params.instanceId.slice(3) : params.instanceId;
    const endpoint = isBareMetal
      ? `${VULTR_API_BASE}/bare-metals/${encodeURIComponent(rawId)}`
      : `${VULTR_API_BASE}/instances/${encodeURIComponent(rawId)}`;

    try {
      const res = await fetch(endpoint, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${params.apiKey.trim()}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(12_000),
      });

      if (!res.ok && res.status !== 404 && res.status !== 204) {
        return {
          ok: false,
          errorMessage: `Vultr DELETE returned HTTP ${res.status}`,
        };
      }

      /* Best-effort cleanup of ephemeral SSH key created for this rental */
      if (params.rentalCode) {
        try {
          const targetName = `veyoph-${params.rentalCode.toLowerCase()}`;
          const listRes = await fetch(`${VULTR_API_BASE}/ssh-keys?per_page=100`, {
            method: "GET",
            headers: {
              Authorization: `Bearer ${params.apiKey.trim()}`,
              Accept: "application/json",
            },
            signal: AbortSignal.timeout(6_000),
          });
          if (listRes.ok) {
            const listed = (await listRes.json()) as {
              ssh_keys?: Array<{ id?: string; name?: string }>;
            };
            const matched = (listed.ssh_keys ?? []).find(
              (k) => k.name === targetName && k.id
            );
            if (matched?.id) {
              await fetch(
                `${VULTR_API_BASE}/ssh-keys/${encodeURIComponent(matched.id)}`,
                {
                  method: "DELETE",
                  headers: { Authorization: `Bearer ${params.apiKey.trim()}` },
                  signal: AbortSignal.timeout(5_000),
                }
              );
            }
          }
        } catch {
          // Non-fatal cleanup
        }
      }

      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        errorMessage:
          err instanceof Error ? err.message : "Failed to destroy Vultr instance.",
      };
    }
  }
}

export interface VultrPoolHealth {
  ready: boolean;
  status: "ready" | "ip_or_auth_blocked" | "low_credit" | "network_error" | "unconfigured";
  availableCreditUsd: number | null;
}

let cachedVultrHealth: { expiresAtMs: number; keyPrefix: string; value: VultrPoolHealth } | null =
  null;

export async function probeVultrPoolHealth(apiKey: string): Promise<VultrPoolHealth> {
  const cleanKey = apiKey.trim();
  if (cleanKey.length < 10) {
    return { ready: false, status: "unconfigured", availableCreditUsd: null };
  }
  if (process.env.NODE_ENV === "test") {
    return { ready: true, status: "ready", availableCreditUsd: 1000 };
  }

  const keyPrefix = cleanKey.slice(0, 8);
  if (
    cachedVultrHealth &&
    cachedVultrHealth.keyPrefix === keyPrefix &&
    Date.now() < cachedVultrHealth.expiresAtMs
  ) {
    return cachedVultrHealth.value;
  }

  try {
    const res = await fetch(`${VULTR_API_BASE}/account`, {
      headers: {
        Authorization: `Bearer ${cleanKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });

    if (res.status === 401 || res.status === 403) {
      return {
        ready: false,
        status: "ip_or_auth_blocked",
        availableCreditUsd: 0,
      };
    }
    if (!res.ok) {
      return {
        ready: false,
        status: "network_error",
        availableCreditUsd: null,
      };
    }

    const json = (await res.json()) as {
      account?: { balance?: number; pending_charges?: number };
    };
    const balance = Number(json.account?.balance ?? 0);
    const pending = Number(json.account?.pending_charges ?? 0);
    const availableCreditUsd = Math.round(Math.max(0, -balance - pending) * 100) / 100;

    const health: VultrPoolHealth =
      availableCreditUsd >= 0.5
        ? { ready: true, status: "ready", availableCreditUsd }
        : { ready: false, status: "low_credit", availableCreditUsd };

    cachedVultrHealth = {
      keyPrefix,
      expiresAtMs: Date.now() + 30_000,
      value: health,
    };
    return health;
  } catch {
    return { ready: false, status: "network_error", availableCreditUsd: null };
  }
}

let activeVultrAdapter: VultrGatewayAdapter = new LiveVultrGatewayAdapter();

export function getVultrGatewayAdapter(): VultrGatewayAdapter {
  return activeVultrAdapter;
}

export function setVultrGatewayAdapterForTesting(
  adapter: VultrGatewayAdapter | null
): void {
  activeVultrAdapter = adapter ?? new LiveVultrGatewayAdapter();
}
