/**
 * 第二步由用户手动运行。只同步已检查的 output，不重新读取源码或调用生成脚本。
 *   - output/astro/*.astro          →  <target>/src/pages/geo/
 *   - output/styles/*.css           →  <target>/src/styles/
 *   - output/hooks/*.ts             →  <target>/src/hooks/
 *   - output/components/common/*    →  <target>/src/components/common/
 *   - output/geo/*  (所有子文件夹)   →  <target>/src/components/geo/
 */

import { existsSync, mkdirSync, readdirSync, writeFileSync, readFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { FileSync } from './sync-files.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..')

// ======================== 配置 ========================
const OUTPUT_DIR = join(root, 'output')

/** 目标项目根路径 */
const TARGET_DIR = 'D:\\company\\geography-design-tool'

/**
 * 复制白名单 — 只复制列表中包含的文件/文件夹名称。
 * 如果数组为空，则复制全部（原行为）。
 * 支持按目录限定，例如只复制 astro 中的某几个文件：
 *   COPY_WHITELIST = ['apparent-motion-of-the-sun.astro', 'soil-erosion.astro']
 * 或只复制某几个 geo 组件：
 *   COPY_WHITELIST = ['apparent-motion-of-the-sun', 'soil-erosion']
 */
const COPY_WHITELIST = [

  // 示例：取消注释即可只复制这几项
  /*   'apparent-motion-of-the-sun',
    'earth-motion',
    'grid-system-mini-game',
    'zdys-calculator',
    'solar-system',
    'put-it-together',
    'threeD-terrain',
    'earth-rotation',
    'moon-phase',
    'temperature-and-precipitation',
    'soil-erosion',
    'general-atmospheric-circulation',
    'water-recycle',
    'earth-evolution',
    'soil-profile',
    'river-landforms',
    'frontal-system',
    'atmosphere-vertical-layers',
    'layers-inside-the-earth', */
]

/**
 * 复制黑名单 — 用于排除列表中包含的文件/文件夹名称（优先于白名单，始终生效）。
 * 空数组表示不排除任何项。
 * 与白名单相同，作用于 astro 页面与 geo 组件（按组件名匹配）：
 *   COPY_BLACKLIST = ['soil-erosion', 'earth-motion']
 * 将排除 soil-erosion、earth-motion 对应的 .astro 页面与 geo 组件。
 */
const COPY_BLACKLIST = [
  // 示例：取消注释即可排除这几项
  /*   'soil-erosion',
    'earth-motion', */
  'machu-picchu-guardian'
]

const MAPPINGS = [
  {
    label: 'astro 页面',
    src: join(OUTPUT_DIR, 'astro'),
    dest: join(TARGET_DIR, 'src', 'pages', 'geo'),
    filter: (name) =>
      name.endsWith('.astro') && whitelistMatch(name.replace(/\.astro$/, '')),
  },
  {
    label: '样式文件',
    src: join(OUTPUT_DIR, 'styles'),
    dest: join(TARGET_DIR, 'src', 'styles'),
    filter: (name) =>
      name.endsWith('.css'),
  },
  {
    label: 'hooks 文件',
    src: join(OUTPUT_DIR, 'hooks'),
    dest: join(TARGET_DIR, 'src', 'hooks'),
    filter: (name) =>
      name.endsWith('.ts'),
  },
  {
    label: 'components 组件',
    src: join(OUTPUT_DIR, 'components', 'common'),
    dest: join(TARGET_DIR, 'src', 'components', 'common'),
    filter: () => true,
  },
  {
    label: 'geo 组件',
    src: join(OUTPUT_DIR, 'geo'),
    dest: join(TARGET_DIR, 'src', 'components', 'geo'),
    filter: (name) => whitelistMatch(name),
  },
]

// ======================== 工具函数 ========================

/** 从 astro 文件中提取 <title> 标签内的中文名 */
function extractAstroTitle(astroPath) {
  try {
    const content = readFileSync(astroPath, 'utf-8')
    const match = content.match(/<title>([^<]+)<\/title>/)
    return match ? match[1].trim() : ''
  } catch {
    return ''
  }
}

// ======================== 白名单辅助 ========================

/**
 * 检查名称是否在黑名单中。黑名单为空时不排除任何项。
 */
function blacklistMatch(name) {
  return COPY_BLACKLIST.includes(name)
}

/**
 * 检查名称是否允许复制。
 * 规则：先排除黑名单，再判断白名单（白名单为空时放行所有未进黑名单的项目）。
 */
function whitelistMatch(name) {
  if (blacklistMatch(name)) return false
  if (COPY_WHITELIST.length === 0) return true
  return COPY_WHITELIST.includes(name)
}

// ======================== 主逻辑 ========================

function formatTimestamp(date) {
  const y = date.getFullYear()
  const M = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const h = String(date.getHours()).padStart(2, '0')
  const m = String(date.getMinutes()).padStart(2, '0')
  const s = String(date.getSeconds()).padStart(2, '0')
  return { full: `${y}-${M}-${d}_${h}-${m}-${s}`, date: `${y}-${M}-${d}`, time: `${h}:${m}:${s}` }
}

function main() {
  const sync = new FileSync()
  const now = new Date()
  const fmt = formatTimestamp(now)
  const report = {
    target: TARGET_DIR,
    copyTime: fmt.time,
    copyDate: fmt.date,
    timestamp: now.toISOString(),
    keys: [],
  }

  console.log(`📂 目标项目: ${TARGET_DIR}\n`)

  for (const mapping of MAPPINGS) {
    const { label, src, dest, filter } = mapping

    if (!existsSync(src)) {
      console.warn(`⚠️  源目录不存在，跳过 ${label}: ${src}`)
      continue
    }

    // 确保目标目录存在
    if (!existsSync(dest)) {
      mkdirSync(dest, { recursive: true })
    }

    // 读取源目录内容
    const entries = readdirSync(src, { withFileTypes: true })
    let changed = 0

    for (const entry of entries) {
      if (!filter(entry.name)) continue

      const srcPath = join(src, entry.name)
      const destPath = join(dest, entry.name)

      // 始终对照当前目标，支持跳过多次生成后再复制，也能补回目标里缺少的文件。
      const before = sync.changes
      if (entry.isDirectory()) sync.mirror(srcPath, destPath)
      else if (entry.isFile()) sync.write(destPath, readFileSync(srcPath))
      else throw new Error(`不支持的文件类型或符号链接: ${srcPath}`)
      if (sync.changes !== before) changed++

      if (mapping.label === '样式文件' || mapping.label === 'hooks 文件' || mapping.label === 'components 组件') {
        // 样式/hooks/components 文件直接放在根级别
        if (!report[label]) report[label] = []
        report[label].push({ input: srcPath, output: destPath })
      } else {
        // astro 页面 / geo 组件：归入 geo/xxxx 对象下
        const compName = mapping.label === 'astro 页面'
          ? entry.name.replace(/\.astro$/, '')
          : entry.name
        const geoKey = `/geo/${compName}`
        if (!report[geoKey]) {
          // 从对应的 astro 文件中读取中文标题
          const astroFilePath = join(OUTPUT_DIR, 'astro', `${compName}.astro`)
          report[geoKey] = { name: extractAstroTitle(astroFilePath) }
        }
        if (!report[geoKey][label]) report[geoKey][label] = []
        report[geoKey][label].push({ input: srcPath, output: destPath })
      }
    }

    console.log(`  ✅ ${label}：更新 ${changed} 项`)
  }

  console.log(`复制完成：${sync.summary}`)

  // 收集所有 key
  report.keys = Object.keys(report)
    .filter(k => !['target', 'timestamp', 'keys', '样式文件', 'hooks 文件', 'components 组件', 'copyTime', 'copyDate'].includes(k))
    .map(k => ({ key: k, name: report[k].name || '' }))

  report.keysArray = report.keys.map(k => k.key)

  // 输出 JSON 报告
  const logsDir = join(root, 'logs')
  if (!existsSync(logsDir)) mkdirSync(logsDir, { recursive: true })
  // 增量复制可能在同一秒内执行多次，保留每次记录。
  let reportPath = join(logsDir, `copy_${fmt.full}.json`)
  if (existsSync(reportPath)) reportPath = join(logsDir, `copy_${fmt.full}_${now.getMilliseconds()}.json`)
  writeFileSync(reportPath, JSON.stringify(report, null, 2), { flag: 'wx' })
  console.log(`\n📋 复制报告已保存: ${reportPath}`)
}

main()
