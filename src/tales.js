// Казки на ніч для дітей 5–6 років: 210 оригінальних казок за 12 темами.
// Кнопка «📖 Казка на вечір» з'являється під сповіщенням про вечірнє відключення.
// Команди: /kazka (випадкова), /kazka 12, /kazka список, /kazka космос (за темою), /kazka Матвій (з побажанням),
//          /kazky (вибір за темами кнопками).
import { ensureChat, save } from "./store.js"
import {
  CATEGORIES, KEYWORDS, TECH, SPACE, ANIMALS, FRIENDS, NATURE, FEELINGS, SCHOOL, HEALTH,
} from "./tales_data.js"
import { MORE_TALES } from "./tales_more.js"
import { EXTRA_TALES } from "./tales_extra.js"

const LIGHT_RAW = [
  {
    title: "Світлячок Лучик",
    text:
      "Жив собі маленький світлячок Лучик. Щовечора він запалював свій ліхтарик і летів над лугом. Та одного вечора засумував: «Мій вогник такий малесенький. Хіба він комусь потрібен?»\n\n" +
      "Раптом Лучик почув тихий голосок. То загубилося мишеня, і йому було страшно в темряві. «Лучику, посвіти мені, будь ласка!» Лучик засвітив ліхтарик, і мишеня одразу побачило стежку. Потім прибіг зайченя, потім їжачок, і всі пішли за маленьким вогником.\n\n" +
      "Коли вони дісталися додому, мишеня сказало: «Дякую! Твій вогник найкращий у світі». Лучик усміхнувся, бо зрозумів: навіть найменше світло може допомогти. Він склав крильця й солодко заснув.",
  },
  {
    title: "Їжачок і ліхтарик",
    text:
      "Їжачок Колючик ніс подарунок другові через темний ліс. Дорогу йому світив ліхтарик. Та раптом ліхтарик моргнув і згас. «Ой», — злякався Колючик і сів на пеньок.\n\n" +
      "Він підняв голову й побачив над лісом великий місяць і маленькі зірки. Ліс зовсім не був страшним: сова тихо вухкала, цвіркуни співали, а вітер шепотів листям. «Так он воно як! — засміявся Колючик. — У темряві теж живе краса».\n\n" +
      "Він повільно пішов далі й дійшов до друга. Вони пили чай при свічці, слухали цвіркунів і самі не помітили, як заснули.",
  },
  {
    title: "Мишеня і свічка",
    text:
      "Мишеня Тихе жило в маленькій норці. Одного вечора світло зникло, і Тихе затремтіло в кутку. Тоді мама запалила маленьку свічку. Вогник тихенько затанцював, а на стіні з'явилася велика тінь.\n\n" +
      "«Дивись, там дракон!» — шепнуло Тихе. Мама склала пальчики: «А тепер зайчик. А тепер пташка». Мишеня засміялося: тіні були не страшними, а веселими.\n\n" +
      "Вони показували тіні цілий вечір, поки Тихе не позіхнуло. Мама накрила його ковдрою, і воно заснуло, а на стіні ще довго танцював маленький зайчик.",
  },
  {
    title: "Зайчик шукає світло",
    text:
      "Одного разу зайчик Стрибунець вирішив знайти світло, яке кудись зникло. «Піди за сонечком», — порадив жучок. Зайчик побіг на пагорб, але сонечко вже сховалося за обрій.\n\n" +
      "Тоді він зустрів сову. «Сонце відпочиває, — сказала сова. — Воно підніметься вранці, а вночі світить місяць». Зайчик глянув угору й побачив срібний місяць. «Яке гарне світло! — здивувався він. — Воно тихіше за сонячне».\n\n" +
      "Зайчик пішов додому в місячному сяйві й заснув у своїй норі. А вранці сонечко знову зазирнуло у віконце.",
  },
  {
    title: "Чому місяць усміхається",
    text:
      "Давно-давно місяць був дуже серйозним. Він висів над землею й думав: «Усі сплять, а я один не сплю».\n\n" +
      "Та якось дівчинка вийшла на подвір'я, глянула вгору й сказала: «Привіт, місяцю! Дякую, що світиш мені вночі». Місяць здивувався: йому ще ніхто не казав «дякую». Він уперше усміхнувся, і усмішка залишилась на небі.\n\n" +
      "Відтоді кожен, хто бачить місяць, усміхається йому у відповідь. Спробуй і ти: подивися у вікно й усміхнись. Місяць обов'язково усміхнеться тобі.",
  },
  {
    title: "Кіт Мурчик і розетка",
    text:
      "Кіт Мурчик був певен: розетка на стіні — це маленький ротик, який їсть світло. «Коли вона наїсться, світло повертається», — міркував він.\n\n" +
      "Одного вечора світло зникло, і Мурчик сів поруч із розеткою. «Не бійся, — муркнув він. — Я тебе нагодую піснею». І замурчав голосно-голосно. Мурчик співав так довго, що й сам задрімав.\n\n" +
      "А коли прокинувся, світло вже горіло, а розетка здавалася задоволеною. «Я ж казав!» — гордо потягнувся Мурчик. Усі вдома сміялися, а він пішов спати на улюблену подушку.",
  },
  {
    title: "Лампочка, що втомилась",
    text:
      "Лампочка Світляна працювала цілий день: світила на кухні, у коридорі, у кімнаті. Увечері вона дуже втомилась. «Хочу трохи відпочити», — зітхнула вона. І в будинку стало темно.\n\n" +
      "Спершу всі здивувалися, а потім принесли свічку й почали розмовляти. Лампочка слухала й думала: «Як добре, що відпочивати можна всім».\n\n" +
      "Вона трохи подрімала, а коли прокинулась, була свіжою й сильною. Знову засяяла так яскраво, що всі вигукнули: «Ура!» Тож пам'ятай, малюку: відпочинок потрібен усім, навіть лампочкам.",
  },
  {
    title: "Бабусина свічка",
    text:
      "У бабусі була стара свічка. Вона не вміла розповідати казки, зате показувала їх тінями. Коли бабуся підносила руку до стіни, на ній з'являвся ведмедик, потім орел, потім песик.\n\n" +
      "Онуки сміялися й просили: «Ще, бабусю, ще!» Свічка мерехтіла й гріла кімнату теплим світлом. «Бачите, — казала бабуся, — світло буває різне: одне гучне, а інше тихе. Для казки потрібне тихе».\n\n" +
      "Коли діти заснули, свічка ще трохи посвітила й теж задрімала.",
  },
]


export const TALES = [
  ...LIGHT_RAW.map((t) => ({ cat: "light", ...t })),
  ...TECH, ...SPACE, ...ANIMALS, ...FRIENDS, ...NATURE, ...FEELINGS, ...SCHOOL, ...HEALTH,
  ...MORE_TALES, // нові казки в кінці, щоб старі номери не змінились
  ...EXTRA_TALES,
]

export { CATEGORIES }

// Кличний відмінок лише для відомих або безпечних закінчень; інакше без звертання
const VOC = { Матвій: "Матвію", Юстинка: "Юстинко", Юстина: "Юстино", Толік: "Толіку", Вова: "Вово", Юля: "Юлю", Надя: "Надю", Надія: "Надіє", Люда: "Людо", Катя: "Катю" }

export function vocative(name) {
  const n = String(name || "").trim()
  if (!/^[А-ЯІЇЄҐ][а-яіїєґ'’ʼ-]{1,19}$/.test(n)) return ""
  if (VOC[n]) return VOC[n]
  if (/ій$/.test(n)) return n.slice(0, -2) + "ію"
  if (/ія$/.test(n)) return n.slice(0, -2) + "іє"
  if (/ка$/.test(n)) return n.slice(0, -1) + "о"
  if (/я$/.test(n)) return n.slice(0, -1) + "ю"
  return ""
}

export function formatTale(i, name) {
  const t = TALES[i]
  const v = vocative(name)
  return `📖 ${t.title}\n\n${t.text}\n\n🌙 ${v ? `Солодких снів, ${v}!` : "Солодких снів!"}`
}

// Номери казок категорії (індекси в TALES)
export const indexesOf = (catId) => TALES.map((t, i) => (t.cat === catId ? i : -1)).filter((i) => i >= 0)

// Знаходить тему за словом: /kazka космос
export function categoryByWord(word) {
  const w = String(word || "").toLowerCase().replace(/[’ʼ`]/g, "'")
  return CATEGORIES.find((c) => (KEYWORDS[c.id] || []).some((k) => k.replace(/[’ʼ`]/g, "'") === w))?.id || null
}

// не повторюємо останню казку в чаті; можна обмежити темою
export function nextIndex(chat, catId) {
  const pool = catId ? indexesOf(catId) : TALES.map((_, i) => i)
  let i
  do {
    i = pool[Math.floor(Math.random() * pool.length)]
  } while (pool.length > 1 && i === chat.lastTale)
  return i
}

export const taleKeyboard = () => ({ inline_keyboard: [[{ text: "📖 Казка на вечір", callback_data: "tale" }]] })

// Чи варто показувати кнопку під сповіщенням: вечірнє чи нічне відключення від години
export function wantsTaleButton(ev) {
  const h = Math.floor((ev.s % 1440) / 60)
  return (h >= 17 || h < 5) && ev.e - ev.s >= 60
}

const afterTale = () => ({
  inline_keyboard: [[
    { text: "🎲 Ще одну", callback_data: "tale" },
    { text: "📚 За темами", callback_data: "tale:menu" },
  ]],
})

export function menuView() {
  const rows = []
  for (let i = 0; i < CATEGORIES.length; i += 2) {
    rows.push(
      CATEGORIES.slice(i, i + 2).map((c) => ({
        text: `${c.icon} ${c.name}`,
        callback_data: `tale:c:${c.id}`,
      }))
    )
  }
  rows.push([{ text: "🎲 Випадкова казка", callback_data: "tale" }])
  return { text: `📚 Казки за темами (${TALES.length})\n\nОберіть тему:`, kb: { inline_keyboard: rows } }
}

export function categoryView(catId) {
  const c = CATEGORIES.find((x) => x.id === catId)
  if (!c) return menuView()
  const rows = indexesOf(catId).map((i) => [{ text: TALES[i].title, callback_data: `tale:t:${i}` }])
  rows.push([{ text: "⬅️ Теми", callback_data: "tale:menu" }])
  return { text: `${c.icon} ${c.name}\n\nОберіть казку:`, kb: { inline_keyboard: rows } }
}

// Список ділиться на повідомлення до ~3500 символів (ліміт Telegram 4096)
export function listParts() {
  const blocks = CATEGORIES.map(
    (c) =>
      `${c.icon} ${c.name}\n` +
      indexesOf(c.id).map((i) => `${i + 1}. ${TALES[i].title}`).join("\n")
  )
  const parts = []
  let cur = `📚 Усі казки (${TALES.length}):\n\n`
  for (const b of blocks) {
    if (cur.length + b.length > 3500) {
      parts.push(cur.trim())
      cur = ""
    }
    cur += b + "\n\n"
  }
  parts.push((cur + "Оберіть: /kazka 12 або /kazky").trim())
  return parts
}

export const listText = () => listParts().join("\n\n")

async function sendTale(ctx, argText) {
  const chat = ensureChat(ctx.chat.id)
  const arg = (argText || "").trim()

  if (/^(список|list)$/i.test(arg)) {
    for (const part of listParts()) await ctx.reply(part)
    return
  }
  if (/^(теми|меню|menu)$/i.test(arg)) {
    const v = menuView()
    return ctx.reply(v.text, { reply_markup: v.kb })
  }

  let i
  let name = ""
  const num = arg.match(/^(\d{1,3})(?:\s+(\S+))?$/)
  const cat = categoryByWord(arg.split(/\s+/)[0])

  if (num && +num[1] >= 1 && +num[1] <= TALES.length) {
    i = +num[1] - 1
    name = num[2] || ""
  } else if (cat) {
    i = nextIndex(chat, cat)
    name = arg.split(/\s+/)[1] || ""
  } else {
    i = nextIndex(chat)
    name = arg
  }

  chat.lastTale = i
  save()
  await ctx.reply(formatTale(i, name), { reply_markup: afterTale() })
}

// меню редагується на місці, самі казки приходять новими повідомленнями
async function showView(ctx, v) {
  try {
    await ctx.editMessageText(v.text, { reply_markup: v.kb })
  } catch (e) {
    if (/not modified/i.test(e?.description || e?.message || "")) return
    await ctx.reply(v.text, { reply_markup: v.kb })
  }
}

export function registerTales(bot) {
  bot.command("kazka", (ctx) => sendTale(ctx, ctx.match))

  bot.command("kazky", (ctx) => {
    const v = menuView()
    return ctx.reply(v.text, { reply_markup: v.kb })
  })

  bot.callbackQuery("tale", async (ctx) => {
    await ctx.answerCallbackQuery()
    await sendTale(ctx, "")
  })

  bot.callbackQuery("tale:menu", async (ctx) => {
    await ctx.answerCallbackQuery()
    await showView(ctx, menuView())
  })

  bot.callbackQuery(/^tale:c:(\w+)$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    await showView(ctx, categoryView(ctx.match[1]))
  })

  bot.callbackQuery(/^tale:t:(\d{1,3})$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    const i = +ctx.match[1]
    if (!TALES[i]) return
    const chat = ensureChat(ctx.chat.id)
    chat.lastTale = i
    save()
    await ctx.reply(formatTale(i, ""), { reply_markup: afterTale() })
  })
}
