import { computed, ref, shallowRef } from 'vue'
import { BID_TYPES, MAX_DISTANCE, type LandUse } from '../model'
import type { CurveDocument, CurvePoint } from './document'
import { buildCurveCityPlan, type CurveCityPlan } from './model'
import { evaluatePlacement, findPreferredRanges } from './placement'
import { createCurveService } from './service'
import { createCurveScenario, type CurveScenarioId } from './scenarios'

export const EDITOR_MAX_POINTS = 24
export const EDITOR_MAX_RENT = 120
export const EDITOR_SNAP = 0.1
export const EDITOR_ENDPOINT_SNAP_PX = 14

export interface CurveEndpointSnap {
  use: LandUse
  index: number
  point: CurvePoint
}

export interface CurveEndpointGuide extends CurvePoint {
  uses: LandUse[]
  selectedRent: number | null
}

/** Pixel mapping belongs to the view; endpoint eligibility and ordering stay here. */
export function findCurveEndpointSnap(
  curves: CurveDocument['curves'], use: LandUse, index: number, pointer: CurvePoint,
  pixelDistance: (a: CurvePoint, b: CurvePoint) => number,
  radius = EDITOR_ENDPOINT_SNAP_PX,
): CurveEndpointSnap | null {
  const curve = curves[use]
  if (!Number.isInteger(index) || !curve[index] || (index !== 0 && index !== curve.length - 1)
    || !Number.isFinite(pointer.distance) || !Number.isFinite(pointer.rent)
    || !Number.isFinite(radius) || radius < 0) return null
  const previous = curve[index - 1]
  const next = curve[index + 1]
  const minimum = previous ? Math.round(previous.distance * 10) + 1 : 0
  const maximum = next ? Math.round(next.distance * 10) - 1 : MAX_DISTANCE * 10
  let closest: CurveEndpointSnap | null = null
  let closestDistance = radius
  for (const { id } of BID_TYPES) {
    if (id === use) continue
    const candidates = curves[id]
    const indices = candidates.length > 1 ? [0, candidates.length - 1] : [0]
    for (const candidateIndex of indices) {
      const point = candidates[candidateIndex]
      if (!point || !Number.isFinite(point.distance) || !Number.isFinite(point.rent)
        || point.distance !== Math.round(point.distance * 10) / 10
        || point.rent !== Math.round(point.rent * 10) / 10
        || point.distance * 10 < minimum || point.distance * 10 > maximum
        || point.rent < 0 || point.rent > EDITOR_MAX_RENT) continue
      const distance = pixelDistance(pointer, point)
      if (Number.isFinite(distance) && distance >= 0 && distance <= radius
        && (closest === null || distance < closestDistance)) {
        closestDistance = distance
        closest = { use: id, index: candidateIndex, point: { ...point } }
      }
    }
  }
  return closest
}

/** Merge equal-x endpoint projections; an interior selected point also gets a guide. */
export function curveEndpointGuides(
  curves: CurveDocument['curves'], selectedUse: LandUse, selectedIndex: number | null,
): CurveEndpointGuide[] {
  const guides = new Map<number, CurveEndpointGuide>()
  function add(use: LandUse, index: number) {
    const point = curves[use][index]
    if (!point) return
    const selected = use === selectedUse && index === selectedIndex
    const existing = guides.get(point.distance)
    if (existing) {
      existing.rent = Math.max(existing.rent, point.rent)
      if (!existing.uses.includes(use)) existing.uses.push(use)
      if (selected) existing.selectedRent = point.rent
    } else {
      guides.set(point.distance, { ...point, uses: [use], selectedRent: selected ? point.rent : null })
    }
  }
  for (const { id } of BID_TYPES) {
    add(id, 0)
    if (curves[id].length > 1) add(id, curves[id].length - 1)
  }
  if (selectedIndex !== null) add(selectedUse, selectedIndex)
  return [...guides.values()].sort((a, b) => a.distance - b.distance)
}

export type CurveEditorStatus = 'idle' | 'editing' | 'loading' | 'saving' | 'saved' | 'error'
export type CurveEditorService = ReturnType<typeof createCurveService>

function emptyCurves(): CurveDocument['curves'] {
  return { commercial: [], residential: [], industrial: [], agricultural: [] }
}

function copyCurves(source: CurveDocument['curves']): CurveDocument['curves'] {
  const result = emptyCurves()
  for (const { id } of BID_TYPES) {
    result[id] = source[id].map(({ distance, rent }) => ({ distance, rent }))
  }
  return result
}

function snap(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, Math.round(value * 10))) / 10
}

/** Do not silently crop or reshape an older document to fit this editor. */
function canEdit(document: CurveDocument): boolean {
  return BID_TYPES.every(({ id }) => {
    const curve = document.curves[id]
    return curve.length >= 2 && curve.length <= EDITOR_MAX_POINTS
      && curve.every((point, index) =>
        Number.isFinite(point.distance) && point.distance >= 0 && point.distance <= MAX_DISTANCE
        && Number.isFinite(point.rent) && point.rent >= 0 && point.rent <= EDITOR_MAX_RENT
        && Math.abs(point.distance * 10 - Math.round(point.distance * 10)) < 1e-7
        && Math.abs(point.rent * 10 - Math.round(point.rent * 10)) < 1e-7
        && (index === 0 || point.distance - curve[index - 1]!.distance >= EDITOR_SNAP - 1e-7))
  })
}

/**
 * Student editing state, independent of the ideal demonstration and the view.
 * Change curves through these methods so pending restores cannot overwrite edits.
 * A component may call restore() once from onMounted; construction stays empty.
 */
export function useStudentCurveEditor(service: CurveEditorService = createCurveService()) {
  const points = ref<CurveDocument['curves']>(emptyCurves())
  const selectedUse = ref<LandUse>('commercial')
  const selectedIndex = ref<number | null>(null)
  const saving = ref(false)
  const loading = ref(false)
  const status = ref<CurveEditorStatus>('idle')
  const message = ref('选择用地并添加控制点，每条曲线至少需要两个点。')
  const savedPlan = shallowRef<CurveCityPlan | null>(null)
  const fingerprint = computed(() => JSON.stringify({ curves: points.value }))
  const savedFingerprint = ref(fingerprint.value)
  const scenarioVersion = ref(0)
  const savedScenarioVersion = ref(0)
  const dirty = computed(() => fingerprint.value !== savedFingerprint.value
    || scenarioVersion.value !== savedScenarioVersion.value)
  const selectedPoint = computed<CurvePoint | null>(() => {
    const index = selectedIndex.value
    return index === null ? null : points.value[selectedUse.value][index] ?? null
  })
  const completedCount = computed(() =>
    BID_TYPES.filter(({ id }) => points.value[id].length >= 2).length)
  const canSubmit = computed(() => completedCount.value === BID_TYPES.length && !saving.value)
  // Hints follow the live draft, without saving or generating the displayed city.
  const hintPlan = computed(() => completedCount.value === BID_TYPES.length
    ? buildCurveCityPlan({ curves: points.value }) : null)
  const preferredRanges = computed(() => hintPlan.value
    ? findPreferredRanges(hintPlan.value, selectedUse.value) : [])
  const selectedComparison = computed(() => hintPlan.value && selectedPoint.value
    ? evaluatePlacement(hintPlan.value, selectedUse.value, selectedPoint.value.distance) : null)
  let editRevision = 0
  let restoreStarted = false

  function edited() {
    editRevision += 1
    status.value = saving.value ? 'saving' : 'editing'
    message.value = saving.value
      ? '正在保存点击完成时的绘图，当前调整将在下次完成绘图时保存。'
      : '当前绘图有修改，完成后请点击“完成绘图”。'
  }

  function validCoordinates(distance: number, rent: number): boolean {
    if (Number.isFinite(distance) && Number.isFinite(rent)) return true
    status.value = 'error'
    message.value = '请输入有效的距离与租金。'
    return false
  }

  function selectUse(use: LandUse): boolean {
    if (!BID_TYPES.some(({ id }) => id === use)) return false
    if (selectedUse.value !== use) selectedIndex.value = null
    selectedUse.value = use
    return true
  }

  function selectPoint(index: number | null): boolean {
    if (index !== null && (!Number.isInteger(index)
      || index < 0 || index >= points.value[selectedUse.value].length)) return false
    selectedIndex.value = index
    return true
  }

  function addPoint(distance: number, rent: number): boolean {
    if (!validCoordinates(distance, rent)) return false
    const point = {
      distance: snap(distance, 0, MAX_DISTANCE * 10),
      rent: snap(rent, 0, EDITOR_MAX_RENT * 10),
    }
    const curve = points.value[selectedUse.value]
    const existingIndex = curve.findIndex(item => item.distance === point.distance)
    if (existingIndex >= 0) {
      selectedIndex.value = existingIndex
      if (curve[existingIndex]!.rent !== point.rent) {
        curve[existingIndex] = point
        edited()
      }
      return true
    }
    if (curve.length >= EDITOR_MAX_POINTS) {
      status.value = 'error'
      message.value = `每条曲线最多 ${EDITOR_MAX_POINTS} 个点，可拖动或删除已有点。`
      return false
    }
    const nextIndex = curve.findIndex(item => item.distance > point.distance)
    const index = nextIndex < 0 ? curve.length : nextIndex
    curve.splice(index, 0, point)
    selectedIndex.value = index
    edited()
    return true
  }

  /** Clamp x between neighbours: dragging never changes point order or identity. */
  function movePoint(index: number, distance: number, rent: number): boolean {
    const curve = points.value[selectedUse.value]
    if (!Number.isInteger(index) || index < 0 || index >= curve.length) return false
    if (!validCoordinates(distance, rent)) return false
    const previous = curve[index - 1]
    const next = curve[index + 1]
    const minimum = previous ? Math.round(previous.distance * 10) + 1 : 0
    const maximum = next ? Math.round(next.distance * 10) - 1 : MAX_DISTANCE * 10
    const point = { distance: snap(distance, minimum, maximum), rent: snap(rent, 0, EDITOR_MAX_RENT * 10) }
    selectedIndex.value = index
    if (point.distance !== curve[index]!.distance || point.rent !== curve[index]!.rent) {
      curve[index] = point
      edited()
    }
    return true
  }

  function updateSelectedPoint(update: Partial<CurvePoint>): boolean {
    const point = selectedPoint.value
    const index = selectedIndex.value
    if (!point || index === null) return false
    return movePoint(index, update.distance ?? point.distance, update.rent ?? point.rent)
  }

  function removeSelectedPoint(): boolean {
    const index = selectedIndex.value
    if (index === null || !selectedPoint.value) return false
    const curve = points.value[selectedUse.value]
    curve.splice(index, 1)
    selectedIndex.value = curve.length === 0 ? null : Math.min(index, curve.length - 1)
    edited()
    return true
  }

  function clearCurrentCurve(): boolean {
    selectedIndex.value = null
    if (points.value[selectedUse.value].length === 0) return true
    points.value[selectedUse.value] = []
    edited()
    return true
  }

  /** Load an editable draft only; the existing saved plan remains authoritative until submit. */
  function loadScenario(id: CurveScenarioId): boolean {
    points.value = copyCurves(createCurveScenario(id).curves)
    selectedIndex.value = null
    scenarioVersion.value += 1
    edited()
    return true
  }

  async function submit(): Promise<CurveCityPlan | null> {
    if (saving.value) return null
    if (!canSubmit.value) {
      status.value = 'error'
      message.value = `请为四类用地各添加至少两个点（已完成 ${completedCount.value}/4）。`
      return null
    }
    const snapshot: CurveDocument = { curves: copyCurves(points.value) }
    const submittedScenarioVersion = scenarioVersion.value
    saving.value = true
    status.value = 'saving'
    message.value = '正在保存绘图…'
    try {
      const plan = await service.generateCityPlan(snapshot)
      savedPlan.value = plan
      savedFingerprint.value = JSON.stringify({ curves: copyCurves(plan.document.curves) })
      savedScenarioVersion.value = submittedScenarioVersion
      // A string is a fixed snapshot; logging a reactive object would show later edits.
      console.log('[urban-land-rent] student curves JSON\n' + JSON.stringify(plan.document, null, 2))
      status.value = dirty.value ? 'editing' : 'saved'
      message.value = dirty.value
        ? '已保存点击完成时的绘图，当前修改尚未保存。'
        : '绘图已完成，可继续调整'
      return plan
    } catch {
      status.value = 'error'
      message.value = '保存失败，当前曲线仍保留在页面，请重试。'
      return null
    } finally {
      saving.value = false
    }
  }

  async function restore(): Promise<CurveCityPlan | null> {
    if (restoreStarted) return null
    restoreStarted = true
    if (editRevision > 0 || saving.value) return null
    const requestedRevision = editRevision
    loading.value = true
    status.value = 'loading'
    message.value = '正在读取本机绘图…'
    try {
      const plan = await service.restoreCityPlan()
      if (requestedRevision !== editRevision || saving.value) return null
      if (!plan) {
        status.value = 'idle'
        message.value = '选择用地并添加控制点，每条曲线至少需要两个点。'
        return null
      }
      if (!canEdit(plan.document)) {
        status.value = 'error'
        message.value = '本机绘图超出当前编辑范围，未载入；可重新绘制。'
        return null
      }
      points.value = copyCurves(plan.document.curves)
      selectedIndex.value = null
      savedPlan.value = plan
      savedFingerprint.value = fingerprint.value
      savedScenarioVersion.value = scenarioVersion.value
      status.value = 'saved'
      message.value = '已恢复本机绘图，可继续调整。'
      return plan
    } catch {
      if (requestedRevision === editRevision && !saving.value) {
        status.value = 'error'
        message.value = '未能读取本机绘图，可继续绘制。'
      }
      return null
    } finally {
      loading.value = false
    }
  }

  return {
    points, selectedUse, selectedIndex, selectedPoint, completedCount, canSubmit,
    saving, loading, status, message, dirty, savedPlan, hintPlan, preferredRanges, selectedComparison,
    selectUse, addPoint, movePoint, selectPoint, updateSelectedPoint,
    removeSelectedPoint, clearCurrentCurve, loadScenario, submit, restore,
  }
}

export type StudentCurveEditor = ReturnType<typeof useStudentCurveEditor>
