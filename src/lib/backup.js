import { db } from '../db/db.js'
import { canonicalFoodName, round4 } from './units.js'

export const BACKUP_VERSION = 1

/** 读取库存与操作日志，生成可下载的备份对象 */
export async function createBackup() {
  const [inventory, inventoryLogs] = await Promise.all([
    db.inventory.toArray(),
    db.inventory_logs.orderBy('timestamp').toArray(),
  ])

  return {
    app: 'family-kitchen-pwa',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    includes: ['inventory', 'inventory_logs'],
    tables: {
      inventory,
      inventory_logs: inventoryLogs,
    },
  }
}

/** 触发浏览器下载 JSON 文件 */
export function downloadBackup(data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `family-kitchen-backup-${new Date().toISOString().slice(0, 10)}.json`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const cleanInventoryRow = (row) => {
  const food_name = String(row?.food_name ?? '').trim()
  if (!food_name) return null
  const amount = Number(row.amount)
  return {
    ...(Number.isInteger(row.id) && row.id > 0 ? { id: row.id } : {}),
    food_name,
    category: String(row.category ?? '常备辅材'),
    amount: Number.isFinite(amount) && amount >= 0 ? amount : 0,
    unit: String(row.unit ?? '份'),
  }
}

const cleanLogRow = (row) => {
  const food_name = String(row?.food_name ?? '').trim()
  if (!food_name) return null
  const change_amount = Number(row.change_amount)
  const timestamp = Number(row.timestamp)
  return {
    ...(Number.isInteger(row.id) && row.id > 0 ? { id: row.id } : {}),
    food_name,
    change_amount: Number.isFinite(change_amount) ? change_amount : 0,
    action: String(row.action ?? '入库'),
    recipe_id: Number.isInteger(row.recipe_id) ? row.recipe_id : null,
    timestamp: Number.isFinite(timestamp) && timestamp > 0 ? timestamp : Date.now(),
  }
}

/** 校验并清洗备份文件；非法行会被丢弃并计数 */
export function parseBackup(text) {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('文件不是合法的 JSON，请确认选择的是之前导出的备份文件')
  }

  const source = parsed?.tables ?? parsed
  if (!source || !Array.isArray(source.inventory) || !Array.isArray(source.inventory_logs)) {
    throw new Error('备份文件缺少 inventory 或 inventory_logs 数组')
  }

  const inventory = []
  const inventoryLogs = []
  let skipped = 0

  for (const row of source.inventory) {
    const clean = cleanInventoryRow(row)
    if (clean) inventory.push(clean)
    else skipped++
  }
  for (const row of source.inventory_logs) {
    const clean = cleanLogRow(row)
    if (clean) inventoryLogs.push(clean)
    else skipped++
  }

  return {
    app: parsed?.app ?? 'family-kitchen-pwa',
    version: parsed?.version ?? BACKUP_VERSION,
    exportedAt: parsed?.exportedAt ?? null,
    tables: { inventory, inventory_logs: inventoryLogs },
    skipped,
  }
}

const inventoryKey = (row) =>
  `${canonicalFoodName(row.food_name)}|${row.category}|${String(row.unit).trim()}`

const logSignature = (row) =>
  `${canonicalFoodName(row.food_name)}|${row.change_amount}|${row.action}|${row.recipe_id ?? ''}|${row.timestamp}`

const stripId = (row) => {
  const { id, ...rest } = row
  return rest
}

/**
 * 导入备份。
 * overwrite：清空本地两张表后原样恢复（保留原 id）。
 * merge：同名同分类同单位的库存数量累加；日志按内容签名去重后追加。
 * @returns {{inventory:number, logs:number, skippedLogs:number}}
 */
export async function importBackup(data, mode = 'overwrite') {
  const incoming = data?.tables ?? {}
  const inventoryRows = Array.isArray(incoming.inventory) ? incoming.inventory : []
  const logRows = Array.isArray(incoming.inventory_logs) ? incoming.inventory_logs : []

  return db.transaction('rw', db.inventory, db.inventory_logs, async () => {
    if (mode === 'merge') {
      const existing = await db.inventory.toArray()
      const byKey = new Map(existing.map((row) => [inventoryKey(row), row]))

      for (const row of inventoryRows) {
        const key = inventoryKey(row)
        const hit = byKey.get(key)
        if (hit) {
          const next = round4(Number(hit.amount || 0) + Number(row.amount || 0))
          await db.inventory.update(hit.id, { amount: next })
          byKey.set(key, { ...hit, amount: next })
        } else {
          const id = await db.inventory.add(stripId(row))
          byKey.set(key, { ...row, id })
        }
      }

      const currentLogs = await db.inventory_logs.toArray()
      const seen = new Set(currentLogs.map(logSignature))
      let skippedLogs = 0
      for (const row of logRows) {
        const signature = logSignature(row)
        if (seen.has(signature)) {
          skippedLogs++
          continue
        }
        seen.add(signature)
        await db.inventory_logs.add(stripId(row))
      }

      return {
        inventory: await db.inventory.count(),
        logs: await db.inventory_logs.count(),
        skippedLogs,
      }
    }

    await db.inventory.clear()
    await db.inventory_logs.clear()
    if (inventoryRows.length) await db.inventory.bulkAdd(inventoryRows)
    if (logRows.length) await db.inventory_logs.bulkAdd(logRows)

    return {
      inventory: inventoryRows.length,
      logs: logRows.length,
      skippedLogs: 0,
    }
  })
}
