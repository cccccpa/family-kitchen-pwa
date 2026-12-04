import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db.js'
import { seedRecipesIfEmpty } from '../db/seedRecipes.js'
import { addToShoppingList } from '../db/shopping.js'
import CookingModal from '../components/CookingModal.jsx'
import {
  analyzeAllRecipes,
  sortRecipes,
  filterRecipes,
  SORT_OPTIONS,
  FILTER_OPTIONS,
  formatRatio,
  normalizeThreshold,
} from '../lib/recipeEngine.js'

const STATUS_CLASSES = {
  主料缺口: 'bg-rose-50 text-rose-700',
  辅料缺口: 'bg-orange-50 text-orange-700',
  辅材消耗过大: 'bg-amber-50 text-amber-700',
  可省略: 'bg-slate-100 text-slate-500',
  调料: 'bg-slate-50 text-slate-400',
  充足: 'bg-emerald-50 text-emerald-700',
  未分类: 'bg-slate-100 text-slate-500',
}

export default function RecipeRecommendPage() {
  // 刻意不给 sortKey 默认值：必须由用户自己选排序方式
  const [sortKey, setSortKey] = useState('')
  const [filterKey, setFilterKey] = useState('all')
  const [thresholdInput, setThresholdInput] = useState('30')
  const [expandedId, setExpandedId] = useState(null)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [cookingAnalysis, setCookingAnalysis] = useState(null)

  const recipes = useLiveQuery(() => db.recipes.toArray(), [])
  const allIngredients = useLiveQuery(() => db.recipe_ingredients.toArray(), [])
  const inventory = useLiveQuery(() => db.inventory.toArray(), [])

  const threshold = normalizeThreshold(thresholdInput)

  const analyses = useMemo(
    () => analyzeAllRecipes(recipes ?? [], allIngredients ?? [], inventory ?? [], { threshold }),
    [recipes, allIngredients, inventory, threshold],
  )

  const visible = useMemo(
    () => sortRecipes(filterRecipes(analyses, filterKey), sortKey),
    [analyses, filterKey, sortKey],
  )

  const loading = !recipes || !allIngredients || !inventory

  async function handleSeed() {
    setBusy(true)
    try {
      const count = await seedRecipesIfEmpty()
      setNotice(count ? `已载入 ${count} 道示例菜谱` : '菜谱库已有数据')
    } catch (err) {
      setNotice(`载入失败：${err.message}`)
    } finally {
      setBusy(false)
    }
  }

  async function handleAddToCart(detail) {
    try {
      await addToShoppingList({
        food_name: detail.food_name,
        amount: detail.shortage || detail.required_amount,
        unit: detail.unit,
      })
      setNotice(`已把「${detail.food_name}」加入购物清单`)
    } catch (err) {
      setNotice(`加入失败：${err.message}`)
    }
  }

  function handleCookingDone(message) {
    setCookingAnalysis(null)
    setNotice(message)
  }

  return (
    <div className="ui-page">
      <header className="mb-6 flex items-center gap-3.5">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-600 text-xl font-bold text-white shadow-sm shadow-brand-600/20">
          菜
        </div>
        <div>
          <h1 className="m-0 text-2xl font-semibold tracking-tight text-slate-800">菜谱推荐</h1>
          <p className="m-0 mt-0.5 text-xs text-slate-400">根据当前库存计算缺口，排序方式由你决定</p>
        </div>
      </header>

      {notice && <div className="ui-notice" role="status">{notice}</div>}

      {loading ? (
        <p className="ui-card ui-empty">正在读取本地数据…</p>
      ) : analyses.length === 0 ? (
        <section className="ui-card text-center">
          <p className="mt-1 text-sm text-slate-500">菜谱库还是空的，先载入几道示例菜谱来体验推荐算法。</p>
          <button className="ui-btn-primary mt-4" type="button" onClick={handleSeed} disabled={busy}>
            {busy ? '载入中…' : '载入示例菜谱'}
          </button>
        </section>
      ) : (
        <>
          <section className="ui-card mb-4">
            <div className="flex flex-wrap items-end gap-4">
              <div className="w-full sm:min-w-[200px] sm:flex-1">
                <label className="ui-label" htmlFor="sort-key">排序方式</label>
                <select
                  className="ui-select"
                  id="sort-key"
                  value={sortKey}
                  onChange={(event) => setSortKey(event.target.value)}
                >
                  <option value="">请选择排序方式</option>
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
              <div className="w-full sm:w-32 sm:shrink-0">
                <label className="ui-label" htmlFor="threshold">辅材消耗阈值</label>
                <div className="flex items-center gap-2">
                  <input
                    className="ui-input w-full sm:w-20"
                    id="threshold"
                    type="number"
                    min="0"
                    max="100"
                    step="5"
                    value={thresholdInput}
                    onChange={(event) => setThresholdInput(event.target.value)}
                  />
                  <span className="text-xs text-slate-400">%</span>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {FILTER_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setFilterKey(option.value)}
                  className={
                    filterKey === option.value
                      ? 'ui-chip bg-brand-600 text-white'
                      : 'ui-chip border border-slate-200 bg-white text-slate-500 hover:border-brand-200 hover:text-brand-700'
                  }
                >
                  {option.label}
                </button>
              ))}
            </div>

            {!sortKey && <p className="mt-3 text-xs text-slate-400">未选择排序方式，当前按菜谱添加顺序显示。</p>}
          </section>

          <div className="space-y-3.5">
            {visible.map((analysis) => (
              <article className="ui-card" key={analysis.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="m-0 text-[17px] font-semibold text-slate-800">{analysis.title}</h2>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-400">
                      <span>{analysis.total_time_minutes} 分钟</span>
                      <span>{analysis.difficulty}</span>
                      <span className={analysis.canCook ? 'text-emerald-600' : 'text-amber-600'}>
                        {analysis.canCook ? '主辅料齐全' : '存在缺料'}
                      </span>
                    </div>
                  </div>
                  <button
                    className="ui-btn-ghost shrink-0 px-3 text-sm"
                    type="button"
                    onClick={() => setExpandedId(expandedId === analysis.id ? null : analysis.id)}
                  >
                    {expandedId === analysis.id ? '收起' : '查看详情'}
                  </button>
                </div>

                <div className="mt-3.5 flex flex-wrap gap-2">
                  <span className="rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700">主料缺口 {analysis.mainGaps.length}</span>
                  <span className="rounded-full bg-orange-50 px-2.5 py-1 text-[11px] font-medium text-orange-700">辅料缺口 {analysis.auxiliaryGaps.length}</span>
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-700">消耗过大 {analysis.excessiveCount}</span>
                  {analysis.excessiveCount > 0 && (
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-500">最高比例 {formatRatio(analysis.maxAuxRatio)}</span>
                  )}
                </div>

                {(analysis.gapCount > 0 || analysis.excessiveCount > 0) && (
                  <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
                    {[
                      ...analysis.mainGaps.map((gap) => `${gap.food_name} 缺 ${gap.shortage}${gap.unit}`),
                      ...analysis.auxiliaryGaps.map((gap) => `${gap.food_name} 缺 ${gap.shortage}${gap.unit}`),
                      ...analysis.excessiveAux.map((gap) => `${gap.food_name} 消耗 ${formatRatio(gap.ratio)}`),
                    ].join('；')}
                  </p>
                )}

                {expandedId === analysis.id && (
                  <div className="mt-3.5 border-t border-slate-100 pt-3">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-[11px] font-semibold text-slate-400">
                            <th className="py-2 pr-2">食材</th>
                            <th className="py-2 pr-2">角色</th>
                            <th className="py-2 pr-2">需求</th>
                            <th className="py-2 pr-2">当前库存</th>
                            <th className="py-2 pr-2">判定</th>
                          </tr>
                        </thead>
                        <tbody>
                          {analysis.details.map((detail, index) => (
                            <tr key={detail.id ?? `${detail.food_name}-${index}`} className="border-t border-slate-50 text-slate-700">
                              <td className="py-2 pr-2 font-medium">{detail.food_name}</td>
                              <td className="py-2 pr-2 text-slate-500">{detail.role}</td>
                              <td className="py-2 pr-2 tabular-nums">{detail.required_amount} {detail.unit}</td>
                              <td className="py-2 pr-2 tabular-nums text-slate-500">{detail.availableLabel}</td>
                              <td className="py-2 pr-2">
                                <span className={`inline-block rounded-md px-2 py-0.5 text-[11px] ${STATUS_CLASSES[detail.status] ?? 'bg-slate-100 text-slate-500'}`}>
                                  {detail.status === '辅材消耗过大' ? `消耗过大 ${formatRatio(detail.ratio)}` : detail.status}
                                </span>
                                {(detail.status === '主料缺口' || detail.status === '辅料缺口') && (
                                  <button
                                    className="ml-2 inline-flex min-h-11 items-center rounded-xl border border-amber-200 bg-amber-50 px-3 text-xs text-amber-700 transition hover:bg-amber-100"
                                    type="button"
                                    onClick={() => handleAddToCart(detail)}
                                  >
                                    加入购物车
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {analysis.seasonings.length > 0 && (
                      <p className="mt-3 text-xs text-slate-400">
                        调料（不计入计算）：{analysis.seasonings.map((item) => `${item.food_name} ${item.required_amount}${item.unit}`).join('、')}
                      </p>
                    )}
                    <div className="mt-4 flex items-center gap-3">
                      <button className="ui-btn-primary" type="button" onClick={() => setCookingAnalysis(analysis)}>
                        开始烹饪
                      </button>
                      <span className="text-xs text-slate-400">完成后按实际用量粗略扣减库存</span>
                    </div>
                  </div>
                )}
              </article>
            ))}
            {visible.length === 0 && <p className="ui-card ui-empty">当前筛选条件下没有菜谱。</p>}
          </div>
        </>
      )}

      {cookingAnalysis && (
        <CookingModal
          analysis={cookingAnalysis}
          inventory={inventory ?? []}
          onClose={() => setCookingAnalysis(null)}
          onDone={handleCookingDone}
        />
      )}
    </div>
  )
}
