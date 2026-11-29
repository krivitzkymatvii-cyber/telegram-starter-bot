// Графіки Вінницької області (Вінницяобленерго) з відкритого JSON на GitHub,
// який сам оновлюється з e-svitlo.com.ua. Напряму з disconnection.voe.com.ua / svitlo.live
// сервер бота читати не може: їх закриває Cloudflare («Just a moment…», HTTP 403).
//
// Формат JSON: fact.data["<unix-час доби>"]["GPV2.2"]["1".."24"] = yes | no | first | second | maybe | mfirst | msecond
//   yes — світло є, no — немає всю годину, first — немає перші 30 хв, second — немає другі 30 хв,
//   maybe/mfirst/msecond — можливе відключення (рахуємо як відключення).
import crypto from "node:crypto"
import { slotsToIntervals, kyivNow } from "./schedule.js"

const URLS = (process.env.VINNYTSIA_DATA_URL ? [process.env.VINNYTSIA_DATA_URL] : [
  "https://raw.githubusercontent.com/vn-progr/gpv-voe-vinnytsia/main/data/Vinnytsiaoblenerho.json",
  "https://raw.githubusercontent.com/vn-progr/gpv-voe-vinnytsia/master/data/Vinnytsiaoblenerho.json",
])

let cache = { at: 0, json: null }
let inflight = null

async function loadJson(ttl) {
  if (cache.json && Date.now() - cache.at < ttl) return cache.json
  if (!inflight) {
    inflight = (async () => {
      let lastErr
      for (const url of URLS) {
        try {
          const res = await fetch(`${url}?t=${Math.floor(Date.now() / 60000)}`, {
            headers: { "User-Agent": "svitlo-bot", "Cache-Control": "no-cache" },
            signal: AbortSignal.timeout(15000),
          })
          if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`)
          cache = { at: Date.now(), json: await res.json() }
          return cache.json
        } catch (e) {
          lastErr = e
          console.error("[vinnytsia] fetch error:", e?.cause?.code || "", e?.message || e)
        }
      }
      if (cache.json) return cache.json
      throw lastErr
    })().finally(() => (inflight = null))
  }
  return inflight
}

const OFF_FULL = new Set(["no", "maybe"])
const OFF_FIRST = new Set(["first", "mfirst"]) // немає перші 30 хв години
const OFF_SECOND = new Set(["second", "msecond"]) // немає другі 30 хв години

// 48 слотів по 30 хв (true = немає світла) або null, якщо на цю добу даних немає
export function parseDay(json, dayNum, queue) {
  const data = json?.fact?.data
  if (!data) return null

  for (const [key, queues] of Object.entries(data)) {
    const ts = Number(key)
    if (!Number.isFinite(ts)) continue
    if (kyivNow(new Date(ts * 1000)).dayNum !== dayNum) continue

    const q = queues?.[`GPV${queue}`]
    if (!q) return null

    const slots = []
    for (let h = 1; h <= 24; h++) {
      const v = String(q[String(h)] ?? "yes")
      slots.push(OFF_FULL.has(v) || OFF_FIRST.has(v), OFF_FULL.has(v) || OFF_SECOND.has(v))
    }
    return slots
  }
  return null
}

export async function getVinnytsiaSchedule(day, queue, ttl = 60_000) {
  const json = await loadJson(ttl)
  const dayNum = kyivNow().dayNum + (day === "tomorrow" ? 1 : 0)
  const slots = parseDay(json, dayNum, queue)
  if (!slots) return null

  const intervals = slotsToIntervals(slots)
  const minutes = intervals.reduce((s, [a, b]) => s + (b - a), 0)
  const hash = crypto.createHash("sha1").update(slots.join()).digest("hex")
  return { slots, intervals, totalHours: minutes / 60, url: null, hash }
}
