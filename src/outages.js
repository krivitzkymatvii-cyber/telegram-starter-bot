import sharp from "sharp"
import crypto from "node:crypto"
import { getVinnytsiaSchedule } from "./vinnytsia.js"
import { slotsToIntervals, kyivNow, createStaleState, fixStaleDays } from "./schedule.js"

const API_BASE = "https://api-voe-poweron.inneti.net"

// Геометрія виміряна на картинці 1750×2250. Інші розміри масштабуються.
const REF_W = 1750
const REF_H = 2250
const COL_X0 = 175 // початок першої колонки (00:00)
const COL_W = 64.9 // ширина півгодинної колонки
const ROW_H = 60 // висота рядка (підчерги)
const TABLE_TOPS = [420, 1311] // верх 1-го рядка: 00–12 та 12–24
const DARK_LIMIT = 150 // яскравість < 150 => світла немає

// 48 слотів по 30 хв: true = відключення
export async function getSlots(imageBuffer, queue) {
  const [q, s] = queue.split(".").map(Number)
  const rowIndex = (q - 1) * 2 + (s - 1)

  const { data, info } = await sharp(imageBuffer)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const sx = info.width / REF_W
  const sy = info.height / REF_H
  const slots = []

  for (const top of TABLE_TOPS) {
    const y = Math.round((top + ROW_H * rowIndex + ROW_H / 2 - 2) * sy)

    for (let k = 0; k < 24; k++) {
      const x = Math.round((COL_X0 + COL_W * (k + 0.5)) * sx)
      const i = (y * info.width + x) * info.channels
      const brightness =
        0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
      slots.push(brightness < DARK_LIMIT)
    }
  }

  return slots
}

// ---- завантаження графіків з кешем ----

let cache = { at: 0, days: null }
let inflight = null
const badLogged = new Set()
const staleState = createStaleState()

async function refresh() {
  const url = new URL("/api/options", API_BASE)
  url.searchParams.append("option_key[]", "pw_gpv_image_today")
  url.searchParams.append("option_key[]", "pw_gpv_image_tomorrow")

  const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!res.ok) throw new Error(`API error: ${res.status}`)

  const data = await res.json()
  const options = data["hydra:member"] || []
  const days = {}

  for (const [day, key] of [
    ["today", "pw_gpv_image_today"],
    ["tomorrow", "pw_gpv_image_tomorrow"],
  ]) {
    // основне поле, а якщо там заглушка «{}», пробуємо інші поля ВОЕ з тим самим днем (на випадок, якщо графік лежить в іншому)
    const primary = options.find((o) => o.option_key === key)
    const others = options.filter(
      (o) =>
        o !== primary &&
        /\.(png|jpe?g|webp)(\?|$)/i.test(String(o.value || "")) &&
        /gpv|image|graph|schedule/i.test(o.option_key) &&
        o.option_key.includes(day)
    )
    let found = null
    let lastBad = null

    // поле відсутнє або порожнє: ВОЕ прибрало картинку (графік скасовано чи ще не завантажено); раніше це було мовчки
    if (!primary?.value && !others.length) {
      const related = options
        .filter((o) => /gpv|image|graph|schedule/i.test(o.option_key))
        .map((o) => `${o.option_key}=${JSON.stringify(o.value ?? null).slice(0, 70)}`)
        .join(" | ")
      const sig = `empty:${day}:${related}`
      if (!badLogged.has(sig)) {
        if (badLogged.size > 20) badLogged.clear()
        badLogged.add(sig)
        console.error(`[sched] ${day}: поле ${key} ${primary ? "порожнє" : "відсутнє"} в API. Усі пов'язані поля: ${related.slice(0, 900)}`)
      }
    }

    for (const item of [primary, ...others]) {
      if (!item?.value) continue
      const imgUrl = new URL(item.value, API_BASE).toString()
      let r, buffer
      try {
        r = await fetch(imgUrl, { signal: AbortSignal.timeout(15000) })
        if (!r.ok) throw new Error(`Image error: ${r.status}`)
        buffer = Buffer.from(await r.arrayBuffer())
      } catch (e) {
        if (item === primary) throw e // основне поле: помилка, як і раніше
        continue // запасне поле: просто пропускаємо
      }
      try {
        await sharp(buffer).metadata()
        found = { imgUrl, buffer }
        if (item !== primary && !badLogged.has("alt:" + imgUrl)) {
          badLogged.add("alt:" + imgUrl)
          console.error(`[sched] ${day}: графік знайдено в запасному полі ${item.option_key}`)
        }
        break
      } catch {
        lastBad = { imgUrl, buffer, type: r.headers.get("content-type"), key: item.option_key }
      }
    }

    if (!found) {
      // ВОЕ іноді віддає не картинку (HTML-заглушку, JSON, порожній файл), тож вважаємо графік неопублікованим
      if (lastBad && !badLogged.has(lastBad.imgUrl)) {
        if (badLogged.size > 20) badLogged.clear()
        badLogged.add(lastBad.imgUrl)
        const related = options
          .filter((o) => /gpv|image|graph|schedule/i.test(o.option_key))
          .map((o) => `${o.option_key}=${String(o.value).slice(0, 70)}`)
          .join(" | ")
        console.error(
          `[sched] ${day}: графік ще не опублікований (поле ${lastBad.key}: ${lastBad.type}, ${lastBad.buffer.length} байт, початок: ${JSON.stringify(lastBad.buffer.subarray(0, 40).toString("utf8"))}) ${lastBad.imgUrl}`
        )
        console.error(`[sched] ${day}: усі пов'язані поля API: ${related.slice(0, 900)}`)
      }
      days[day] = null
      continue
    }

    const { imgUrl, buffer } = found

    days[day] = {
      url: imgUrl,
      buffer,
      hash: crypto.createHash("sha1").update(buffer).digest("hex"),
    }
  }

  cache = { at: Date.now(), days: fixStaleDays(days, kyivNow().dayNum, staleState) }
}

async function loadDay(day, ttl) {
  if (!cache.days || Date.now() - cache.at >= ttl) {
    if (!inflight) inflight = refresh().finally(() => (inflight = null))
    await inflight
  }
  return cache.days[day]
}

const memo = new Map()

// { slots, intervals, totalHours, url } або null, якщо графік не опублікований
export async function getSchedule(day, queue, ttl = 60_000, village = null) {
  if (village?.region === "vinnytsia") return getVinnytsiaSchedule(day, queue, ttl)
  const img = await loadDay(day, ttl)
  if (!img) return null

  const key = img.hash + queue
  let r = memo.get(key)

  if (!r) {
    const slots = await getSlots(img.buffer, queue)
    const intervals = slotsToIntervals(slots)
    const minutes = intervals.reduce((sum, [a, b]) => sum + (b - a), 0)
    r = { slots, intervals, totalHours: minutes / 60 }
    if (memo.size > 40) memo.clear()
    memo.set(key, r)
  }

  return { ...r, url: img.url }
}
