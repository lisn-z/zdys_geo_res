/** 存储开关：只改这一行即可切换，Vue、绘图及城市生成代码都不用动。 */
export const CURVE_STORAGE_MODE: CurveStorageMode = 'local' // 'local'：本机；'api'：后端

export type CurveStorageMode = 'local' | 'api'

/**
 * 第一次接后端时，把这里换成真实接口地址；之后只切换上面的开关。
 * 当前是占位地址，local 模式不会向它发请求。
 * GET：返回 { curves: ... } 或 { data: { curves: ... } }，无作品返回 null / 404。
 * PUT：新增或覆盖当前作品；如后端用 POST，把 saveMethod 改成 'POST'。
 * 如新增和修改是两个独立接口，在 api.ts 的 save 中按实际接口约定处理。
 */
export const CURVE_API_CONFIG = {
  loadUrl: '/api/student-curves',
  saveUrl: '/api/student-curves',
  saveMethod: 'PUT',
} as const
