import * as T from 'three'

type Point = [number, number, number]
type Mark = {name:string, at:Point, dx:number, dy:number}
const {abs, atan, cos, floor, max, min, sin} = Math
const ease = T.MathUtils.smoothstep
const mix = T.MathUtils.lerp

// 下游滩地直接刻进枢纽地形。u 是朝右岸陆地的横距，z 顺流增加。
// 只压缩教学河段的水平距离与高差，水尺、地块、道路和主河面共用同一基准。
export const riverStage = (level:number) => level * .7
// 村镇局部坐标的原点沿江下移；标注、地形采样和模型使用同一偏移量。
export const bankOffset = 100
// 村镇位于引航道下游，河床及水尺零点更低。坝脚尾水与滩地水深不能当成同一高程。
export const bankDatum = -2.2
export const tailLevel = (stage:number) => 1.05 + 1.15 * ease(stage,riverStage(.3),riverStage(6))
export const reachWeight = (z:number) => ease(z,40,bankOffset+20)
// 村镇范围内共用水尺读数，范围外给天然河道保留微小纵坡。
export function naturalSlope(z:number) {
  const station=z-bankOffset
  return .006*(max(0,28-station)-max(0,station-68))
}
const bend = (z:number) => -12 + 1.85*sin((z-36)*.129) + .68*sin(z*.208)
const bank = (u:number,z:number) => bend(z) - u
const yaw = (z:number) => atan(bend(z+.5)-bend(z-.5))
const gaugeZ = 51, gaugeX = bank(-4.85,gaugeZ)
const warning = 2.4

export const floodPose: {eye:Point, target:Point} = {eye:[-10,27+bankDatum,bankOffset+102],target:[-14,5.55+bankDatum,bankOffset+33]}
export function floodLabels(level:number,built:boolean,annual=false):Mark[] {
  const at = (u:number,h:number,z:number):Point => [bank(u,z),bankDatum+riverStage(max(h,level)),z+bankOffset]
  const marks:Mark[] = [
    {name:level<warning?'水位尺':'警戒线以上', at:[gaugeX,bankDatum+riverStage(level)+.06,gaugeZ+bankOffset],dx:44,dy:32},
    // 示意年压缩到几十秒，村镇地名保持不变。逐时调洪才逐级提示村镇淹没。
    {name:!annual&&level>=4.2?'村镇进水':'临江村镇',at:at(13.5,5.8,43),dx:-38,dy:-43},
    {name:built?'三峡大坝':'天然河道',at:built?[0,14,0]:[0,bankDatum+riverStage(level)+naturalSlope(-5),-5],dx:0,dy:-30},
    {name:level>=3?'滩田受淹':'滩地农田',at:at(6,3,38),dx:26,dy:-28},
  ]
  if(level<1.7)marks.unshift({name:level<.64?'取水口露出':'取水口没入水中',at:at(-2,.64,46),dx:36,dy:-43})
  if(level<1)marks.push({name:'沙洲出露',at:[-4,bankDatum+.7,bankOffset+57],dx:44,dy:31})
  marks.push({name:level>=5.5?'高田受淹':'高处农田',at:at(25,5.5,38),dx:-31,dy:-36})
  return marks
}

function elevation(u:number,z:number) {
  const gravel = .7 - .17*(u+7-.7*sin(.41*z))**2 - .028*(z-57)**2
  // 滩田、村道和高田从临江一侧向内抬高，顺河略降。让水线逐行漫过田垄，
  // 避免整块平田与水平水面重合。田面、房基、树木和地形共用同一坡度。
  const fall=.0024*(67-z)
  const low=riverStage(3)-.055+.078*max(0,u-3.88)+fall
  const village=riverStage(4.2)-.028+.023*max(0,u-12.5)+fall
  const high=riverStage(5.5)-.055+.049*max(0,u-23.68)+fall
  let h = mix(-5,low,ease(u,-3,3))
  h = mix(h,village,ease(u,9.4,11.7))
  h = mix(h,high,ease(u,20.3,22.6))
  h += (1.4 + .4*sin(z*.45))*ease(u,29,32)
  return max(gravel,h)
}
export function onFloodBank(x:number,z:number,center:number) {
  const localZ=z-bankOffset
  return localZ>=20 && localZ<=80 && x<center && x>bank(40,localZ)
}
export function floodBank(x:number,z:number,center:number,y:number){
  if(!onFloodBank(x,z,center))return y
  z-=bankOffset
  const u=bend(z)-x
  const cover=ease(z,20,30)*(1-ease(z,68,80))*(1-ease(u,30,40))*ease(u,-12,-9)
  return mix(y,elevation(u,z)+bankDatum,cover)
}

function fields(){
  const pos:number[]=[],rgb:number[]=[],ix:number[]=[]
  const c=new T.Color()
  function strip(a:number,b:number,z0:number,z1:number,h:number,tint:number){
    c.setHex(tint)
    const n=Math.ceil(z1-z0)
    for(let i=0;i<=n;i++){
      const z=mix(z0,z1,i/n),k=pos.length/3
      for(const u of [b,a]){
        pos.push(bank(u,z),elevation(u,z)+h,z)
        rgb.push(c.r,c.g,c.b)
      }
      if(i)ix.push(k-2,k,k+1,k-2,k+1,k-1)
    }
  }
  const palette=[0xbaca65,0x87b350,0xdcc766,0xa4b954,0x76a45c,0xc9b863,0x82af58]
  for(const [start,end] of [[3.8,9.1],[23.6,28.6]] as const) {
    let z=31, j=0
    while(z<66){
      const next=(start<10&&z===45)?48:min(start<10&&z<45?45:67,z+4+(j*29+4)%6)
      if(start>10 || next<=45 || z>=47){
        const count=j%3===2?2:1
        for(let q=0;q<count;q++){
          const a=mix(start,end,q/count)+.08,b=mix(start,end,(q+1)/count)-.08
          const tint=palette[(j*3+q*5+floor(start))%palette.length]!
          const rows=Math.ceil((b-a)/.4)
          strip(a,b,z,next-.19,.052,tint)
          for(let i=0;i<rows;i++){
            const x=mix(a,b,(i+.37)/rows)
            strip(x,x+.09,z+.11,next-.28,.07,new T.Color(tint).multiplyScalar(.74).getHex())
          }
        }
      }
      z=next;j++
    }
  }
  strip(12.5,19.2,31,67,.028,0xb5aa85)
  for(const z of [31,65.95]){
    strip(12.12,19.94,z,z+1.05,.04,0x767a72)
  }
  strip(15.12,16.88,31,67,.047,0xdac9a4)
  strip(15.27,16.73,31,67,.064,0x686e70)
  for(let i=31;i<67;i+=2)strip(15.96,16.04,i,i+.89,.075,0xffe4a3)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setIndex(ix);geo.computeVertexNormals()
  const mesh=new T.Mesh(geo,new T.MeshLambertMaterial({vertexColors:true}))
  mesh.receiveShadow=true
  mesh.name='下游滩田、高田与沿江公路'
  return mesh
}

function details(root:T.Group){
  let seed=8243
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const p=new T.Vector3(),s=new T.Vector3(),q=new T.Quaternion()
  const m=new T.Matrix4(),c=new T.Color(),Y=new T.Vector3(0,1,0)
  function batch(name:string,geo:T.BufferGeometry,limit:number){
    const mesh=new T.InstancedMesh(geo,new T.MeshLambertMaterial({vertexColors:geo.hasAttribute('color')}),limit)
    mesh.name=name
    mesh.castShadow=mesh.receiveShadow=true
    mesh.count=0
    root.add(mesh)
    return (x:number,y:number,z:number,w:number,h:number,d:number,rot:number,tint:number)=>{
      const k=mesh.count++
      m.compose(p.set(x,y,z),q.setFromAxisAngle(Y,rot),s.set(w,h,d))
      mesh.setMatrixAt(k,m)
      mesh.setColorAt(k,c.setHex(tint))
    }
  }
  const box=batch('临江聚落、树干与水位尺',new T.BoxGeometry(),820)
  const roofShape=new T.Shape()
  roofShape.moveTo(-.5,0);roofShape.lineTo(0,1);roofShape.lineTo(.5,0);roofShape.closePath()
  const roof=batch('沿江民居瓦顶',new T.ExtrudeGeometry(roofShape,{depth:1,bevelEnabled:false}).translate(0,0,-.5).rotateY(Math.PI/2),20)
  const leaves=new T.IcosahedronGeometry(1,1)
  const v=leaves.getAttribute('position')
  const shades=new Float32Array(v.count*3)
  for(let i=0;i<v.count;i++){
    const x=v.getX(i),y=v.getY(i),z=v.getZ(i)
    const ripple=1+.18*sin(17*x+3*z)*cos(19*y+3*x)
    v.setXYZ(i,x*ripple,y*ripple,z*ripple)
    const shade=.72+.39*y+.12*sin(17*x+23*z)
    shades.set([shade,shade,shade],i*3)
  }
  leaves.computeVertexNormals()
  leaves.setAttribute('color',new T.BufferAttribute(shades,3))
  const crown=batch('沿岸林带与灌丛',leaves,900)
  const palette=[0x548049,0x82a250,0x608f49,0x427151,0x65964a]
  function tree(u:number,z:number,r:number){
    const x=bank(u,z),h=elevation(u,z)
    const tone=palette[floor(rand()*palette.length)]!
    // 让树干稍微伸入坡面，补偿弯岸三角网格与解析高程之间的偏差。
    box(x,h+r*.45-.08,z,.16*r,r*1.6+.16,.17*r,0,0x685338)
    const phase=rand()*6
    crown(x,h+1.87*r,z,r*.79,r*.93,r*.76,phase,tone)
    for(let j=0;j<3;j++){
      const a=phase+j*2.1
      crown(x+r*.58*cos(a),h+(1.24+sin(a)*.23)*r,z+r*.55*sin(a),r*.57,r*.68,r*.56,a,tone)
    }
  }
  for(const u of [13.5,18.5]){
    for(let j=0;j<9;j++){
      if((u<16&&j===3)||(u>16&&j===7))continue
      const z=32.45+4*j+.32*rand(),x=bank(u,z)+.22*sin(3*u+5*j),a=yaw(z)+.052*cos(j*6.17+u)
      const b=elevation(u,z),w=1.88+rand()*.37,d=1.99+rand()*.41
      const floors=rand()<.37?1:2, h=.95*floors+.18
      const tile=rand()<.47?0xa24a34:0x475e68
      function part(dx:number,y:number,dz:number,width:number,height:number,depth:number,color:number){
        box(x+cos(a)*dx+sin(a)*dz,b+y,z+cos(a)*dz-sin(a)*dx,width,height,depth,a,color)
      }
      part(0,.05,0,w+.13,.22,d+.13,0x948f7e)
      part(0,h/2+.126,0,w,h,d,rand()<.33?0xf1ca8c:0xfaffea)
      part(0,h+.13,0,w+.29,.1,d+.31,tile)
      roof(x,b+h+.16,z,w+.28,.58,d+.28,a,tile)
      part(0,h+.74,0,w+.33,.075,.102,0x603f36)
      part(0,.52,d/2,.43,.8,.073,0x775139)
      for(let f=0;f<floors;f++){
        for(const side of [-1,1]){
          part(.32*w*side,.72+f*.94,d/2,.45,.46,.067,0x39617a)
          part(.51*w*side,.72+f*.94,.01,.058,.47,.88,0x365973)
          part(.32*w*side,.47+f*.94,d/2,.56,.068,.098,0x767060)
        }
      }
      const front=u<16?-1:1
      part(front*(w/2+.035),.52,-.71,.08,.89,.43,0x715338)
      part(front*(w/2+.19),1.02,-.71,.48,.072,.71,tile)
      if(floors===2){
        part(0,1.13,0,w+.14,.095,d+.14,0xc2b59a)
        part(0,1.19,d/2+.19,w*.91,.08,.49,0xb4ae91)
        part(0,1.55,d/2+.39,w*.91,.058,.065,0x42505a)
        for(const k of [-1,0,1])part(.44*w*k,1.37,d/2+.39,.049,.37,.05,0x42505a)
      }
      if(j%3===0)part(-.59,h+.54,-.42,.25,.77,.26,0xb8a38b)
      tree(u+.59,z+1.76,.46+.32*rand())
    }
  }
  for(let i=0;i<184;i++){
    const z=31+rand()*36
    const u=i<90?28.9+rand()*1.45:i<130?20.65+1.3*rand():i<145?9.7+rand()*.58:2.42+.65*rand()
    if(abs(z-46)<2 && u<4) continue
    tree(u,z,.22+rand()*(u>28?.88:.48))
  }
  // 泵站在滩地上，管口高度与枯水期的取水提示共用 0.64 刻度。
  const x0=bank(-2,46),x1=bank(4.8,46)
  box(x1,2.18,46,2.2,.28,2.32,0,0xc2b39a)
  box(x1,3.03,46,1.92,1.6,2,0,0xffebc9)
  box(x1,3.87,46,2.26,.22,2.32,0,0x285b68)
  box(x1,3.14,47,1.18,.76,.048,0,0x385460)
  box(x1+.96,3.16,46,.045,.8,1.36,0,0x3f646f)
  for(const d of [-.51,.51]){
    box((x0+x1)/2,2.63,46+d,x0-x1,.18,.18,0,0x2e505c)
    box(x0,1.54,46+d,.2,2.3,.2,0,0x405966)
    box(x0,riverStage(.64),46+d,.48,.27,.38,0,0xe8882c)
    box(x0+.24,riverStage(.64),46+d,.04,.16,.32,0,0x243c47)
    for(const dy of [.93,1.7,2.58])box(x0,dy,46+d,.25,.085,.25,0,0xdece92)
    for(const dx of [-5.2,-2.74])box(x0+dx,.49,46+d,.12,4.12,.12,0,0x817963)
  }
  // 红色横标表示示意警戒线，黄色浮标跟随水面上下移动。
  const a=.43
  function staff(dx:number,y:number,dz:number,w:number,h:number,d:number,hex:number){
    box(gaugeX+cos(a)*dx+sin(a)*dz,y,gaugeZ+cos(a)*dz-sin(a)*dx,w,h,d,a,hex)
  }
  staff(0,-.5,0,1.1,11,.36,0x37454a)
  staff(0,2.39,.2,1,4.88,.07,0xfff9e5)
  for(let k=0;k<=32;k++){
    const w=k%5===0?.84:k%2?.34:.51
    staff(-.46+w/2,riverStage(k*.2),.25,w,k%5===0?.116:.077,.056,k%5===0?0x102936:0xb42418)
  }
  staff(0,4.81,0,1.27,.2,.61,0xec5b37)
  staff(0,riverStage(warning),.01,3.06,.16,.61,0xe63e29)
  staff(0,riverStage(warning),.34,3.06,.076,.064,0xff6935)
  const float=new T.Mesh(new T.BoxGeometry(1.65,.17,.74),new T.MeshBasicMaterial({color:0xffce32}))
  float.rotation.y=a
  float.position.set(gaugeX,1.3,gaugeZ)
  float.name='水位浮标'
  root.add(float)
  return float
}

export function floodplain(root:T.Group){
  const bankGroup=new T.Group()
  bankGroup.name='坝下河弯与沿江村镇'
  bankGroup.position.set(0,bankDatum,bankOffset)
  bankGroup.add(fields())
  const float=details(bankGroup)
  root.add(bankGroup)
  return (down:number)=>{
    float.position.y=down+.036
  }
}

