// Графіки Вінницької області з svitlo.live (сторінка містить таблиці по чергах: сьогодні / завтра)
import crypto from "node:crypto"
import { slotsToIntervals } from "./schedule.js"

const PAGE_URL = "https://svitlo.live/vinnitsya"
const HEAD_RE = /Графік на (сьогодні|завтра)\s*-\s*<span>черга\s*(\d\.\d)<\/span>/g

let cache = { at: 0, html: null }
let inflight = null

async function loadHtml(ttl) {
  if (cache.html && Date.now() - cache.at < ttl) return cache.html
  if (!inflight) {
    inflight = (async () => {
      const res = await fetch(PAGE_URL, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; svitlo-bot)", "Accept-Language": "uk" },
        signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) throw new Error(`svitlo.live: ${res.status}`)
      cache = { at: Date.now(), html: await res.text() }
      return cache.html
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
  return { slots, intervals, totalHours: minutes / 60, url: PAGE_URL, hash }
}
