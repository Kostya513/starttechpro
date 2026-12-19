import { createServiceClient } from "./supabase"

/**
 * Server-side gate for operations that create new user-owned business state.
 * Database triggers/RPCs repeat the check under row locks to close TOCTOU races.
 */
export async function assertPrincipalActive(principalId: string): Promise<void> {
  const service = createServiceClient()
  const { data, error } = await service
    .from("principal_lifecycle")
    .select("state")
    .eq("principal_id", principalId)
    .maybeSingle()

  if (error || !data) {
    throw new Error("Principal lifecycle state is unavailable")
  }
  if (data.state !== "active") {
    throw new Error("Principal is not active")
  }
}

/**
 * Resolve ownership from the canonical project row; never trust a caller-supplied
 * user ID as proof that it owns the project.
 */
export async function assertProjectPrincipalActive(
  projectId: string,
  expectedPrincipalId?: string,
): Promise<void> {
  const service = createServiceClient()
  const { data: project, error } = await service
    .from("projects")
    .select("user_id")
    .eq("id", projectId)
    .maybeSingle()

  if (error || !project?.user_id) {
    throw new Error("Project owner could not be verified")
  }
  if (expectedPrincipalId && project.user_id !== expectedPrincipalId) {
    throw new Error("Project does not belong to the authenticated Principal")
  }

  const { data: lifecycle, error: lifecycleError } = await service
    .from("principal_lifecycle")
    .select("state")
    .eq("principal_id", project.user_id)
    .maybeSingle()

  if (lifecycleError || !lifecycle) {
    throw new Error("Principal lifecycle state is unavailable")
  }
  if (lifecycle.state !== "active") {
    throw new Error("Principal is not active")
  }
}
