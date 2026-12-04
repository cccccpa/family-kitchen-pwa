import { useRef, useState } from 'react'
import InventoryPage from './pages/InventoryPage.jsx'
import RecipeRecommendPage from './pages/RecipeRecommendPage.jsx'
import RecipeImportPage from './pages/RecipeImportPage.jsx'
import ShoppingListPage from './pages/ShoppingListPage.jsx'
import RecipeRoulettePage from './pages/RecipeRoulettePage.jsx'
import InstallPrompt from './components/InstallPrompt.jsx'
import { createBackup, downloadBackup, parseBackup, importBackup } from './lib/backup.js'

const TABS = [
  { key: 'inventory', label: '库存录入' },
  { key: 'recipes', label: '菜谱推荐' },
  { key: 'roulette', label: '吃什么' },
  { key: 'import', label: '菜谱导入' },
  { key: 'shopping', label: '购物清单' },
]

const TAB_KEYS = new Set(TABS.map((item) => item.key))

const readInitialTab = () => {
  if (typeof window === 'undefined') return 'recipes'
  const value = new URLSearchParams(window.location.search).get('tab')
  return TAB_KEYS.has(value) ? value : 'recipes'
}

export default function App() {
  const [tab, setTab] = useState(readInitialTab)
  const [notice, setNotice] = useState('')
  const [importData, setImportData] = useState(null)
  const [importMode, setImportMode] = useState('overwrite')
  const [importError, setImportError] = useState('')
  const [importing, setImporting] = useState(false)
  const fileRef = useRef(null)

  function selectTab(key) {
    setTab(key)
    const url = new URL(window.location.href)
    if (key === 'recipes') url.searchParams.delete('tab')
    else url.searchParams.set('tab', key)
    window.history.replaceState(null, '', url)
  }

  async function handleExport() {
    try {
      const data = await createBackup()
      downloadBackup(data)
      setNotice(
        `已导出备份：库存 ${data.tables.inventory.length} 项，日志 ${data.tables.inventory_logs.length} 条（菜谱不在备份范围内）`,
      )
    } catch (err) {
      setNotice(`导出失败：${err.message}`)
    }
  }

  async function handleFileChange(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    try {
      const text = await file.text()
      const parsed = parseBackup(text)
      setImportData(parsed)
      setImportMode('overwrite')
      setImportError('')
      setNotice('')
    } catch (err) {
      setNotice(`导入失败：${err.message}`)
    }
  }

  async function handleConfirmImport() {
    if (!importData || importing) return
    setImporting(true)
    setImportError('')
    try {
      const result = await importBackup(importData, importMode)
      setNotice(
        `导入完成：库存 ${result.inventory} 项，日志 ${result.logs} 条` +
          (result.skippedLogs ? `，跳过重复日志 ${result.skippedLogs} 条` : ''),
      )
      setImportData(null)
    } catch (err) {
      setImportError(`写入失败：${err.message}`)
    } finally {
      setImporting(false)
    }
  }

  return (
    <>
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-6">
        <span className="text-xs text-slate-400">家味库存 · 数据存于本机</span>
        <div className="flex flex-wrap justify-end gap-2">
          <InstallPrompt />
          <button className="ui-btn-soft" type="button" onClick={handleExport}>导出数据</button>
          <button className="ui-btn-soft" type="button" onClick={() => fileRef.current?.click()}>导入数据</button>
          <input
            ref={fileRef}
            className="hidden"
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
          />
        </div>
      </div>

      {notice && (
        <div className="mx-auto mt-3 flex w-full max-w-3xl items-center gap-2 px-4 sm:px-6">
          <div className="ui-notice mb-0 flex flex-1 items-center justify-between gap-3" role="status">
            <span>{notice}</span>
            <button className="ui-icon-btn text-brand-700/60 hover:bg-brand-100 hover:text-brand-700" type="button" onClick={() => setNotice('')} aria-label="关闭提示">×</button>
          </div>
        </div>
      )}

      <nav className="mx-auto flex w-full max-w-3xl flex-wrap gap-1.5 px-4 pt-3 sm:px-6" aria-label="主导航">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => selectTab(item.key)}
            className={
              tab === item.key
                ? 'h-11 min-h-11 min-w-[calc(33.333%-0.4rem)] flex-1 rounded-xl bg-brand-600 text-sm font-semibold text-white shadow-sm shadow-brand-600/20 transition sm:min-w-0'
                : 'h-11 min-h-11 min-w-[calc(33.333%-0.4rem)] flex-1 rounded-xl border border-slate-200/80 bg-white text-sm font-medium text-slate-500 transition hover:border-brand-200 hover:text-brand-700 sm:min-w-0'
            }
          >
            {item.label}
          </button>
        ))}
      </nav>

      {tab === 'inventory' && <InventoryPage />}
      {tab === 'recipes' && <RecipeRecommendPage />}
      {tab === 'roulette' && <RecipeRoulettePage onOpenRecipes={() => selectTab('recipes')} />}
      {tab === 'import' && <RecipeImportPage />}
      {tab === 'shopping' && <ShoppingListPage />}

      {importData && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl" role="dialog" aria-modal="true" aria-label="导入数据">
            <h2 className="mb-1 text-lg font-semibold text-slate-800">导入数据</h2>
            <p className="mb-4 text-xs leading-relaxed text-slate-500">
              备份时间：{importData.exportedAt ? new Date(importData.exportedAt).toLocaleString('zh-CN', { hour12: false }) : '未知'}
              <br />
              库存 {importData.tables.inventory.length} 项 · 日志 {importData.tables.inventory_logs.length} 条
              {importData.skipped > 0 && ` · 已忽略无效行 ${importData.skipped} 条`}
            </p>

            <div className="space-y-2">
              <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${importMode === 'overwrite' ? 'border-brand-500 bg-brand-50/60' : 'border-slate-200'}`}>
                <input className="mt-0.5 accent-brand-600" type="radio" name="import-mode" checked={importMode === 'overwrite'} onChange={() => setImportMode('overwrite')} />
                <span>
                  <span className="block text-sm font-semibold text-slate-800">覆盖</span>
                  <span className="block text-xs text-slate-500">清空本地库存和日志，完整恢复备份内容</span>
                </span>
              </label>
              <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${importMode === 'merge' ? 'border-brand-500 bg-brand-50/60' : 'border-slate-200'}`}>
                <input className="mt-0.5 accent-brand-600" type="radio" name="import-mode" checked={importMode === 'merge'} onChange={() => setImportMode('merge')} />
                <span>
                  <span className="block text-sm font-semibold text-slate-800">合并</span>
                  <span className="block text-xs text-slate-500">同名食材数量累加，重复日志自动跳过</span>
                </span>
              </label>
            </div>

            {importError && <p className="ui-error" role="alert">{importError}</p>}

            <div className="mt-5 flex justify-end gap-2.5">
              <button className="ui-btn-ghost" type="button" onClick={() => setImportData(null)}>取消</button>
              <button className="ui-btn-primary" type="button" onClick={handleConfirmImport} disabled={importing}>
                {importing ? '导入中…' : '确认导入'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
