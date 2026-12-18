import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("../billing", () => ({
  checkBeforePublish: vi.fn(),
  deductFromWallet: vi.fn(),
}))
vi.mock("../domain", () => ({
  registerDomain: vi.fn(),
  configureSubdomainDns: vi.fn(),
  attachCustomDomain: vi.fn(),
}))
vi.mock("../hosting", () => ({
  createHostingProject: vi.fn(),
  deployProject: vi.fn(),
  assignDomainToHosting: vi.fn(),
}))
vi.mock("../supabase", () => ({
  createServiceClient: vi.fn(() => {
    throw new Error("Provisioning must not create a database client")
  }),
}))

import { checkBeforePublish, deductFromWallet } from "../billing"
import { configureSubdomainDns } from "../domain"
import { assignDomainToHosting, createHostingProject, deployProject } from "../hosting"
import { createServiceClient } from "../supabase"
import {
  generateBranchName,
  generateSubdomain,
  generateEnvVars,
  provisionProject,
  deprovisionProject,
  simulateProvisionProject,
} from "../provisioner"
import type { ProvisionRequest } from "../provisioner"

describe("Provisioner", () => {
  const mockProvision: ProvisionRequest = {
    userId: "user_abc12345",
    projectId: "proj_12345_abc",
    projectName: "Мой проект",
    projectType: "website",
    planId: "starter",
  }

  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
  })

  describe("generateBranchName", () => {
    it("должен генерировать корректное имя ветки", () => {
      const branch = generateBranchName("user_abc12345", "Мой проект", "proj_12345_abc")
      expect(branch).toMatch(/^user-[a-z0-9]+-[a-z0-9-]+$/)
    })

    it("должен обрезать длинные имена", () => {
      const branch = generateBranchName("user_abc12345", "a".repeat(100), "proj_12345_abc")
      expect(branch.length).toBeLessThanOrEqual(60)
    })

    it("должен заменять спецсимволы на дефисы", () => {
      const branch = generateBranchName("user_abc12345", "test!@#project", "proj_12345_abc")
      expect(branch).not.toContain("!")
      expect(branch).not.toContain("@")
      expect(branch).not.toContain("#")
    })
  })

  describe("generateSubdomain", () => {
    it("должен генерировать корректный поддомен", () => {
      expect(generateSubdomain("Мой проект", "proj_12345_abc"))
        .toMatch(/^[a-z0-9-]+\.starttechpro\.ru$/)
    })

    it("должен заканчиваться на starttechpro.ru", () => {
      expect(generateSubdomain("test", "proj_12345_abc")).toContain(".starttechpro.ru")
    })
  })

  describe("generateEnvVars", () => {
    it("должен генерировать необходимые переменные", () => {
      const envVars = generateEnvVars(mockProvision)
      expect(envVars.NEXT_PUBLIC_TENANT_ID).toBeDefined()
      expect(envVars.NEXT_PUBLIC_PROJECT_ID).toBe(mockProvision.projectId)
      expect(envVars.NEXT_PUBLIC_SITE_URL).toBeDefined()
      expect(envVars.NEXT_PUBLIC_DOMAIN).toBeDefined()
      expect(envVars.BRANCH_NAME).toBeDefined()
      expect(envVars.SUPABASE_TENANT_SCHEMA).toBeDefined()
    })

    it("должен устанавливать feature flags по тарифу", () => {
      const starter = generateEnvVars(mockProvision)
      expect(starter.NEXT_PUBLIC_ENABLE_PAYMENTS).toBe("false")
      expect(starter.NEXT_PUBLIC_ENABLE_ANALYTICS).toBe("false")

      const enterprise = generateEnvVars({ ...mockProvision, planId: "enterprise" })
      expect(enterprise.NEXT_PUBLIC_ENABLE_PAYMENTS).toBe("true")
      expect(enterprise.NEXT_PUBLIC_ENABLE_ANALYTICS).toBe("true")
    })
  })

  describe("mock financial isolation", () => {
    it("returns simulation metadata without reporting real infrastructure creation", () => {
      const result = simulateProvisionProject(mockProvision)
      expect(result.executionMode).toBe("simulation")
      expect(result.status).toBe("simulated")
      expect(result.infrastructureCreated).toBe(false)
      expect(result.financialOperationsPerformed).toBe(false)
    })

    it("never invokes Billing, database, domain, or hosting adapters when called directly", async () => {
      vi.stubEnv("NODE_ENV", "development")
      vi.stubEnv("ALLOW_MOCK_PROVISIONING", "true")

      const result = await provisionProject(mockProvision)

      expect(result.success).toBe(false)
      expect(result.error).toContain("Mock-провижининг отключён")
      expect(checkBeforePublish).not.toHaveBeenCalled()
      expect(deductFromWallet).not.toHaveBeenCalled()
      expect(createServiceClient).not.toHaveBeenCalled()
      expect(configureSubdomainDns).not.toHaveBeenCalled()
      expect(createHostingProject).not.toHaveBeenCalled()
      expect(deployProject).not.toHaveBeenCalled()
      expect(assignDomainToHosting).not.toHaveBeenCalled()
    })

    it("remains fail-closed in production even when the mock flag is enabled", async () => {
      vi.stubEnv("NODE_ENV", "production")
      vi.stubEnv("ALLOW_MOCK_PROVISIONING", "true")

      const result = await provisionProject(mockProvision)

      expect(result.success).toBe(false)
      expect(result.error).toContain("реальные интеграции провайдеров не подключены")
      expect(deductFromWallet).not.toHaveBeenCalled()
      expect(createServiceClient).not.toHaveBeenCalled()
    })
  describe("deprovisioning safety", () => {
    it("does not claim deletion or archive a project without provider confirmation", async () => {
      const result = await deprovisionProject(mockProvision.projectId)

      expect(result).toBe(false)
      expect(createServiceClient).not.toHaveBeenCalled()
    })
  })

  })
})
