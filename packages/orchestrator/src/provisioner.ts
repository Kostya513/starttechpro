/**
 * Agent-Provisioner — safe provisioning boundary.
 *
 * Simulation is pure and descriptive. Live provisioning remains fail-closed
 * until real provider adapters and an approved financial execution contract
 * are available.
 */

import { createServiceClient } from "./supabase"
import { logger } from "./logger"

export interface ProvisionRequest {
  userId: string
  projectId: string
  projectName: string
  projectType: "website" | "platform" | "ai-agent" | "telegram-bot" | "mobile" | "other"
  planId: "starter" | "pro" | "enterprise"
  customDomain?: string
}

export interface ProvisionResult {
  success: boolean
  branchName: string
  subdomain: string
  vercelProjectId?: string
  supabaseSchema?: string
  envVars: Record<string, string>
  error?: string
  failedStep?: number
  balanceCheck?: {
    canPublish: boolean
    estimatedCost: number
    balance: number
    shortfall: number
    message: string
  }
  domainResult?: {
    domain: string
    dnsRecords: Array<{ type: string; name: string; value: string }>
    sslStatus: string
  }
  hostingResult?: {
    projectId: string
    projectUrl: string
    previewUrl: string
  }
  deploymentResult?: {
    deploymentId: string
    deploymentUrl: string
    status: string
  }
}

// ============================================
// Вспомогательные функции
// ============================================

function createProjectSlug(projectName: string): string {
  const normalized = projectName.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  const slug = normalized.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30)
  return slug || "project"
}

export function generateBranchName(userId: string, projectName: string, projectId: string): string {
  const userSuffix = userId.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8)
  const projectSuffix = projectId.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8)
  return `user-${userSuffix}-${createProjectSlug(projectName)}-${projectSuffix}`
}

export function generateSubdomain(projectName: string, projectId: string): string {
  const projectSuffix = projectId.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8)
  return `${createProjectSlug(projectName)}-${projectSuffix}.starttechpro.ru`
}

export function generateEnvVars(provision: ProvisionRequest): Record<string, string> {
  const branchName = generateBranchName(provision.userId, provision.projectName, provision.projectId)
  const subdomain = generateSubdomain(provision.projectName, provision.projectId)
  const tenantId = `tenant_${provision.userId.slice(0, 8)}_${provision.projectId.slice(0, 8)}`

  return {
    NEXT_PUBLIC_TENANT_ID: tenantId,
    NEXT_PUBLIC_PROJECT_ID: provision.projectId,
    NEXT_PUBLIC_SITE_URL: `https://${subdomain}`,
    NEXT_PUBLIC_DOMAIN: subdomain,
    BRANCH_NAME: branchName,
    SUPABASE_TENANT_SCHEMA: `tenant_${provision.userId.slice(0, 8)}`,
    NEXT_PUBLIC_ENABLE_AI_AGENTS: "true",
    NEXT_PUBLIC_ENABLE_PAYMENTS: provision.planId !== "starter" ? "true" : "false",
    NEXT_PUBLIC_ENABLE_ANALYTICS: provision.planId === "enterprise" ? "true" : "false",
    NEXT_PUBLIC_ENABLE_API_ACCESS: provision.planId !== "starter" ? "true" : "false",
    SENTRY_ENVIRONMENT: `tenant-${provision.projectId.slice(0, 8)}`,
  }
}

// ============================================
// Основная функция провижининга
// ============================================

/**
 * A simulation is descriptive only. It never calls Billing, persistence,
 * domain registrars, hosting providers, or deployment adapters.
 */
export interface ProvisionSimulationResult {
  executionMode: "simulation"
  status: "simulated"
  infrastructureCreated: false
  financialOperationsPerformed: false
  branchName: string
  subdomain: string
  envVars: Record<string, string>
}

export function simulateProvisionProject(provision: ProvisionRequest): ProvisionSimulationResult {
  return {
    executionMode: "simulation",
    status: "simulated",
    infrastructureCreated: false,
    financialOperationsPerformed: false,
    branchName: generateBranchName(provision.userId, provision.projectName, provision.projectId),
    subdomain: generateSubdomain(provision.projectName, provision.projectId),
    envVars: generateEnvVars(provision),
  }
}

/**
 * Live provisioning is deliberately fail-closed until real provider adapters,
 * an approved charge policy, and an explicit live execution contract exist.
 *
 * This package-level guard is independent of API routes and environment flags.
 */
export async function provisionProject(provision: ProvisionRequest): Promise<ProvisionResult> {
  const simulation = simulateProvisionProject(provision)
  const error = "Автоматическое развёртывание недоступно: реальные интеграции провайдеров не подключены. Mock-провижининг отключён. Списание средств, изменения БД и внешние действия не выполнялись."

  logger.warn("Provisioner", "live-provisioning-disabled", error, {
    projectId: provision.projectId.slice(0, 8),
  })

  return {
    success: false,
    branchName: simulation.branchName,
    subdomain: simulation.subdomain,
    envVars: simulation.envVars,
    error,
    failedStep: 0,
  }
}

/**
 * Проверка статуса инфраструктуры проекта
 */
export async function checkProvisionStatus(projectId: string): Promise<{
  branchCreated: boolean
  domainConfigured: boolean
  deploymentActive: boolean
  status: "provisioning" | "active" | "failed"
}> {
  logger.debug("Provisioner", "check-status", `Проверка статуса проекта ${projectId.slice(0, 8)}`)

  try {
    const supabase = createServiceClient()
    const { data: project } = await supabase
      .from("projects")
      .select("status, subdomain, vercel_project_id, deployment_url")
      .eq("id", projectId)
      .single()

    if (!project) {
      return { branchCreated: false, domainConfigured: false, deploymentActive: false, status: "failed" }
    }

    return {
      branchCreated: !!project.branch_name,
      domainConfigured: !!project.subdomain,
      deploymentActive: !!project.deployment_url,
      status: project.status,
    }
  } catch (error) {
    logger.error("Provisioner", "check-status-error", `Ошибка проверки статуса: ${String(error)}`)
    return { branchCreated: false, domainConfigured: false, deploymentActive: false, status: "failed" }
  }
}

/**
 * External deprovisioning is disabled until provider adapters can confirm
 * each deletion and persist durable operation receipts.
 *
 * Returning false preserves the existing API contract while preventing the
 * previous false-success behavior (log intent, archive row, claim completion).
 */
export async function deprovisionProject(projectId: string): Promise<boolean> {
  logger.warn(
    "Provisioner",
    "deprovision-disabled",
    "Automatic deprovisioning is unavailable: provider deletion and reconciliation are not implemented.",
    { projectId: projectId.slice(0, 8) }
  )

  return false
}
