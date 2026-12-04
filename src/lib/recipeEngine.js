import { findInventoryItem, normalizeAmount, canCompare, fromBase, round4 } from './units.js'

/** 默认辅材消耗阈值：30% */
export const DEFAULT_THRESHOLD = 0.3

/**
 * 阈值既可以是小数（0.3），也可以是百分数（30）。
 * 统一收敛到 0~1 区间。
 */
export function normalizeThreshold(value) {
  if (value === '' || value === null || value === undefined) return DEFAULT_THRESHOLD
  const n = Number(value)
  if (!Number.isFinite(n)) return DEFAULT_THRESHOLD
  const ratio = n > 1 ? n / 100 : n
  return Math.min(1, Math.max(0, ratio))
}

/**
 * 核心：分析一道菜相对当前库存的缺料情况。
 *
 * 判定规则：
 *   主料：库存 < 需求            → 主料缺口
 *   辅料：库存 = 0               → 辅料缺口
 *         库存 > 0               → 需求比例 = 需求 / 库存；比例 > 阈值 → 辅材消耗过大
 *   调料：不参与任何计算，仅放进 seasonings 供详情页展示
 *   可省略项（is_optional）      → 不产生缺口/告警，详情页标注「可省略」
 *
 * 注意：「辅材消耗过大」是提醒，不影响 canCook；只有缺口才决定是否可做。
 */
export function analyzeRecipe(recipe, ingredients = [], inventory = [], options = {}) {
  const threshold = normalizeThreshold(options.threshold ?? DEFAULT_THRESHOLD)

  const result = {
    id: recipe.id,
    title: recipe.title,
    total_time_minutes: Number(recipe.total_time_minutes) || 0,
    difficulty: recipe.difficulty ?? '',
    threshold,
    details: [],
    seasonings: [],
    mainGaps: [],
    auxiliaryGaps: [],
    excessiveAux: [],
    gapCount: 0,
    excessiveCount: 0,
    maxAuxRatio: 0,
    canCook: false,
  }

  for (const ing of ingredients) {
    const requiredNorm = normalizeAmount(ing.required_amount, ing.unit)
    const requiredValue = Number.isFinite(requiredNorm.value) ? Math.max(0, requiredNorm.value) : 0
    const item = findInventoryItem(inventory, ing.food_name, ing.unit)
    const availableNorm = item ? normalizeAmount(item.amount, item.unit) : null
    const comparable = canCompare(requiredNorm, availableNorm)
    const available = comparable ? availableNorm.value : 0

    const detail = {
      ...ing,
      available: round4(available),
      availableUnit: item?.unit ?? ing.unit,
      availableLabel: item ? `${round4(item.amount)} ${item.unit}` : `0 ${ing.unit}`,
      status: '充足',
      ratio: 0,
      shortage: 0,
      matchedInventoryId: item?.id ?? null,
    }

    if (ing.role === '调料') {
      detail.status = '调料'
      result.seasonings.push(detail)
    } else if (ing.is_optional) {
      detail.status = '可省略'
    } else if (ing.role === '主料') {
      if (available < requiredValue) {
        const shortage = fromBase(requiredValue - available, availableNorm ?? requiredNorm)
        detail.status = '主料缺口'
        detail.shortage = round4(shortage)
        const gap = {
          recipe_id: recipe.id,
          food_name: ing.food_name,
          required_amount: ing.required_amount,
          unit: ing.unit,
          available: round4(available),
          shortage: round4(shortage),
        }
        result.mainGaps.push(gap)
      }
    } else if (ing.role === '辅料') {
      if (available === 0) {
        detail.status = '辅料缺口'
        detail.shortage = round4(fromBase(requiredValue, requiredNorm))
        const gap = {
          recipe_id: recipe.id,
          food_name: ing.food_name,
          required_amount: ing.required_amount,
          unit: ing.unit,
          available: 0,
          shortage: detail.shortage,
        }
        result.auxiliaryGaps.push(gap)
      } else {
        const ratio = requiredValue / available
        detail.ratio = ratio
        // maxAuxRatio 取所有可比辅材的最大比例，便于「比例升序」细分排序
        result.maxAuxRatio = Math.max(result.maxAuxRatio, ratio)
        if (ratio > threshold) {
          detail.status = '辅材消耗过大'
          result.excessiveAux.push({
            recipe_id: recipe.id,
            food_name: ing.food_name,
            required_amount: ing.required_amount,
            unit: ing.unit,
            available: detail.available,
            availableUnit: detail.availableUnit,
            ratio,
          })
        }
      }
    } else {
      detail.status = '未分类'
    }

    result.details.push(detail)
  }

  result.gapCount = result.mainGaps.length + result.auxiliaryGaps.length
  result.excessiveCount = result.excessiveAux.length
  result.maxAuxRatio = round4(result.maxAuxRatio)
  result.canCook = result.gapCount === 0
  return result
}

/** 批量分析：按 recipe_id 分组用料 */
export function analyzeAllRecipes(recipes = [], ingredients = [], inventory = [], options = {}) {
  const byRecipe = new Map()
  for (const ing of ingredients) {
    if (!byRecipe.has(ing.recipe_id)) byRecipe.set(ing.recipe_id, [])
    byRecipe.get(ing.recipe_id).push(ing)
  }
  return recipes.map((recipe) =>
    analyzeRecipe(recipe, byRecipe.get(recipe.id) ?? [], inventory, options),
  )
}

export const SORT_OPTIONS = [
  { value: 'gap', label: '缺料最少' },
  { value: 'aux', label: '辅材消耗比例最低' },
  { value: 'time', label: '耗时最短' },
  { value: 'difficulty', label: '难度最低' },
]

export const FILTER_OPTIONS = [
  { value: 'all', label: '全部菜谱' },
  { value: 'no-main-gap', label: '主料齐全' },
  { value: 'no-gap', label: '完全不缺料' },
]

const DIFFICULTY_RANK = {
  简单: 1,
  入门: 1,
  容易: 1,
  easy: 1,
  中等: 2,
  中级: 2,
  medium: 2,
  困难: 3,
  高级: 3,
  hard: 3,
}

export function difficultyRank(difficulty) {
  const key = String(difficulty ?? '').trim().toLowerCase()
  if (key in DIFFICULTY_RANK) return DIFFICULTY_RANK[key]
  const n = Number(key)
  if (Number.isFinite(n) && n > 0) return n
  return 99
}

const naturalOrder = (a, b) => (a.id ?? 0) - (b.id ?? 0)

/**
 * 多维度排序器。
 * 不传 sortKey 时原样返回输入顺序 —— 刻意不设置默认排序。
 */
export function sortRecipes(analyses, sortKey) {
  const list = [...(analyses ?? [])]
  switch (sortKey) {
    case 'gap':
      return list.sort(
        (a, b) =>
          a.gapCount - b.gapCount ||
          a.excessiveCount - b.excessiveCount ||
          a.total_time_minutes - b.total_time_minutes ||
          naturalOrder(a, b),
      )
    case 'aux':
      return list.sort(
        (a, b) =>
          a.excessiveCount - b.excessiveCount ||
          a.maxAuxRatio - b.maxAuxRatio ||
          a.gapCount - b.gapCount ||
          naturalOrder(a, b),
      )
    case 'time':
      return list.sort(
        (a, b) =>
          a.total_time_minutes - b.total_time_minutes ||
          a.gapCount - b.gapCount ||
          naturalOrder(a, b),
      )
    case 'difficulty':
      return list.sort(
        (a, b) =>
          difficultyRank(a.difficulty) - difficultyRank(b.difficulty) ||
          a.gapCount - b.gapCount ||
          naturalOrder(a, b),
      )
    default:
      return list
  }
}

export function filterRecipes(analyses, filterKey) {
  const list = analyses ?? []
  if (filterKey === 'no-main-gap') return list.filter((x) => x.mainGaps.length === 0)
  if (filterKey === 'no-gap') return list.filter((x) => x.gapCount === 0)
  return list
}

export const formatRatio = (ratio) => `${(ratio * 100).toFixed(0)}%`
