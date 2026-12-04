# 家味库存 · 家庭食材与菜谱管理

单机版（纯前端）家庭食材与菜谱管理 PWA：库存记账、菜谱推荐、粘贴导入菜谱、烹饪扣减、购物清单、数据备份。所有数据保存在浏览器 IndexedDB 里，不上传服务器。

## 功能

- **库存录入**：一个多行文本框支持语音/口语整段录入（「鸡蛋十个 西红柿三斤 葱两把」），解析成预览卡片逐项核对后再批量入库；常用食材按历史频次自动生成标签；分类分组、本地搜索、低库存标红
- **菜谱推荐**：按主料缺口 / 辅料缺口 / 辅材消耗比例 / 耗时 / 难度多维排序，阈值可调，不设默认排序
- **菜谱导入**：粘贴网上菜谱文字 → 大模型解析成结构化 JSON → 写入数据库，结果可逐项微调
- **烹饪模式**：五档粗粒度用量确认（全用完 / 一半 / 约 1/3 / 一点 / 自定义），按比例扣减库存并写操作日志
- **购物清单**：缺料一键加入清单，采购后「已购买，一键入库」
- **批量扣减**：库存页切到批量模式，多选后按 1/4、一半、全部统一扣减，或一次性删除
- **今天吃什么**：把材料齐全（或缺口最少）的菜放进转盘，转一次直接出结果
- **数据备份**：导出 / 导入 JSON，支持覆盖与合并两种模式

## 本地开发

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # 产物在 dist/
npm run preview  # 预览构建产物（PWA 的 Service Worker 在此生效）
```

菜谱导入需要大模型接口：开发环境走 Vite 代理（`vite.config.js` 里的 `/deepseek-proxy`、`/openai-proxy`），API Key 只存在当前标签页的 sessionStorage 里。

## 部署

推送到 `main` 分支后，GitHub Actions（`.github/workflows/deploy.yml`）自动构建并发布到 GitHub Pages。

首次部署前需要在仓库 Settings → Pages 里把 Source 设为 **GitHub Actions**。

站点地址：`https://cccccpa.github.io/family-kitchen-pwa/`

构建时 `vite.config.js` 会自动读取 `GITHUB_REPOSITORY` 生成 `/仓库名/` 作为 base，本地开发仍是 `/`。

## 技术栈

React 19 + Vite + Tailwind CSS 4 + Dexie(IndexedDB) + vite-plugin-pwa

## 注意

- IndexedDB 按「域名 + 端口」隔离，换域名等于换空库，迁移请用导出 / 导入备份
- 数据只存在各自设备本地，不会跨设备同步
