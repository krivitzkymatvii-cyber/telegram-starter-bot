// Зручний інтерфейс кнопками: головне меню, що оновлюється на місці, живий статус світла,
// розділи «Дім і побут» та «Розваги», кнопки швидкого доступу внизу екрана (у приватному чаті).
import { InlineKeyboard, Keyboard } from "grammy"
import { villages, villageIds } from "./villages.js"
import { getSchedule } from "./outages.js"
import { getWeatherText } from "./weather.js"
import { ensureChat, getChat, subscribe, unsubscribe, save, getAlarm } from "./store.js"
import { kyivNow, fmtTime, fmtDur, currentStatus } from "./schedule.js"

const withTimeout = (p, ms) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))])

// Запам'ятовує обробники команд, щоб кнопки могли запускати їх без дублювання коду.
export function captureCommands(bot) {
  const registry = new Map()
  const orig = bot.command.bind(bot)

  // Раз на чат (і після зміни версії) показуємо кнопки внизу без жодних викликів.
  // У групах реагуємо лише на команди, щоб не відповідати на кожне повідомлення.
  bot.use(async (ctx, next) => {
    try {
      const text = ctx.message?.text || ""
      const known = ctx.chat && getChat(ctx.chat.id)
      const isCmd = text.startsWith("/") && !/^\/menu(@\w+)?\s+(off|on)\b/i.test(text)
      const worthy = ctx.callbackQuery || (ctx.message && (ctx.chat?.type === "private" || isCmd))
      if (known && worthy) await ensureQuickKeyboard(ctx)
    } catch (e) {
      console.error("[ui] keyboard:", e?.description || e?.message || e)
    }
    await next()
  })

  bot.command = (name, ...handlers) => {
    for (const n of [].concat(name)) registry.set(n, handlers[handlers.length - 1])
    return orig(name, ...handlers)
  }

  return registry
}

export function currentVillage(chat) {
  if (villages[chat.ui?.v]) return chat.ui.v
  return chat.villages?.find((id) => villages[id]) || villageIds[0]
}

// Рядок «світло є / немає» за слотами сьогодні й завтра (чиста функція, її легко перевірити)
export function statusFromSlots(todaySlots, tomorrowSlots, minutes) {
  const slots = tomorrowSlots ? [...todaySlots, ...tomorrowSlots] : todaySlots
  const st = currentStatus(slots, minutes)

  if (st.off) {
    return st.changeAt === null
      ? "🔴 Світла немає, за графіком до кінця доби"
      : `🔴 Світла немає. З'явиться о ${fmtTime(st.changeAt)} (через ${fmtDur(st.changeAt - minutes)})`
  }

  return st.nextOutage
    ? `🟢 Світло є. Відключення о ${fmtTime(st.nextOutage[0])} (через ${fmtDur(st.nextOutage[0] - minutes)})`
    : "🟢 Світло є, відключень за графіком більше немає"
}

async function liveStatus(village) {
  const today = await getSchedule("today", village.queue, undefined, village)
  if (!today) return "ℹ️ Графік на сьогодні ще не опублікований"
  const tomorrow = await getSchedule("tomorrow", village.queue, undefined, village).catch(() => null)
  return statusFromSlots(today.slots, tomorrow?.slots, kyivNow().minutes)
}

export async function homeView(chat) {
  const vid = currentVillage(chat)
  const v = villages[vid]
  const subscribed = (chat.villages || []).includes(vid)

  let status = ""
  try {
    status = await withTimeout(liveStatus(v), 4000)
  } catch {
    // без мережі меню все одно відкривається
  }

  const alarm = getAlarm()
  const text = [
    alarm.active ? `🚨 Триває тривога: ${alarm.scope}` : "",
    `⚡ ${v.name}`,
    `Черга ${v.queue}`,
    status,
    subscribed ? "🔔 Сповіщення увімкнені" : "🔕 Сповіщення вимкнені",
    "Оберіть дію 👇",
  ]
    .filter(Boolean)
    .join("\n\n")
    .replace(`⚡ ${v.name}\n\nЧерга`, `⚡ ${v.name}\nЧерга`)

  const kb = new InlineKeyboard()
  for (const id of villageIds) kb.text(`${id === vid ? "✅ " : ""}${villages[id].short}`, `ui:v:${id}`)
  kb.row()
    .text("📅 Сьогодні", `d:${vid}:today`)
    .text("📅 Завтра", `d:${vid}:tomorrow`)
    .row()
    .text("⚡ Що зараз", `n:${vid}`)
    .text("📊 Статистика", `s:${vid}`)
    .row()
    .text("🚨 Тривога", "ui:run:alarm")
    .text("🌦 Погода", "ui:weather")
    .row()
    .text("🧰 Дім і побут", "ui:sec:home")
    .text("🎈 Розваги", "ui:sec:fun")
    .row()
    .text(subscribed ? "🔕 Вимкнути сповіщення" : "🔔 Підписатися", "ui:sub")
    .text("⚙️ Налаштування", "st:open")

  return { text, kb }
}

const SECTIONS = {
  home: {
    title: "🧰 Дім і побут",
    rows: [
      [["⚡ Електрика", "meter"], ["🔥 Газ", "gas"]],
      [["💵 Курс", "rates"], ["⏰ Нагадування", "reminders"]],
      [["📆 Щомісячне", "monthly"], ["🗓 Календар", "calendar"]],
      [["📰 Новини", "news"]],
    ],
  },
  fun: {
    title: "🎈 Розваги",
    rows: [
      [["🧠 Факт", "fact"], ["😄 Жарт", "joke"]],
      [["🧩 Загадка", "riddle"], ["📖 Прислів'я", "proverb"]],
      [["❓ Вікторина", "quiz"], ["🌙 Казка", "kazka"]],
      [["📚 Казки за темами", "kazky"], ["📜 День в історії", "history"]],
    ],
  },
}

export function sectionView(name) {
  const s = SECTIONS[name]
  const kb = new InlineKeyboard()
  for (const row of s.rows) {
    for (const [label, cmd] of row) kb.text(label, `ui:run:${cmd}`)
    kb.row()
  }
  kb.text("⬅️ Меню", "ui:home")
  return { text: `${s.title}\n\nОберіть, що показати:`, kb }
}

const ALLOWED = new Set(Object.values(SECTIONS).flatMap((s) => s.rows.flat().map(([, c]) => c)).concat(["alarm", "stats"]))

// Версія розкладки клавіатури: збільшіть, щоб усі чати отримали оновлену один раз
export const KB_VERSION = 2

// У приватному чаті: підписи кнопок. У групах (де при режимі приватності доходять лише команди):
// самі кнопки мають вигляд команд.
const PRIVATE_KB = [
  ["📅 Сьогодні", "📅 Завтра", "⚡ Зараз"],
  ["🚨 Тривога", "🌦 Погода", "📊 Статистика"],
  ["🧰 Дім і побут", "🎈 Розваги", "🏠 Меню"],
]
const GROUP_KB = [
  ["/today", "/tomorrow", "/now"],
  ["/alarm", "/stats", "/menu"],
]

export function quickKeyboard(chatType = "private") {
  const rows = chatType === "private" ? PRIVATE_KB : GROUP_KB
  const kb = new Keyboard()
  rows.forEach((row, i) => {
    if (i > 0) kb.row()
    for (const label of row) kb.text(label)
  })
  kb.resized()
  if (typeof kb.persistent === "function") kb.persistent()
  return kb
}

// Показує клавіатуру внизу чату: примусово або якщо її ще не було / змінилась версія.
export async function ensureQuickKeyboard(ctx, force = false) {
  const chat = ensureChat(ctx.chat.id)
  const cur = chat.ui?.kb
  if (!force && (cur === -1 || cur === KB_VERSION)) return false

  chat.ui = { ...(chat.ui || {}), kb: KB_VERSION }
  save()
  await ctx.reply(
    force ? "📲 Кнопки внизу екрана. Сховати: /menu off" : "📲 Кнопки швидкого доступу тепер завжди внизу екрана.\nСховати: /menu off",
    { reply_markup: quickKeyboard(ctx.chat.type) }
  )
  return true
}

async function render(ctx, view, edit) {
  const opts = { reply_markup: view.kb }

  if (edit) {
    try {
      await ctx.editMessageText(view.text, opts)
      return
    } catch (e) {
      if (/not modified/i.test(e?.description || e?.message || "")) return
      // повідомлення не текстове чи застаре: надсилаємо нове
    }
  }

  await ctx.reply(view.text, opts)
}

export async function showHome(ctx, edit = false) {
  const chat = ensureChat(ctx.chat.id)
  await render(ctx, await homeView(chat), edit)
}

export async function startHub(ctx) {
  ensureChat(ctx.chat.id) // щоб доходили тривоги й поради
  save()

  await showHome(ctx, false)
}

export function registerUI(bot, { registry, showDay, showNow }) {
  bot.command("menu", async (ctx) => {
    const arg = (ctx.match || "").trim().toLowerCase()

    if (arg === "off" || arg === "вимкнути") {
      const chat = ensureChat(ctx.chat.id)
      chat.ui = { ...(chat.ui || {}), kb: -1 } // більше не показувати автоматично
      save()
      return ctx.reply("Кнопки внизу сховано. Повернути: /menu on", {
        reply_markup: { remove_keyboard: true },
      })
    }

    if (arg === "on" || arg === "увімкнути") {
      await ensureQuickKeyboard(ctx, true)
    }

    return showHome(ctx, false)
  })

  bot.callbackQuery("ui:home", async (ctx) => {
    await ctx.answerCallbackQuery()
    await showHome(ctx, true)
  })

  bot.callbackQuery(/^ui:v:(\w+)$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    const id = ctx.match[1]
    if (!villages[id]) return
    const chat = ensureChat(ctx.chat.id)
    chat.ui = { ...(chat.ui || {}), v: id }
    save()
    await showHome(ctx, true)
  })

  bot.callbackQuery("ui:sub", async (ctx) => {
    const chat = ensureChat(ctx.chat.id)
    const id = currentVillage(chat)
    const was = chat.villages.includes(id)

    if (was) unsubscribe(chat, id)
    else subscribe(chat, id)
    save()

    await ctx.answerCallbackQuery({ text: was ? "Сповіщення вимкнено 🔕" : "Підписано 🔔" })
    await showHome(ctx, true)
  })

  bot.callbackQuery(/^ui:sec:(home|fun)$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    await render(ctx, sectionView(ctx.match[1]), true)
  })

  async function sendWeather(ctx) {
    const chat = ensureChat(ctx.chat.id)
    const v = villages[currentVillage(chat)]
    const text = await getWeatherText(v.lat, v.lon)
    await ctx.reply(text ? `📍 ${v.name}\n\n${text}` : "⚠️ Погода тимчасово недоступна.")
  }

  bot.callbackQuery("ui:weather", async (ctx) => {
    await ctx.answerCallbackQuery()
    await sendWeather(ctx)
  })

  // запуск існуючої команди без аргументів
  async function runCommand(ctx, cmd) {
    const handler = registry.get(cmd)

    if (!ALLOWED.has(cmd) || !handler) {
      return ctx.reply("⚠️ Ця функція зараз недоступна.")
    }

    const c = Object.create(ctx)
    Object.defineProperty(c, "match", { value: "" })
    await handler(c)
  }

  // запуск існуючої команди кнопкою (без аргументів)
  bot.callbackQuery(/^ui:run:(\w+)$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    await runCommand(ctx, ctx.match[1])
  })

  // кнопки швидкого доступу внизу екрана
  const mine = async (ctx, fn) => fn(ctx, currentVillage(ensureChat(ctx.chat.id)))
  bot.hears("📅 Сьогодні", (ctx) => mine(ctx, (c, id) => showDay(c, id, "today")))
  bot.hears("📅 Завтра", (ctx) => mine(ctx, (c, id) => showDay(c, id, "tomorrow")))
  bot.hears("⚡ Зараз", (ctx) => mine(ctx, (c, id) => showNow(c, id)))
  bot.hears("🚨 Тривога", (ctx) => runCommand(ctx, "alarm"))
  bot.hears("🌦 Погода", (ctx) => sendWeather(ctx))
  bot.hears("📊 Статистика", (ctx) => runCommand(ctx, "stats"))
  bot.hears("🧰 Дім і побут", (ctx) => render(ctx, sectionView("home"), false))
  bot.hears("🎈 Розваги", (ctx) => render(ctx, sectionView("fun"), false))
  bot.hears("🏠 Меню", (ctx) => showHome(ctx, false))
  bot.hears("🧰 Меню", (ctx) => showHome(ctx, false)) // стара кнопка на телефонах, де клавіатуру ще не оновлено
}
