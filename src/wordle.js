// «Слово дня»: сімейна гра. Командою /word [слово] або просто словом у приватному чаті
import { ensureChat, getChat, save } from "./store.js"
import { kyivNow } from "./schedule.js"
import { DAILY } from "./words.js"

const gcd = (a, b) => (b ? gcd(b, a % b) : a)
let STEP = 97 // взаємно просте з розміром списку, тож слова не повторюються протягом усього циклу
while (gcd(STEP, DAILY.length) !== 1) STEP++
export const wordFor = (dayNum) => DAILY[(dayNum * STEP) % DAILY.length]
const LETTERS = "абвгґдеєжзиіїйклмнопрстуфхцчшщьюя"

// пʼять клітинок: 2 = на місці, 1 = є в слові, 0 = немає (з урахуванням повторів)
export function score(guess, answer) {
  const res = [0, 0, 0, 0, 0]
  const left = {}
  for (let i = 0; i < 5; i++) {
    if (guess[i] === answer[i]) res[i] = 2
    else left[answer[i]] = (left[answer[i]] || 0) + 1
  }
  for (let i = 0; i < 5; i++) {
    if (res[i] === 0 && left[guess[i]] > 0) { res[i] = 1; left[guess[i]]-- }
  }
  return res
}

const SQ = ["⬛", "🟨", "🟩"]
const row = (g, r) => `${r.map((x) => SQ[x]).join("")}  ${g.toUpperCase()}`

function today(chat, dayNum) {
  if (!chat.word || chat.word.day !== dayNum) chat.word = { day: dayNum, games: {}, stats: chat.word?.stats || {} }
  return chat.word
}

function board(game, answer) {
  const used = { good: new Set(), bad: new Set() }
  for (const g of game.guesses) score(g, answer).forEach((r, i) => (r ? used.good : used.bad).add(g[i]))
  const rest = [...LETTERS].filter((l) => !used.good.has(l) && !used.bad.has(l)).join("")
  return { lines: game.guesses.map((g) => row(g, score(g, answer))).join("\n"), rest }
}

function finish(w, uid, name, won) {
  const s = (w.stats[uid] ||= { name, played: 0, won: 0, streak: 0, best: 0, last: 0 })
  s.name = name
  s.played++
  if (won) {
    s.won++
    s.streak = s.last === w.day - 1 ? s.streak + 1 : 1
    s.best = Math.max(s.best, s.streak)
  } else s.streak = 0
  s.last = w.day
}

function table(w) {
  const list = Object.values(w.stats).sort((a, b) => b.streak - a.streak || b.won - a.won)
  if (!list.length) return ""
  return "\n\n🏆 Серії днів:\n" + list.map((s) => `${s.name}: ${s.streak} 🔥 (виграно ${s.won} з ${s.played})`).join("\n")
}

export async function play(ctx, raw) {
  const { dayNum } = kyivNow()
  const chat = ensureChat(ctx.chat.id)
  const w = today(chat, dayNum)
  const answer = wordFor(dayNum)
  const uid = ctx.from.id
  const name = ctx.from.first_name
  const game = (w.games[uid] ||= { guesses: [], done: false })
  const num = dayNum - 20000

  if (!raw) {
    const head = `🔤 Слово дня №${num}\nВгадайте слово з 5 літер за 6 спроб.\n🟩 літера на місці, 🟨 є в слові, але не тут, ⬛ немає.`
    if (!game.guesses.length) return ctx.reply(`${head}\n\nПишіть слово прямо сюди${ctx.chat.type === "private" ? "" : " командою /word слово"}.${table(w)}`)
    const b = board(game, answer)
    return ctx.reply(`${head}\n\n${b.lines}${game.done ? "" : `\n\nСпроб лишилось: ${6 - game.guesses.length}`}${table(w)}`)
  }

  if (game.done) return ctx.reply("Ви вже зіграли сьогодні. Нове слово буде завтра 🌅")
  const guess = raw.toLowerCase().replace(/ґ/g, "ґ").trim()
  if (!/^[а-яіїєґ]{5}$/.test(guess)) return ctx.reply("Потрібне слово з п’яти українських літер.")
  if (game.guesses.includes(guess)) return ctx.reply("Це слово вже було, спробуйте інше.")

  game.guesses.push(guess)
  const won = guess === answer
  if (won || game.guesses.length === 6) {
    game.done = true
    finish(w, uid, name, won)
  }
  save()

  const b = board(game, answer)
  if (won) {
    const share = game.guesses.map((g) => score(g, answer).map((x) => SQ[x]).join("")).join("\n")
    return ctx.reply(`🎉 ${name} вгадує за ${game.guesses.length}/6!\n\n${share}${table(w)}`)
  }
  if (game.done) return ctx.reply(`😔 Не вдалося. Загадане слово: ${answer.toUpperCase()}\n\n${b.lines}${table(w)}`)
  await ctx.reply(`${b.lines}\n\nСпроб лишилось: ${6 - game.guesses.length}\nЛітери без підказок: ${b.rest}`)
}

export function registerWordle(bot) {
  bot.command("word", (ctx) => play(ctx, String(ctx.match || "").trim()))
  // у приватному чаті слово можна писати просто так, але лише коли гру розпочато
  bot.on("message:text", async (ctx, next) => {
    const t = ctx.message.text.trim()
    if (ctx.chat.type !== "private" || !/^[А-Яа-яІіЇїЄєҐґ]{5}$/.test(t)) return next()
    const g = getChat(ctx.chat.id)?.word
    if (!g || g.day !== kyivNow().dayNum || !g.games[ctx.from.id] || g.games[ctx.from.id].done) return next()
    return play(ctx, t)
  })
}
