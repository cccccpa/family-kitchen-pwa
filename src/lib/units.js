/**
 * 单位归一化与库存匹配。
 * 推荐算法和实际扣减共用这里的口径，避免出现「算法说能做、扣减时却说缺料」。
 *
 * 规则：
 *   g / kg  → 统一到 g
 *   ml / L  → 统一到 ml
 *   个 / 根 / 颗 / 勺 / 包 / 瓶 等计数单位 → 原样保留，必须同名才能比较
 */

const MASS_UNITS = { g: 1, kg: 1000 }
const VOLUME_UNITS = { ml: 1, L: 1000, l: 1000 }

const normalizeUnit = (unit) => String(unit ?? '').trim()

/**
 * 常见别名：快捷标签用的是口语叫法，菜谱里用的是书面叫法。
 * 匹配时归一到同一组，避免「库存有西红柿、菜谱要番茄」被误判为缺料。
 */
const NAME_ALIAS_GROUPS = [
  ['番茄', '西红柿'],
  ['小葱', '葱', '大葱'],
  ['生姜', '姜'],
  ['大蒜', '蒜'],
  ['土豆', '马铃薯'],
]

export const canonicalFoodName = (name) => {
  const value = String(name ?? '').trim().toLowerCase()
  const group = NAME_ALIAS_GROUPS.find((names) => names.some((item) => item.toLowerCase() === value))
  return group ? group[0].toLowerCase() : value
}

/** 把数量换算成基准单位：返回 { value, baseUnit, originalUnit, divisible } */
export function normalizeAmount(amount, unit) {
  const originalUnit = normalizeUnit(unit)
  const value = Number(amount)
  if (!Number.isFinite(value)) {
    return { value: NaN, baseUnit: originalUnit, originalUnit, divisible: false }
  }
  if (originalUnit in MASS_UNITS) {
    return { value: value * MASS_UNITS[originalUnit], baseUnit: 'g', originalUnit, divisible: true }
  }
  if (originalUnit in VOLUME_UNITS) {
    return { value: value * VOLUME_UNITS[originalUnit], baseUnit: 'ml', originalUnit, divisible: true }
  }
  return { value, baseUnit: originalUnit, originalUnit, divisible: false }
}

/** 两个归一化后的数量能否直接比较 */
export function canCompare(a, b) {
  return Boolean(a) && Boolean(b) && a.baseUnit === b.baseUnit && Number.isFinite(a.value) && Number.isFinite(b.value)
}

/** 把基准单位数量换算回原始单位，用于展示与写回库存 */
export function fromBase(value, normalized) {
  if (!normalized?.divisible) return value
  const factor = MASS_UNITS[normalized.originalUnit] ?? VOLUME_UNITS[normalized.originalUnit] ?? 1
  return value / factor
}

/** 保留 4 位小数，避免浮点误差写进 IndexedDB */
export const round4 = (value) => Number(Number(value).toFixed(4))

/**
 * 在库存中找对应食材：名称忽略大小写/空格并兼容常见别名，
 * 单位先精确匹配，再匹配可换算单位（如 200g vs 1kg）。
 */
export function findInventoryItem(inventory, foodName, unit) {
  const name = canonicalFoodName(foodName)
  if (!name) return null

  const candidates = (inventory ?? []).filter(
    (item) => canonicalFoodName(item.food_name) === name,
  )
  if (candidates.length === 0) return null

  const wantedUnit = normalizeUnit(unit)
  const exact = candidates.find((item) => normalizeUnit(item.unit) === wantedUnit)
  if (exact) return exact

  const wantedBase = normalizeAmount(1, wantedUnit).baseUnit
  return candidates.find((item) => normalizeAmount(1, item.unit).baseUnit === wantedBase) ?? null
}
