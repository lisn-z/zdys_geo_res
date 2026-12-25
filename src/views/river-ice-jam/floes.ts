import * as T from 'three'
import {damZ,poolLevel} from './terrain'
import type {IceState} from './model'
import {riverIce,iceSheet,coverAt} from './floes-sheet'

const {PI,cos,sin,floor,abs,min,max,atan}=Math
const ease=T.MathUtils.smoothstep

// 冰块顶面、折边和水下断口分别着色。轮廓以不同的角数、半径和裂口生成。
function fragment(random:()=>number,n:number){
  const xyz:number[]=[0,.53,0,0,-.74,0],rgb:number[]=[],indices:number[]=[]
  const tint=new T.Color()
  function tone(c:number,q:number){
    tint.setHex(c).multiplyScalar(q);rgb.push(tint.r,tint.g,tint.b)
  }
  tone(0xf1fbff,1);tone(0x538ca5,.85)
  for(let j=0;j<n;j++){
    const a=(j+random()*.44)*PI*2/n
    const r=.72+.31*random(),x=r*cos(a),z=-r*sin(a)
    const h=.36+random()*.23,s=.88+.08*random(),v=.83+.17*random()
    xyz.push(x*s,h,z*s,x,h-.18,z,x*.89,-.67-random()*.12,z*.89)
    tone(0xdfeff3,v);tone(0xb0d9e9,v);tone(0x5e9fc0,v)
    const i=2+j*3,k=2+(j+1)%n*3
    indices.push(0,i,k,i,i+1,k,k,i+1,k+1,i+1,i+2,k+1,k+1,i+2,k+2,1,k+2,i+2)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.setIndex(indices);g.computeVertexNormals()
  return g
}
export function floes(root:T.Group):(v:IceState,t:number)=>void{
  let seed=62034
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const river=riverIce()
  const sheet=iceSheet(root,river,random)
  const ice=new T.MeshLambertMaterial({vertexColors:true,transparent:true,opacity:.945,flatShading:true})
  const shapes=[5,6,7,9].map(n=>fragment(random,n))
  function family(label:string,size:number,order:number){
    return shapes.map(geo=>{
      const m=new T.InstancedMesh(geo,ice,Math.ceil(size/4))
      m.frustumCulled=false;m.name=label;m.count=0;m.renderOrder=order
      m.instanceMatrix.setUsage(T.DynamicDrawUsage)
      root.add(m)
      return m
    })
  }
  type Batch=ReturnType<typeof family>
  const p=new T.Vector3(),q=new T.Quaternion(),s=new T.Vector3(),a=new T.Euler(),m=new T.Matrix4(),tint=new T.Color()
  function place(group:Batch,i:number,x:number,h:number,z:number,w:number,d:number,b:number,
    theta:number,tilt:number,roll:number,tone:number){
    const mesh=group[i%4]!
    q.setFromEuler(a.set(tilt,theta,roll,'XYZ'))
    m.compose(p.set(x,h,z),q,s.set(w,b,d))
    mesh.setMatrixAt(mesh.count,m)
    mesh.setColorAt(mesh.count++,tint.setRGB(.77+.23*tone,.88+.12*tone,.94+.06*tone))
  }
  const clear=(group:Batch)=>{for(const g of group)g.count=0}
  function finish(group:Batch){
    for(const g of group){
      g.visible=g.count>0
      if(!g.visible)continue
      g.instanceMatrix.needsUpdate=true
      if(g.instanceColor)g.instanceColor.needsUpdate=true
    }
  }
  const waterSlope=(z:number)=>-atan((river.atY(z+.34)-river.atY(z-.34))/.68)
  const drift=Array.from({length:414},(_,i)=>({
    u:((floor(i/46)+.24+random()*.52)/9-.5)*14.8,
    pos:(i%46+random()*.86)*214/46,
    fall:.2+.78*random(),r:.41+random()**1.95*1.04,q:.54+random()*.34,
    spin:(random()-.5)*.19,angle:random()*PI*2,
    phase:2*PI*random(),wave:random()*.4+.54
  }))
  const floating=family('随水向下游漂移的流冰',drift.length,3)
  // 底层先横跨窄口。来冰继续堆高，逐层上翻、向上游扩展。
  const ridge=Array.from({length:324},(_,i)=>{
    const row=floor(i/54),u=((i%9+.12+.76*random())/9-.5)*15.6
    const pos=(floor(i/9)%6+.1+random()*.8)/6
    return {row,u,pos,wave:random(),a:random()*PI*2,lean:random()-.5,tip:random()-.5,
      r:.64+random()*.87,flat:.49+random()*.36,threshold:random()*.08}
  })
  const packed=family('卡在河槽的堆积冰体',ridge.length,4)
  function pile(v:IceState){
    clear(packed)
    if(v.jam<=0){finish(packed);return}
    const winter=v.season==='freeze'
    const depth=.62+.38*v.thickness
    for(let i=0;i<ridge.length;i++){
      const {row,u,pos,wave,a,lean,tip,r,flat,threshold}=ridge[i]!
      const fade=winter?row*.077+pos*.24+threshold:row*.106+pos*(.25+row*.04)+threshold
      const amount=ease(v.jam,fade,min(1.18,fade+(winter?.14:.235)))
      if(amount<.008)continue
      // 封河时小块碎冰在冰缘前聚集，越靠近冰盖越被水流带入盖下。
      // 开河时破碎的厚冰排在河面卡叠，上层集中在卡口附近。
      const z=winter?
        -.94+pos*5.1-row*.18+.39*cos(u*.47)+tip*.42:
        -.64+row*.34+(10.9-row*1.44)*pos+.74*cos(u*.47)+tip*.5
      const edge=river.radius(z)
      const size=r*amount*min(1,edge/5.3)*(winter?.49:1)
      const margin=8*max(.08,1-size*1.31/edge)
      const x=river.atX(max(-margin,min(margin,u)),z)
      if(winter){
        const under=coverAt(u,z,v,wave)
        const h=.02+.055*wave+.038*row-under*(.39+.09*row)
        place(packed,i,x,river.atY(z)+h*depth*amount,z,size,size*(.43+.61*flat),(.21+.13*wave)*amount*depth,
          a,waterSlope(z)+lean*.37,tip*.32,.5*wave)
      }else{
        const y=river.atY(z)+(.025+row*.29+.09*wave)*amount*depth
        place(packed,i,x,y,z,size*1.17,size*flat,(.48+.21*wave)*amount*depth,
          a,waterSlope(z)+lean*(.45+row*.17),tip*(.6+row*.18),wave)
      }
    }
    finish(packed)
  }
  let travel=0,last=-1
  function current(v:IceState){
    clear(floating)
    if(v.drift<=0){finish(floating);return}
    const winter=v.season==='freeze'
    const scale=winter?.51:1
    const depth=scale*(.21+.225*v.thickness)
    // 以不同的出现阈值分批加入，供冰量高时仍有更多冰块进入画面。
    const concentration=Math.sqrt(v.drift)*(.48+.26*v.iceLoad)
    const jam=ease(v.jam,.018,.31)
    for(let i=0;i<drift.length;i++){
      const f=drift[i]!
      const density=ease(concentration,f.fall-.15,f.fall+.13)
      if(density<=0)continue
      // 临近冰塞时漂移速度逐渐降低，在冰塞前缘受挤并入堆积。
      let z=107-((f.pos+travel*(.82+f.wave*.24))%214)
      const stop=winter?.25+1.8*v.jam+.3*cos(f.u*.47):.36+5.75*v.jam+.71*cos(f.u*.47)+f.wave
      const pass=1-jam*(1-ease(z,stop-2,stop+.45))
      if(pass<=0)continue
      const t=(z-stop)/11
      if(t>0&&t<1)z-=11*jam*t*(1-t)**2
      const u=f.u+.27*sin(f.phase+travel*.116)
      const cover=coverAt(u,z,v,f.wave)
      const area=density*pass*(1-ease(cover,.05,.66))*ease(107-abs(z),0,3)*(v.defense==='store'?ease(damZ-z,6,9):1)
      if(area<.02)continue
      const edge=river.radius(z)
      const radius=f.r*area*min(1,edge/7.2)*scale
      const margin=8*max(.08,1-radius*1.34/edge)
      const x=river.atX(max(-margin,min(margin,u)),z)
      const lift=jam*(1-ease(z,stop,stop+2))*(winter?-.13:.17)
      const y=river.atY(z)+area*(lift-.19*depth+.014*sin(travel*1.6+f.phase))
      place(floating,i,x,y,z,radius,radius*f.q,depth*area,
        f.angle+travel*f.spin,waterSlope(z)+.045*sin(f.phase+travel)+lift,.052*cos(f.phase*.43+travel),f.wave)
    }
    finish(floating)
  }
  let pool=-1,prevTravel=-1,previous:IceState|undefined
  return (v,t)=>{
    if(last>=0&&v.motion&&v.drift>0)travel+=Math.min(.2,max(0,t-last))*v.speed*5.9
    last=t
    const nextPool=poolLevel(v)
    const tide=!previous||v.level!==previous.level||nextPool!==pool||v.channel!==previous.channel
    const changed=tide||v.upIce!==previous?.upIce||v.downIce!==previous?.downIce||v.thickness!==previous?.thickness
    const blocked=changed||v.jam!==previous?.jam||v.season!==previous?.season
    if(tide)river.refresh(v)
    if(changed)sheet(v)
    if(blocked)pile(v)
    if(blocked||v.drift!==previous?.drift||v.iceLoad!==previous?.iceLoad||travel!==prevTravel)current(v)
    pool=nextPool;previous=v;prevTravel=travel
  }
}
