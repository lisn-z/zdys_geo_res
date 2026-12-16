/**
 * 扫描 src/views/ 下的所有文件夹，生成：
 *   - output/geo/<folder>/*           (src/views/<folder>/ 全部文件原样复制)
 *   - output/astro/<folder>.astro     (Astro 页面)
 *   - output/styles/                  (src/styles/ 的复制)
 *   - output/hooks/                   (src/hooks/ 的复制)
 *   - output/components/              (src/components/ 的复制)
 *   - output/report.json、report-modified.json（生成报告）
 *
 * 第一步只生成本地文件。检查通过后再手动运行 npm run copy-to-project。
 */

import { existsSync, mkdirSync, readFileSync, statSync, readdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { FileSync } from './sync-files.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..')

// ======================== 配置 ========================
const SRC_DIR = join(root, 'src')
const VIEWS_DIR = join(SRC_DIR, 'views')
const STYLES_DIR = join(SRC_DIR, 'styles')
const HOOKS_DIR = join(SRC_DIR, 'hooks')
const COMPONENTS_DIR = join(SRC_DIR, 'components')
const ROUTES_FILE = join(SRC_DIR, 'routes', 'index.ts')
const OUTPUT_DIR = join(root, 'output')
const GEO_DIR = join(OUTPUT_DIR, 'geo')
const ASTRO_DIR = join(OUTPUT_DIR, 'astro')

/** 不参与扫描的文件夹 */
const EXCLUDED_FOLDERS = ['skeleton', 'topo-builder', 'sunshine']

// ======================== 工具函数 ========================

/**
 * 解析 src/routes/index.ts 中的 routes 数组，建立
 * 文件夹名（小写）→ meta.title 的映射。
 */
function buildFolderTitleMap(routesFilePath) {
  const map = {}
  if (!existsSync(routesFilePath)) {
    console.warn(`⚠️  未找到路由文件: ${routesFilePath}`)
    return map
  }

  const content = readFileSync(routesFilePath, 'utf-8')

  // 匹配每个路由块的 path 和 meta.title
  // 例如:
  //   path: '/apparent-motion-of-the-Sun',
  //   meta: {
  //     title: '太阳视运动',
  //   },
  const routeRegex = /path:\s*'([^']+)'[\s\S]*?meta:\s*\{[\s\S]*?title:\s*'([^']+)'/g
  let match
  while ((match = routeRegex.exec(content)) !== null) {
    const routePath = match[1]  // 例如 '/apparent-motion-of-the-Sun'
    const title = match[2]      // 例如 '太阳视运动'
    // 去掉前导 / 并转小写作为文件夹匹配 key
    const folderKey = routePath.replace(/^\//, '').toLowerCase()
    map[folderKey] = title
  }

  console.log(`📖 从路由文件解析到 ${Object.keys(map).length} 个标题映射`)
  return map
}

// ======================== 模板 ========================

const MAIN_TS_CONTENT = `import { createApp } from 'vue'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import 'element-plus/theme-chalk/dark/css-vars.css'
import Index from './index.vue'
import * as ElementPlusIconsVue from '@element-plus/icons-vue'

export function initAPP() {
  const app = createApp(Index)
  app.use(ElementPlus)

  for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
    app.component(key, component)
  }
  app.mount('#app')
}
`

function createAstroContent(folderName, title = '地震') {
  return `<html lang="en" class="dark">
  <head>
    <meta charset="utf-8" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta name="viewport" content="width=device-width" />
    <meta name="generator" content="Astro" />
    <link href="/sty/quill.snow.css" rel="stylesheet" />
    <script is:inline src="/purify.min.js"></script>
    <title>${title}</title>
    <style>
     * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    
    html, body,#app {
      height: 100%;
    }
    </style>
  </head>
  <body style="background-color: #2c3036;">
    <div id="app"></div>
  </body>
</html>

<script>
  import { clearStoreItem, getStoreItem, setStoreItem, showGlobalLoading, hideGlobalLoading, getUrlParams, APIPrefix } from '@/utils/help_fn'
  import { initAPP } from '@/components/geo/${folderName}/main'

  if (window && window.location.href.indexOf('casToken=') >= 0) {
    // 重新获取token
    clearStoreItem()
    if (getUrlParams('casToken')) {
      const casToken = getUrlParams('casToken')
      const replaceState = window.location.href.replace(\`casToken=\${casToken}&\`, '').replace(\`casToken=\${casToken}\`, '')
      window.history.replaceState(undefined, '', replaceState)
      const response = await fetch(\`\${APIPrefix}/subject/appUser/loginByCasToken?eduProxyToken=\${casToken}&subjectFlag=DL\`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      })
      if (response.ok) {
        const res = await response.json()
        const data = res.data
        setStoreItem('userInfo', data.user)
        initAPP()
      }
      hideGlobalLoading()
    } else {
      hideGlobalLoading()
    }
  } else {
    var userInfo = getStoreItem('userInfo')
    if (userInfo) {
      if (userInfo.userType) {
        initAPP()
      }
    } else {
      document.getElementById('app')!.innerHTML = \`
          <p class="text-slate-400 text-center py-12">
            未获取到当前用户信息，请登录后再试
          </p>\`
    }
    hideGlobalLoading()
  }
</script>
`
}

// ======================== 主逻辑 ========================

function main() {
  const sync = new FileSync()
  // 1. 确保输出目录存在
  for (const dir of [OUTPUT_DIR, GEO_DIR, ASTRO_DIR]) {
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true })
      console.log(`✅ 创建目录: ${dir}`)
    }
  }

  // 2. 扫描 src/views/ 下的所有文件夹
  const entries = existsSync(VIEWS_DIR)
    ? readdirSync(VIEWS_DIR, { withFileTypes: true })
    : []

  const folders = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => {
      const indexPath = join(VIEWS_DIR, name, 'index.vue')
      return existsSync(indexPath)
    })
    .filter((name) => !EXCLUDED_FOLDERS.includes(name))

  if (folders.length === 0) {
    console.warn('⚠️  未找到包含 index.vue 的文件夹')
  }

  console.log(`📂 发现 ${folders.length} 个课件`)

  // 3. 构建文件夹→标题映射
  const titleMap = buildFolderTitleMap(ROUTES_FILE)

  // 4. 读取上次报告，用于对比修改状态
  let prevReport = {}
  const reportPath = join(OUTPUT_DIR, 'report.json')
  if (existsSync(reportPath)) {
    try {
      prevReport = JSON.parse(readFileSync(reportPath, 'utf-8'))
    } catch { /* ignore */ }
  }

  // 5. 处理每个文件夹
  const report = {}

  for (const folderName of folders) {
    const srcFolder = join(VIEWS_DIR, folderName)

    const before = sync.changes
    const geoFolder = join(GEO_DIR, folderName)
    sync.mirror(srcFolder, geoFolder, { 'main.ts': MAIN_TS_CONTENT })

    // 创建 output/astro/<folder>.astro
    const folderKey = folderName.toLowerCase()
    const title = titleMap[folderKey] || '地震'
    const astroPath = join(ASTRO_DIR, `${folderName}.astro`)
    sync.write(astroPath, createAstroContent(folderName, title))

    // 沿用 index.vue 的时间字段，修改状态同时覆盖子文件和 Astro 页面。
    const indexPath = join(srcFolder, 'index.vue')
    const stat = statSync(indexPath)
    const mtime = stat.mtime
    const pad = (n) => String(n).padStart(2, '0')
    const formattedTime = `${mtime.getFullYear()}-${pad(mtime.getMonth() + 1)}-${pad(mtime.getDate())} ${pad(mtime.getHours())}:${pad(mtime.getMinutes())}:${pad(mtime.getSeconds())}`
    const prevTimestamp = prevReport[folderName]?.lastModifiedTimestamp
    const modified = sync.changes !== before || stat.mtimeMs !== prevTimestamp
    report[folderName] = {
      name: title,
      modified,
      lastModified: formattedTime,
      lastModifiedTimestamp: stat.mtimeMs,
    }
  }

  // 6. 同步公共文件
  for (const [name, source] of [['styles', STYLES_DIR], ['hooks', HOOKS_DIR], ['components', COMPONENTS_DIR]]) {
    if (existsSync(source)) sync.mirror(source, join(OUTPUT_DIR, name))
    else console.warn(`⚠️  src/${name}/ 目录不存在，跳过`)
  }
  console.log(`本地产物：${sync.summary}`)

  // 7. 报告保持原格式。上次有改动、本次无改动时仍需清空修改清单。
  sync.write(reportPath, JSON.stringify(report, null, 2))
  const modifiedEntries = Object.fromEntries(
    Object.entries(report).filter(([, entry]) => entry.modified)
  )
  const modifiedReportPath = join(OUTPUT_DIR, 'report-modified.json')
  sync.write(modifiedReportPath, JSON.stringify(modifiedEntries, null, 2))
  console.log(`变更课件 ${Object.keys(modifiedEntries).length} 个，详见 ${modifiedReportPath}`)
  console.log('本地生成完成。检查 output 后，可单独运行 npm run copy-to-project。')
}

main()
