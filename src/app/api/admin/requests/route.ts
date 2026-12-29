import { AuthError, requireAdminUser } from "@/lib/auth/siwe";
import { getRepository } from "@/lib/db/repository";
import { jsonError, jsonPrivate } from "@/lib/http";
import { adminListAllComputeRequests } from "@/lib/requests/service";

export async function GET() {
  try {
    await requireAdminUser();
  } catch (err) {
    if (err instanceof AuthError) {
      return jsonError({
        code: err.code,
        message: err.message,
        status: err.status,
        isPrivate: true,
      });
    }
    return jsonError({
      code: "FORBIDDEN",
      message: "Administrator privileges required.",
      status: 403,
      isPrivate: true,
    });
  }

  const repo = getRepository();
  const [requests, providers] = await Promise.all([
    adminListAllComputeRequests(),
    repo.isConfigured() ? repo.getProviderSyncStatuses() : Promise.resolve([]),
  ]);

  return jsonPrivate({
    requests,
    providers,
  });
}
