import { buildCurveCityPlan, type CurveCityPlan } from './model'
import { readCurveDocument, type CurveDocument } from './document'
import { createLocalCurveRepository, type CurveRepository } from './repository'
import { createApiCurveRepository, createHttpCurveApi } from './api'
import { CURVE_API_CONFIG, CURVE_STORAGE_MODE, type CurveStorageMode } from './config'

/**
 * 存储装配：以后只改 config.ts 的 CURVE_STORAGE_MODE，无须修改这里。
 * local 仅用本机存储；api 仅请求后端，不双写、不失败后偷偷回退本机。
 * 切换不会自动迁移另一种存储的旧作品；每种模式读取各自的当前作品。
 */
export function createConfiguredCurveRepository(mode: CurveStorageMode = CURVE_STORAGE_MODE): CurveRepository {
  return mode === 'api'
    ? createApiCurveRepository(createHttpCurveApi(CURVE_API_CONFIG))
    : createLocalCurveRepository()
}

/**
 * UI entry point: generate a plan from student curves, or restore the last work.
 * The Vue component handles editing/rendering only. It must not call storage or
 * the backend directly. The existing ideal-model demonstration is independent.
 *
 * Default: createCurveService() uses config.ts to select local / API storage.
 * Tests or custom transports may still inject a repository explicitly.
 */
export function createCurveService(repository: CurveRepository = createConfiguredCurveRepository()) {
  let pending: Promise<void> = Promise.resolve()
  let generation = 0

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = pending.then(operation)
    // The caller receives its error, while later operations can still proceed.
    pending = result.then(() => undefined, () => undefined)
    return result
  }

  return {
    async restoreCityPlan(): Promise<CurveCityPlan | null> {
      const requestedGeneration = generation
      return enqueue(async () => {
        const document = await repository.load()
        // A slow restore must not replace work submitted while it was loading.
        if (document === null || requestedGeneration !== generation) return null
        return buildCurveCityPlan(document)
      })
    },

    async generateCityPlan(document: CurveDocument): Promise<CurveCityPlan> {
      const plan = buildCurveCityPlan(document)
      // Snapshot before awaiting: subsequent editing cannot change this save.
      const savedDocument = readCurveDocument(plan.document)
      generation += 1
      return enqueue(async () => {
        await repository.save(savedDocument)
        return plan
      })
    },
  }
}
