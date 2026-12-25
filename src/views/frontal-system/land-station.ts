import * as T from 'three'
import {ground,stations} from './land-valley'
import type {Shadow} from './land-village'
import {duration,weatherAt,windBearing,type Experiment} from './model'
import {meadow} from './land-meadow'
import {hash} from '@/components/common/landform-lab/math'

export function weatherStations(root:T.Group,shade:Shadow){
  const positions:number[]=[],colors:number[]=[]
  const paint=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  const unit=new T.BoxGeometry().toNonIndexed(),bar=new T.CylinderGeometry(.5,.5,1,9).toNonIndexed()
  const shape=new T.Object3D()
  const lawns=stations.map(x=>meadow(root,x))
  const vanes:T.Group[]=[],cups:T.Group[]=[]
  const white=0xfffcf0,steel=0x566977,red=0xe14f27
  const tint=new T.Color(),p=new T.Vector3()
  function solid(x:number,y:number,z:number,a:number,b:number,c:number,ink:number,geo:T.BufferGeometry=unit,angle=0){
    shape.position.set(x,y,z);shape.scale.set(a,b,c);shape.rotation.x=angle;shape.updateMatrix()
    tint.setHex(ink)
    const pos=geo.getAttribute('position')
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i).applyMatrix4(shape.matrix)
      positions.push(p.x,p.y,p.z);colors.push(tint.r,tint.g,tint.b)
    }
  }
  const vane=new T.Group(),cupsHead=new T.Group()
  const dark=new T.MeshLambertMaterial({color:steel,side:T.DoubleSide})
  const accent=new T.MeshLambertMaterial({color:0xff461b,emissive:0xb42105})
  const enamel=new T.MeshLambertMaterial({color:white,emissive:0x575341})
  const spar=new T.Mesh(new T.BoxGeometry(1.04,.034,.034),enamel)
  const fin=new T.Mesh(new T.BoxGeometry(.27,.176,.026),enamel)
  fin.position.set(.39,.066,0)
  const arrow=new T.Mesh(new T.ConeGeometry(.13,.35,12),accent)
  arrow.rotation.z=Math.PI/2;arrow.position.x=-.52
  vane.add(spar,fin,arrow)
  const cup=new T.SphereGeometry(.068,9,6,0,Math.PI)
  const arm=new T.BoxGeometry(.268,.015,.016)
  for(let i=0;i<3;i++){
    const a=i*Math.PI*2/3
    const handle=new T.Mesh(arm,dark)
    handle.position.set(.134*Math.cos(a),0,.134*Math.sin(a))
    handle.rotation.y=-a
    const part=new T.Mesh(cup,dark)
    part.position.copy(handle.position).multiplyScalar(2);part.rotation.y=-a
    cupsHead.add(handle,part)
  }
  let seed=9127
  const r=()=>hash(++seed)
  for(const s of stations){
    const x=s-.76,z=.24,y=ground(x,z)
    const base=ground(s+.66,0)
    shade(x+.25,z-.16,.91,.68,.52)
    solid(s+.66,base+.07,0,.45,.34,.45,0xa39579)
    solid(s+.66,base+1.79,0,.058,3.48,.058,steel,bar)
    for(let k=0;k<6;k++)solid(s+.66,base+.42+k*.405,0,.079,.404,.079,k%2?red:white,bar)
    solid(s+.66,base+2.95,0,.126,.19,.126,white,bar)
    const head=vane.clone(),speed=cupsHead.clone()
    head.position.set(s+.66,base+2.95,0);speed.position.set(s+.66,base+3.51,0)
    head.name='wind-vane-'+vanes.length;speed.name='wind-cups-'+cups.length
    root.add(head,speed);vanes.push(head);cups.push(speed)
    for(const i of [-1,1])for(const j of [-1,1]){
      solid(x+.286*i,y+.65,z+.218*j,.054,1.75,.054,white)
    }
    solid(x,y+1.249,z,.518,.48,.392,0x75959c)
    solid(x,y+.996,z,.68,.066,.538,white)
    for(let k=0;k<8;k++){
      const h=y+1.043+k*.061
      solid(x,h,z,.58,.028,.48,white)
      for(const d of [-1,1])solid(x,h,z+.237*d,.57,.036,.073,white,unit,d*.35)
    }
    solid(x,y+1.538,z,.779,.058,.626,white)
    solid(x,y+1.609,z,.799,.044,.651,white)
    solid(x,y+1.575,z,.63,.04,.49,steel)
    for(let k=0;k<82;k++){
      const px=s+(r()-.5)*11,pz=r()*7-2.6
      if(Math.abs(px-s)<1.32&&Math.abs(pz)<.6)continue
      const b=ground(px,pz),h=.046+.215*r()**2
      solid(px,b+h*.35,pz,.014,h,.012,0x7ea733)
      solid(px,b+h*.82,pz,.067,.043,.066,k%3?0xffdd52:white,bar)
    }
  }
  unit.dispose();bar.dispose()
  const shell=new T.BufferGeometry()
  shell.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  shell.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  shell.computeVertexNormals()
  root.add(new T.Mesh(shell,paint))
  // 对角速度积分，避免减速时风杯反转；来回拖进度得到相同姿态。
  const steps=160,angles=stations.map(()=>new Float32Array(steps+1))
  let last=''
  return (time:number,s:Experiment)=>{
    const key=[s.mode,s.strength,s.south].join('/')
    if(last!==key){
      last=key
      const sample={...s}
      for(const [i,x] of stations.entries()){
        const table=angles[i]!
        for(let j=1;j<=steps;j++){
          sample.t=(j-.5)/steps
          const w=weatherAt(sample,x,0)
          const speed=Math.hypot(w.windX,w.windZ)
          table[j]=table[j-1]!+(speed<.3?0:Math.min(7,speed*.9))*duration/steps
        }
      }
    }
    const step=s.t*steps,j=Math.min(steps-1,Math.floor(step))
    for(const [i,x] of stations.entries()){
      const w=weatherAt(s,x,0)
      const vane=vanes[i]!,cup=cups[i]!
      lawns[i]!(time,w.windX,w.windZ)
      // 锥尖沿局部 -X。静风时只显示轴座，防止误报固定西风。
      const bearing=windBearing(w.windX,w.windZ)
      vane.visible=bearing!==null
      if(bearing!==null)vane.rotation.y=-Math.PI/2-bearing*Math.PI/180
      cup.rotation.y=T.MathUtils.lerp(angles[i]![j]!,angles[i]![j+1]!,step-j)
    }
  }
}
