import { readCurveDocument, type CurveDocument } from './document'
import type { CurveRepository } from './repository'

/**
 * 后端对接只需实现这两个方法；接口地址、鉴权、响应解包都放在本 TS 中。
 * load：查询当前作品，返回 { curves: ... } 对象；无作品时返回 null。
 * save：新增或覆盖当前作品；失败必须抛出异常，页面才不会误报保存成功。
 * 不需要上传城市模型，读取曲线 JSON 后前端会重新计算分区、生成城市。
 */
export interface CurveApi {
  load(): Promise<unknown | null>
  save(document: CurveDocument): Promise<void>
}

export function createApiCurveRepository(api: CurveApi): CurveRepository {
  return {
    async load() {
      const value = await api.load()
      return value === null ? null : readCurveDocument(value)
    },
    async save(document) {
      await api.save(readCurveDocument(document))
    },
  }
}

export interface CurveHttpConfig {
  loadUrl: string
  saveUrl: string
  saveMethod: 'POST' | 'PUT'
}

/**
 * HTTP 实现已经接好，由 config.ts 的 'api' 开关启用。
 * 创建此对象不会发请求；页面读取时 GET，点击完成时保存。
 * 默认约定：HTTP 非 2xx 表示失败；404 查询表示没有作品。
 * 如果后端还有业务状态码、鉴权或特殊数据结构，只在本文件处理。
 * 也可以把 fetch 换成项目请求工具，load / save 的返回约定不变。
 */
export function createHttpCurveApi(config: CurveHttpConfig): CurveApi {
  return {
    async load() {
      const response = await fetch(config.loadUrl, { method: 'GET', cache: 'no-store' })
      if (response.status === 404 || response.status === 204) return null
      if (!response.ok) throw new Error(`读取曲线失败（HTTP ${response.status}）`)
      const payload: unknown = await response.json()
      // 支持直接返回曲线对象，以及常见的 { data: 曲线对象 } 外壳。
      // 若后端 HTTP 200 也可能有业务失败码，请先在这里判断并 throw。
      if (payload !== null && typeof payload === 'object' && 'data' in payload && !('curves' in payload)) {
        return payload.data
      }
      return payload
    },

    async save(document) {
      const response = await fetch(config.saveUrl, {
        method: config.saveMethod,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(document), // 只提交四条曲线，城市由前端重新生成。
      })
      if (!response.ok) throw new Error(`保存曲线失败（HTTP ${response.status}）`)
      // 默认接受任意 2xx（含 204 无响应体）。有业务状态码时在这里解包检查。
      // 如 POST / PUT 分开，记录 ID 放在接口适配层，不要塞进曲线 JSON。
    },
  }
}
