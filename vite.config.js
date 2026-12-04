import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import tailwindcss from '@tailwindcss/vite'

// GitHub Pages 项目页会部署在 /<仓库名>/ 下；本地开发和预览仍用根路径。
// GitHub Actions 会自动注入 GITHUB_REPOSITORY，无需手改仓库名。
const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1]
const base = process.env.GITHUB_ACTIONS === 'true' && repoName ? `/${repoName}/` : '/'

export default defineConfig({
  base,
  // 开发期把大模型请求经本地 Vite 转发，规避浏览器 CORS；
  // 生产构建不会带这段代理，部署后需自行配置代理或在页面上填写代理地址。
  server: {
    proxy: {
      '/deepseek-proxy': {
        target: 'https://api.deepseek.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/deepseek-proxy/, ''),
      },
      '/openai-proxy': {
        target: 'https://api.openai.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/openai-proxy/, ''),
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // 新版本部署后自动接管，用户下次打开就是最新版本
      registerType: 'autoUpdate',
      // 生成 /manifest.json（而不是默认的 manifest.webmanifest）
      manifestFilename: 'manifest.json',
      includeAssets: [
        'icon.svg',
        'icon-192.png',
        'icon-512.png',
        'icon-192-maskable.png',
        'icon-512-maskable.png',
        'icon-180.png',
      ],
      manifest: {
        id: base,
        name: '家味库存 · 家庭食材与菜谱管理',
        short_name: '家味库存',
        description: '单机版家庭食材与菜谱管理：库存、菜谱推荐、烹饪扣减与购物清单，数据保存在本机',
        lang: 'zh-CN',
        dir: 'ltr',
        start_url: base,
        scope: base,
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        orientation: 'portrait',
        background_color: '#f7f9f8',
        theme_color: '#0f766e',
        categories: ['food', 'lifestyle', 'productivity'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-192-maskable.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
        shortcuts: [
          { name: '库存录入', short_name: '库存', url: `${base}?tab=inventory`, icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
          { name: '菜谱推荐', short_name: '菜谱', url: `${base}?tab=recipes`, icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
          { name: '购物清单', short_name: '购物', url: `${base}?tab=shopping`, icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        // 预缓存构建产物，断网也能直接打开
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json,woff2}'],
        // SPA 兜底：任意导航请求都回退到 index.html
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/deepseek-proxy\//, /^\/openai-proxy\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            // 大模型接口是 POST，不缓存，避免写入无效响应
            urlPattern: /\/chat\/completions(\?.*)?$/,
            handler: 'NetworkOnly',
            method: 'POST',
          },
          {
            // 图标、插画等图片走缓存优先，减少流量
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'app-images',
              expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
        ],
      },
      devOptions: {
        // 开发环境不注册 SW，避免 HMR 缓存干扰；用 build + preview 验证离线
        enabled: false,
      },
    }),
  ],
})
