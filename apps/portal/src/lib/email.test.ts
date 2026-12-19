import { afterEach, describe, expect, it, vi } from "vitest"
import { sendEmail } from "./email"

describe("sendEmail privacy boundary", () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("does not read or log a provider error response body", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 422 })
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubGlobal("fetch", fetchMock)

    const result = await sendEmail({
      to: "person@example.com",
      subject: "Private subject",
      html: "<p>Private content</p>",
    })

    expect(result.success).toBe(false)
    expect(result.errorCode).toBe("PROVIDER_REJECTED")
    expect(result.correlationId).toMatch(/^[0-9a-f-]{36}$/i)
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(log).toHaveBeenCalledWith("[Email] Provider rejected delivery", {
      correlationId: result.correlationId,
      providerStatus: 422,
    })
    expect(JSON.stringify(log.mock.calls)).not.toContain("person@example.com")
    expect(JSON.stringify(log.mock.calls)).not.toContain("Private content")
  })

  it("returns a safe network error without exposing its message", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("secret recipient@example.com payload"))
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubGlobal("fetch", fetchMock)

    const result = await sendEmail({ to: "recipient@example.com", subject: "x", html: "x" })

    expect(result.success).toBe(false)
    expect(result.errorCode).toBe("Error")
    expect(JSON.stringify(log.mock.calls)).not.toContain("recipient@example.com")
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret")
  })
})
