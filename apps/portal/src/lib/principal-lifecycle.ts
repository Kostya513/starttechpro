import "server-only"
import type { createServiceClient } from "@/lib/supabase-server"

type ServiceClient = ReturnType<typeof createServiceClient>

export type PrincipalLifecycleGate =
  | { allowed: true; state: "active" }
  | { allowed: false; status: 403 | 503; code: "ACCOUNT_CLOSURE_PENDING" | "ACCOUNT_STATE_UNAVAILABLE" }

export async function checkPrincipalLifecycle(
  service: ServiceClient,
  principalId: string
): Promise<PrincipalLifecycleGate> {
  const { data, error } = await service
    .from("principal_lifecycle")
    .select("state")
    .eq("principal_id", principalId)
    .maybeSingle()

  if (error || !data) {
    return { allowed: false, status: 503, code: "ACCOUNT_STATE_UNAVAILABLE" }
  }

  if (data.state !== "active") {
    return { allowed: false, status: 403, code: "ACCOUNT_CLOSURE_PENDING" }
  }

  return { allowed: true, state: "active" }
}
