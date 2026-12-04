import Dexie from 'dexie'

/**
 * 本地数据库：FamilyKitchenDB
 *
 * 表结构（字段）：
 *   inventory           id, food_name, category, amount, unit
 *   recipes             id, title, total_time_minutes, difficulty
 *   recipe_ingredients  id, recipe_id, food_name, role, required_amount, unit, is_optional
 *   shopping_list       id, food_name, amount, unit
 *   inventory_logs      id, food_name, change_amount, action, recipe_id, timestamp
 *
 * Dexie 的 stores() 里写的是「主键 + 需要建索引的字段」：
 *   ++id  = 自增主键；未列入索引的字段依然会被完整保存。
 */
export const db = new Dexie('FamilyKitchenDB')

db.version(1).stores({
  inventory: '++id, food_name, category',
  recipes: '++id, title, difficulty',
  recipe_ingredients: '++id, recipe_id, food_name, role',
  shopping_list: '++id, food_name',
  inventory_logs: '++id, food_name, action, recipe_id, timestamp',
})

export const CATEGORIES = ['生鲜', '干货', '常备辅材', '调料']
export const UNITS = ['g', 'kg', 'ml', 'L', '个', '颗', '根', '条', '块', '片', '把', '束', '袋', '包', '瓶', '盒', '罐', '勺', '茶匙', '碗', '双']
