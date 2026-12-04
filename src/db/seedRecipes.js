import { db } from './db.js'

/** 示例菜谱：覆盖主料/辅料/调料/可省略项，便于直接体验推荐算法 */
export const SAMPLE_RECIPES = [
  {
    title: '番茄炒蛋',
    total_time_minutes: 15,
    difficulty: '简单',
    ingredients: [
      { food_name: '鸡蛋', role: '主料', required_amount: 3, unit: '个', is_optional: false },
      { food_name: '番茄', role: '主料', required_amount: 2, unit: '个', is_optional: false },
      { food_name: '小葱', role: '辅料', required_amount: 1, unit: '根', is_optional: false },
      { food_name: '盐', role: '调料', required_amount: 1, unit: '勺', is_optional: false },
      { food_name: '白糖', role: '调料', required_amount: 1, unit: '勺', is_optional: true },
    ],
  },
  {
    title: '青椒土豆丝',
    total_time_minutes: 20,
    difficulty: '简单',
    ingredients: [
      { food_name: '土豆', role: '主料', required_amount: 2, unit: '个', is_optional: false },
      { food_name: '青椒', role: '主料', required_amount: 2, unit: '个', is_optional: false },
      { food_name: '大蒜', role: '辅料', required_amount: 2, unit: '颗', is_optional: false },
      { food_name: '盐', role: '调料', required_amount: 1, unit: '勺', is_optional: false },
      { food_name: '白醋', role: '调料', required_amount: 1, unit: '勺', is_optional: false },
    ],
  },
  {
    title: '红烧肉',
    total_time_minutes: 90,
    difficulty: '困难',
    ingredients: [
      { food_name: '五花肉', role: '主料', required_amount: 500, unit: 'g', is_optional: false },
      { food_name: '冰糖', role: '辅料', required_amount: 25, unit: 'g', is_optional: false },
      { food_name: '生姜', role: '辅料', required_amount: 15, unit: 'g', is_optional: false },
      { food_name: '八角', role: '辅料', required_amount: 1, unit: '颗', is_optional: true },
      { food_name: '生抽', role: '调料', required_amount: 2, unit: '勺', is_optional: false },
      { food_name: '老抽', role: '调料', required_amount: 1, unit: '勺', is_optional: false },
      { food_name: '料酒', role: '调料', required_amount: 2, unit: '勺', is_optional: false },
    ],
  },
  {
    title: '蛋炒饭',
    total_time_minutes: 12,
    difficulty: '简单',
    ingredients: [
      { food_name: '米饭', role: '主料', required_amount: 300, unit: 'g', is_optional: false },
      { food_name: '鸡蛋', role: '主料', required_amount: 2, unit: '个', is_optional: false },
      { food_name: '小葱', role: '辅料', required_amount: 1, unit: '根', is_optional: false },
      { food_name: '胡萝卜', role: '辅料', required_amount: 50, unit: 'g', is_optional: false },
      { food_name: '盐', role: '调料', required_amount: 1, unit: '勺', is_optional: false },
    ],
  },
  {
    title: '蒜蓉西兰花',
    total_time_minutes: 10,
    difficulty: '简单',
    ingredients: [
      { food_name: '西兰花', role: '主料', required_amount: 300, unit: 'g', is_optional: false },
      { food_name: '大蒜', role: '辅料', required_amount: 3, unit: '颗', is_optional: false },
      { food_name: '盐', role: '调料', required_amount: 1, unit: '勺', is_optional: false },
      { food_name: '蚝油', role: '调料', required_amount: 1, unit: '勺', is_optional: false },
    ],
  },
]

/** 只在菜谱表为空时写入，避免重复点击造成重复数据 */
export async function seedRecipesIfEmpty() {
  return db.transaction('rw', db.recipes, db.recipe_ingredients, async () => {
    const count = await db.recipes.count()
    if (count > 0) return 0

    for (const { ingredients, ...recipe } of SAMPLE_RECIPES) {
      const recipeId = await db.recipes.add(recipe)
      await db.recipe_ingredients.bulkAdd(
        ingredients.map((ing) => ({ ...ing, recipe_id: recipeId })),
      )
    }
    return SAMPLE_RECIPES.length
  })
}
