import { db } from './db.js'
import { round4 } from '../lib/units.js'

const SEASONING = ['盐', '糖', '油', '酱油', '生抽', '老抽', '醋', '料酒', '蚝油', '胡椒', '花椒', '八角', '桂皮', '香叶', '淀粉', '味精', '鸡精', '孜然', '豆瓣酱', '番茄酱', '香油']
const DRY = ['米', '面', '豆', '木耳', '香菇', '坚果', '花生', '冰糖', '粉丝', '紫菜', '海带', '燕麦']
const FRESH = ['肉', '鱼', '虾', '蟹', '蛋', '奶', '鸡', '鸭', '牛', '猪', '羊', '菜', '葱', '姜', '蒜', '果', '番茄', '土豆', '青椒', '萝卜', '黄瓜', '洋葱', '豆腐', '蘑菇', '菌']

/** 一键入库时没有表单可选分类，按名称猜一个，猜不出归「常备辅材」 */
export function guessCategory(foodName) {
  const name = String(foodName ?? '')
  if (DRY.some((word) => name.includes(word))) return '干货'
  if (SEASONING.some((word) => name.includes(word))) return '调料'
  if (FRESH.some((word) => name.includes(word))) return '生鲜'
  return '常备辅材'
}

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
