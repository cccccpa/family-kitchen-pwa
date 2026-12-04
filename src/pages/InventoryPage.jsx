import { useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, CATEGORIES, UNITS } from '../db/db.js'
import { addInventoryItem, deleteInventoryItem } from '../db/operations.js'

const INITIAL_FORM = {
  food_name: '',
  category: CATEGORIES[0],
  amount: '',
  unit: UNITS[0],
}

const QUICK_FOODS = ['鸡蛋', '西红柿', '土豆', '葱', '姜', '蒜']

const DOT_CLASSES = [
  'bg-emerald-500',
  'bg-amber-500',
  'bg-sky-500',
  'bg-pink-500',
]

export default function InventoryPage() {
  const [form, setForm] = useState(INITIAL_FORM)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState({})
  const nameRef = useRef(null)
  const amountRef = useRef(null)
  const submittingRef = useRef(false)

  const items = useLiveQuery(() => db.inventory.orderBy('food_name').toArray(), [])
  const logs = useLiveQuery(
    () => db.inventory_logs.orderBy('timestamp').reverse().limit(5).toArray(),
    [],
  )

  const filteredItems = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return items ?? []
    return (items ?? []).filter((item) =>
      String(item.food_name ?? '').toLowerCase().includes(keyword),
    )
  }, [items, query])

  const groups = useMemo(() => {
    const result = CATEGORIES.map((category) => ({
      category,
      rows: filteredItems.filter((item) => item.category === category),
    }))
    const known = new Set(CATEGORIES)
    const others = filteredItems.filter((item) => !known.has(item.category))
    if (others.length > 0) result.push({ category: '其他', rows: others })
    return result
  }, [filteredItems])

  const visibleGroups = query.trim() ? groups.filter((group) => group.rows.length > 0) : groups

  const updateField = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }))
  }

  function handleQuickAdd(food) {
    setForm((prev) => ({ ...prev, food_name: food, amount: '1' }))
    setError('')
    amountRef.current?.focus()
  }

  async function submitForm() {
    if (submittingRef.current) return

    const name = form.food_name.trim()
    const amount = Number(form.amount)

    if (!name) {
      setError('请填写食材名称')
      nameRef.current?.focus()
      return
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('数量必须是大于 0 的数字')
      amountRef.current?.focus()
      return
    }

    setError('')
    submittingRef.current = true
    setSaving(true)
    try {
      await addInventoryItem({
        food_name: name,
        category: form.category,
        amount,
        unit: form.unit,
      })
      setForm((prev) => ({ ...prev, food_name: '', amount: '' }))
    } catch (err) {
      setError(`保存失败：${err.message}`)
    } finally {
      submittingRef.current = false
      setSaving(false)
    }
  }

  function handleSubmit(event) {
    event.preventDefault()
    submitForm()
  }

  function handleEnterKey(event) {
    if (event.key !== 'Enter') return
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    submitForm()
  }

  const handleDelete = async (id, name) => {
    if (!window.confirm(`确定要从库存中移除「${name}」吗？`)) return
    try {
      await deleteInventoryItem(id)
    } catch (err) {
      setError(`删除失败：${err.message}`)
    }
  }

  return (
    <div className="ui-page">
      <header className="mb-6 flex items-center gap-3.5">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-600 text-xl font-bold text-white shadow-sm shadow-brand-600/20">
          食
        </div>
        <div>
          <h1 className="m-0 text-2xl font-semibold tracking-tight text-slate-800">库存录入</h1>
          <p className="m-0 mt-0.5 text-xs text-slate-400">数据只保存在这台设备的浏览器里，无需联网</p>
        </div>
      </header>

      <form className="ui-card mb-4" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="ui-field">
            <label className="ui-label" htmlFor="food_name">食材名称</label>
            <input
              ref={nameRef}
              className="ui-input"
              id="food_name"
              type="text"
              inputMode="text"
              enterKeyHint="done"
              autoComplete="off"
              value={form.food_name}
              onChange={updateField('food_name')}
              onKeyDown={handleEnterKey}
              placeholder="例如：鸡蛋"
            />
          </div>

          <div className="ui-field">
            <label className="ui-label" htmlFor="category">分类</label>
            <select className="ui-select" id="category" value={form.category} onChange={updateField('category')}>
              {CATEGORIES.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>
          </div>

          <div className="ui-field">
            <label className="ui-label" htmlFor="amount">数量</label>
            <input
              ref={amountRef}
              className="ui-input"
              id="amount"
              type="number"
              inputMode="decimal"
              enterKeyHint="done"
              min="0"
              step="any"
              value={form.amount}
              onChange={updateField('amount')}
              onKeyDown={handleEnterKey}
              placeholder="0"
            />
          </div>

          <div className="ui-field">
            <label className="ui-label" htmlFor="unit">单位</label>
            <select className="ui-select" id="unit" value={form.unit} onChange={updateField('unit')}>
              {UNITS.map((unit) => (
                <option key={unit} value={unit}>{unit}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3.5">
          <p className="mb-2 text-xs text-slate-400">常用食材快捷标签</p>
          <div className="flex flex-wrap gap-2">
            {QUICK_FOODS.map((food) => (
              <button
                key={food}
                type="button"
                onClick={() => handleQuickAdd(food)}
                className="inline-flex min-h-11 items-center rounded-full border border-slate-200 bg-slate-50 px-4 text-sm font-medium text-slate-600 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 active:scale-95"
              >
                {food}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="ui-error" role="alert">{error}</p>}

        <button className="ui-btn-primary mt-4 w-full" type="submit" disabled={saving}>
          {saving ? '保存中…' : '添加'}
        </button>
        <p className="mb-0 mt-2 text-center text-[11px] text-slate-400">在输入框按回车即可快速添加</p>
      </form>

      <section className="ui-card mb-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="ui-heading">当前库存</h2>
          <span className="text-xs text-slate-400">{items?.length ?? 0} 项</span>
        </div>

        <div className="relative mb-4">
          <svg
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            className="ui-input pl-9 pr-9"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索食材名称…"
            aria-label="搜索库存食材"
          />
          {query && (
            <button
              className="ui-icon-btn absolute right-1 top-1/2 -translate-y-1/2"
              type="button"
              onClick={() => setQuery('')}
              aria-label="清空搜索"
            >
              ×
            </button>
          )}
        </div>

        {!items ? (
          <p className="ui-empty">正在读取本地数据…</p>
        ) : items.length === 0 ? (
          <p className="ui-empty">还没有食材，先在上面添加一项吧。</p>
        ) : query.trim() && filteredItems.length === 0 ? (
          <p className="ui-empty">没有找到匹配的食材</p>
        ) : (
          <div className="space-y-3">
            {visibleGroups.map(({ category, rows }) => {
              const expanded = query.trim() ? true : !collapsed[category]
              const categoryIndex = CATEGORIES.indexOf(category)

              return (
                <div key={category} className="overflow-hidden rounded-xl border border-slate-200/80">
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center gap-2.5 bg-slate-50/70 px-3 py-2 text-left transition hover:bg-slate-50"
                    onClick={() =>
                      setCollapsed((prev) => ({ ...prev, [category]: !prev[category] }))
                    }
                    aria-expanded={expanded}
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${DOT_CLASSES[categoryIndex] ?? 'bg-slate-400'}`} />
                    <span className="text-sm font-semibold text-slate-700">{category}</span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[11px] text-slate-500">
                      {rows.length}
                    </span>
                    <svg
                      className={`ml-auto h-4 w-4 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>

                  {expanded && (
                    <ul className="m-0 list-none divide-y divide-slate-100 p-0">
                      {rows.length === 0 ? (
                        <li className="px-3 py-3 text-xs text-slate-400">暂无食材</li>
                      ) : (
                        rows.map((item) => {
                          const needRestock = Number(item.amount) <= 1
                          return (
                            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className={`truncate text-sm font-semibold ${needRestock ? 'text-rose-600' : 'text-slate-800'}`}>
                                  {item.food_name}
                                </span>
                                {needRestock && (
                                  <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] text-rose-600">
                                    待补货
                                  </span>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-3">
                                <span className={`text-sm tabular-nums ${needRestock ? 'font-semibold text-rose-600' : 'text-slate-600'}`}>
                                  {Number(item.amount).toLocaleString('zh-CN')} <small className={needRestock ? 'text-rose-400' : 'text-slate-400'}>{item.unit}</small>
                                </span>
                                <button
                                  className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 px-4 text-sm text-rose-600 transition hover:bg-rose-50"
                                  type="button"
                                  onClick={() => handleDelete(item.id, item.food_name)}
                                  aria-label={`删除 ${item.food_name}`}
                                >
                                  删除
                                </button>
                              </div>
                            </li>
                          )
                        })
                      )}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section className="ui-card">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="ui-heading">最近操作</h2>
        </div>
        {!logs?.length ? (
          <p className="ui-empty">暂无操作记录</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {logs.map((log) => (
              <li key={log.id} className="flex items-center gap-2.5 border-t border-slate-100 py-2 text-xs first:border-0">
                <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] ${log.change_amount > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                  {log.action}
                </span>
                <span className="min-w-0 flex-1 truncate text-slate-700">{log.food_name}</span>
                <span className="tabular-nums text-slate-500">
                  {log.change_amount > 0 ? '+' : ''}{log.change_amount}
                </span>
                <time className="hidden whitespace-nowrap text-[11px] text-slate-400 sm:inline">
                  {new Date(log.timestamp).toLocaleString('zh-CN', { hour12: false })}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
