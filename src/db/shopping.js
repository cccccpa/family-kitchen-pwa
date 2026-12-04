import { db } from './db.js'
import { round4 } from '../lib/units.js'
import { guessCategory } from '../lib/categoryGuess.js'

export { guessCategory } from '../lib/categoryGuess.js'

/** 加入购物清单：同名称 + 同单位合并数量 */
export async function addToShoppingList({ food_name, amount, unit }) {
  const name = String(food_name ?? '').trim()
  if (!name) throw new Error('食材名称不能为空')
  const value = Number(amount)

  return db.transaction('rw', db.shopping_list, async () => {
    const existing = await db.shopping_list
      .where('food_name')
      .equals(name)
      .filter((item) => String(item.unit).trim() === String(unit ?? '').trim())
      .first()

    if (existing) {
      await db.shopping_list.update(existing.id, {
        amount: round4(existing.amount + (Number.isFinite(value) ? value : 0)),
      })
    } else {
      await db.shopping_list.add({
        food_name: name,
        amount: Number.isFinite(value) && value > 0 ? value : 0,
        unit: String(unit ?? '').trim() || '份',
      })
    }
  })
}

/**
 * 已购买，一键入库：
 * 在同一个事务里删除清单项、补进 inventory、写一条入库日志。
 */
export async function purchaseShoppingItem(id) {
  return db.transaction('rw', db.shopping_list, db.inventory, db.inventory_logs, async () => {
    const item = await db.shopping_list.get(id)
    if (!item) return

    const category = guessCategory(item.food_name)
    const existing = await db.inventory
      .where('food_name')
      .equals(item.food_name)
      .filter((row) => row.category === category && row.unit === item.unit)
      .first()

    if (existing) {
      await db.inventory.update(existing.id, { amount: round4(existing.amount + item.amount) })
    } else {
      await db.inventory.add({
        food_name: item.food_name,
        category,
        amount: item.amount,
        unit: item.unit,
      })
    }

    await db.inventory_logs.add({
      food_name: item.food_name,
      change_amount: item.amount,
      action: '入库',
      recipe_id: null,
      timestamp: Date.now(),
    })
    await db.shopping_list.delete(id)
  })
}

export async function removeShoppingItem(id) {
  return db.shopping_list.delete(id)
}
