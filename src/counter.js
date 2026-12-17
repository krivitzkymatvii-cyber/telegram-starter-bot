// Лічильник днів (лише Telegram). Число зберігається в даних чату.
//   /count            показати лічильник (з кнопками +1 / −1)
//   /count 25         задати число
//   /count 25 Назва   задати число й підпис
//   /count +1  /count -1  /count +5   змінити на потрібну кількість
//   /count 0          скинути
import { InlineKeyboard } from "grammy"
import { ensureChat, save } from "./store.js"

const DEFAULT_TITLE = "Лічильник днів"
const MAX = 100_000

export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return many
  if (b === 1) return one
  if (b >= 2 && b <= 4) return few
  return many
}

export const counterText = (c) =>
  `📅 ${c.label || DEFAULT_TITLE}: ${c.n} ${plural(c.n, "день", "дні", "днів")}`

const keyboard = () =>
  new InlineKeyboard().text("➕ +1 день", "cnt:+1").text("➖ −1", "cnt:-1")

const getCounter = (chatId) => {
  const chat = ensureChat(chatId)
  chat.counter ||= { n: 0, label: "" }
  return chat.counter
}

// Розбір аргументу: "25", "25 Назва", "+1", "-3". Повертає { set } або { delta } або { error }
export function parseCount(arg) {
  const text = (arg || "").trim()
  if (!text) return {}
  const delta = text.match(/^([+-])\s*(\d{1,6})$/)
  if (delta) return { delta: (delta[1] === "-" ? -1 : 1) * Number(delta[2]) }
  const set = text.match(/^(\d{1,6})(?:\s+(.{1,60}))?$/)
  if (set) return { set: Number(set[1]), label: set[2]?.trim() }
  return { error: true }
}

const clamp = (n) => Math.max(0, Math.min(MAX, n))

export function registerCounter(bot) {
  bot.command("count", async (ctx) => {
    const c = getCounter(ctx.chat.id)
    const p = parseCount(ctx.match)

    if (p.error) {
      return ctx.reply(
        "Не зрозумів. Приклади:\n/count 25 — задати число\n/count 25 Дні без світла — число і назва\n/count +1 — додати день\n/count -1 — відняти день\n/count 0 — скинути"
      )
    }
    if (p.set !== undefined) {
      c.n = clamp(p.set)
      if (p.label) c.label = p.label
    } else if (p.delta !== undefined) {
      c.n = clamp(c.n + p.delta)
    }
    if (p.set !== undefined || p.delta !== undefined) save()

    await ctx.reply(counterText(c), { reply_markup: keyboard() })
  })

  bot.callbackQuery(/^cnt:([+-]1)$/, async (ctx) => {
    const c = getCounter(ctx.chat.id)
    c.n = clamp(c.n + Number(ctx.match[1]))
    save()
    await ctx.answerCallbackQuery()
    await ctx
      .editMessageText(counterText(c), { reply_markup: keyboard() })
      .catch((e) => {
        // число не змінилося (напр. −1 на нулі): це не помилка
        if (!/message is not modified/i.test(e?.description || "")) throw e
      })
  })
}
