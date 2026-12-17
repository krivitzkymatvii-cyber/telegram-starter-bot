// Telegram Mini App: сторінка docs/index.html отримує дані прямо в посиланні (без сервера)
import { InlineKeyboard } from "grammy"
import { villages, villageIds } from "./villages.js"
import { getSchedule } from "./outages.js"
import { getStats, ensureChat } from "./store.js"
import { kyivNow } from "./schedule.js"
import { currentVillage } from "./ui.js"

const withTimeout = (p, ms) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))])

// 48 півгодин -> 12 hex-символів
export function slotsToHex(slots) {
  let out = ""
  for (let i = 0; i < 48; i += 4) {
    out += ((slots[i] ? 8 : 0) | (slots[i + 1] ? 4 : 0) | (slots[i + 2] ? 2 : 0) | (slots[i + 3] ? 1 : 0)).toString(16)
  }
  return out
}

export async function buildPayload(chat) {
  const now = kyivNow()
  const first = currentVillage(chat)
  const ids = [first, ...villageIds.filter((id) => id !== first)]

  const list = await Promise.all(
    ids.map(async (id) => {
      const v = villages[id]
      const [t, m] = await Promise.all(
        ["today", "tomorrow"].map((d) =>
          withTimeout(getSchedule(d, v.queue, undefined, v), 6000).catch(() => null)
        )
      )
      const st = getStats(v.queue)
      const days = []
      for (let d = now.dayNum - 13; d <= now.dayNum; d++) days.push(st[d] ?? -1)
      return { n: v.short, q: v.queue, t: t ? slotsToHex(t.slots) : "", m: m ? slotsToHex(m.slots) : "", s: days }
    })
  )

  return { ts: Date.now(), d0: now.dayNum - 13, v: list }
}

export async function appUrl(chat) {
  const base = (process.env.MINIAPP_URL || "").trim()
  if (!base.startsWith("https://")) return null
  const data = Buffer.from(JSON.stringify(await buildPayload(chat))).toString("base64url")
  return `${base}${base.includes("?") ? "&" : "?"}d=${data}`
}

export function appButton(url) {
  return new InlineKeyboard().webApp("📱 Відкрити застосунок", url)
}

export function registerMiniApp(bot) {
  bot.command("app", async (ctx) => {
    if (ctx.chat.type !== "private") {
      return ctx.reply(`📱 Застосунок відкривається в особистому чаті з ботом: @${ctx.me.username}`)
    }
    let url = null
    try {
      url = await appUrl(ensureChat(ctx.chat.id))
    } catch (e) {
      console.error("[miniapp]", e?.message || e)
    }
    if (!url) return ctx.reply("⚠️ Застосунок ще не налаштований (потрібна змінна MINIAPP_URL).")
    await ctx.reply("📱 Графіки всіх сіл, кругова діаграма доби й статистика в одному вікні.", {
      reply_markup: appButton(url),
    })
  })
}
