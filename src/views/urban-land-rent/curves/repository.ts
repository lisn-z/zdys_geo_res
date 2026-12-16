import { parseCurveDocument, serializeCurveDocument, type CurveDocument } from './document'

/** Business code depends on this contract, never on HTTP or browser storage. */
export interface CurveRepository {
  load(): Promise<CurveDocument | null>
  save(document: CurveDocument): Promise<void>
}

export const CURVE_STORAGE_KEY = 'urban-land-rent:student-curves'
export type CurveStorage = Pick<Storage, 'getItem' | 'setItem'>

/** Store only the current work. Storage failures remain failures, not success. */
export function createLocalCurveRepository(storage?: CurveStorage): CurveRepository {
  function getStorage(): CurveStorage {
    if (storage) return storage
    if (typeof window === 'undefined') {
      throw new Error('Local curve storage requires a browser or an injected storage adapter.')
    }
    return window.localStorage
  }

  return {
    async load() {
      const json = getStorage().getItem(CURVE_STORAGE_KEY)
      return json === null ? null : parseCurveDocument(json)
    },
    async save(document) {
      const json = serializeCurveDocument(document)
      getStorage().setItem(CURVE_STORAGE_KEY, json)
    },
  }
}
