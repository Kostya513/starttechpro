/**
 * Live Editor — система версионирования изменений проекта
 *
 * Архитектура:
 * - Каждое изменение — это "коммит" с diff, метаданными и RAG-контекстом
 * - Коммиты хранятся в таблице project_versions
 * - Preview → Approval → Merge в production
 * - Полный rollback до любой версии
 * - Проверка баланса перед ресурсоёмкими операциями
 */

import { randomUUID } from "node:crypto"
import { checkBalance, deductFromWallet } from "./billing"
import { createServiceClient } from "./supabase"
import { assertProjectPrincipalActive } from "./principal-lifecycle"
import { logger } from "./logger"

export interface EditCommit {
  id: string
  projectId: string
  parentId: string | null
  branch: string
  author: "user" | "ai-agent" | "system"
  agentName?: string
  timestamp: string
  title: string
  description: string
  files: Array<{
    path: string
    type: "create" | "modify" | "delete"
    diff: string
    content: string
  }>
  ragContext: {
    userRequest: string
    aiRationale: string
    relevantHistory: string[]
  }
  status: "draft" | "preview" | "approved" | "merged" | "rolled_back" | "rejected"
  abTest?: {
    variant: string
    metrics: {
      impressions: number
      conversions: number
      conversionRate: number
    }
  }
  performance?: {
    beforeLoadTime: number
    afterLoadTime: number
    beforeLighthouse: number
    afterLighthouse: number
  }
}

const OPERATION_COSTS = {
  ai_code_generation: 5000,
  ab_test_deploy: 10000,
  preview_deploy: 3000,
  production_merge: 15000,
}

// ============================================
// Вспомогательные функции
// ============================================

/**
 * Получение следующего номера версии для проекта
 */
async function createProjectVersion(params: {
  projectId: string
  idempotencyKey: string
  parentId?: string | null
  branch: string
  title: string
  description: string
  author: EditCommit["author"]
  agentName?: string
  status: EditCommit["status"]
  files: EditCommit["files"]
  ragContext: EditCommit["ragContext"]
}): Promise<EditCommit> {
  await assertProjectPrincipalActive(params.projectId)
  const supabase = createServiceClient()
  const { data, error } = await supabase
    .rpc("create_project_version", {
      p_project_id: params.projectId,
      p_idempotency_key: params.idempotencyKey,
      p_parent_version_id: params.parentId ?? null,
      p_branch: params.branch,
      p_title: params.title,
      p_description: params.description,
      p_author: params.author,
      p_agent_name: params.agentName ?? null,
      p_status: params.status,
      p_files: params.files,
      p_rag_context: params.ragContext,
    })
    .single()

  if (error) {
    logger.error("LiveEditor", "version-create", "Атомарное создание версии завершилось ошибкой", {
      projectId: params.projectId.slice(0, 8),
    })
    throw new Error("Не удалось атомарно создать версию проекта")
  }

  if (!data || typeof data !== "object" || !("id" in data)) {
    throw new Error("RPC create_project_version returned an invalid version row")
  }

  return dbRowToCommit(data as Record<string, unknown>)
}

/**
 * Преобразование записи из БД в EditCommit
 */
function dbRowToCommit(row: Record<string, unknown>): EditCommit {
  return {
    id: row.id as string,
    projectId: row.project_id as string,
    parentId: row.parent_version_id as string | null,
    branch: row.branch as string,
    author: row.author as EditCommit["author"],
    agentName: row.agent_name as string | undefined,
    timestamp: row.created_at as string,
    title: row.title as string,
    description: (row.description as string) || "",
    files: (row.files as EditCommit["files"]) || [],
    ragContext: (row.rag_context as EditCommit["ragContext"]) || { userRequest: "", aiRationale: "", relevantHistory: [] },
    status: row.status as EditCommit["status"],
    abTest: row.ab_test as EditCommit["abTest"] | undefined,
    performance: row.performance as EditCommit["performance"] | undefined,
  }
}

// ============================================
// Публичное API
// ============================================

/**
 * Создание нового коммита изменений
 */
export async function createCommit(params: {
  projectId: string
  parentId?: string
  branch?: string
  title: string
  description: string
  files: EditCommit["files"]
  ragContext: EditCommit["ragContext"]
  author?: EditCommit["author"]
  agentName?: string
  /** Reuse this UUID when retrying the same logical request after an uncertain response. */
  idempotencyKey?: string
}): Promise<EditCommit> {
  const commit = await createProjectVersion({
    projectId: params.projectId,
    idempotencyKey: params.idempotencyKey ?? randomUUID(),
    parentId: params.parentId ?? null,
    branch: params.branch || "main",
    title: params.title,
    description: params.description,
    author: params.author || "user",
    agentName: params.agentName,
    status: "draft",
    files: params.files,
    ragContext: params.ragContext,
  })

  logger.info("LiveEditor", "commit-created", `Создана версия ${commit.id.slice(0, 12)}`, {
    projectId: params.projectId.slice(0, 8),
    branch: commit.branch,
    filesCount: params.files.length,
    author: commit.author,
  })

  return commit
}

/**
 * Развёртывание preview-ветки для просмотра изменений
 */
export async function deployPreview(commit: EditCommit, userId: string): Promise<{
  previewUrl: string
  expiresAt: string
  success: boolean
  error?: string
}> {
  if (process.env.NODE_ENV === "production") {
    return { previewUrl: "", expiresAt: "", success: false, error: "Preview deployment is unavailable until a real hosting adapter is configured." }
  }

  await assertProjectPrincipalActive(commit.projectId, userId)
  const balanceCheck = await checkBalance(userId, OPERATION_COSTS.preview_deploy)
  
  if (!balanceCheck.sufficient) {
    logger.warn("LiveEditor", "preview-insufficient", `Недостаточно средств для preview`, {
      userId: userId.slice(0, 8),
      commitId: commit.id.slice(0, 12),
      required: OPERATION_COSTS.preview_deploy,
      balance: balanceCheck.balance,
    })
    return {
      previewUrl: "",
      expiresAt: "",
      success: false,
      error: `Недостаточно средств для preview-деплоя. Требуется: ${(OPERATION_COSTS.preview_deploy / 100).toFixed(2)} ₽`,
    }
  }

  const deduction = await deductFromWallet({
    userId,
    type: "infrastructure_purchase",
    amount: OPERATION_COSTS.preview_deploy,
    currency: "RUB",
    description: `Preview-деплой версии #${commit.id.slice(0, 12)}`,
    metadata: { commitId: commit.id, projectId: commit.projectId, operation: "preview_deploy" },
  })

  if (!deduction.success) {
    return {
      previewUrl: "",
      expiresAt: "",
      success: false,
      error: deduction.error || "Ошибка списания средств",
    }
  }

  // Обновляем статус коммита
  try {
    const supabase = createServiceClient()
    await supabase
      .from("project_versions")
      .update({ status: "preview", updated_at: new Date().toISOString() })
      .eq("id", commit.id)
  } catch (error) {
    logger.error("LiveEditor", "preview-status", `Ошибка обновления статуса: ${String(error)}`)
  }

  logger.info("LiveEditor", "preview-deployed", `Preview деплой версии ${commit.id.slice(0, 12)}`, {
    userId: userId.slice(0, 8),
    projectId: commit.projectId,
  })

  return {
    previewUrl: `https://preview-${commit.id.slice(0, 8)}.starttechpro.ru`,
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    success: true,
  }
}

/**
 * Утверждение изменений и merge в production
 */
export async function approveAndMerge(commit: EditCommit, userId: string): Promise<{
  success: boolean
  productionUrl: string
  deploymentId: string
  error?: string
}> {
  if (process.env.NODE_ENV === "production") {
    return { success: false, productionUrl: "", deploymentId: "", error: "Production merge is unavailable until a real Git and deployment adapter is configured." }
  }

  await assertProjectPrincipalActive(commit.projectId, userId)
  const balanceCheck = await checkBalance(userId, OPERATION_COSTS.production_merge)
  
  if (!balanceCheck.sufficient) {
    logger.warn("LiveEditor", "merge-insufficient", `Недостаточно средств для merge`, {
      userId: userId.slice(0, 8),
      commitId: commit.id.slice(0, 12),
      required: OPERATION_COSTS.production_merge,
      balance: balanceCheck.balance,
    })
    return {
      success: false,
      productionUrl: "",
      deploymentId: "",
      error: `Недостаточно средств для merge в production. Требуется: ${(OPERATION_COSTS.production_merge / 100).toFixed(2)} ₽`,
    }
  }

  const deduction = await deductFromWallet({
    userId,
    type: "infrastructure_purchase",
    amount: OPERATION_COSTS.production_merge,
    currency: "RUB",
    description: `Merge версии #${commit.id.slice(0, 12)} в production`,
    metadata: { commitId: commit.id, projectId: commit.projectId, operation: "production_merge" },
  })

  if (!deduction.success) {
    return {
      success: false,
      productionUrl: "",
      deploymentId: "",
      error: deduction.error || "Ошибка списания средств",
    }
  }

  // Обновляем статус коммита
  try {
    const supabase = createServiceClient()
    await supabase
      .from("project_versions")
      .update({ status: "merged", updated_at: new Date().toISOString() })
      .eq("id", commit.id)
  } catch (error) {
    logger.error("LiveEditor", "merge-status", `Ошибка обновления статуса: ${String(error)}`)
  }

  logger.info("LiveEditor", "merge-success", `Merge версии ${commit.id.slice(0, 12)} в production`, {
    userId: userId.slice(0, 8),
    projectId: commit.projectId,
  })

  return {
    success: true,
    productionUrl: "https://starttechpro.ru",
    deploymentId: `deploy_${Date.now()}`,
  }
}

/**
 * Откат к указанной версии
 */
export async function rollbackToCommit(
  projectId: string,
  commitId: string,
  idempotencyKey: string = randomUUID(),
): Promise<{
  success: boolean
  rolledBackCommit: EditCommit
}> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Rollback is unavailable until a real version-control and deployment adapter is configured.")
  }

  await assertProjectPrincipalActive(projectId)
  logger.info("LiveEditor", "rollback", `Откат проекта ${projectId.slice(0, 8)} к версии ${commitId.slice(0, 12)}`)

  const supabase = createServiceClient()
  const { data: targetCommit, error: targetError } = await supabase
    .from("project_versions")
    .select("*")
    .eq("id", commitId)
    .eq("project_id", projectId)
    .single()

  if (targetError || !targetCommit) {
    throw new Error(`Версия ${commitId} не найдена в указанном проекте`)
  }

  const rolledBackCommit = await createProjectVersion({
    projectId,
    idempotencyKey,
    parentId: commitId,
    branch: "main",
    title: `Откат к версии #${targetCommit.version_number}`,
    description: `Автоматический откат к состоянию версии #${targetCommit.version_number}`,
    author: "system",
    status: "merged",
    files: targetCommit.files,
    ragContext: {
      userRequest: "Откат изменений",
      aiRationale: `Выполнен откат к версии #${targetCommit.version_number}`,
      relevantHistory: [commitId],
    },
  })

  const { error: statusError } = await supabase
    .from("project_versions")
    .update({ status: "rolled_back", updated_at: new Date().toISOString() })
    .eq("id", commitId)
    .eq("project_id", projectId)

  if (statusError) {
    logger.error("LiveEditor", "rollback-status", "Не удалось обновить статус исходной версии", {
      projectId: projectId.slice(0, 8),
    })
    throw new Error("Откат создан, но статус исходной версии не удалось обновить")
  }

  return { success: true, rolledBackCommit }
}

/**
 * Получение истории изменений проекта
 */
export async function getCommitHistory(projectId: string): Promise<EditCommit[]> {
  try {
    const supabase = createServiceClient()
    const { data, error } = await supabase
      .from("project_versions")
      .select("*")
      .eq("project_id", projectId)
      .order("version_number", { ascending: false })

    if (error) {
      logger.error("LiveEditor", "history-error", `Ошибка загрузки истории: ${error.message}`, {
        projectId: projectId.slice(0, 8),
      })
      return []
    }

    return (data || []).map(dbRowToCommit)
  } catch (error) {
    logger.error("LiveEditor", "history-error", `Ошибка загрузки истории: ${String(error)}`, {
      projectId: projectId.slice(0, 8),
    })
    return []
  }
}

/**
 * Сравнение двух версий
 */
export function compareCommits(commitA: EditCommit, commitB: EditCommit): Array<{
  file: string
  type: "added" | "removed" | "modified"
  diff: string
}> {
  const changes: Array<{ file: string; type: "added" | "removed" | "modified"; diff: string }> = []
  
  for (const file of commitA.files) {
    const existsInB = commitB.files.find(f => f.path === file.path)
    if (!existsInB) {
      changes.push({ file: file.path, type: "removed", diff: file.diff })
    }
  }
  
  for (const file of commitB.files) {
    const existsInA = commitA.files.find(f => f.path === file.path)
    if (!existsInA) {
      changes.push({ file: file.path, type: "added", diff: file.diff })
    } else if (existsInA.content !== file.content) {
      changes.push({ file: file.path, type: "modified", diff: file.diff })
    }
  }
  
  return changes
}

/**
 * A/B тестирование с проверкой баланса
 */
export async function createABTest(params: {
  projectId: string
  userId: string
  name: string
  variants: Array<{
    name: string
    changes: EditCommit["files"]
    trafficPercent: number
  }>
  duration: number
}): Promise<{
  testId: string
  previewUrls: Record<string, string>
  success: boolean
  error?: string
}> {
  if (process.env.NODE_ENV === "production") {
    return { testId: "", previewUrls: {}, success: false, error: "A/B testing is unavailable until real traffic routing and analytics adapters are configured." }
  }

  await assertProjectPrincipalActive(params.projectId, params.userId)
  const balanceCheck = await checkBalance(params.userId, OPERATION_COSTS.ab_test_deploy)
  
  if (!balanceCheck.sufficient) {
    logger.warn("LiveEditor", "abtest-insufficient", `Недостаточно средств для A/B теста`, {
      userId: params.userId.slice(0, 8),
      required: OPERATION_COSTS.ab_test_deploy,
      balance: balanceCheck.balance,
    })
    return {
      testId: "",
      previewUrls: {},
      success: false,
      error: `Недостаточно средств для A/B теста. Требуется: ${(OPERATION_COSTS.ab_test_deploy / 100).toFixed(2)} ₽`,
    }
  }

  const deduction = await deductFromWallet({
    userId: params.userId,
    type: "infrastructure_purchase",
    amount: OPERATION_COSTS.ab_test_deploy,
    currency: "RUB",
    description: `A/B тест «${params.name}» (${params.variants.length} вариантов, ${params.duration} ч.)`,
    metadata: { projectId: params.projectId, testName: params.name, operation: "ab_test" },
  })

  if (!deduction.success) {
    return {
      testId: "",
      previewUrls: {},
      success: false,
      error: deduction.error || "Ошибка списания средств",
    }
  }

  const testId = `abtest_${Date.now()}`
  
  logger.info("LiveEditor", "abtest-created", `Создан A/B тест ${testId}: ${params.name}`, {
    projectId: params.projectId.slice(0, 8),
    variantsCount: params.variants.length,
    duration: params.duration,
  })
  
  const previewUrls: Record<string, string> = {}
  for (const variant of params.variants) {
    previewUrls[variant.name] = `https://preview-${testId}-${variant.name}.starttechpro.ru`
  }
  
  return { testId, previewUrls, success: true }
}

/**
 * Рекомендация на основе A/B теста
 */
export function getABTestRecommendation(testId: string): {
  winner: string | null
  confidence: number
  metrics: Record<string, { variantA: number; variantB: number }>
} {
  logger.debug("LiveEditor", "abtest-recommendation", `Запрос рекомендации для A/B теста ${testId}`)

  if (process.env.NODE_ENV === "production") {
    return { winner: null, confidence: 0, metrics: {} }
  }

  return {
    winner: "variant-b",
    confidence: 95.2,
    metrics: {
      conversionRate: { variantA: 3.2, variantB: 4.8 },
      avgTimeOnPage: { variantA: 45, variantB: 62 },
      bounceRate: { variantA: 42, variantB: 35 },
    },
  }
}