import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db.js'
import { analyzeAllRecipes } from '../lib/recipeEngine.js'

const MAX_SLICES = 8
const SPIN_MS = 4200
const SLICE_COLORS = [
  '#0f766e', '#14b8a6', '#f59e0b', '#f97316',
  '#6366f1', '#ec4899', '#22c55e', '#e11d48',
]

function shuffleTake(list, count) {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy.slice(0, count)
}

const polar = (cx, cy, r, angle) => {
  const rad = ((angle - 90) * Math.PI) / 180
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)]
}

function slicePath(cx, cy, r, start, end) {
  const [x1, y1] = polar(cx, cy, r, start)
  const [x2, y2] = polar(cx, cy, r, end)
  const largeArc = end - start > 180 ? 1 : 0
  return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`
}

const shortTitle = (title) => (title.length > 6 ? `${title.slice(0, 6)}…` : title)

export default function RecipeRoulettePage({ onOpenRecipes }) {
  const [filter, setFilter] = useState('cookable')
  const [pool, setPool] = useState([])
  const [rotation, setRotation] = useState(0)
  const [spinning, setSpinning] = useState(false)
  const [result, setResult] = useState(null)
  const timerRef = useRef(null)

  const analyses = useLiveQuery(async () => {
    const [recipes, ingredients, inventory] = await Promise.all([
      db.recipes.toArray(),
      db.recipe_ingredients.toArray(),
      db.inventory.toArray(),
    ])
    return analyzeAllRecipes(recipes, ingredients, inventory)
  }, [])

  const cookable = useMemo(() => (analyses ?? []).filter((item) => item.canCook), [analyses])

  const baseList = useMemo(() => {
    const all = analyses ?? []
    if (filter === 'cookable') return cookable.length ? cookable : all
    return all
  }, [analyses, cookable, filter])

  useEffect(() => {
    setPool(shuffleTake(baseList, MAX_SLICES))
    setResult(null)
  }, [baseList])

  useEffect(() => () => window.clearTimeout(timerRef.current), [])

  const seg = pool.length ? 360 / pool.length : 360

  function reshuffle() {
    if (spinning) return
    setPool(shuffleTake(baseList, MAX_SLICES))
    setResult(null)
  }

  function spin() {
    if (spinning || !pool.length) return
    setResult(null)
    setSpinning(true)

    const index = Math.floor(Math.random() * pool.length)
    const jitter = (Math.random() - 0.5) * seg * 0.6
    const targetAngle = -(index * seg + seg / 2) + jitter

    const currentMod = ((rotation % 360) + 360) % 360
    const targetMod = ((targetAngle % 360) + 360) % 360
    let delta = targetMod - currentMod
    if (delta < 0) delta += 360

    setRotation(rotation + 360 * 5 + delta)
    timerRef.current = window.setTimeout(() => {
      setResult(pool[index])
      setSpinning(false)
    }, SPIN_MS)
  }

  const cookableHint = filter === 'cookable' && !cookable.length && (analyses?.length ?? 0) > 0

  return (
    <div className="ui-page">
      <header className="mb-6 flex items-center gap-3.5">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-600 text-xl font-bold text-white shadow-sm shadow-brand-600/20">
          转
        </div>
        <div>
          <h1 className="m-0 text-2xl font-semibold tracking-tight text-slate-800">今天吃什么</h1>
          <p className="m-0 mt-0.5 text-xs text-slate-400">把条件差不多的菜放进转盘，交给运气决定</p>
        </div>
      </header>

      <section className="ui-card mb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setFilter('cookable')}
              className={filter === 'cookable'
                ? 'inline-flex min-h-11 items-center rounded-full bg-brand-600 px-4 text-sm font-semibold text-white'
                : 'inline-flex min-h-11 items-center rounded-full border border-slate-200 bg-white px-4 text-sm text-slate-600'}
            >
              只看能做的（{cookable.length}）
            </button>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={filter === 'all'
                ? 'inline-flex min-h-11 items-center rounded-full bg-brand-600 px-4 text-sm font-semibold text-white'
                : 'inline-flex min-h-11 items-center rounded-full border border-slate-200 bg-white px-4 text-sm text-slate-600'}
            >
              全部菜谱（{analyses?.length ?? 0}）
            </button>
          </div>
          <button className="ui-btn-soft px-3 text-xs" type="button" onClick={reshuffle} disabled={spinning}>
            换一批
          </button>
        </div>

        {cookableHint && (
          <p className="mb-0 mt-3 text-xs leading-relaxed text-amber-600">
            目前没有完全凑齐的菜，转盘里放的是缺口最少的几道。先去「库存录入」补点食材，命中率会更高。
          </p>
        )}
      </section>

      {!analyses ? (
        <p className="ui-empty">正在读取菜谱…</p>
      ) : !pool.length ? (
        <section className="ui-card">
          <p className="ui-empty mb-3">菜谱库还是空的，先去「菜谱导入」里一键添加一批家常菜。</p>
          {onOpenRecipes && (
            <button className="ui-btn-primary w-full" type="button" onClick={onOpenRecipes}>
              去看看菜谱
            </button>
          )}
        </section>
      ) : (
        <>
          <section className="ui-card mb-4">
            <div className="relative mx-auto w-full max-w-[360px]">
              <svg viewBox="0 0 340 340" className="w-full" role="img" aria-label="菜谱转盘">
                <title>菜谱转盘</title>
                <circle cx="170" cy="170" r="158" fill="#f8fafc" stroke="#e2e8f0" />
                <g
                  style={{
                    transform: `rotate(${rotation}deg)`,
                    transformOrigin: '170px 170px',
                    transition: `transform ${SPIN_MS}ms cubic-bezier(0.16, 0.84, 0.18, 1)`,
                  }}
                >
                  {pool.map((item, index) => {
                    const start = index * seg
                    const end = start + seg
                    const mid = start + seg / 2
                    const [tx, ty] = polar(170, 170, seg > 60 ? 100 : 112, mid)
                    return (
                      <g key={item.id}>
                        <path
                          d={slicePath(170, 170, 150, start, end)}
                          fill={SLICE_COLORS[index % SLICE_COLORS.length]}
                          stroke="#ffffff"
                          strokeWidth="2"
                        />
                        <text
                          x={tx}
                          y={ty}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fontSize={pool.length > 6 ? 11 : 13}
                          fontWeight="500"
                          fill="#ffffff"
                        >
                          {shortTitle(item.title)}
                        </text>
                      </g>
                    )
                  })}
                </g>
                <circle cx="170" cy="170" r="26" fill="#ffffff" stroke="#e2e8f0" />
                <text x="170" y="170" textAnchor="middle" dominantBaseline="middle" fontSize="12" fill="#64748b">
                  转
                </text>
                <path d="M170 6 L184 34 L156 34 Z" fill="#0f172a" />
              </svg>
            </div>

            <button
              className="ui-btn-primary mt-4 w-full text-base"
              type="button"
              onClick={spin}
              disabled={spinning}
            >
              {spinning ? '转盘转起来了…' : '开始转'}
            </button>
            <p className="mb-0 mt-2 text-center text-xs text-slate-400">
              转盘里有 {pool.length} 道菜，点「换一批」可以换一组
            </p>
          </section>

          {result && (
            <section className="ui-card">
              <p className="m-0 text-xs text-slate-400">转盘选中</p>
              <h2 className="mb-2 mt-1 text-2xl font-semibold text-slate-800">{result.title}</h2>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">{result.total_time_minutes} 分钟</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">{result.difficulty}</span>
                {result.canCook ? (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">材料齐全</span>
                ) : (
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-700">
                    还缺 {result.gapCount} 样
                  </span>
                )}
              </div>

              {!result.canCook && (result.mainGaps.length > 0 || result.auxiliaryGaps.length > 0) && (
                <p className="mb-0 mt-3 text-xs leading-relaxed text-slate-500">
                  缺：
                  {[...result.mainGaps, ...result.auxiliaryGaps]
                    .slice(0, 6)
                    .map((gap) => gap.food_name)
                    .join('、')}
                </p>
              )}

              <div className="mt-4 flex flex-wrap gap-2.5">
                <button className="ui-btn-primary" type="button" onClick={spin} disabled={spinning}>
                  再转一次
                </button>
                <button className="ui-btn-soft" type="button" onClick={reshuffle}>
                  换一批
                </button>
                {onOpenRecipes && (
                  <button className="ui-btn-ghost" type="button" onClick={onOpenRecipes}>
                    看详情和做法
                  </button>
                )}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
