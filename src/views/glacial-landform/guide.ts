import * as THREE from 'three'
import {bedHeight,bedPair,center,ROCHE,HANGING,SECTION_Z,type State} from './model'
import {ridgePoint,cirqueOutline,type LandmarkId} from './landmarks'

/** Optional observation outlines. These annotate the rock surface; they do
 * not stand in for erosion, snow or any other physical material. */
export function createLandformGuide(){
  const root=new THREE.Group(),lines:THREE.Line[]=[],geometries:THREE.BufferGeometry[]=[]
  const current=new THREE.LineBasicMaterial({color:'#eac38a',transparent:true,opacity:.9,depthWrite:false})
  const before=new THREE.LineDashedMaterial({color:'#8bbed2',transparent:true,opacity:.95,dashSize:20,gapSize:13,depthWrite:false})
  for(let i=0;i<4;i++){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(181*3),3));g.setAttribute('lineDistance',new THREE.Float32BufferAttribute(new Float32Array(181),1));g.setDrawRange(0,0);const line=new THREE.Line(g,i===3?before:current);line.frustumCulled=false;root.add(line);lines.push(line);geometries.push(g)}
  let last=''
  function set(i:number,points:THREE.Vector3[]){const line=lines[i]!,g=line.geometry,p=g.getAttribute('position') as THREE.BufferAttribute,d=g.getAttribute('lineDistance') as THREE.BufferAttribute;let length=0;points.forEach((v,n)=>{p.setXYZ(n,v.x,v.y,v.z);if(n)length+=v.distanceTo(points[n-1]!);d.setX(n,length)});p.needsUpdate=d.needsUpdate=true;g.setDrawRange(0,points.length);line.visible=true}
  function bowl(i:number,index:number,s:State){set(i,cirqueOutline(s,index).map(p=>new THREE.Vector3(...p)))}
  return {root,update(s:State,id:LandmarkId|null,section:boolean,enabled:boolean){
    const cirqueArea=(!id||id==='cirque')&&s.erosion>.18
    root.visible=enabled&&(section||cirqueArea||(!!id&&(s.ice<.00001||id==='tarn')&&s.erosion>.18));if(!root.visible)return
    current.opacity=(id||section) ? .9 : .38
    const key=`${s.erosion}/${s.deposit}/${s.ice}/${id}/${section}`;if(key===last)return;last=key;lines.forEach(l=>l.visible=false)
    if(section){const now:THREE.Vector3[]=[],old:THREE.Vector3[]=[];for(let x=-890;x<=890;x+=10){const a=x+center(SECTION_Z);now.push(new THREE.Vector3(a,bedHeight(a,SECTION_Z,s)+3,SECTION_Z+2));old.push(new THREE.Vector3(a,bedPair(a,SECTION_Z)[0]+3,SECTION_Z+3))}set(0,now);set(3,old)}
    else if(cirqueArea)bowl(0,0,s)
    else if(id==='arete'){const points=[];for(let z=-3920;z<=-3180;z+=12)points.push(new THREE.Vector3(...ridgePoint(z,s)));set(0,points)}
    else if(id==='horn'){[0,1,3].forEach((n,i)=>bowl(i,n,s))}
    else if(id==='hanging'){
      const branch:THREE.Vector3[]=[],main:THREE.Vector3[]=[]
      for(let i=0;i<=60;i++){const t=i/60,x=HANGING.x-200+t*450,z=HANGING.z-190+t*430;branch.push(new THREE.Vector3(x,bedHeight(x,z,s)+7,z))}
      for(let z=-2200;z<=-1350;z+=15)main.push(new THREE.Vector3(center(z),bedHeight(center(z),z,s)+7,z))
      set(0,branch);set(1,main)
    }
    else if(id==='roche'){
      const profile:THREE.Vector3[]=[]
      for(let z=ROCHE.z-ROCHE.stoss;z<=ROCHE.z+ROCHE.lee;z+=5)profile.push(new THREE.Vector3(ROCHE.x,bedHeight(ROCHE.x,z,s)+3,z))
      set(0,profile)
    }
    else if(id==='tarn'){
      const rim:THREE.Vector3[]=[]
      for(let x=-360;x<=360;x+=10){const a=center(-2740)+x;rim.push(new THREE.Vector3(a,bedHeight(a,-2740,s)+6,-2740))}set(0,rim)
    }
  },dispose(){geometries.forEach(g=>g.dispose());current.dispose();before.dispose();root.clear()}}
}
