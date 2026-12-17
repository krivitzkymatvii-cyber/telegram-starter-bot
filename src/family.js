// Сімейні розваги: Бараболька, капсула часу, детектив, «Хто це сказав», листівки
import { InlineKeyboard, InputFile } from "grammy"
import { fileURLToPath } from "node:url"
import sharp from "sharp"
import { ensureChat, getChat, allChats, save } from "./store.js"
import { villages } from "./villages.js"
import { getSchedule } from "./outages.js"
import { getWeatherText } from "./weather.js"
import { kyivNow, currentStatus, dayLabel } from "./schedule.js"
import { currentVillage } from "./ui.js"
import { safeSend } from "./send.js"

const FONT = fileURLToPath(new URL("../assets/font.ttf", import.meta.url))
const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)))
const pick = (a) => a[Math.floor(Math.random() * a.length)]

// ---------- Бараболька ----------
function pet(chat) {
  const p = (chat.pet ||= { food: 70, joy: 70, at: Date.now(), born: Date.now() })
  const h = (Date.now() - p.at) / 3600000
  p.food = Math.max(0, p.food - h * 3)
  p.joy = Math.max(0, p.joy - h * 2)
  p.at = Date.now()
  return p
}

async function lightOff(chat) {
  try {
    const v = villages[currentVillage(chat)]
    const s = await getSchedule("today", v.queue, undefined, v)
    return s ? currentStatus(s.slots, kyivNow().minutes).off : false
  } catch {
    return false
  }
}

async function petView(chat, note = "") {
  const p = pet(chat)
  const off = await lightOff(chat)
  const days = Math.floor((Date.now() - p.born) / 86400000)
  const face = off ? "🥔🕯 сидить у темряві" : p.food < 30 ? "🥔😋 голодна" : p.joy < 30 ? "🥔🥱 нудьгує" : "🥔😊 задоволена"
  const size = days < 3 ? "Крихітка" : days < 14 ? "Підросток" : "Велика Бараболя"
  const text = `${note ? note + "\n\n" : ""}Бараболька ${face}\n${size}, днів разом: ${days}\n\n🍽 Ситість: ${clamp(p.food)}%\n🎈 Настрій: ${clamp(p.joy)}%`
  const kb = new InlineKeyboard().text("🍲 Нагодувати", "pet:feed").text("⚽ Погратися", "pet:play")
  if (off) kb.row().text("🕯 Засвітити свічку", "pet:candle")
  return { text, reply_markup: kb }
}

// ---------- Детектив ----------
const STORY = [
  { t: "Уранці з комори зникла банка вишневого варення. На підлозі білі сліди борошна.", a: "Піти по слідах", b: "Опитати кота" },
  { t: "Сліди ведуть до сараю, а кіт Мурчик підозріло облизується. У дверях сараю стирчить клаптик синьої тканини.", a: "Зайти в сарай", b: "Шукати, в кого синій фартух" },
  { t: "У сараї стоять два порожні горнятка. Хтось пив чай не сам! З горища чути шурхіт.", a: "Залізти на горище", b: "Влаштувати засідку" },
  { t: "Ви чуєте шепіт: «Тільки б не здогадалися до неділі…» Поруч лежить список: мука, яйця, вишні.", a: "Вийти зі схованки", b: "Дочекатися неділі" },
]
const ENDINGS = [
  "Ви виходите, а там бабуся з дідусем ліплять пиріг-сюрприз для всієї родини. Варення знайдено! Мурчик ні до чого (майже).",
  "У неділю на столі з’являється величезний вишневий пиріг. Злочинці зізналися: це був сюрприз. Мурчик отримав вершки за мовчання.",
]

function episode(n) {
  const e = STORY[n]
  return {
    text: `🕵️ Зникле варення, частина ${n + 1}\n\n${e.t}\n\nЩо робимо? Наступна частина завтра після 19:00.`,
    reply_markup: new InlineKeyboard().text(e.a, `det:${n}:0`).row().text(e.b, `det:${n}:1`),
  }
}

function nextPart(d) {
  const votes = Object.values(d.votes)
  const win = votes.filter((v) => v === 1).length > votes.filter((v) => v === 0).length ? 1 : 0
  const chose = `Сім’я вирішила: «${win ? STORY[d.ep].b : STORY[d.ep].a}».`
  if (d.ep === STORY.length - 1) return { done: true, msg: { text: `${chose}\n\n${ENDINGS[win]}\n\n🏁 Кінець. Почати знову: /detective` } }
  const msg = episode(d.ep + 1)
  msg.text = `${chose}\n\n${msg.text}`
  return { done: false, msg }
}

// ---------- Хто це сказав ----------
const QUESTIONS = [
  "Яку суперсилу ти б хотів мати на один день?",
  "Що найсмішніше з тобою сталося цього року?",
  "Яку страву ти б їв щодня?",
  "Ким ти хотів стати в дитинстві?",
  "Що ти зробиш першим, якщо виграєш мільйон?",
  "Яку тварину ти завів би вдома, якби можна було будь-яку?",
]
const pending = new Map() // userId -> chatId гри

export function registerFamily(bot) {
  // Бараболька
  bot.command("pet", async (ctx) => {
    const v = await petView(ensureChat(ctx.chat.id))
    save()
    await ctx.reply(v.text, { reply_markup: v.reply_markup })
  })
  bot.callbackQuery(/^pet:(feed|play|candle)$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    const chat = ensureChat(ctx.chat.id)
    const p = pet(chat)
    const who = ctx.from.first_name
    const act = ctx.match[1]
    if (act === "feed") p.food = Math.min(100, p.food + 25)
    else p.joy = Math.min(100, p.joy + (act === "play" ? 20 : 10))
    const note = { feed: `${who} годує Барабольку. Ням!`, play: `${who} грається з Бараболькою.`, candle: `${who} засвічує свічку. Тепер не страшно.` }[act]
    const v = await petView(chat, note)
    save()
    await ctx.editMessageText(v.text, { reply_markup: v.reply_markup }).catch(() => {})
  })

  // Капсула часу
  bot.command("capsule", async (ctx) => {
    const m = String(ctx.match || "").match(/^(\d{1,2}\.\d{1,2}\.\d{4}|\d{1,4})\s+([\s\S]+)$/)
    const help = "💌 Капсула часу\n\n/capsule 25.12.2027 Привіт із минулого!\n/capsule 30 Відкрити через 30 днів"
    if (!m) return ctx.reply(help)
    const today = kyivNow().dayNum
    let due
    if (m[1].includes(".")) {
      const [d, mo, y] = m[1].split(".").map(Number)
      const dt = new Date(Date.UTC(y, mo - 1, d))
      if (dt.getUTCDate() !== d || dt.getUTCMonth() !== mo - 1) return ctx.reply("⚠️ Такої дати немає.")
      due = dt.getTime() / 86400000
    } else due = today + Number(m[1])
    if (due <= today) return ctx.reply("⚠️ Дата має бути в майбутньому.")
    const chat = ensureChat(ctx.chat.id)
    chat.capsules ||= []
    if (chat.capsules.length >= 20) return ctx.reply("⚠️ Уже є 20 капсул, дочекайтеся відкриття.")
    chat.capsules.push({ due, made: today, by: ctx.from.first_name, text: m[2].slice(0, 2000) })
    save()
    await ctx.deleteMessage().catch(() => {})
    await ctx.reply(`🔒 Капсулу від ${ctx.from.first_name} запечатано. Відкриється ${dayLabel(due)}, ${new Date(due * 86400000).getUTCFullYear()} р.`)
  })

  // Детектив
  bot.command("detective", async (ctx) => {
    const chat = ensureChat(ctx.chat.id)
    chat.det ||= { ep: 0, votes: {}, day: kyivNow().dayNum }
    save()
    const e = episode(chat.det.ep)
    await ctx.reply(e.text, { reply_markup: e.reply_markup })
  })
  bot.callbackQuery(/^det:(\d):([01])$/, async (ctx) => {
    const d = getChat(ctx.chat.id)?.det
    if (!d || d.ep !== Number(ctx.match[1])) return ctx.answerCallbackQuery({ text: "Ця частина вже минула" })
    d.votes[ctx.from.id] = Number(ctx.match[2])
    save()
    await ctx.answerCallbackQuery({ text: "Голос враховано 🕵️" })
  })

  // Хто це сказав
  bot.command("guess", async (ctx) => {
    if (ctx.chat.type === "private") return ctx.reply("🎭 Ця гра для сімейної групи: додайте туди бота й напишіть /guess.")
    const chat = ensureChat(ctx.chat.id)
    chat.guess = { q: pick(QUESTIONS), answers: {}, votes: {}, open: false, score: chat.guess?.score || {} }
    save()
    await ctx.reply(`🎭 Хто це сказав?\n\n${chat.guess.q}\n\nВідповідайте боту в особисті. Коли відповіли всі (мінімум двоє), тисніть «Розкрити».`, {
      reply_markup: new InlineKeyboard()
        .url("✍️ Відповісти таємно", `https://t.me/${ctx.me.username}?start=g_${ctx.chat.id}`).row()
        .text("👀 Розкрити", "gs:open"),
    })
  })
  bot.command("start", async (ctx, next) => {
    const id = String(ctx.match || "").match(/^g_(-?\d+)$/)?.[1]
    if (!id || ctx.chat.type !== "private") return next()
    const g = getChat(id)?.guess
    if (!g || g.open) return ctx.reply("Ця гра вже завершена.")
    // приймаємо відповіді лише від учасників тієї групи
    const member = await ctx.api.getChatMember(id, ctx.from.id).catch(() => null)
    if (!member || ["left", "kicked"].includes(member.status)) return ctx.reply("Ця гра для учасників іншої групи.")
    pending.set(ctx.from.id, id)
    await ctx.reply(`${g.q}\n\nНапишіть відповідь одним повідомленням 👇`)
  })
  bot.on("message:text", async (ctx, next) => {
    const id = pending.get(ctx.from?.id)
    const text = ctx.message.text
    if (!id || ctx.chat.type !== "private" || /^(\/|📅|⚡|🧰)/u.test(text)) return next()
    pending.delete(ctx.from.id)
    const g = getChat(id)?.guess
    if (!g || g.open) return ctx.reply("Гра вже завершена.")
    g.answers[ctx.from.id] = { name: ctx.from.first_name, text: text.slice(0, 500) }
    save()
    await ctx.reply("🤫 Прийнято! Поверніться в групу.")
  })
  bot.callbackQuery("gs:open", async (ctx) => {
    const g = getChat(ctx.chat.id)?.guess
    const list = g ? Object.entries(g.answers) : []
    if (!g || g.open) return ctx.answerCallbackQuery({ text: "Уже розкрито" })
    if (list.length < 2) return ctx.answerCallbackQuery({ text: "Потрібно хоча б дві відповіді", show_alert: true })
    g.open = true
    g.order = list.map(([uid]) => uid).sort(() => Math.random() - 0.5)
    save()
    await ctx.answerCallbackQuery()
    for (const [i, uid] of g.order.entries()) {
      const kb = new InlineKeyboard()
      for (const [other, a] of list) kb.text(a.name, `gs:v:${i}:${other}`).row()
      await ctx.reply(`Відповідь №${i + 1}: «${g.answers[uid].text}»\n\nХто це?`, { reply_markup: kb })
    }
    await ctx.reply("Проголосували?", { reply_markup: new InlineKeyboard().text("🏆 Підсумок", "gs:end") })
  })
  bot.callbackQuery(/^gs:v:(\d+):(\d+)$/, async (ctx) => {
    const g = getChat(ctx.chat.id)?.guess
    const author = g?.order?.[Number(ctx.match[1])]
    if (!author || g.done) return ctx.answerCallbackQuery({ text: "Гра завершена" })
    if (author === String(ctx.from.id)) return ctx.answerCallbackQuery({ text: "Це ж ваша відповідь 😄" })
    const key = `${ctx.match[1]}:${ctx.from.id}`
    if (g.votes[key]) return ctx.answerCallbackQuery({ text: "Ви вже голосували" })
    g.votes[key] = { ok: author === ctx.match[2], name: ctx.from.first_name, uid: ctx.from.id }
    save()
    await ctx.answerCallbackQuery({ text: "Записано!" })
  })
  bot.callbackQuery("gs:end", async (ctx) => {
    await ctx.answerCallbackQuery()
    const g = getChat(ctx.chat.id)?.guess
    if (!g?.open || g.done) return
    g.done = true
    for (const v of Object.values(g.votes)) {
      const s = (g.score[v.uid] ||= { name: v.name, n: 0 })
      if (v.ok) s.n++
    }
    save()
    const authors = g.order.map((uid, i) => `№${i + 1}: ${g.answers[uid].name}`).join("\n")
    const top = Object.values(g.score).sort((a, b) => b.n - a.n).map((s) => `${s.name}: ${s.n}`).join("\n")
    await ctx.reply(`Автори:\n${authors}\n\n🏆 Загальний рахунок:\n${top || "поки порожньо"}`)
  })

  // Листівка
  bot.command("card", async (ctx) => {
    const name = String(ctx.match || "").trim().slice(0, 30) || ctx.from.first_name
    const v = villages[currentVillage(ensureChat(ctx.chat.id))]
    const weather = (await getWeatherText(v.lat, v.lon)).split("\n")[1] || ""
    const png = await makeCard(name, weather)
    await ctx.replyWithPhoto(new InputFile(png, "card.png"), { caption: "💐 Листівка готова, перешліть кому треба. Іншому імені: /card Мамо" })
  })

  setInterval(() => tick(bot.api).catch((e) => console.error("[family]", e)), 10 * 60_000)
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

async function label(text, size, width, color) {
  const input = await sharp({
    text: { text: `<span foreground="${color}">${esc(text)}</span>`, font: `DejaVu Sans Bold ${size}`, fontfile: FONT, width, align: "centre", rgba: true, dpi: 96 },
  }).png().toBuffer()
  const { width: w } = await sharp(input).metadata()
  return { input, w }
}

export async function makeCard(name, weather) {
  const [a, b] = pick([["#ff9a9e", "#fad0c4"], ["#a18cd1", "#fbc2eb"], ["#84fab0", "#8fd3f4"], ["#f6d365", "#fda085"]])
  const dots = Array.from({ length: 40 }, () => `<circle cx="${Math.random() * 1080}" cy="${Math.random() * 1080}" r="${4 + Math.random() * 14}" fill="#fff" opacity=".5"/>`).join("")
  const bg = `<svg width="1080" height="1080"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="1080" height="1080" fill="url(#g)"/>${dots}<rect x="90" y="250" width="900" height="580" rx="50" fill="#fff" opacity=".88"/></svg>`
  const layers = []
  for (const [text, size, top, color] of [[`${name},`, 54, 330, "#c0395a"], [pick(["гарного дня!", "обіймаємо тебе!", "хай буде світло!", "ми тебе любимо!"]), 40, 500, "#333333"], [weather, 22, 700, "#555555"]]) {
    if (!text) continue
    const l = await label(text, size, 820, color)
    layers.push({ input: l.input, top, left: Math.max(0, Math.round((1080 - l.w) / 2)) })
  }
  return sharp(Buffer.from(bg)).composite(layers).png().toBuffer()
}

// доставка капсул (з 10:00) і нових частин детектива (з 19:00)
export async function tick(api, now = kyivNow()) {
  for (const [id, chat] of allChats()) {
    if (!/^-?\d+$/.test(id)) continue
    if (now.minutes >= 600 && now.minutes < 1320) {
      for (const c of [...(chat.capsules || [])]) {
        if (c.due > now.dayNum) continue
        const ok = await safeSend(api, id, `💌 Капсула часу від ${c.by} (запечатана ${dayLabel(c.made)}):\n\n${c.text}`)
        if (ok) chat.capsules.splice(chat.capsules.indexOf(c), 1)
      }
    }
    const d = chat.det
    if (d && now.dayNum > d.day && now.minutes >= 1140 && now.minutes < 1320 && Object.keys(d.votes).length) {
      const { done, msg } = nextPart(d)
      const ok = await safeSend(api, id, msg.text, { extra: msg.reply_markup ? { reply_markup: msg.reply_markup } : {} })
      if (ok) {
        if (done) delete chat.det
        else chat.det = { ep: d.ep + 1, votes: {}, day: now.dayNum }
      }
    }
  }
  save()
}
