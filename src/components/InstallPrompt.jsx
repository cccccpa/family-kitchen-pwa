import { useEffect, useState } from 'react'

const isStandalone = () => {
  if (typeof window === 'undefined') return false
  const media = window.matchMedia?.('(display-mode: standalone)')?.matches
  return Boolean(media || window.navigator.standalone)
}

const isIos = () => {
  if (typeof navigator === 'undefined') return false
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
}

export default function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(null)
  const [visible, setVisible] = useState(false)
  const [showIosHint, setShowIosHint] = useState(false)

  useEffect(() => {
    if (isStandalone()) return undefined

    const handleBeforeInstall = (event) => {
      event.preventDefault()
      setDeferredPrompt(event)
      setVisible(true)
    }
    const handleInstalled = () => {
      setDeferredPrompt(null)
      setVisible(false)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleInstalled)

    // iOS Safari 不触发 beforeinstallprompt，直接给出手动安装入口
    if (isIos()) setVisible(true)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  async function handleInstall() {
    if (!deferredPrompt) {
      setShowIosHint(true)
      return
    }
    deferredPrompt.prompt()
    await deferredPrompt.userChoice
    setDeferredPrompt(null)
    setVisible(false)
  }

  if (!visible) return null

  return (
    <>
      <button className="ui-btn-soft" type="button" onClick={handleInstall}>
        安装到主屏幕
      </button>

      {showIosHint && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
          role="presentation"
          onClick={(event) => event.target === event.currentTarget && setShowIosHint(false)}
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl" role="dialog" aria-modal="true" aria-label="添加到主屏幕">
            <h2 className="mb-3 text-lg font-semibold text-slate-800">添加到主屏幕</h2>
            <ol className="m-0 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-600">
              <li>用 Safari 打开本页，点击底部工具栏的「分享」按钮</li>
              <li>在弹出菜单里向下滑，选择「添加到主屏幕」</li>
              <li>点右上角「添加」，主屏幕就会出现家味库存图标</li>
            </ol>
            <p className="mt-3 text-xs text-slate-400">提示：需要 HTTPS 访问才能完整离线使用。</p>
            <div className="mt-4 flex justify-end">
              <button className="ui-btn-primary" type="button" onClick={() => setShowIosHint(false)}>知道了</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
