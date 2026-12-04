import { db } from './db.js'

/** 把解析结果拆成 recipes + recipe_ingredients 两张表，整体事务写入 */
export async function saveImportedRecipe(recipe) {
  return db.transaction('rw', db.recipes, db.recipe_ingredients, async () => {
    const recipeId = await db.recipes.add({
      title: recipe.title,
      total_time_minutes: Number(recipe.total_time_minutes) || 0,
      difficulty: recipe.difficulty || '未知',
    })

    await db.recipe_ingredients.bulkAdd(
      (recipe.ingredients ?? []).map((item) => ({
        recipe_id: recipeId,
        food_name: item.food_name,
        role: item.role,
        required_amount: Number(item.required_amount) || 0,
        unit: item.unit || '份',
        is_optional: Boolean(item.is_optional),
      })),
    )

    return recipeId
  })
}

/** 用户在预览区微调后：更新菜谱主表，并整批替换用料行 */
export async function updateImportedRecipe(recipeId, recipe) {
  return db.transaction('rw', db.recipes, db.recipe_ingredients, async () => {
    await db.recipes.update(recipeId, {
      title: recipe.title,
      total_time_minutes: Number(recipe.total_time_minutes) || 0,
      difficulty: recipe.difficulty || '未知',
    })

    await db.recipe_ingredients.where('recipe_id').equals(recipeId).delete()
    await db.recipe_ingredients.bulkAdd(
      (recipe.ingredients ?? []).map((item, index) => ({
        recipe_id: recipeId,
        food_name: item.food_name,
        role: item.role,
        required_amount: Number(item.required_amount) || 0,
        unit: item.unit || '份',
        is_optional: Boolean(item.is_optional),
        sort_order: index,
      })),
    )
  })
}

/** 撤销本次入库：连带删掉用料行 */
export async function deleteImportedRecipe(recipeId) {
  return db.transaction('rw', db.recipes, db.recipe_ingredients, async () => {
    await db.recipe_ingredients.where('recipe_id').equals(recipeId).delete()
    await db.recipes.delete(recipeId)
  })
}
