import { useMemo, useState } from 'react'
import { normalizeAmount, fromBase, round4 } from '../lib/units.js'
import { COARSE_OPTIONS, computeUsageAmount, cookAndDeduct } from '../db/cooking.js'

const ROLE_CLASSES = {
  主料: 'bg-emerald-50 text-emerald-700',
  辅料: 'bg-sky-50 text-sky-700',
  调料: 'bg-slate-100 text-slate-500',
}

const keyOf = (detail, index) => detail.id ?? `${detail.food_name}-${index}`

export default function CookingModal({ analysis, inventory = [], onClose, onDone }) {
  const [step, setStep] = useState('cooking')
  const [usages, setUsages] = useState({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // 只列主料和辅料：调料、可省略项不参与扣减
  const targets = useMemo(
    () =>
      analysis.details
        .map((detail, index) => {
          const invItem = inventory.find((item) => item.id === detail.matchedInventoryId)
          return {
            detail,
            key: keyOf(detail, index),
            invItem,
            availableNorm: invItem ? normalizeAmount(invItem.amount, invItem.unit) : null,
          }
        })
        .filter((row) => row.detail.role !== '调料' && !row.detail.is_optional),
    [analysis, inventory],
  )

  const seasonings = analysis.details.filter((item) => item.role === '调料')

  function setUsage(key, patch) {
    setUsages((prev) => ({
      ...prev,
      [key]: { option: null, customAmount: 1, ...(prev[key] ?? {}), ...patch },
    }))
  }

  function setAll(option) {
    const next = {}
    for (const row of targets) {
      next[row.key] = { option, customAmount: usages[row.key]?.customAmount ?? 1 }
    }
    setUsages(next)
  }

  const ready = targets.length > 0 && targets.every((row) => Boolean(usages[row.key]?.option)) && !saving

  async function handleConfirm() {
    setSaving(true)
    setError('')
    try {
      const rows = targets.map((row) => ({
        food_name: row.detail.food_name,
        unit: row.detail.unit,
        option: usages[row.key]?.option,
        customAmount: usages[row.key]?.customAmount,
      }))
      await cookAndDeduct(analysis.id, rows)
      onDone(`已完成「${analysis.title}」，库存已按确认的用量扣减。`)
    } catch (err) {
      setError(`扣减失败：${err.message}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
      role="presentation"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" role="dialog" aria-modal="true" aria-label="烹饪模式">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <span className="ui-kicker">{step === 'cooking' ? '烹饪模式' : '确认用量'}</span>
            <h2 className="mb-0.5 mt-1 text-lg font-semibold text-slate-800">{analysis.title}</h2>
            <p className="m-0 text-xs text-slate-400">{analysis.total_time_minutes} 分钟 · {analysis.difficulty}</p>
          </div>
          <button className="ui-icon-btn text-2xl leading-none" type="button" onClick={onClose} aria-label="关闭">×</button>
        </div>

        <div className="overflow-y-auto px-5 py-5">
          {step === 'cooking' ? (
            <>
              <p className="mb-4 text-sm leading-relaxed text-slate-500">
                按用料准备食材。完成后会让你确认每一项实际用了多少，再粗略扣减库存。
              </p>
              <ul className="m-0 list-none divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 p-0">
                {analysis.details.map((item, index) => (
                  <li key={keyOf(item, index)} className="flex items-center gap-2.5 px-3 py-2.5 text-sm">
                    <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] ${ROLE_CLASSES[item.role] ?? 'bg-slate-100 text-slate-500'}`}>
                      {item.role}
                    </span>
                    <span className="min-w-0 flex-1 font-medium text-slate-700">{item.food_name}</span>
                    <span className="shrink-0 tabular-nums text-slate-500">{item.required_amount} {item.unit}</span>
                    {item.is_optional && <span className="shrink-0 text-[11px] text-slate-400">可省略</span>}
                  </li>
                ))}
              </ul>
              {seasonings.length > 0 && (
                <p className="mt-3 text-xs text-slate-400">调料（盐、油、酱油等）仅作参考，不会扣减库存。</p>
              )}
            </>
          ) : (
            <>
              <p className="mb-4 text-sm leading-relaxed text-slate-500">
                选择每项实际用量，系统按<strong className="font-semibold text-slate-700">当前库存</strong>的比例粗略扣减。
              </p>

              <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
                <span>全部设为</span>
                {COARSE_OPTIONS.filter((option) => option.value !== 'custom').map((option) => (
                  <button key={option.value} type="button" className="ui-btn-soft" onClick={() => setAll(option.value)}>
                    {option.label}
                  </button>
                ))}
              </div>

              <div className="space-y-3">
                {targets.map((row) => {
                  const usage = usages[row.key] ?? {}
                  const deduct = row.availableNorm && usage.option
                    ? round4(fromBase(
                        computeUsageAmount(usage.option, usage.customAmount, row.availableNorm),
                        row.availableNorm,
                      ))
                    : null

                  return (
                    <div key={row.key} className="rounded-xl border border-slate-200 p-3">
                      <div className="mb-2.5 flex items-center gap-2 text-sm">
                        <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] ${ROLE_CLASSES[row.detail.role] ?? 'bg-slate-100 text-slate-500'}`}>
                          {row.detail.role}
                        </span>
                        <strong className="font-semibold text-slate-800">{row.detail.food_name}</strong>
                        <span className="ml-auto text-[11px] text-slate-400">
                          {row.invItem ? `库存 ${round4(row.invItem.amount)} ${row.invItem.unit}` : '库存中没有，将跳过'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {COARSE_OPTIONS.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            onClick={() => setUsage(row.key, { option: option.value })}
                            className={
                              usage.option === option.value
                                ? 'ui-btn-soft border-brand-600 bg-brand-600 text-white hover:bg-brand-600 hover:text-white'
                                : 'ui-btn-soft'
                            }
                          >
                            {option.label}
                          </button>
                        ))}
                        {usage.option === 'custom' && (
                          <input
                            className="ui-input w-full sm:w-24"
                            aria-label={`${row.detail.food_name} 自定义用量`}
                            type="number"
                            min="0"
                            step="any"
                            value={usage.customAmount ?? 1}
                            onChange={(event) => setUsage(row.key, { customAmount: event.target.value })}
                          />
                        )}
                      </div>
                      {deduct !== null && (
                        <p className="mb-0 mt-2 text-xs text-amber-700">预计扣减 {deduct} {row.availableNorm.originalUnit}</p>
                      )}
                    </div>
                  )
                })}
                {targets.length === 0 && <p className="text-sm text-slate-400">这道菜没有需要扣减的主料或辅料。</p>}
              </div>

              {error && <p className="ui-error" role="alert">{error}</p>}
            </>
          )}
        </div>

        <div className="flex justify-end gap-2.5 border-t border-slate-100 px-5 py-4">
          <button
            className="ui-btn-ghost"
            type="button"
            onClick={() => (step === 'cooking' ? onClose() : setStep('cooking'))}
          >
            {step === 'cooking' ? '退出烹饪' : '返回'}
          </button>
          {step === 'cooking' ? (
            <button className="ui-btn-primary" type="button" onClick={() => setStep('confirm')}>完成烹饪</button>
          ) : (
            <button className="ui-btn-primary" type="button" onClick={handleConfirm} disabled={!ready}>
              {saving ? '扣减中…' : '确认扣减'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
