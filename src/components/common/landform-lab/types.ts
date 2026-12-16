import type * as THREE from 'three'
export type Conditions=Record<string,number>
export type Vec3=[number,number,number]
export type State={progress:number;conditions:Conditions;labels:boolean;rain:boolean;section:boolean;active:boolean;playing?:boolean;focus?:string;tracking?:boolean;detail?:boolean;eventActive?:boolean;eventProgress?:number}
export type Shot={position:Vec3;target:Vec3}
export type Feature={id:string;name:string;body:string;section?:boolean;labelOnly?:boolean}
export type Process={id:string;name:string;title:string;body:string;view:string;section?:boolean;rain?:boolean;from:number;to:number;duration:number;referenceProgress?:number;event?:boolean}
export interface Landscape{
 hasFlow?(state:State):boolean;
 stillFrame?:{solids:THREE.Object3D[];effects:THREE.Object3D[];depthPlanes?:THREE.Plane[]};
 root:THREE.Group;pick:THREE.Object3D[];update(state:State,time:number,dt:number):void;ground(x:number,z:number):number;
 /** Optional solid test for cutaway geometry; camera collision still uses ground(). */
 isOccluding?(x:number,y:number,z:number):boolean;
 anchor(id:string):Vec3;available(id:string,state:State):boolean;shot(id:string):Shot;demonstrate?():void;status?():string;dispose():void
}
export interface Lesson{
 id:string;title:string;kicker:string;subtitle:string;accent:string;duration:number;initialProgress?:number;referenceProgress?:number;
 defaults:Conditions;parameters:{id:string;name:string;values:string[];note:string}[];
 stages:{p:number;name:string;title:string;body:string;view:string}[];
 features:Feature[];views:{id:string;name:string;icon:string}[];sectionName?:string;action?:{name:string;view:string;note:string};
 processes?:Process[];detail?:boolean;
 processRange?:(process:Process,conditions:Conditions)=>{from:number;to:number};
 lesson:string;principles:{title:string;body:string}[];questions:string[];boundary:string;sources:{title:string;url:string;note:string}[];
 metric:(p:number,c:Conditions)=>number;metricName:string;profile:(p:number,c:Conditions)=>number[];
 conditionMessage?:(c:Conditions)=>{title:string;body:string}|null;
 create:(renderer:THREE.WebGLRenderer,invalidate?:()=>void)=>Landscape;
}
