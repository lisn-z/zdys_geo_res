import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// 两个命令各自创建实例。只比较本次指定的源和目标，不依赖上次执行的缓存。
export class FileSync {
  written = 0
  skipped = 0
  removed = 0

  get changes() {
    return this.written + this.removed
  }

  get summary() {
    return `写入 ${this.written} 个文件，跳过 ${this.skipped} 个相同文件，清理 ${this.removed} 个旧条目`
  }

  write(path, content) {
    const data = typeof content === 'string' ? Buffer.from(content) : content
    const current = lstatSync(path, { throwIfNoEntry: false })
    if (current?.isFile()) {
      // 不能只看时间或大小，手工改过的产物、同长度替换也要能识别。
      if (current.size === data.length && readFileSync(path).equals(data)) {
        this.skipped++
        return
      }
    } else if (current) {
      this.remove(path)
    }
    writeFileSync(path, data)
    this.written++
  }

  remove(path) {
    rmSync(path, { recursive: true, force: true })
    this.removed++
  }

  // 仅在调用方选中的单个目录内清理旧内容，不清理同级的其他课件或公共组件。
  // defaults 只对当前目录生效，让生成的 main.ts 在下一轮也能保留。
  mirror(source, target, defaults = {}) {
    const entries = readdirSync(source, { withFileTypes: true })
    const current = lstatSync(target, { throwIfNoEntry: false })
    if (!current?.isDirectory()) {
      if (current) this.remove(target)
      mkdirSync(target, { recursive: true })
    }
    // 让源文件系统判定 Main.ts 是否已满足 main.ts，避免模板覆盖自定义入口。
    const missing = Object.entries(defaults).filter(([name]) => !existsSync(join(source, name)))
    const expected = new Set(entries.map(entry => entry.name))
    for (const [name] of missing) expected.add(name)
    // Windows 下 old.ts 和 Old.ts 可指向同一个文件，须先清理旧名再写入新名。
    for (const name of readdirSync(target)) {
      if (!expected.has(name)) this.remove(join(target, name))
    }
    for (const entry of entries) {
      const from = join(source, entry.name)
      const to = join(target, entry.name)
      if (entry.isDirectory()) this.mirror(from, to)
      else if (entry.isFile()) this.write(to, readFileSync(from))
      else throw new Error(`不支持的文件类型或符号链接: ${from}`)
    }
    for (const [name, data] of missing) {
      this.write(join(target, name), data)
    }
  }
}
