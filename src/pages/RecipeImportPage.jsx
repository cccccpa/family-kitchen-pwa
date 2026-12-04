import { useEffect, useState } from 'react'
import {
  PROVIDERS,
  DIFFICULTIES,
  ROLES,
  parseRecipeFromText,
  friendlyApiError,
} from '../lib/recipeImport.js'
import { saveImportedRecipe, updateImportedRecipe, deleteImportedRecipe } from '../db/importRecipe.js'
import { RECIPE_LIBRARY, LIBRARY_GROUPS } from '../db/recipeLibrary.js'
import { addLibraryRecipes, getLibraryExistingTitles } from '../db/libraryImport.js'

const readSession = (key, fallback) => {
  try {
    return sessionStorage.getItem(key) ?? fallback
  } catch {
    return fallback
  }
}

const writeSession = (key, value) => {
  try {
    sessionStorage.setItem(key, value)
  } catch {
    // 隐私模式下忽略即可
  }
}

const emptyIngredient = () => ({
  food_name: '',
  required_amount: 0,
  unit: '份',
  role: '辅料',
  is_optional: false,
})

function resolveEndpoint(provider, proxyUrl) {
  const custom = String(proxyUrl ?? '').trim()
  if (custom) return custom
  if (import.meta.env.DEV) {
    return provider === 'openai'
      ? '/openai-proxy/v1/chat/completions'
      : '/deepseek-proxy/chat/completions'
  }
  return (PROVIDERS[provider] ?? PROVIDERS.deepseek).endpoint
}

export default function RecipeImportPage() {
  const [pastedText, setPastedText] = useState('')
  const [provider, setProvider] = useState('deepseek')
  const [apiKey, setApiKey] = useState(() => readSession('recipe_api_key', ''))
  const [model, setModel] = useState(() => readSession('recipe_model', PROVIDERS.deepseek.defaultModel))
  const [proxyUrl, setProxyUrl] = useState('')
  const [parsing, setParsing] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [draft, setDraft] = useState(null)
  const [savedId, setSavedId] = useState(null)
  const [rawContent, setRawContent] = useState('')
  const [dirty, setDirty] = useState(false)
  const [existingTitles, setExistingTitles] = useState(() => new Set())
  const [addingLibrary, setAddingLibrary] = useState('')
  const [libraryNotice, setLibraryNotice] = useState('')
  const [libraryError, setLibraryError] = useState('')

  useEffect(() => {
    getLibraryExistingTitles()
      .then(setExistingTitles)
      .catch(() => {})
  }, [])

  async function handleAddLibrary(title) {
    setAddingLibrary(title ?? 'all')
    setLibraryError('')
    setLibraryNotice('')
    try {
      const result = await addLibraryRecipes(title ? [title] : null)
      setExistingTitles(await getLibraryExistingTitles())
      if (title) {
        setLibraryNotice(result.added ? `已添加「${title}」，去「菜谱推荐」就能看到` : `「${title}」已经在菜谱库里了`)
      } else if (result.added) {
        setLibraryNotice(
          `已添加 ${result.added} 道菜${result.skipped ? `，跳过 ${result.skipped} 道（已在库中）` : ''}，去「菜谱推荐」看看能做什么`,
        )
      } else {
        setLibraryNotice(`菜谱库里的 ${result.skipped} 道菜都已在库中，没有重复添加`)
      }
    } catch (err) {
      setLibraryError(`添加失败：${err.message}`)
    } finally {
      setAddingLibrary('')
    }
  }

  function changeProvider(value) {
    setProvider(value)
    setModel(PROVIDERS[value]?.defaultModel ?? '')
    writeSession('recipe_model', PROVIDERS[value]?.defaultModel ?? '')
  }

  async function handleParse() {
    setNotice('')
    if (!pastedText.trim()) {
      setError('请先粘贴菜谱文本')
      return
    }
    if (!apiKey.trim()) {
      setError('请先填写 API Key')
      return
    }

    setParsing(true)
    setError('')
    setDraft(null)
    setSavedId(null)
    try {
      const result = await parseRecipeFromText({
        text: pastedText,
        apiKey,
        model,
        provider,
        endpoint: resolveEndpoint(provider, proxyUrl),
      })
      const recipeId = await saveImportedRecipe(result.recipe)
      setDraft(result.recipe)
      setSavedId(recipeId)
      setRawContent(result.rawContent)
      setDirty(false)
      setNotice('解析成功，已写入菜谱库。下面可以直接微调，改完点「保存修改」。')
    } catch (err) {
      setError(friendlyApiError(err))
    } finally {
      setParsing(false)
    }
  }

  function patchDraft(patch) {
    setDraft((prev) => ({ ...prev, ...patch }))
    setDirty(true)
  }

  function patchIngredient(index, patch) {
    setDraft((prev) => ({
      ...prev,
      ingredients: prev.ingredients.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    }))
    setDirty(true)
  }

  function removeIngredient(index) {
    setDraft((prev) => ({ ...prev, ingredients: prev.ingredients.filter((_, i) => i !== index) }))
    setDirty(true)
  }

  function addIngredient() {
    setDraft((prev) => ({ ...prev, ingredients: [...prev.ingredients, emptyIngredient()] }))
    setDirty(true)
  }

  async function handleSaveChanges() {
    if (savedId == null || !draft) return
    try {
      await updateImportedRecipe(savedId, draft)
      setDirty(false)
      setNotice('修改已保存到菜谱库。')
    } catch (err) {
      setError(`保存失败：${err.message}`)
    }
  }

  async function handleUndo() {
    if (savedId == null) return
    try {
      await deleteImportedRecipe(savedId)
      setSavedId(null)
      setDraft(null)
      setDirty(false)
      setNotice('已撤销本次入库。')
    } catch (err) {
      setError(`撤销失败：${err.message}`)
    }
  }

  return (
    <div className="ui-page">
      <header className="mb-6 flex items-center gap-3.5">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-600 text-xl font-bold text-white shadow-sm shadow-brand-600/20">
          导
        </div>
        <div>
          <h1 className="m-0 text-2xl font-semibold tracking-tight text-slate-800">菜谱导入</h1>
          <p className="m-0 mt-0.5 text-xs text-slate-400">粘贴网页菜谱文字，由大模型整理成结构化数据</p>
        </div>
      </header>

      <section className="ui-card mb-4">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-base font-semibold text-slate-800">快捷录入 · 家常菜谱库</h2>
            <p className="m-0 mt-1 text-xs leading-relaxed text-slate-400">
              共 {RECIPE_LIBRARY.length} 道，只备配菜和配料（主料 / 辅料 / 调料齐全），做法自己搜就行
            </p>
          </div>
          <button
            className="ui-btn-primary shrink-0"
            type="button"
            disabled={Boolean(addingLibrary)}
            onClick={() => handleAddLibrary()}
          >
            {addingLibrary === 'all' ? '添加中…' : '全部添加'}
          </button>
        </div>

        <div className="space-y-5">
          {LIBRARY_GROUPS.map((group) => {
            const dishes = RECIPE_LIBRARY.filter((dish) => dish.group === group)
            if (!dishes.length) return null
            return (
              <div key={group}>
                <div className="mb-2 flex items-center gap-2">
                  <h3 className="m-0 text-sm font-semibold text-slate-700">{group}</h3>
                  <span className="text-xs text-slate-400">{dishes.length} 道</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {dishes.map((dish) => {
                    const inLibrary = existingTitles.has(dish.title)
                    return (
                      <div
                        key={dish.title}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/50 p-3"
                      >
                        <div className="min-w-0">
                          <p className="m-0 truncate text-sm font-medium text-slate-800">{dish.title}</p>
                          <p className="m-0 mt-0.5 text-xs text-slate-400">
                            {dish.total_time_minutes} 分钟 · {dish.difficulty} · {dish.ingredients.length} 种用料
                          </p>
                          <p className="m-0 mt-1 truncate text-xs text-slate-400">
                            {dish.ingredients.map((item) => item.food_name).slice(0, 5).join('、')}
                            {dish.ingredients.length > 5 ? ' 等' : ''}
                          </p>
                        </div>
                        <button
                          className="ui-btn-soft shrink-0"
                          type="button"
                          disabled={inLibrary || Boolean(addingLibrary)}
                          onClick={() => handleAddLibrary(dish.title)}
                        >
                          {inLibrary ? '已在库中' : addingLibrary === dish.title ? '添加中…' : '添加'}
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>

        {libraryNotice && <p className="ui-notice mt-4" role="status">{libraryNotice}</p>}
        {libraryError && <p className="ui-error" role="alert">{libraryError}</p>}
      </section>

      <section className="ui-card mb-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="ui-field">
            <label className="ui-label" htmlFor="provider">模型服务</label>
            <select
              className="ui-select"
              id="provider"
              value={provider}
              onChange={(event) => changeProvider(event.target.value)}
            >
              {Object.entries(PROVIDERS).map(([key, value]) => (
                <option key={key} value={key}>{value.label}</option>
              ))}
            </select>
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="model">模型</label>
            <input
              className="ui-input"
              id="model"
              type="text"
              value={model}
              onChange={(event) => {
                setModel(event.target.value)
                writeSession('recipe_model', event.target.value)
              }}
            />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="api-key">API Key</label>
            <input
              className="ui-input"
              id="api-key"
              type="password"
              value={apiKey}
              placeholder="sk-..."
              autoComplete="off"
              onChange={(event) => {
                setApiKey(event.target.value)
                writeSession('recipe_api_key', event.target.value)
              }}
            />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="proxy-url">代理地址（可选）</label>
            <input
              className="ui-input"
              id="proxy-url"
              type="text"
              value={proxyUrl}
              placeholder="https://your-proxy/chat/completions"
              onChange={(event) => setProxyUrl(event.target.value)}
            />
          </div>
        </div>
        <p className="mb-0 mt-3.5 text-xs leading-relaxed text-slate-400">
          Key 只存在当前标签页的 sessionStorage，不会随应用打包。开发环境默认走本地代理规避 CORS；部署后如浏览器直连失败，请在上方填写你自己的代理地址。
        </p>
      </section>

      <section className="ui-card mb-4">
        <label className="mb-2 block text-xs font-semibold text-slate-600" htmlFor="recipe-text">
          粘贴菜谱文本
          <span className="ml-1 font-normal text-slate-400">（用料表 + 做法步骤一起粘贴，识别更准）</span>
        </label>
        <textarea
          className="min-h-[280px] w-full resize-y rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-sm leading-relaxed text-slate-800 outline-none transition placeholder:text-slate-300 focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-100"
          id="recipe-text"
          value={pastedText}
          onChange={(event) => setPastedText(event.target.value)}
          placeholder={'例如：\n番茄炒蛋\n\n用料：鸡蛋3个，番茄2个，小葱1根，盐适量\n做法：番茄切块，鸡蛋打散…\n耗时约15分钟，新手难度'}
          spellCheck={false}
        />
        <button className="ui-btn-primary mt-3.5 w-full" type="button" onClick={handleParse} disabled={parsing}>
          {parsing ? '解析中…' : '解析并保存'}
        </button>
        {error && <p className="ui-error" role="alert">{error}</p>}
        {notice && <p className="ui-notice mt-3" role="status">{notice}</p>}
      </section>

      {draft && (
        <section className="ui-card">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="ui-heading">解析结果（可微调）</h2>
            <span className={dirty ? 'text-xs text-amber-600' : 'text-xs text-emerald-600'}>
              {dirty ? '有未保存修改' : '已保存在菜谱库'}
            </span>
          </div>

          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="ui-field">
              <label className="ui-label" htmlFor="draft-title">菜名</label>
              <input className="ui-input" id="draft-title" value={draft.title} onChange={(event) => patchDraft({ title: event.target.value })} />
            </div>
            <div className="ui-field">
              <label className="ui-label" htmlFor="draft-time">时长（分钟）</label>
              <input
                className="ui-input"
                id="draft-time"
                type="number"
                min="0"
                value={draft.total_time_minutes}
                onChange={(event) => patchDraft({ total_time_minutes: Number(event.target.value) || 0 })}
              />
            </div>
            <div className="ui-field">
              <label className="ui-label" htmlFor="draft-difficulty">难度</label>
              <select
                className="ui-select"
                id="draft-difficulty"
                value={draft.difficulty}
                onChange={(event) => patchDraft({ difficulty: event.target.value })}
              >
                {DIFFICULTIES.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </div>
          </div>

          <div className="mb-2 flex items-center justify-between">
            <h3 className="m-0 text-sm font-semibold text-slate-700">用料</h3>
            <button className="ui-btn-soft" type="button" onClick={addIngredient}>+ 添加食材</button>
          </div>

          <div className="rounded-xl border border-slate-200/80 p-3 sm:border-0 sm:p-0">
            <div className="hidden sm:grid sm:grid-cols-[2fr_0.8fr_0.7fr_1fr_0.7fr_auto] sm:items-center sm:gap-2 sm:border-b sm:border-slate-100 sm:bg-slate-50 sm:px-3 sm:py-2 sm:text-[11px] sm:font-semibold sm:text-slate-400">
              <span>食材</span><span>数量</span><span>单位</span><span>角色</span><span>可省略</span><span />
            </div>
            <div className="space-y-3 sm:space-y-0">
              {draft.ingredients.map((item, index) => (
                <div key={index} className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/40 p-3 sm:grid-cols-[2fr_0.8fr_0.7fr_1fr_0.7fr_auto] sm:items-center sm:gap-2 sm:rounded-none sm:border-0 sm:border-b sm:border-slate-100 sm:bg-white sm:p-3">
                  <div className="ui-field">
                    <label className="ui-label sm:hidden">食材</label>
                    <input className="ui-input" aria-label="食材名称" value={item.food_name} onChange={(event) => patchIngredient(index, { food_name: event.target.value })} />
                  </div>
                  <div className="ui-field">
                    <label className="ui-label sm:hidden">数量</label>
                    <input className="ui-input" aria-label="数量" type="number" min="0" step="any" value={item.required_amount} onChange={(event) => patchIngredient(index, { required_amount: Number(event.target.value) || 0 })} />
                  </div>
                  <div className="ui-field">
                    <label className="ui-label sm:hidden">单位</label>
                    <input className="ui-input" aria-label="单位" value={item.unit} onChange={(event) => patchIngredient(index, { unit: event.target.value })} />
                  </div>
                  <div className="ui-field">
                    <label className="ui-label sm:hidden">角色</label>
                    <select className="ui-select" aria-label="角色" value={item.role} onChange={(event) => patchIngredient(index, { role: event.target.value })}>
                      {ROLES.map((role) => <option key={role} value={role}>{role}</option>)}
                    </select>
                  </div>
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-600 sm:justify-center">
                    <span className="sm:hidden">可省略</span>
                    <input className="h-6 w-6 shrink-0 accent-brand-600" aria-label="是否可省略" type="checkbox" checked={item.is_optional} onChange={(event) => patchIngredient(index, { is_optional: event.target.checked })} />
                  </label>
                  <button className="ui-btn-soft border-rose-200 text-rose-600 hover:bg-rose-50" type="button" onClick={() => removeIngredient(index)}>删除</button>
                </div>
              ))}
              {draft.ingredients.length === 0 && <p className="py-6 text-center text-sm text-slate-400">没有解析出用料，可以手动添加。</p>}
            </div>
          </div>

          <div className="mt-4 flex gap-2.5">
            <button className="ui-btn-primary" type="button" onClick={handleSaveChanges} disabled={!dirty}>保存修改</button>
            <button className="ui-btn-ghost text-rose-600 hover:border-rose-200 hover:text-rose-700" type="button" onClick={handleUndo}>撤销入库</button>
          </div>

          <details className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-400">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm">查看模型原始输出</summary>
            <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed">{rawContent}</pre>
          </details>
        </section>
      )}
    </div>
  )
}
