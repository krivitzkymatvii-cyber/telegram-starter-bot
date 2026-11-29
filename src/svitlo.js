// Графіки Вінницької області з svitlo.live (сторінка містить таблиці по чергах: сьогодні / завтра)
import crypto from "node:crypto"
import { slotsToIntervals } from "./schedule.js"

const PAGE_URL = "https://svitlo.live/vinnitsya"
const HEAD_RE = /Графік на (сьогодні|завтра)\s*-\s*<span>черга\s*(\d\.\d)<\/span>/g

let cache = { at: 0, html: null }
let inflight = null

async function fetchPage() {
  const res = await fetch(PAGE_URL, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "uk-UA,uk;q=0.9,en;q=0.8",
      Referer: "https://svitlo.live/",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(20000),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`svitlo.live HTTP ${res.status}: ${text.slice(0, 120).replace(/\s+/g, " ")}`)
  if (!HEAD_RE.test(text)) {
    HEAD_RE.lastIndex = 0
    throw new Error(`svitlo.live: у відповіді немає таблиць графіка (${text.length} байт): ${text.slice(0, 120).replace(/\s+/g, " ")}`)
  }
  HEAD_RE.lastIndex = 0
  return text
}

async function loadHtml(ttl) {
  if (cache.html && Date.now() - cache.at < ttl) return cache.html
  if (!inflight) {
    inflight = (async () => {
      let lastErr
      for (let i = 0; i < 2; i++) {
        try {
          cache = { at: Date.now(), html: await fetchPage() }
          return cache.html
        } catch (e) {
          lastErr = e
          console.error("[svitlo] fetch error:", e?.cause?.code || "", e?.message || e)
          await new Promise((r) => setTimeout(r, 1500))
        }
      }
      if (cache.html) return cache.html // якщо є стара копія — краще вона
      throw lastErr
    })().finally(() => (inflight = null))
  }
  return inflight
}

// Повертає 24 значення: true = немає світла, false = є, null = графік ще не опублікований
export function parseHours(html, day, queue) {
  const want = day === "today" ? "сьогодні" : "завтра"
  const heads = [...html.matchAll(HEAD_RE)]

  for (let i = 0; i < heads.length; i++) {
    const h = heads[i]
    if (h[1] !== want || h[2] !== queue) continue

    const seg = html.slice(h.index, heads[i + 1]?.index ?? html.length)
    const row = seg.match(/<tr><td>Черга[^<]*<\/td>(.*?)<\/tr>/s)
    if (!row) return null

    const cells = [...row[1].matchAll(/<td class="(on|off|noinfo)">/g)].map((m) => m[1])
    if (cells.length !== 24 || cells.every((c) => c === "noinfo")) return null
    return cells.map((c) => (c === "off" ? true : c === "on" ? false : false))
  }
  return null
}

export async function getSvitloSchedule(day, queue, ttl = 60_000) {
  const html = await loadHtml(ttl)
  const hours = parseHours(html, day, queue)
  if (!hours) return null

  const slots = hours.flatMap((x) => [x, x]) // 24 год -> 48 півгодин
  const intervals = slotsToIntervals(slots)
  const minutes = intervals.reduce((s, [a, b]) => s + (b - a), 0)
  const hash = crypto.createHash("sha1").update(slots.join()).digest("hex")
  return { slots, intervals, totalHours: minutes / 60, url: null, hash }
}
