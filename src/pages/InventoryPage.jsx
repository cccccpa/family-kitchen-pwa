import { useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, CATEGORIES, UNITS } from '../db/db.js'
import {
  deleteInventoryItem,
  consumeInventoryItem,
  bulkConsumeInventory,
  bulkDeleteInventory,
  addInventoryItems,
} from '../db/operations.js'
import { round4 } from '../lib/units.js'
import { parseInventoryText } from '../lib/inventoryParser.js'
import { guessCategory } from '../lib/categoryGuess.js'

const QUICK_RATIOS = [
  { label: '1/4', ratio: 0.25 },
  { label: '1/3', ratio: 1 / 3 },
  { label: '1/2', ratio: 0.5 },
]

const DOT_CLASSES = [
  'bg-emerald-500',
  'bg-amber-500',
  'bg-sky-500',
  'bg-pink-500',
]

export default function InventoryPage() {
  const [text, setText] = useState('')
  const [draft, setDraft] = useState([])
  const [error, setError] = useState('')
  const [committing, setCommitting] = useState(false)
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState({})
  const [editingId, setEditingId] = useState(null)
  const [usedInput, setUsedInput] = useState('')
  const [armDeleteId, setArmDeleteId] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [notice, setNotice] = useState('')
  const [batchMode, setBatchMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [batchBusy, setBatchBusy] = useState(false)
  const [armBatchDelete, setArmBatchDelete] = useState(false)
  const seqRef = useRef(0)

  const items = useLiveQuery(() => db.inventory.orderBy('food_name').toArray(), [])
  const logs = useLiveQuery(
    () => db.inventory_logs.orderBy('timestamp').reverse().limit(5).toArray(),
    [],
  )

  // 常用食材：按历史「入库」次数排序，数量不足时用现有库存补足，凑满 10 个
  const frequentFoods = useLiveQuery(async () => {
    const [entries, stocks] = await Promise.all([
      db.inventory_logs.where('action').equals('入库').toArray(),
      db.inventory.toArray(),
    ])

    const counter = new Map()
    for (const log of entries) {
      const name = String(log.food_name ?? '').trim()
      if (!name) continue
      counter.set(name, (counter.get(name) ?? 0) + 1)
    }

    const stockByName = new Map()
    for (const row of stocks) {
      if (!stockByName.has(row.food_name)) stockByName.set(row.food_name, row)
    }

    const ranked = [...counter.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name)

    for (const row of stocks) {
      if (!counter.has(row.food_name)) ranked.push(row.food_name)
    }

    if (!ranked.length) {
      return [
        { food_name: '鸡蛋', unit: '个' },
        { food_name: '西红柿', unit: '个' },
        { food_name: '土豆', unit: '个' },
        { food_name: '葱', unit: '根' },
        { food_name: '姜', unit: '块' },
        { food_name: '蒜', unit: '颗' },
      ].map((item) => ({ ...item, category: guessCategory(item.food_name) }))
    }

    return ranked.slice(0, 10).map((name) => {
      const row = stockByName.get(name)
      return {
        food_name: name,
        unit: row?.unit ?? '个',
        category: row?.category ?? guessCategory(name),
      }
    })
  }, [])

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

  const nextKey = () => {
    seqRef.current += 1
    return `row-${seqRef.current}`
  }

  function handleParse() {
    setError('')
    if (!text.trim()) {
      setError('先把要说的话写进来，比如「鸡蛋十个 西红柿三斤」')
      return
    }

    const parsed = parseInventoryText(text)
    if (!parsed.length) {
      setError('没识别出食材，换个写法试试，比如「鸡蛋 10 个」')
      return
    }

    setDraft(parsed.map((item) => ({ ...item, key: nextKey() })))
    setNotice(`识别出 ${parsed.length} 项，确认无误后点「确认全部入库」`)
  }

  function addQuickFood(food) {
    setError('')
    setDraft((prev) => {
      const hit = prev.find((row) => row.food_name === food.food_name)
      if (hit) {
        return prev.map((row) => (
          row.key === hit.key ? { ...row, amount: round4(Number(row.amount) + 1) } : row
        ))
      }
      return [...prev, { ...food, amount: 1, key: nextKey() }]
    })
    setNotice(`已把「${food.food_name}」加到下方预览，数量默认 1，可自行修改`)
  }

  function patchDraft(key, patch) {
    setDraft((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  }

  function removeDraft(key) {
    setDraft((prev) => prev.filter((row) => row.key !== key))
  }

  async function handleCommit() {
    if (!draft.length) {
      setError('预览列表是空的，先解析或点常用食材')
      return
    }

    const invalid = draft.find(
      (row) => !String(row.food_name).trim() || !(Number(row.amount) > 0),
    )
    if (invalid) {
      setError('有条目的名称或数量不合法，改好后再入库')
      return
    }

    setCommitting(true)
    setError('')
    try {
      const result = await addInventoryItems(
        draft.map(({ key, ...row }) => ({
          ...row,
          food_name: String(row.food_name).trim(),
          amount: Number(row.amount),
        })),
      )
      setNotice(`已入库 ${result.added} 项`)
      setDraft([])
      setText('')
    } catch (err) {
      setError(`入库失败：${err.message}`)
    } finally {
      setCommitting(false)
    }
  }

  function openUsePanel(item) {
    setNotice('')
    setArmDeleteId(null)
    setEditingId((prev) => (prev === item.id ? null : item.id))
    setUsedInput('')
  }

  function closeUsePanel() {
    setEditingId(null)
    setUsedInput('')
    setArmDeleteId(null)
  }

  async function handleConsume(item) {
    const used = Number(usedInput)
    if (!Number.isFinite(used) || used <= 0) {
      setNotice('请先填一个大于 0 的数量')
      return
    }

    setBusyId(item.id)
    try {
      const result = await consumeInventoryItem(item.id, used)
      setNotice(
        result.removed
          ? `「${item.food_name}」已用完并从库存移除，共扣减 ${result.deducted}${item.unit}`
          : `已用掉 ${result.deducted}${item.unit}「${item.food_name}」，还剩 ${result.nextAmount}${item.unit}`,
      )
      closeUsePanel()
    } catch (err) {
      setNotice(`扣减失败：${err.message}`)
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(item) {
    if (armDeleteId !== item.id) {
      setArmDeleteId(item.id)
      return
    }

    setBusyId(item.id)
    try {
      await deleteInventoryItem(item.id)
      setNotice(`已删除「${item.food_name}」`)
      closeUsePanel()
    } catch (err) {
      setNotice(`删除失败：${err.message}`)
    } finally {
      setBusyId(null)
    }
  }

  function toggleBatchMode() {
    setBatchMode((prev) => !prev)
    setSelectedIds(new Set())
    setArmBatchDelete(false)
    setEditingId(null)
    setNotice('')
  }

  function toggleSelected(id) {
    setArmBatchDelete(false)
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function selectAllVisible() {
    setArmBatchDelete(false)
    setSelectedIds(new Set((filteredItems ?? []).map((item) => item.id)))
  }

  async function handleBulkConsume(ratio) {
    if (!selectedIds.size) {
      setNotice('先勾选要处理的食材')
      return
    }
    setBatchBusy(true)
    try {
      const result = await bulkConsumeInventory([...selectedIds], ratio)
      const label = ratio >= 1 ? '全部用完' : `用掉 ${Math.round(ratio * 100)}%`
      setNotice(
        `已对 ${result.changed} 项${label}${result.removed ? `，其中 ${result.removed} 项已清空移除` : ''}`,
      )
      setSelectedIds(new Set())
      setArmBatchDelete(false)
    } catch (err) {
      setNotice(`批量扣减失败：${err.message}`)
    } finally {
      setBatchBusy(false)
    }
  }

  async function handleBulkDelete() {
    if (!selectedIds.size) {
      setNotice('先勾选要删除的食材')
      return
    }
    if (!armBatchDelete) {
      setArmBatchDelete(true)
      return
    }
    setBatchBusy(true)
    try {
      const result = await bulkDeleteInventory([...selectedIds])
      setNotice(`已删除 ${result.removed} 项食材`)
      setSelectedIds(new Set())
      setArmBatchDelete(false)
    } catch (err) {
      setNotice(`批量删除失败：${err.message}`)
    } finally {
      setBatchBusy(false)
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

      <section className="ui-card mb-4">
        <label className="ui-label" htmlFor="quick-text">一句话录入</label>
        <textarea
          id="quick-text"
          className="min-h-[150px] w-full resize-y rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-base leading-relaxed text-slate-800 outline-none transition placeholder:text-slate-300 focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-100"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={'用语音或键盘随便说，一次能识别好几样：\n鸡蛋十个 西红柿三斤 葱两把\n也可以每行一条：\n五花肉 500 克\n大蒜 2 颗'}
          spellCheck={false}
        />

        <div className="mt-3 flex flex-wrap gap-2">
          <button className="ui-btn-primary flex-1" type="button" onClick={handleParse}>智能解析</button>
          {text && (
            <button className="ui-btn-ghost" type="button" onClick={() => setText('')}>清空文本</button>
          )}
        </div>
        <p className="mb-0 mt-2 text-xs leading-relaxed text-slate-400">
          支持「鸡蛋10个」「鸡蛋 10 个」「鸡蛋十个」「西红柿3斤」「葱两把」；斤按 500 克、两按 50 克换算，单位自动归一。
        </p>

        {error && <p className="ui-error" role="alert">{error}</p>}

        {frequentFoods?.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-xs text-slate-400">常用食材 · 点一下加进下方预览</p>
            <div className="flex flex-wrap gap-2">
              {frequentFoods.map((food) => (
                <button
                  key={food.food_name}
                  type="button"
                  onClick={() => addQuickFood(food)}
                  className="inline-flex min-h-11 items-center rounded-full border border-slate-200 bg-slate-50 px-4 text-sm font-medium text-slate-600 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 active:scale-95"
                >
                  {food.food_name}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {draft.length > 0 && (
        <section className="ui-card mb-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="ui-heading mb-0">解析结果 · {draft.length} 项</h2>
            <button className="ui-btn-ghost px-3 text-xs" type="button" onClick={() => setDraft([])}>清空列表</button>
          </div>

          <div className="space-y-2.5">
            {draft.map((row) => (
              <div key={row.key} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[2fr_1fr_1fr_1.1fr_auto] sm:items-end">
                  <div className="ui-field">
                    <label className="ui-label">食材</label>
                    <input
                      className="ui-input"
                      value={row.food_name}
                      onChange={(event) => patchDraft(row.key, { food_name: event.target.value })}
                    />
                  </div>
                  <div className="ui-field">
                    <label className="ui-label">数量</label>
                    <input
                      className="ui-input"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={row.amount}
                      onChange={(event) => patchDraft(row.key, { amount: event.target.value })}
                    />
                  </div>
                  <div className="ui-field">
                    <label className="ui-label">单位</label>
                    <select
                      className="ui-select"
                      value={row.unit}
                      onChange={(event) => patchDraft(row.key, { unit: event.target.value })}
                    >
                      {Array.from(new Set([row.unit, ...UNITS])).map((unit) => (
                        <option key={unit} value={unit}>{unit}</option>
                      ))}
                    </select>
                  </div>
                  <div className="ui-field">
                    <label className="ui-label">分类</label>
                    <select
                      className="ui-select"
                      value={row.category}
                      onChange={(event) => patchDraft(row.key, { category: event.target.value })}
                    >
                      {CATEGORIES.map((category) => (
                        <option key={category} value={category}>{category}</option>
                      ))}
                    </select>
                  </div>
                  <button
                    className="ui-btn-soft border-rose-200 text-rose-600 hover:bg-rose-50"
                    type="button"
                    onClick={() => removeDraft(row.key)}
                  >
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>

          <button
            className="ui-btn-primary mt-4 w-full"
            type="button"
            onClick={handleCommit}
            disabled={committing}
          >
            {committing ? '入库中…' : `确认全部入库（${draft.length} 项）`}
          </button>
        </section>
      )}

      <section className="ui-card mb-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="ui-heading">当前库存</h2>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">{items?.length ?? 0} 项</span>
            <button
              className={batchMode ? 'ui-btn-primary px-3 text-xs' : 'ui-btn-soft px-3 text-xs'}
              type="button"
              onClick={toggleBatchMode}
              aria-pressed={batchMode}
            >
              {batchMode ? '退出批量' : '批量扣减'}
            </button>
          </div>
        </div>

        {batchMode && (
          <div className="mb-3 rounded-xl border border-brand-200 bg-brand-50/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="m-0 text-sm text-slate-700">
                已选 <span className="font-semibold text-brand-700">{selectedIds.size}</span> 项
                <span className="ml-2 text-xs text-slate-400">点食材行即可勾选</span>
              </p>
              <div className="flex flex-wrap gap-2">
                <button className="ui-btn-ghost px-3 text-xs" type="button" onClick={selectAllVisible}>
                  全选当前列表
                </button>
                <button
                  className="ui-btn-ghost px-3 text-xs"
                  type="button"
                  onClick={() => {
                    setSelectedIds(new Set())
                    setArmBatchDelete(false)
                  }}
                >
                  清空选择
                </button>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-2">
              <button className="ui-btn-soft" type="button" disabled={batchBusy} onClick={() => handleBulkConsume(0.5)}>
                用掉一半
              </button>
              <button className="ui-btn-soft" type="button" disabled={batchBusy} onClick={() => handleBulkConsume(0.25)}>
                用掉 1/4
              </button>
              <button className="ui-btn-primary" type="button" disabled={batchBusy} onClick={() => handleBulkConsume(1)}>
                全部用完
              </button>
              <button
                className={armBatchDelete
                  ? 'ui-btn-soft border-rose-300 bg-rose-500 text-white hover:bg-rose-600 hover:text-white'
                  : 'ui-btn-soft border-rose-200 text-rose-600 hover:bg-rose-50'}
                type="button"
                disabled={batchBusy}
                onClick={handleBulkDelete}
              >
                {armBatchDelete ? '确认删除选中' : '删除选中'}
              </button>
            </div>
            {armBatchDelete && (
              <p className="mb-0 mt-2 text-xs text-rose-600">再点一次「确认删除选中」才会移除，点「清空选择」可撤销</p>
            )}
          </div>
        )}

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

        {notice && (
          <div className="ui-notice mb-3 flex items-start justify-between gap-3" role="status">
            <span>{notice}</span>
            <button
              className="ui-icon-btn shrink-0"
              type="button"
              onClick={() => setNotice('')}
              aria-label="关闭提示"
            >
              ×
            </button>
          </div>
        )}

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
                            <li key={item.id} className="px-3 py-2.5">
                              <div
                                className={`flex flex-wrap items-center justify-between gap-3 ${batchMode ? 'cursor-pointer rounded-lg px-2 py-1 transition hover:bg-brand-50/60' : ''}`}
                                onClick={batchMode ? () => toggleSelected(item.id) : undefined}
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  {batchMode && (
                                    <input
                                      className="h-5 w-5 shrink-0 accent-brand-600"
                                      type="checkbox"
                                      checked={selectedIds.has(item.id)}
                                      onClick={(event) => event.stopPropagation()}
                                      onChange={() => toggleSelected(item.id)}
                                      aria-label={`选择 ${item.food_name}`}
                                    />
                                  )}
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
                                  {!batchMode && (
                                    <button
                                      className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-600 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                                      type="button"
                                      onClick={(event) => {
                                        event.stopPropagation()
                                        openUsePanel(item)
                                      }}
                                      aria-expanded={editingId === item.id}
                                      aria-label={`调整 ${item.food_name} 的用量`}
                                    >
                                      {editingId === item.id ? '收起' : '用掉'}
                                    </button>
                                  )}
                                </div>
                              </div>

                              {editingId === item.id && (
                                <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                                  <p className="m-0 text-xs text-slate-500">
                                    当前 {Number(item.amount).toLocaleString('zh-CN')} {item.unit}，选择用掉多少
                                  </p>

                                  <div className="mt-2 flex flex-wrap gap-2">
                                    {QUICK_RATIOS.map(({ label, ratio }) => (
                                      <button
                                        key={label}
                                        type="button"
                                        className="inline-flex min-h-11 items-center rounded-full border border-slate-200 bg-white px-3.5 text-sm text-slate-600 transition hover:border-brand-300 hover:text-brand-700 active:scale-95"
                                        onClick={() => setUsedInput(String(round4((Number(item.amount) || 0) * ratio)))}
                                      >
                                        {label}
                                      </button>
                                    ))}
                                    <button
                                      type="button"
                                      className="inline-flex min-h-11 items-center rounded-full border border-rose-200 bg-white px-3.5 text-sm text-rose-600 transition hover:bg-rose-50 active:scale-95"
                                      onClick={() => setUsedInput(String(item.amount))}
                                    >
                                      全部用完
                                    </button>
                                  </div>

                                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                    <input
                                      className="ui-input w-28"
                                      type="number"
                                      inputMode="decimal"
                                      enterKeyHint="done"
                                      min="0"
                                      step="any"
                                      value={usedInput}
                                      onChange={(event) => setUsedInput(event.target.value)}
                                      onKeyDown={(event) => {
                                        if (event.key !== 'Enter') return
                                        if (event.nativeEvent.isComposing || event.keyCode === 229) return
                                        event.preventDefault()
                                        handleConsume(item)
                                      }}
                                      placeholder="用掉多少"
                                      aria-label={`用掉多少 ${item.food_name}`}
                                    />
                                    <span className="text-sm text-slate-500">{item.unit}</span>
                                    <button
                                      className="ui-btn-primary"
                                      type="button"
                                      disabled={busyId === item.id}
                                      onClick={() => handleConsume(item)}
                                    >
                                      确认扣减
                                    </button>
                                    <button
                                      className={armDeleteId === item.id
                                        ? 'ui-btn-soft border-rose-300 bg-rose-500 text-white hover:bg-rose-600 hover:text-white'
                                        : 'ui-btn-soft border-rose-200 text-rose-600 hover:bg-rose-50'}
                                      type="button"
                                      disabled={busyId === item.id}
                                      onClick={() => handleDelete(item)}
                                    >
                                      {armDeleteId === item.id ? '确认删除' : '删除整项'}
                                    </button>
                                    <button className="ui-btn-ghost" type="button" onClick={closeUsePanel}>
                                      取消
                                    </button>
                                  </div>

                                  {Number(usedInput) > (Number(item.amount) || 0) && (
                                    <p className="mb-0 mt-2 text-xs text-amber-600">
                                      超过当前库存，会按「全部用完」处理
                                    </p>
                                  )}
                                  {armDeleteId === item.id && (
                                    <p className="mb-0 mt-2 text-xs text-rose-600">
                                      再点一次「确认删除」才会移除，点「取消」可撤销
                                    </p>
                                  )}
                                </div>
                              )}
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
