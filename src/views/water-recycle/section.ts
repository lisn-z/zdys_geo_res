import * as T from 'three'
import {groundY,shoreX} from './terrain'
import {townSeepX} from './town'
import {paths,partition,type CycleFrame} from './model'

// 沿街区前缘横切同一片地形。剖面顶边逐点沿用地形高程。
export const faceZ=19.7
const coast=shoreX(faceZ)
export const floorY=(x:number)=>-12.5-.045*x+1.45*Math.sin(.117*x)+.6*Math.sin(.34*x)
// 陆侧潜水面随水头向海降低，海底以下的顶界为海床。
export const headY=(x:number)=>Math.min(groundY(x,faceZ),Math.max(0,(coast-x)*.046))
const outletStart=14, outletEnd=coast+12
const outletHeights=[-2.8,-4.6,-6.4]
function pathY(x:number,lane:number){
  const h=headY(x)
  const depth=outletHeights[lane]!
  const fraction=(headY(outletStart)-depth)/(headY(outletStart)-floorY(outletStart))
  return h+(floorY(x)-h)*fraction
}
function outletY(t:number,lane:number){
  const bed=outletHeights[lane]!
  return bed+(-1.14-bed)*t*t
}

export function section(root:T.Group){
  const front=new T.Group()
  front.name='土层与含水层切面'
  root.add(front)
  const pos:number[]=[],rgb:number[]=[],ix:number[]=[]
  function strip(x:number,lo:number,hi:number,bottom:T.Color,top:T.Color){
    pos.push(x,lo,faceZ,x,hi,faceZ)
    rgb.push(bottom.r,bottom.g,bottom.b,top.r,top.g,top.b)
  }
  const palette=['#4a3742','#835343','#af7953','#dcab6a','#218a9c','#79e1d5','#467061','#147aaa','#56d7de'].map(c=>new T.Color(c))
  const salt=new T.Color('#22628b'),shelf=new T.Color('#447f99')
  const cols=1441
  for(let j=0;j<6;j++){
    for(let i=0;i<cols;i++){
      const x=i*.25-180
      const cap=groundY(x,faceZ), base=Math.min(floorY(x),cap-3)
      const top=headY(x), deep=base-3+.25*Math.sin(x*.84)
      const land=Math.max(top,cap-.49)
      const levels=[-82,deep,base,top,land,cap,Math.max(0,cap)]
      const k=pos.length/3
      const pair=[[0,1],[1,2],[4,5],[2,3],[1,6],[7,8]][j]!
      const bottom=palette[pair[0]!]!, upper=palette[pair[1]!]!
      if(j===2){
        // 在海床下保留向海排泄的含水层，远岸渐变为海底沉积物。
        const mix=T.MathUtils.smoothstep(x,coast,coast+16)
        strip(x,base,top,bottom.clone().lerp(salt,mix),upper.clone().lerp(shelf,mix))
      }else strip(x,levels[j]!,levels[j+1]!,bottom,upper)
      if(i)ix.push(k-2,k,k+1,k-2,k+1,k-1)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setIndex(ix)
  const mat=new T.MeshBasicMaterial({vertexColors:true})
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 bed;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n bed=position.xy;')
    shader.fragmentShader='varying vec2 bed;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 st=vec2(bed.x,bed.y+.045*bed.x+sin(.21*bed.x)+.15*cos(.6*bed.x));
      float grain=fract(52.982*fract(dot(floor(st*8.),vec2(.06711056,.00583715))));
      float rock=sin(st.y*3.+sin(.45*st.x)*.7)+.38*sin(st.y*9.);
      diffuseColor.rgb*=.92+.19*grain+.074*rock;
    `)
  }
  front.add(new T.Mesh(geo,mat))
  // 贴近剖面的小箭头表示路径，不用移动整层地下水来模拟流速。
  const shape=new T.Shape()
  shape.moveTo(-.87,-.11);shape.lineTo(.05,-.11);shape.lineTo(.05,-.37)
  shape.lineTo(.9,0);shape.lineTo(.05,.37);shape.lineTo(.05,.11);shape.lineTo(-.87,.11)
  shape.closePath()
  const arrowGeo=new T.ShapeGeometry(shape)
  function arrows(count:number,color:number){
    const mesh=new T.InstancedMesh(arrowGeo,new T.MeshBasicMaterial({color,transparent:true,depthWrite:false}),count)
    mesh.frustumCulled=false
    front.add(mesh)
    return mesh
  }
  const seep=arrows(14,0x104879),flow=arrows(36,0xf2ffff),o=new T.Object3D()
  const discharge=arrows(13,0xfff6b8)
  discharge.name='地下水入海'
  seep.name='下渗'
  flow.name='地下径流'
  function put(mesh:typeof flow,i:number,x:number,y:number,angle:number,size:number){
    o.position.set(x,y,faceZ+.048)
    o.rotation.z=angle;o.scale.setScalar(size);o.updateMatrix()
    mesh.setMatrixAt(i,o.matrix)
  }
  return (v:CycleFrame,exposed:boolean)=>{
    front.visible=exposed
    if(!exposed)return
    const town=v.mode==='urbanCompare', at=town?-10:paths.land.cloud[0]+1
    const ratio=partition(v.urban,v.rain).infiltration*v.rain/58
    const urban=town&&v.urban
    const capacity=urban?townSeepX.length:seep.instanceMatrix.count
    seep.count=v.phase.infiltration?Math.min(capacity,Math.max(2,Math.round(12*ratio))):0
    seep.material.opacity=v.phase.infiltration
    for(let i=0;i<seep.count;i++){
      const x=urban?townSeepX[i]!:at-10+20*(i+.5)/seep.count
      const t=(v.time*.32+i*.619)%1
      const y=groundY(x,faceZ)
      // 由地表进入土层，仅一部分继续穿过非饱和带，补给地下水。
      const dest=headY(x)
      const end=i%3===1?y+(dest-y)*.55:dest+Math.max(-1.35,(floorY(x)-dest)*.12)
      put(seep,i,x,y+(end-y)*t,-Math.PI/2,Math.min(.93,(y-end)*.48)*Math.sqrt(Math.sin(t*Math.PI)))
    }
    seep.instanceMatrix.needsUpdate=true
    // 长期地下水流与单场雨的下渗量分开表示，切换雨强不会让已有地下水立刻加速。
    const ocean=v.mode==='seaLand'
    const start=town?-24:-58,end=ocean?outletStart:7
    const perRow=town?6:12
    flow.count=v.phase.groundwater?perRow*3:0
    flow.material.opacity=v.phase.groundwater
    for(let i=0;i<flow.count;i++){
      const row=Math.floor(i/perRow)
      const t=((i%perRow+.33*row)/perRow+v.time*.98/(end-start))%1
      const x=start+(end-start)*t
      const angle=Math.atan2(pathY(x+.1,row)-pathY(x-.1,row),.2)
      put(flow,i,x,pathY(x,row),angle,Math.min(1.25,16*t,16*(1-t)))
    }
    flow.instanceMatrix.needsUpdate=true
    // 三股流线从河岸前方的含水层上弯，穿过海床。保留水中箭头以免动画换帧时出口消失。
    discharge.count=ocean&&v.phase.groundwater?13:0
    discharge.material.opacity=v.phase.groundwater
    const span=outletEnd-outletStart
    for(let i=0;i<discharge.count;i++){
      const tip=i===12,row=tip?1:Math.floor(i/4)
      const t=tip?1:((i%4+.33*row)/4+v.time*.98/span)%1
      const angle=Math.atan2(2*t*(-1.14-outletHeights[row]!),span)
      put(discharge,i,outletStart+span*t,outletY(t,row),angle,tip?1.52:Math.min(1.27,t*14,(1-t)*9))
    }
    discharge.instanceMatrix.needsUpdate=true
  }
}
