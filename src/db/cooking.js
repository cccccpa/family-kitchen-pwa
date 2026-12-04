import { db } from './db.js'
import { findInventoryItem, normalizeAmount, fromBase, round4 } from '../lib/units.js'

/** 粗粒度用量档位：按「当前库存」的比例扣减，而不是按菜谱需求精确扣减 */
export const COARSE_OPTIONS = [
  { value: 'all', label: '全用完了', ratio: 1 },
  { value: 'half', label: '用了一半', ratio: 0.5 },
  { value: 'third', label: '用了约1/3', ratio: 1 / 3 },
  { value: 'little', label: '只用了一点', ratio: 0.1 },
  { value: 'custom', label: '自定义', ratio: null },
]

/**
 * 计算某一项的扣减量。
 * @param option 档位值
 * @param customAmount 自定义数量，单位与库存项一致
 * @param availableNorm normalizeAmount(库存数量, 库存单位) 的结果
 */
export function computeUsageAmount(option, customAmount, availableNorm) {
  const stock = Number.isFinite(availableNorm?.value) ? Math.max(0, availableNorm.value) : 0
  if (stock === 0) return 0

  let amount
  if (option === 'custom') {
    amount = Number(customAmount)
    if (!Number.isFinite(amount) || amount < 0) amount = 0
    if (availableNorm.divisible) {
      // 自定义输入按库存单位给出，换算到基准单位（kg→g，L→ml）
      amount *= normalizeAmount(1, availableNorm.originalUnit).value
    }
  } else {
    const ratio = COARSE_OPTIONS.find((item) => item.value === option)?.ratio ?? 0.1
    amount = stock * ratio
    // 计数单位「只用了一点」不足 1 时按 1 记，避免扣出 0.3 个鸡蛋这种结果
    if (!availableNorm.divisible && amount > 0 && amount < 1) amount = 1
  }

  return Math.min(stock, round4(amount))
}

/**
 * 烹饪完成后的粗粒度扣减。
 * usages: [{ food_name, unit, option, customAmount }]
 * 只处理传入的项；没有库存的项直接跳过，不报错。
 */
export async function cookAndDeduct(recipeId, usages = []) {
  return db.transaction('rw', db.inventory, db.inventory_logs, async () => {
    const inventory = await db.inventory.toArray()

    for (const usage of usages) {
      if (!usage?.food_name) continue
      const item = findInventoryItem(inventory, usage.food_name, usage.unit)
      if (!item) continue

      const availableNorm = normalizeAmount(item.amount, item.unit)
      const deductBase = computeUsageAmount(usage.option, usage.customAmount, availableNorm)
      if (deductBase <= 0) continue

      const nextAmount = round4(fromBase(availableNorm.value - deductBase, availableNorm))
      const displayAmount = round4(fromBase(deductBase, availableNorm))

      await db.inventory.update(item.id, { amount: nextAmount })
      await db.inventory_logs.add({
        food_name: item.food_name,
        change_amount: -displayAmount,
        action: '扣减',
        recipe_id: recipeId,
        timestamp: Date.now(),
      })

      const index = inventory.findIndex((row) => row.id === item.id)
      if (index >= 0) inventory[index] = { ...item, amount: nextAmount }
    }
  })
}
