import { guessCategory } from './categoryGuess.js'
import { round4 } from './units.js'

/**
 * 把一段口语/多行文本解析成多条食材。
 *
 * 支持：
 *   鸡蛋10个 / 鸡蛋 10 个 / 鸡蛋十个 / 西红柿3斤 / 葱两把
 *   鸡蛋十个西红柿三斤（中间没有标点）
 *   每行一条：鸡蛋 十个
 *
 * 重量统一换算成 g（1 斤 = 500g，1 两 = 50g，1 公斤 = 1000g），
 * 体积换算成 ml / L，计数单位按口语归一（只/枚 → 个，瓣/朵/棵 → 颗）。
 */

const COUNT_UNITS = ['个', '只', '根', '颗', '条', '块', '片', '瓣', '朵', '袋', '包', '瓶', '盒', '罐', '勺', '茶匙', '汤匙', '碗', '把', '束', '棵', '枚', '双', '副', '扎']

const UNIT_ALIASES = {
  只: '个',
  枚: '个',
  瓣: '颗',
  朵: '颗',
  棵: '颗',
  汤匙: '勺',
}

const UNIT_GROUPS = [
  { words: ['公斤', '千克', 'kg', 'KG', 'Kg'], unit: 'g', factor: 1000 },
  { words: ['毫升', 'ml', 'mL', 'ML', 'Ml'], unit: 'ml', factor: 1 },
  { words: ['斤'], unit: 'g', factor: 500 },
  { words: ['两'], unit: 'g', factor: 50 },
  { words: ['克', 'g', 'G'], unit: 'g', factor: 1 },
  { words: ['升', 'L', 'l'], unit: 'L', factor: 1 },
  ...COUNT_UNITS.map((word) => ({ words: [word], unit: UNIT_ALIASES[word] ?? word, factor: 1 })),
]

const UNIT_LOOKUP = new Map()
for (const group of UNIT_GROUPS) {
  for (const word of group.words) UNIT_LOOKUP.set(word, group)
}

const ALL_UNIT_WORDS = Array.from(UNIT_LOOKUP.keys()).sort((a, b) => b.length - a.length)
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const UNIT_PATTERN = ALL_UNIT_WORDS.map(escapeRegExp).join('|')

const NAME_SOURCE = '[\\u4e00-\\u9fa5A-Za-z][\\u4e00-\\u9fa5A-Za-z·]{0,7}?'
const NUMBER_SOURCE = '\\d+(?:\\.\\d+)?|[零〇一二三四五六七八九十百两半]+'

const WITH_UNIT_RE = new RegExp(`(${NAME_SOURCE})\\s*[:：]?\\s*(${NUMBER_SOURCE})\\s*(${UNIT_PATTERN})(半)?`, 'g')
const WITHOUT_UNIT_RE = new RegExp(`(${NAME_SOURCE})\\s*[:：]?\\s*(\\d+(?:\\.\\d+)?)(?=$|[\\s,，、;；。\\n\\r])`, 'g')

const CN_DIGITS = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }

/** 中文数字 → 阿拉伯数字，支持 半 / 十 / 十五 / 二十三 / 一百 这几种口语写法 */
export function parseChineseNumber(text) {
  const raw = String(text ?? '').trim()
  if (!raw) return NaN
  if (/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw)

  let total = 0
  let num = 0
  let seen = false

  for (const ch of raw) {
    if (ch in CN_DIGITS) {
      num = CN_DIGITS[ch]
      seen = true
      continue
    }
    if (ch === '半') {
      total += num + 0.5
      num = 0
      seen = true
      continue
    }
    if (ch === '十') {
      total += (num || 1) * 10
      num = 0
      seen = true
      continue
    }
    if (ch === '百') {
      total = (total + (num || 1)) * 100
      num = 0
      seen = true
      continue
    }
    return NaN
  }

  if (!seen) return NaN
  return round4(total + num)
}

const DEFAULT_UNIT_HINTS = [
  [/鸡蛋|鸭蛋|鹅蛋|蛋/, '个'],
  [/葱|香菜|韭菜|蒜苗/, '根'],
  [/蒜|香菇|蘑菇/, '颗'],
  [/姜/, '块'],
  [/肉|排骨|牛腩|里脊/, 'g'],
  [/米|面|豆/, 'g'],
  [/油|酱油|醋|料酒|牛奶/, 'ml'],
]

function hintUnit(name) {
  const hit = DEFAULT_UNIT_HINTS.find(([re]) => re.test(name))
  return hit ? hit[1] : '个'
}

const NAME_NOISE = /^(?:买了|买|有|还有|需要|要|再|然后|另外|加上|放入|准备|剩下|共|一共)+/

function cleanName(raw) {
  return String(raw ?? '')
    .replace(NAME_NOISE, '')
    .replace(/^[的了]+/, '')
    .replace(/[\s,，、;；。:：]+$/, '')
    .trim()
}

function maskRanges(text, ranges) {
  let out = ''
  let last = 0
  for (const range of ranges) {
    out += text.slice(last, range.start) + ' '.repeat(range.end - range.start)
    last = range.end
  }
  return out + text.slice(last)
}

function collect(regex, text, handler) {
  const ranges = []
  const found = []
  regex.lastIndex = 0
  let match = regex.exec(text)
  while (match) {
    const result = handler(match)
    if (result) {
      found.push(result)
      ranges.push({ start: match.index, end: match.index + match[0].length })
    }
    if (match[0].length === 0) regex.lastIndex += 1
    match = regex.exec(text)
  }
  return { found, ranges }
}

/**
 * @param {string} input 用户输入的整段文字
 * @returns {{food_name:string, amount:number, unit:string, category:string}[]}
 */
export function parseInventoryText(input) {
  const text = String(input ?? '')
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[．。](?=\d)/g, '.')
    .replace(/\r\n?/g, '\n')

  const items = []

  // 第一轮：带单位的完整表达式（最可靠）
  const withUnit = collect(WITH_UNIT_RE, text, (match) => {
    const name = cleanName(match[1])
    let amount = parseChineseNumber(match[2])
    const group = UNIT_LOOKUP.get(match[3])
    if (match[4] === '半') amount += 0.5
    if (!name || !Number.isFinite(amount) || amount <= 0 || !group) return null
    return { food_name: name, amount: round4(amount * group.factor), unit: group.unit }
  })
  items.push(...withUnit.found)

  // 第二轮：残留文本里「名称 + 纯数字」但没有单位
  let rest = maskRanges(text, withUnit.ranges)
  const withoutUnit = collect(WITHOUT_UNIT_RE, rest, (match) => {
    const name = cleanName(match[1])
    const amount = Number(match[2])
    if (!name || !Number.isFinite(amount) || amount <= 0) return null
    return { food_name: name, amount: round4(amount), unit: hintUnit(name) }
  })
  items.push(...withoutUnit.found)

  // 第三轮：剩下的孤立名称，按 1 份计入，让用户自己改
  rest = maskRanges(rest, withoutUnit.ranges)
  const leftovers = rest
    .split(/[\s,，、;；。\n\r\t|/]+/)
    .map(cleanName)
    .filter((name) => name
      && name.length <= 8
      && !/^\d+$/.test(name)
      && !/^[零〇一二三四五六七八九十百两半]+$/.test(name)
      && !ALL_UNIT_WORDS.includes(name))

  for (const name of leftovers) {
    items.push({ food_name: name, amount: 1, unit: hintUnit(name) })
  }

  // 同名同单位合并
  const merged = new Map()
  for (const item of items) {
    const key = `${item.food_name}|${item.unit}`
    const existing = merged.get(key)
    if (existing) existing.amount = round4(existing.amount + item.amount)
    else merged.set(key, { ...item })
  }

  return Array.from(merged.values()).map((item) => ({
    ...item,
    category: guessCategory(item.food_name),
  }))
}
