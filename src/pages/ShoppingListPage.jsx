import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, UNITS } from '../db/db.js'
import {
  addToShoppingList,
  purchaseShoppingItem,
  removeShoppingItem,
  guessCategory,
} from '../db/shopping.js'

export default function ShoppingListPage() {
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [unit, setUnit] = useState(UNITS[0])
  const [notice, setNotice] = useState('')

  const items = useLiveQuery(() => db.shopping_list.orderBy('food_name').toArray(), [])

  async function handleAdd(event) {
    event.preventDefault()
    const foodName = name.trim()
    if (!foodName) {
      setNotice('请填写食材名称')
      return
    }
    try {
      await addToShoppingList({ food_name: foodName, amount: Number(amount) || 0, unit })
      setName('')
      setAmount('')
      setNotice(`已把「${foodName}」加入购物清单`)
    } catch (err) {
      setNotice(`添加失败：${err.message}`)
    }
  }

  async function handlePurchase(item) {
    try {
      await purchaseShoppingItem(item.id)
      setNotice(`「${item.food_name}」已入库（${guessCategory(item.food_name)}）`)
    } catch (err) {
      setNotice(`入库失败：${err.message}`)
    }
  }

  async function handleRemove(item) {
    try {
      await removeShoppingItem(item.id)
      setNotice(`已移除「${item.food_name}」`)
    } catch (err) {
      setNotice(`移除失败：${err.message}`)
    }
  }

  return (
    <div className="ui-page">
      <header className="mb-6 flex items-center gap-3.5">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-600 text-xl font-bold text-white shadow-sm shadow-brand-600/20">
          购
        </div>
        <div>
          <h1 className="m-0 text-2xl font-semibold tracking-tight text-slate-800">购物清单</h1>
          <p className="m-0 mt-0.5 text-xs text-slate-400">把缺料加进来，买完一键补回库存</p>
        </div>
      </header>

      {notice && <div className="ui-notice" role="status">{notice}</div>}

      <form className="ui-card mb-4" onSubmit={handleAdd}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr_1fr]">
          <div className="ui-field">
            <label className="ui-label" htmlFor="shop-name">食材名称</label>
            <input className="ui-input" id="shop-name" type="text" value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：番茄" />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="shop-amount">数量</label>
            <input className="ui-input" id="shop-amount" type="number" min="0" step="any" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0" />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="shop-unit">单位</label>
            <select className="ui-select" id="shop-unit" value={unit} onChange={(event) => setUnit(event.target.value)}>
              {UNITS.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>
        </div>
        <button className="ui-btn-primary mt-4 w-full" type="submit">加入清单</button>
      </form>

      <section className="ui-card">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="ui-heading">待购买</h2>
          <span className="text-xs text-slate-400">{items?.length ?? 0} 项</span>
        </div>

        {!items ? (
          <p className="ui-empty">正在读取本地数据…</p>
        ) : items.length === 0 ? (
          <p className="ui-empty">清单是空的。可以在菜谱详情里点「加入购物车」，也可以从上面手动添加。</p>
        ) : (
          <ul className="m-0 list-none divide-y divide-slate-100 p-0">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="truncate text-sm font-semibold text-slate-800">{item.food_name}</span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">{guessCategory(item.food_name)}</span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-sm tabular-nums text-slate-500">{item.amount} {item.unit}</span>
                  <button className="ui-btn-soft border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100" type="button" onClick={() => handlePurchase(item)}>
                    已购买，一键入库
                  </button>
                  <button className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 px-4 text-sm text-rose-600 transition hover:bg-rose-50" type="button" onClick={() => handleRemove(item)}>
                    删除
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
