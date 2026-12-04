import { db } from './db.js'
import { RECIPE_LIBRARY } from './recipeLibrary.js'

const titleKey = (title) => String(title ?? '').trim()

/** 已入库的菜名集合，用于在页面上标记「已在库中」 */
export async function getLibraryExistingTitles() {
  const rows = await db.recipes.toArray()
  return new Set(rows.map((row) => titleKey(row.title)).filter(Boolean))
}

/**
 * 批量录入菜谱库
 * @param {string[]|null} titles 只录入这些菜名；不传或空数组表示全部
 * @returns {Promise<{added:number, skipped:number, addedTitles:string[]}>}
 */
export async function addLibraryRecipes(titles = null) {
  const wanted = Array.isArray(titles) && titles.length ? new Set(titles.map(titleKey)) : null
  const picks = wanted ? RECIPE_LIBRARY.filter((dish) => wanted.has(dish.title)) : RECIPE_LIBRARY

  return db.transaction('rw', db.recipes, db.recipe_ingredients, async () => {
    const existing = new Set((await db.recipes.toArray()).map((row) => titleKey(row.title)))
    let added = 0
    let skipped = 0
    const addedTitles = []

    for (const dish of picks) {
      if (existing.has(dish.title)) {
        skipped += 1
        continue
      }

      const recipeId = await db.recipes.add({
        title: dish.title,
        total_time_minutes: dish.total_time_minutes,
        difficulty: dish.difficulty,
        source: 'library',
      })

      await db.recipe_ingredients.bulkAdd(
        dish.ingredients.map((item, index) => ({ ...item, recipe_id: recipeId, sort_order: index })),
      )

      existing.add(dish.title)
      added += 1
      addedTitles.push(dish.title)
    }

    return { added, skipped, addedTitles }
  })
}
