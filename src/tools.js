// Резервні копії даних (для адміна) та inline-режим (@бот у будь-якому чаті)
import { InputFile } from "grammy"
import { dumpDb, restoreDb, getMeta, save, getChat } from "./store.js"
import { villages, villageIds } from "./villages.js"
import { getSchedule } from "./outages.js"
import { kyivNow } from "./schedule.js"
import { buildNowMessage, buildDayMessage } from "./messages.js"
import { statusFromSlots, currentVillage } from "./ui.js"

const adminId = () => String(process.env.ADMIN_TELEGRAM_ID || "").trim()
const isAdmin = (ctx) => adminId() && String(ctx.from?.id) === adminId()

const withTimeout = (p, ms) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))])

async function sendBackup(api, reason) {
  const stamp = new Date().toISOString().slice(0, 10)
  await api.sendDocument(adminId(), new InputFile(Buffer.from(dumpDb()), `bot-backup-${stamp}.json`), {
    caption: `💾 Резервна копія даних бота (${reason}).\nЩоб відновити, надішліть цей файл боту з підписом /restore`,
  })
}

export function registerTools(bot) {
  bot.command("myid", (ctx) => ctx.reply(`Ваш Telegram ID: ${ctx.from.id}`))

  bot.command("backup", async (ctx) => {
    if (!adminId()) return ctx.reply("⚠️ Змінна ADMIN_TELEGRAM_ID не задана. Ваш ID дізнайтеся командою /myid.")
    if (!isAdmin(ctx)) return
    await sendBackup(ctx.api, "на вимогу")
  })

  // файл-копія з підписом /restore (лише адмін)
  bot.on("message:document", async (ctx, next) => {
    if (!(ctx.message.caption || "").startsWith("/restore")) return next()
    if (!isAdmin(ctx)) return
    try {
      const file = await ctx.getFile()
      const res = await fetch(`https://api.telegram.org/file/bot${ctx.api.token}/${file.file_path}`)
      const obj = JSON.parse(await res.text())
      if (!obj || typeof obj.chats !== "object") throw new Error("це не копія бота")
      restoreDb(obj)
      await ctx.reply(`✅ Відновлено: чатів ${Object.keys(obj.chats).length}.`)
    } catch (e) {
      await ctx.reply(`⚠️ Не вдалося відновити: ${e.message}`)
    }
  })

  // щонеділі після 10:00 копія приходить адміну сама
  setInterval(async () => {
    try {
      if (!adminId()) return
      const { dayNum, minutes } = kyivNow()
      const weekday = (dayNum + 4) % 7 // 0 = неділя
      const meta = getMeta()
      if (weekday !== 0 || minutes < 600 || meta.backupDay === dayNum) return
      await sendBackup(bot.api, "щотижнева")
      meta.backupDay = dayNum
      save()
    } catch (e) {
      console.error("[backup]", e?.message || e)
    }
  }, 30 * 60_000)

  // inline: @бот у будь-якому чаті
  bot.on("inline_query", async (ctx) => {
    const own = getChat(ctx.from.id)
    const first = own ? currentVillage(own) : villageIds[0]
    const ids = [first, ...villageIds.filter((id) => id !== first)]
    const results = []

    await Promise.all(
      ids.map(async (id, i) => {
        const v = villages[id]
        try {
          const today = await withTimeout(getSchedule("today", v.queue, undefined, v), 7000)
          if (!today) return
          const tomorrow = await withTimeout(getSchedule("tomorrow", v.queue, undefined, v), 7000).catch(() => null)
          const status = statusFromSlots(today.slots, tomorrow?.slots, kyivNow().minutes)
          results.push({
            i: i * 2,
            r: {
              type: "article", id: `now:${id}`, title: `⚡ ${v.short}: що зараз`, description: status,
              input_message_content: { message_text: buildNowMessage({ village: v, today, tomorrow }) },
            },
          })
          results.push({
            i: i * 2 + 1,
            r: {
              type: "article", id: `day:${id}`, title: `📅 ${v.short}: графік на сьогодні`,
              description: `Разом без світла: ${today.totalHours} год`,
              input_message_content: { message_text: buildDayMessage({ village: v, day: "today", sched: today }) },
            },
          })
        } catch {
          // село пропускаємо, решта працює
        }
      })
    )

    const q = (ctx.inlineQuery.query || "").trim().toLowerCase()
    const list = results
      .sort((a, b) => a.i - b.i)
      .map((x) => x.r)
      .filter((r) => !q || r.title.toLowerCase().includes(q))
    await ctx.answerInlineQuery(list, { cache_time: 30, is_personal: true })
  })
}
