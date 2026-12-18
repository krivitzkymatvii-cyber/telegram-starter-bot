// Наліпки з фото: надішліть боту фото, отримайте стікер 512×512 (форма, білий контур, тінь, підпис)
import { InlineKeyboard, InputFile } from "grammy"
import { fileURLToPath } from "node:url"
import sharp from "sharp"

const FONT = fileURLToPath(new URL("../assets/font.ttf", import.meta.url))
const SIZE = 512
const BOX = 420

const SHAPES = {
  circle: { icon: "⭕", path: `M${BOX / 2} 0a${BOX / 2} ${BOX / 2} 0 1 0 .01 0Z` },
  rounded: { icon: "🟦", path: `M90 0H${BOX - 90}Q${BOX} 0 ${BOX} 90V${BOX - 90}Q${BOX} ${BOX} ${BOX - 90} ${BOX}H90Q0 ${BOX} 0 ${BOX - 90}V90Q0 0 90 0Z` },
  star: { icon: "⭐", path: starPath() },
  heart: { icon: "❤️", path: "M210 400C40 275-5 160 65 80 115 25 185 45 210 105 235 45 305 25 355 80 425 160 380 275 210 400Z" },
}

function starPath() {
  const pts = []
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 105 : 215
    const a = (Math.PI / 5) * i - Math.PI / 2
    pts.push(`${(BOX / 2 + r * Math.cos(a)).toFixed(1)} ${(BOX / 2 + r * Math.sin(a) * 0.98 + 8).toFixed(1)}`)
  }
  return `M${pts.join("L")}Z`
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

async function textLayer(text, color) {
  const size = text.length > 16 ? 17 : 23
  return sharp({
    text: { text: `<span foreground="${color}">${esc(text)}</span>`, font: `DejaVu Sans Bold ${size}`, fontfile: FONT, width: 480, align: "centre", rgba: true, dpi: 96 },
  }).png().toBuffer()
}

export async function renderSticker(photo, shape = "circle", caption = "") {
  const sh = SHAPES[shape] || SHAPES.circle
  // шрифт не має емодзі, тож лишаємо літери, цифри й розділові знаки
  const text = caption.replace(/[^\p{L}\p{N}\s.,!?:;'"’\-–—()+%&@#\/]/gu, "").replace(/\s+/g, " ").trim().slice(0, 28)
  const top = text ? 20 : (SIZE - BOX) / 2
  const left = (SIZE - BOX) / 2
  const mask = Buffer.from(`<svg width="${BOX}" height="${BOX}"><path d="${sh.path}" fill="#fff"/></svg>`)

  const picture = await sharp(photo)
    .rotate()
    .resize(BOX, BOX, { fit: "cover", position: "attention" })
    .composite([{ input: mask, blend: "dest-in" }])
    .png()
    .toBuffer()

  const shapeSvg = (fill, extra = "") =>
    Buffer.from(`<svg width="${SIZE}" height="${SIZE}"><g transform="translate(${left} ${top})"><path d="${sh.path}" fill="${fill}" ${extra}/></g></svg>`)
  const outline = shapeSvg("#fff", `stroke="#fff" stroke-width="26" stroke-linejoin="round"`)
  const shadow = await sharp(shapeSvg("#000", `stroke="#000" stroke-width="26" stroke-linejoin="round" opacity=".35"`)).blur(7).png().toBuffer()

  const layers = [
    { input: shadow, top: 5, left: 0 },
    { input: outline, top: 0, left: 0 },
    { input: picture, top, left },
  ]

  if (text) {
    const dark = await textLayer(text, "#1b1b1b")
    const white = await textLayer(text, "#ffffff")
    const { width: w, height: h } = await sharp(white).metadata()
    const x = Math.round((SIZE - w) / 2)
    const y = Math.min(SIZE - h - 6, top + BOX + 22)
    for (const [dx, dy] of [[-3, 0], [3, 0], [0, -3], [0, 3], [-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      layers.push({ input: dark, top: y + dy, left: x + dx })
    }
    layers.push({ input: white, top: y, left: x })
  }

  return sharp({ create: { width: SIZE, height: SIZE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(layers)
    .webp({ quality: 92 })
    .toBuffer()
}

// ---------- бот ----------
const sessions = new Map() // userId -> { photo, shape, caption, at }
const pendingCaption = new Set()
const keep = (uid, s) => {
  sessions.set(uid, { ...s, at: Date.now() })
  if (sessions.size > 40) {
    const oldest = [...sessions.entries()].sort((a, b) => a[1].at - b[1].at)[0][0]
    sessions.delete(oldest)
  }
}

function keyboard(s) {
  const kb = new InlineKeyboard()
  for (const [id, v] of Object.entries(SHAPES)) kb.text(`${s.shape === id ? "✅" : ""}${v.icon}`, `sk:s:${id}`)
  return kb
    .row()
    .text(s.caption ? "✍️ Змінити підпис" : "✍️ Додати підпис", "sk:cap")
    .text("🚫 Без підпису", "sk:nocap")
    .row()
    .text("➕ У мій пакет наліпок", "sk:pack")
}

async function send(ctx, s) {
  const webp = await renderSticker(s.photo, s.shape, s.caption)
  s.webp = webp
  await ctx.replyWithSticker(new InputFile(webp, "sticker.webp"))
  await ctx.reply("Можна змінити вигляд 👇", { reply_markup: keyboard(s) })
}

export function registerStickers(bot) {
  bot.command("sticker", (ctx) =>
    ctx.reply("🎨 Надішліть мені фото, і я зроблю з нього наліпку для Telegram.\nПідпис на наліпці: напишіть його в підписі до фото.")
  )

  bot.on("message:photo", async (ctx, next) => {
    const caption = ctx.message.caption || ""
    if (ctx.chat.type !== "private" && !caption.startsWith("/sticker")) return next()
    try {
      const largest = ctx.message.photo.at(-1)
      const file = await ctx.api.getFile(largest.file_id)
      const res = await fetch(`https://api.telegram.org/file/bot${ctx.api.token}/${file.file_path}`)
      const photo = Buffer.from(await res.arrayBuffer())
      const s = { photo, shape: "circle", caption: caption.replace(/^\/sticker\S*\s*/, "") }
      keep(ctx.from.id, s)
      await send(ctx, s)
    } catch (e) {
      console.error("[sticker]", e?.message || e)
      await ctx.reply("⚠️ Не вдалося зробити наліпку з цього фото. Спробуйте інше.")
    }
  })

  bot.callbackQuery(/^sk:(s:\w+|cap|nocap|pack)$/, async (ctx) => {
    const s = sessions.get(ctx.from.id)
    if (!s) return ctx.answerCallbackQuery({ text: "Надішліть фото ще раз 📷", show_alert: true })
    const action = ctx.match[1]
    try {
      if (action.startsWith("s:")) {
        const shape = action.slice(2)
        if (!SHAPES[shape]) return ctx.answerCallbackQuery()
        s.shape = shape
        await ctx.answerCallbackQuery()
        return send(ctx, s)
      }
      if (action === "nocap") {
        s.caption = ""
        await ctx.answerCallbackQuery()
        return send(ctx, s)
      }
      if (action === "cap") {
        pendingCaption.add(ctx.from.id)
        await ctx.answerCallbackQuery()
        return ctx.reply("✍️ Напишіть підпис (до 28 символів):")
      }
      // у пакет
      await ctx.answerCallbackQuery({ text: "Додаю…" })
      const name = `s${ctx.from.id}_by_${ctx.me.username}`
      const item = { sticker: new InputFile(s.webp, "sticker.webp"), format: "static", emoji_list: ["😄"] }
      try {
        await ctx.api.createNewStickerSet(ctx.from.id, name, "Мої наліпки", [item])
      } catch (e) {
        if (!/already occupied|name is already/i.test(String(e?.description || e?.message))) throw e
        await ctx.api.addStickerToSet(ctx.from.id, name, { ...item, sticker: new InputFile(s.webp, "sticker.webp") })
      }
      await ctx.reply(`✅ Додано до вашого пакета: https://t.me/addstickers/${name}`)
    } catch (e) {
      console.error("[sticker]", e?.description || e?.message || e)
      await ctx.reply("⚠️ Не вийшло. Спробуйте ще раз або надішліть інше фото.")
    }
  })

  bot.on("message:text", async (ctx, next) => {
    if (!pendingCaption.has(ctx.from.id) || ctx.chat.type !== "private" || ctx.message.text.startsWith("/")) return next()
    pendingCaption.delete(ctx.from.id)
    const s = sessions.get(ctx.from.id)
    if (!s) return ctx.reply("Надішліть фото ще раз 📷")
    s.caption = ctx.message.text.slice(0, 28)
    await send(ctx, s)
  })
}
