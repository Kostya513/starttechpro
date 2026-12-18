import { afterEach, describe, expect, it, vi } from "vitest"
import { sendTelegram, telegramTemplates } from "./telegram"

describe("Telegram privacy boundary", () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it("uses a non-identifying default new-user notification", () => {
    const message = telegramTemplates.newUser().message
    expect(message).toContain("зарегистрирован новый аккаунт")
    expect(message).not.toContain("@")
    expect(message).not.toContain("Имя:")
    expect(message).not.toContain("Email:")
  })

  it("does not read or log provider error response bodies", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 403 })
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubGlobal("fetch", fetchMock)
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-token")
    vi.stubEnv("TELEGRAM_CHAT_ID", "test-chat")

    const result = await sendTelegram({ message: "generic admin event" })

    expect(result.success).toBe(false)
    expect(result.errorCode).toBe("PROVIDER_REJECTED")
    expect(log).toHaveBeenCalledWith("[Telegram] Provider rejected delivery", {
      correlationId: result.correlationId,
      providerStatus: 403,
    })
    expect(JSON.stringify(log.mock.calls)).not.toContain("test-token")
    expect(JSON.stringify(log.mock.calls)).not.toContain("test-chat")
  })

  it("returns a safe network error without exposing its message", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("private chat id and token"))
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubGlobal("fetch", fetchMock)
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-token")
    vi.stubEnv("TELEGRAM_CHAT_ID", "test-chat")

    const result = await sendTelegram({ message: "generic" })

    expect(result.success).toBe(false)
    expect(result.errorCode).toBe("Error")
    expect(JSON.stringify(log.mock.calls)).not.toContain("private chat id")
    expect(JSON.stringify(log.mock.calls)).not.toContain("test-token")
  })
})
