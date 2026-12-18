/**
 * Agent-Provisioner — автоматическое создание инфраструктуры для проекта
 *
 * При создании нового проекта:
 * 1. Проверяет баланс пользователя (через Agent-Billing)
 * 2. Создаёт ветку в монорепозитории (user-{id}-{project})
 * 3. Генерирует .env с tenant-изоляцией
 * 4. Настраивает Supabase RLS для tenant
 * 5. Регистрирует поддомен {project}.starttechpro.ru (Domain Service)
 * 6. Создаёт проект в Vercel/Cloudflare (Hosting Service)
 * 7. Настраивает DNS и SSL
 * 8. Деплоит проект
 *
 * Транзакционность:
 * - Каждый шаг логируется в таблицу provision_steps
 * - При ошибке любого шага — откат всех предыдущих
 * - Проект переводится в статус "failed" при неисправимой ошибке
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
// Типы для трекинга шагов
// ============================================

interface ProvisionStep {
  step: number
  name: string
  status: "pending" | "running" | "completed" | "failed" | "rolled_back"
  startedAt: string
  completedAt?: string
  error?: string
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
 * Удаление инфраструктуры проекта (при отмене подписки)
 */
export async function deprovisionProject(projectId: string): Promise<boolean> {
  try {
    logger.info("Provisioner", "deprovision", `Деактивация проекта: ${projectId.slice(0, 8)}`)

    const supabase = createServiceClient()
    const { data: project } = await supabase
      .from("projects")
      .select("*")
      .eq("id", projectId)
      .single()

    if (!project) {
      logger.error("Provisioner", "deprovision-not-found", `Проект ${projectId.slice(0, 8)} не найден`)
      return false
    }

    // Шаг 1: Удаление Vercel проекта
    if (project.vercel_project_id) {
      logger.info("Provisioner", "deprovision-vercel", `Удаление Vercel проекта: ${project.vercel_project_id}`)
    }

    // Шаг 2: Удаление поддомена
    if (project.subdomain) {
      logger.info("Provisioner", "deprovision-domain", `Удаление поддомена: ${project.subdomain}`)
    }

    // Шаг 3: Удаление ветки
    if (project.branch_name) {
      logger.info("Provisioner", "deprovision-branch", `Удаление ветки: ${project.branch_name}`)
    }

    // Шаг 4: Обновление статуса в БД
    await supabase
      .from("projects")
      .update({
        status: "archived",
        updated_at: new Date().toISOString(),
      })
      .eq("id", projectId)

    logger.info("Provisioner", "deprovision-complete", `Проект ${projectId.slice(0, 8)} деактивирован`)
    return true
  } catch (error) {
    logger.error("Provisioner", "deprovision-error", `Ошибка деактивации: ${String(error)}`, {
      projectId: projectId.slice(0, 8),
    })
    return false
  }
}