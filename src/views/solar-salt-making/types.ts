export type SaltStage = 0 | 1 | 2 | 3 | 4
export type ViewMode = 'overview' | 'top' | 'close'
export type ToolId = 'gate' | 'rake' | 'mud' | 'seawater' | 'brine' | 'scraper' | 'salt'
export interface Conditions { sunshine: number; wind: number }
export interface SaltReading {
  time: number; water: number; dissolvedSalt: number; crystals: number;
  concentration: number; evaporated: number; rate: number;
  firstCrystalTime: number; dryTime: number;
}
export interface ExperimentRecord {
  id: string; name: string; conditions: Conditions; createdAt: string;
}
export interface ScreenPoint { x: number; y: number; visible: boolean }
export interface SaltSceneState {
  stage: SaltStage; gate: number; ebb: number; raked: number; drying: number; filter: number;
  compacted: number; settled: number;
  filled: boolean; water: number; crystals: number; gathered: number; collected: number;
  sunshine: number; wind: number; working: boolean; evaporating: boolean; activeTool: ToolId | null;
  transportTool: ToolId | null; cargo: ToolId | null; action: 'scoop' | 'pour' | null;
}
export interface SaltScene {
  update(state: SaltSceneState): void;
  setView(view: ViewMode): void;
  focusStage(stage: SaltStage): void;
  stopFlight(): void;
  getTarget(): ScreenPoint;
  /** Legal world-space travel this event; initial contact and release return zero. */
  setToolPointer(x: number, y: number, active: boolean): number;
  queueRakeStroke(): void;
  snapshot(): string;
  dispose(): void;
}
