export type Phase = 'build' | 'measure' | 'improve' | 'week'
export type PartId = 'base' | 'cylinder' | 'scale' | 'bottle' | 'funnel' | 'shield'
export type CameraView = 'overview' | 'open' | 'improved' | 'top'
export interface ScreenPoint { x:number; y:number; visible:boolean }
export interface GaugeSceneState {
 phase:Phase; installed:PartId[]; selected:PartId|null; rainActive:boolean;
 rainProgress:number; rainfall:number; openReading:number; improvedReading:number;
 delayHours:number; evaporationActive:boolean; compare:boolean; calibrated:boolean;
 sunshine?:'sunny'|'cloudy';
}
export interface GaugeScene {
 update(state:GaugeSceneState):void;
 setView(view:CameraView):void;
 focusPart(part:PartId):void;
 stopFlight():void;
 getTarget(part:PartId):ScreenPoint;
 setDrag(part:PartId|null,x:number,y:number,valid:boolean):void;
 snapshot():string;
 dispose():void;
}
export interface Conditions { rainfall:number; delayHours:number; sunshine:'cloudy'|'sunny'; wind:number }
export interface GaugeResult { open:number; improved:number; openLoss:number; improvedLoss:number; reference:number }
export interface Trial { id:string; conditions:Conditions; open:number; improved:number; createdAt:string }
export interface WeekRow { day:number; open:number|null; improved:number|null; reference:number|null; note:string }
