export interface Conditions {
  wind: number
  sand: number
  layers: number
  direction: number
  runoff: number
  weathering: number
  collapse: number
}
export type Process = 'wind' | 'runoff' | 'weathering' | 'collapse'
export type ProcessPhase = 'preparing' | 'running' | 'complete' | 'unavailable'
export interface SavedCondition { id: string; name: string; conditions: Conditions }
export type View = 'landscape' | 'top' | 'front'
export type MoveDirection = 'forward' | 'back' | 'left' | 'right' | 'up' | 'down'
export interface SceneState {
  progress: number
  conditions: Conditions
  windVisible: boolean
  labelsVisible: boolean
  sectionVisible: boolean
  panelOpen: boolean
  active: boolean
  playing: boolean
  speed: number
  focus: Process | null
}
export interface YardangScene {
  update(state: SceneState): void
  fly(view: View): void
  visitStage(index:number):void
  inspect(process: Process): void
  walk(enabled: boolean): void
  flight(enabled: boolean): void
  move(direction: MoveDirection, pressed: boolean): void
  dispose(): void
}
