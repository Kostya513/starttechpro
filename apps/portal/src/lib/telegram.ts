import { randomUUID } from "crypto"

/**
 * Telegram notification delivery. Provider payloads are never written to logs.
 */

interface TelegramOptions {
  chatId?: string
  message: string
  parseMode?: "HTML" | "Markdown"
}

/**
 * Отправка сообщения в Telegram
 */
export async function sendTelegram({ chatId, message, parseMode = "HTML" }: TelegramOptions): Promise<{ success: boolean; errorCode?: string; correlationId: string }> {
  const correlationId = randomUUID()
  try {
    const token = process.env.TELEGRAM_BOT_TOKEN
    const defaultChatId = process.env.TELEGRAM_CHAT_ID

    if (!token) {
      return { success: false, errorCode: "NOT_CONFIGURED", correlationId }
    }

    const targetChatId = chatId || defaultChatId

    if (!targetChatId) {
      return { success: false, errorCode: "MISSING_RECIPIENT", correlationId }
    }

    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: targetChatId,
        text: message,
        parse_mode: parseMode,
        disable_web_page_preview: false,
      }),
    })

    if (!response.ok) {
      console.error("[Telegram] Provider rejected delivery", { correlationId, providerStatus: response.status })
      return { success: false, errorCode: "PROVIDER_REJECTED", correlationId }
    }

    return { success: true, correlationId }
  } catch (error) {
    const errorCode = error instanceof Error && /^[A-Za-z0-9_.-]{1,40}$/.test(error.name) ? error.name : "UNKNOWN"
    console.error("[Telegram] Delivery request failed", { correlationId, errorCode })
    return { success: false, errorCode, correlationId }
  }
}

/**
 * Шаблоны Telegram-уведомлений
 */
export const telegramTemplates = {
  newUser: () => ({
    message: "🎉 <b>В StartTechPro зарегистрирован новый аккаунт.</b>\n\nПодробности доступны в защищённой административной панели.\n\n#регистрация",
  }),

  newPayment: (name: string, amount: string, plan: string) => ({
    message: `💰 <b>Новый платёж!</b>\n\nПользователь: ${name}\nСумма: ${amount} ₽\nТариф: ${plan}\n\n#платёж`,
  }),

  projectUpdate: (projectName: string, status: string, userName: string) => ({
    message: `📋 <b>Обновление проекта</b>\n\nПроект: ${projectName}\nСтатус: ${status}\nПользователь: ${userName}\n\n#проект`,
  }),

  systemAlert: (message: string) => ({
    message: `🚨 <b>Системное оповещение</b>\n\n${message}\n\n#alert`,
  }),

  weeklyReport: (stats: { projects: number; agents: number; completed: number; revenue: string }) => ({
    message: `📊 <b>Еженедельный отчёт</b>\n\n📦 Проектов в работе: ${stats.projects}\n🤖 AI-агентов активно: ${stats.agents}\n✅ Завершено за неделю: ${stats.completed}\n💰 Выручка: ${stats.revenue} ₽\n\n#отчёт`,
  }),
}