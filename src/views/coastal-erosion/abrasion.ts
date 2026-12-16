import * as THREE from 'three'
import {cliffFace,headCenter,headWidth,rockField,hash} from './model'
import {seaBedHeight} from './tide'

// Same displaced surface as ocean.ts. Grains are entrained in the shallow
// swash surface, rather than sitting below an opaque, independently moving sea.
function swashSurface(x:number,z:number,time:number,e:number,amp:number,seaLevel:number){
 const phase=x*.057+z*.041+time*1.35+.18*Math.sin(z*.013),peak=Math.pow(.5+.5*Math.sin(phase),3),localAmp=Math.min(amp,Math.max(.08,seaLevel-seaBedHeight(x,z,e))*.6)
 return seaLevel+localAmp*(1.75*peak-.5+.18*Math.sin(x*.11-z*.063+time*1.8)+.065*Math.sin(z*.32+x*.17+time*2.7))
}

/** Enlarged grains move with the swash and rebound seaward; they are not new
 * rock deposited to build the cliff, arch or stack. */
export function abrasionGrain(i:number,time:number,e:number,waves:number,seaLevel:number){
 const head=i<96,side=i%4===0?-1:1,x0=65+hash(i+4)*112,z0=-410+hash(i+17)*235,amp=[0,.9,2.4,4.8][waves]??0
 const phase=time*1.35+(head?x0*.057+headWidth(x0)*side*.041:cliffFace(1,z0,e)*.057+z0*.041)+hash(i+91)*.8
 const pulse=Math.max(0,Math.sin(phase)),radius=.85+hash(i+24)*.55
 let x=x0,z=z0,y=seaLevel+.15+amp*.72*pulse,visible=amp>0&&pulse>.03
 // Iterate the near-wall contact because both the wave height and the wall
 // outline vary with the resulting position. The final center stays at water
 // level; the deliberately enlarged upper grain remains visible between foam.
 for(let pass=0;pass<4;pass++){
  if(head){
   const center=headCenter(x),outer=headWidth(x)+5;let outside=outer,inside=-1
   for(let d=outer;d>=0;d-=2.2){if(rockField(x,y,center+side*d,e)>0){inside=d;break}outside=d}
   if(inside<0)visible=false
   else {let a=inside,b=outside;for(let k=0;k<8;k++){const q=(a+b)/2;if(rockField(x,y,center+side*q,e)>0)a=q;else b=q}z=center+side*(b+radius+1.2+(1-pulse)*8)}
  }else x=cliffFace(y,z,e)+radius+1.1+(1-pulse)*10
  y=swashSurface(x,z,time,e,amp,seaLevel)+.08
 }
 const bed=seaBedHeight(x,z,e)
 visible=visible&&bed<seaLevel+.15&&y>bed+radius*.3
 return {x,y,z,radius,visible,pulse,head}
}
export function createCoastalAbrasion(){
 const root=new THREE.Group();root.name='wave-carried-abrasive-grains'
 const geometry=new THREE.IcosahedronGeometry(1,0),material=new THREE.MeshStandardMaterial({roughness:.72,emissive:'#5c2c08',emissiveIntensity:.22}),grains=new THREE.InstancedMesh(geometry,material,176),o=new THREE.Object3D(),color=new THREE.Color();grains.frustumCulled=false;root.add(grains)
 for(let i=0;i<176;i++){color.set(i%3===0?'#b76d31':'#e4ae58');grains.setColorAt(i,color)}
 let lastTime=NaN,lastDose=NaN,lastWaves=NaN,lastSea=NaN
 function update(time:number,e:number,waves:number,seaLevel:number){
  if(time===lastTime&&e===lastDose&&waves===lastWaves&&seaLevel===lastSea)return
  lastTime=time;lastDose=e;lastWaves=waves;lastSea=seaLevel
  root.visible=waves>0;if(!root.visible)return
  for(let i=0;i<176;i++){const p=abrasionGrain(i,time,e,waves,seaLevel);o.position.set(p.x,p.y,p.z);o.rotation.set(time*1.8+i,time+i*.6,time*.7);const s=p.visible?p.radius:0;o.scale.set(s,s*.6,s*.8);o.updateMatrix();grains.setMatrixAt(i,o.matrix)}
  grains.instanceMatrix.needsUpdate=true
 }
 return {root,update,dispose(){geometry.dispose();material.dispose()}}
}
