import { db } from './db.js'
import { findInventoryItem, normalizeAmount, canCompare, fromBase, round4 } from '../lib/units.js'

/**
 * 入库：同名称 + 同分类 + 同单位视为同一项，累加数量；否则新建一行。
 * 同步写入 inventory_logs（action = 入库，change_amount 为正数）。
 */
export async function addInventoryItem({ food_name, category, amount, unit }) {
  return db.transaction('rw', db.inventory, db.inventory_logs, async () => {
    const existing = await db.inventory
      .where('food_name')
      .equals(food_name)
      .filter((item) => item.category === category && item.unit === unit)
      .first()

    if (existing) {
      await db.inventory.update(existing.id, {
        amount: Number((existing.amount + amount).toFixed(4)),
      })
    } else {
      await db.inventory.add({ food_name, category, amount, unit })
    }

    await db.inventory_logs.add({
      food_name,
      change_amount: amount,
      action: '入库',
      recipe_id: null,
      timestamp: Date.now(),
    })
  })
}

/**
 * 删除库存项：整项移除，并记录一次全额扣减（change_amount 为负数）。
 */
export async function deleteInventoryItem(id) {
  return db.transaction('rw', db.inventory, db.inventory_logs, async () => {
    const item = await db.inventory.get(id)
    if (!item) return

    await db.inventory.delete(id)
    await db.inventory_logs.add({
      food_name: item.food_name,
      change_amount: -item.amount,
      action: '扣减',
      recipe_id: null,
      timestamp: Date.now(),
    })
  })
}

/**
 * 批量入库（智能解析确认后调用）：同一事务内逐条写入，
 * 同名称 + 同分类 + 同单位累加，其余新建；每条都记一条「入库」日志。
 */
export async function addInventoryItems(items) {
  const list = (items ?? []).filter((item) => item && item.food_name && Number(item.amount) > 0)
  if (!list.length) throw new Error('没有可入库的食材')

  return db.transaction('rw', db.inventory, db.inventory_logs, async () => {
    let added = 0

    for (const item of list) {
      const food_name = String(item.food_name).trim()
      const category = item.category || '常备辅材'
      const unit = item.unit || '个'
      const amount = round4(Number(item.amount))

      const existing = await db.inventory
        .where('food_name')
        .equals(food_name)
        .filter((row) => row.category === category && row.unit === unit)
        .first()

      if (existing) {
        await db.inventory.update(existing.id, {
          amount: round4(Number(existing.amount) + amount),
        })
      } else {
        await db.inventory.add({ food_name, category, amount, unit })
      }

      await db.inventory_logs.add({
        food_name,
        change_amount: amount,
        action: '入库',
        recipe_id: null,
        timestamp: Date.now(),
      })
      added += 1
    }

    return { added }
  })
}

/**
 * 手动扣减：按指定数量用掉一部分库存（用不完整项时删除该行）。
 * 数量超过当前库存时按「全部用完」处理，日志记录实际扣减量。
 */
export async function consumeInventoryItem(id, usedAmount) {
  const used = Number(usedAmount)
  if (!Number.isFinite(used) || used <= 0) throw new Error('用掉的数量必须大于 0')

  return db.transaction('rw', db.inventory, db.inventory_logs, async () => {
    const item = await db.inventory.get(id)
    if (!item) throw new Error('这项食材已经不在库存里了')

    const current = Number(item.amount) || 0
    const deducted = round4(Math.min(used, current))
    const nextAmount = round4(current - deducted)

    if (nextAmount <= 0) {
      await db.inventory.delete(id)
    } else {
      await db.inventory.update(id, { amount: nextAmount })
    }

    await db.inventory_logs.add({
      food_name: item.food_name,
      change_amount: -deducted,
      action: '扣减',
      recipe_id: null,
      timestamp: Date.now(),
    })

    return { removed: nextAmount <= 0, nextAmount: Math.max(nextAmount, 0), deducted }
  })
}

/**
 * 批量扣减：对选中的多项按比例用掉（ratio = 1 表示全部用完）。
 * 每项单独写一条日志；扣减后不足 1 份量的整行移除。
 */
export async function bulkConsumeInventory(ids, ratio = 1) {
  const list = Array.from(new Set((ids ?? []).map(Number).filter((id) => Number.isFinite(id))))
  if (!list.length) throw new Error('请先选中食材')

  const factor = Number(ratio)
  if (!Number.isFinite(factor) || factor <= 0) throw new Error('扣减比例必须大于 0')

  return db.transaction('rw', db.inventory, db.inventory_logs, async () => {
    let changed = 0
    let removed = 0

    for (const id of list) {
      const item = await db.inventory.get(id)
      if (!item) continue

      const current = Number(item.amount) || 0
      const deducted = round4(factor >= 1 ? current : current * factor)
      if (deducted <= 0) continue

      const nextAmount = round4(current - deducted)
      if (nextAmount <= 0) {
        await db.inventory.delete(id)
        removed += 1
      } else {
        await db.inventory.update(id, { amount: nextAmount })
      }

      await db.inventory_logs.add({
        food_name: item.food_name,
        change_amount: -deducted,
        action: '扣减',
        recipe_id: null,
        timestamp: Date.now(),
      })
      changed += 1
    }

    return { changed, removed }
  })
}

/** 批量删除：整项移除并记录全额扣减 */
export async function bulkDeleteInventory(ids) {
  const list = Array.from(new Set((ids ?? []).map(Number).filter((id) => Number.isFinite(id))))
  if (!list.length) throw new Error('请先选中食材')

  return db.transaction('rw', db.inventory, db.inventory_logs, async () => {
    let removed = 0

    for (const id of list) {
      const item = await db.inventory.get(id)
      if (!item) continue

      await db.inventory.delete(id)
      await db.inventory_logs.add({
        food_name: item.food_name,
        change_amount: -Number(item.amount || 0),
        action: '扣减',
        recipe_id: null,
        timestamp: Date.now(),
      })
      removed += 1
    }

    return { removed }
  })
}

/**
 * 按菜谱扣减库存，按 recipe_id 写日志。
 * 与推荐算法共用 units.js 的匹配/换算口径：
 *   - 调料与可省略项不参与扣减（算法中也忽略）
 *   - 任一步库存不足则整个事务回滚
 */
export async function deductForRecipe(recipeId, ingredients) {
  return db.transaction('rw', db.inventory, db.inventory_logs, async () => {
    const inventory = await db.inventory.toArray()

    for (const ing of ingredients) {
      if (ing.role === '调料' || ing.is_optional) continue

      const item = findInventoryItem(inventory, ing.food_name, ing.unit)
      const requiredNorm = normalizeAmount(ing.required_amount, ing.unit)
      const availableNorm = item ? normalizeAmount(item.amount, item.unit) : null

      if (!item || !canCompare(requiredNorm, availableNorm) || availableNorm.value < requiredNorm.value) {
        throw new Error(`库存不足：${ing.food_name}`)
      }

      const nextAmount = round4(fromBase(availableNorm.value - requiredNorm.value, availableNorm))
      const usedAmount = round4(fromBase(requiredNorm.value, availableNorm))

      await db.inventory.update(item.id, { amount: nextAmount })
      await db.inventory_logs.add({
        food_name: item.food_name,
        change_amount: -usedAmount,
        action: '扣减',
        recipe_id: recipeId,
        timestamp: Date.now(),
      })

      // 同一道菜里重复用到同一食材时，后续步骤也要看到最新库存
      const index = inventory.findIndex((row) => row.id === item.id)
      if (index >= 0) inventory[index] = { ...item, amount: nextAmount }
    }
  })
}
