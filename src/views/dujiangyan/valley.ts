import * as T from 'three'
import {clamp,fbm,noise,smooth} from '@/components/common/landform-lab/math'
import type {WaterState} from '@/components/common/landform-lab/water-types'
import {dressValley} from './landscape'
import {valleyRim,rows,outside,bend} from './valley-rim'
import {bridgeZ,canalHalfWidth,canalX,leveeBank,nose,riverEdge,shoalZ,tipZ} from './headworks'
import {branchEndX,branchEndZ,gateCount,gateLeft,gateRight,gateZ} from './gates'
import {channelLevel,flow,headwater,naturalLevel} from './model'

// +Z 顺流，俯视来水在上，+X 侧为内江。各断面保留天然右岸，另开沙黑总河。
// 渠首相对位置按原理示意，宝瓶口为露天缺口，飞沙堰横跨侧溢通道。
const sections=[
 [-120,-35,-16,-16,4],[-75,-24,-6,-6,10],[-52,-25,-4,-4,13],
 [-38,-26,-3,-3,16],[bridgeZ,-27,-5,1,19],[-9,-28,-6,4.1,22],
 [2,-29,-6.2,4.4,24],[9,-27,-6.6,7,25],[14,-26,-6.6,15,25],
 [19,-25,-6,17.6,24.4],[22,-25,-6,17.8,24.2],[28,-26,-6.6,17.2,27.2],
 [35,-26,-7,18,28],[49,-22,-4,20,29],[72,-19,-2,21,32],[120,-25,-6,11,22]
]
function bank(z:number,i:number){
  let k=1
  while(k<sections.length-1&&z>sections[k]![0]!)k++
  const l=sections[k-1]!,r=sections[k]!
  return T.MathUtils.lerp(l[i]!,r[i]!,clamp((z-l[0]!)/(r[0]!-l[0]!)))
}
export const spillUV=(x:number,z:number)=>[-.88*(x-7)+.475*(z-8),.475*(x-7)+.88*(z-8)] as const
const {max,min,abs,hypot}=Math
export function clearance(x:number,z:number){
  const c=z<=bridgeZ?nose(z):null
  const right=z<gateZ?bank(z,1):riverEdge(z)
  const side=z<tipZ-4?Infinity:abs(x-canalX(z))-canalHalfWidth(z)
  const outer=max(right-x,x-(c?c.x-c.width:z<-9?leveeBank(-1,z):bank(z,2)))
  const inner=max((c?c.x+c.width:z<-9?leveeBank(1,z):bank(z,3))-x,x-bank(z,4))
  const [u,v]=spillUV(x,z)
  const branch=max(abs(v)-6.1,-u-6,u-20)
  return min(side,z<tipZ?max(bank(z,1)-x,x-bank(z,4)):min(outer,inner),branch)
}
const bumps=[
  [-38,-51,22,30,38],[-56,-14,27,36,40],[-84,22,23,45,56],[-44,29,10,29,23],
  [39,-41,29,31,41],[61,-13,32,37,38],[38,2,15,22,31],[32,17,11,10,12],
  [12,22,6.9,8.8,8.4],[46,-86,37,36,39],[-64,-96,32,49,35],[98,-50,28,57,62]
]
function hills(x:number,z:number){
  let relief=0
  for(const b of bumps){
    const radius=hypot((x-b[0]!)/b[3]!, (z-b[1]!)/b[4]!)
    if(radius<1)relief=max(relief,b[2]!*Math.pow(1-radius,1.23))
  }
  return relief
}
function surface(x:number,z:number,d:number){
  const [u,v]=spillUV(x,z)
  const land=noise(x*.35,z*.35)
  const bed=d+(land-.5)*.78
  const grain=fbm(.075*x,.075*z)
  const valley=1.48+(.72*grain+.25*land-.44)*smooth(1,7,d)
  // 外江右岸从山前过渡到冲积平原，给进水闸、分隔堤和渠道留出连续的低地。
  const apron=smooth(-86,-61,z)*smooth(-16,-25,x)*smooth(-53,-40,x)
  const rock=hills(x,z)*(.65+.68*grain+.14*land)*(1-.94*apron)
  const steep=x>7&&z>11&&z<27
  let y=-2.3+3.78*smooth(-3,1,bed)+smooth(-.6,steep?1.7:6,d)*(rock+valley-1.48)
  // 分水点上游的河心浅滩决定低水位绕流、高水位漫滩的可见范围。
  // 砂砾滩位于宽河床内，随水位出露，不随按钮改变滩体高度。
  if(abs(z-shoalZ)<13&&x>-18&&x<-4){
    const dz=(z-shoalZ)/10
    const across=(x+11+.7*dz+.45*Math.sin(5.4*dz))/(4.35-1.6*dz)
    const r=hypot(across,dz)
    const shoal=.98-.52*r*r+.13*(land-.5)+.10*(grain-.5)-3.2*smooth(.91,1.21,r)
    y=max(y,shoal)
  }
  // 分水堤本身有护坡网格，把堤下的原河床压低，避免草滩穿过迎水坡。
  if(z>=tipZ-1&&z<bridgeZ&&abs(x+3)<7){
    const c=nose(z)
    y=min(y,-1.72+3.2*smooth(bridgeZ-5,bridgeZ,z)+3.4*smooth(c.width+.2,c.width+1.6,abs(x-c.x)))
  }
  if(d<0&&x<bank(z,2))y+=.85*smooth(bridgeZ-5,bridgeZ,z)*smooth(0,-6,d)
  // 顶部低矮的飞沙堰接在金刚堤尾与离堆之间。堰下回流河床向外江下倾。
  if(abs(v)<7&&u>-4&&u<8){
    const crest=.23-1.6*smooth(.9,3.8,abs(u))
    y=max(y,crest+.025*land)
  }
  // 离堆靠宝瓶口一侧是切开的岩壁，山顶留出伏龙观所在的缓台。
  if(z>13&&z<31&&x>3&&x<21&&d>.3){
    const radius=hypot((x-11.7)/6.3,(z-21.8)/5.25)
    const shoulder=6.48+.41*grain-.26*smooth(.43,.69,radius)
    const edge=smooth(.3,2.15,d)
    y=T.MathUtils.lerp(y,shoulder,edge*(1-smooth(.47,1.22,radius)))
  }
  if(z>28&&x>3&&x<69&&d>1)y=T.MathUtils.lerp(y,1.48,smooth(28,31,z)*smooth(1,2.6,d))
  // 自流灌溉需要干渠、支渠、田面依次降低。田块和支渠按实际地面以下的基底搭建。
  if(x>24&&z>27){
    const farm=smooth(27.8,29.15,x)*smooth(27.7,29.75,z)*(1-smooth(62.6,65,x))*(1-smooth(49.6,52,z))
    y=T.MathUtils.lerp(y,-1.16,farm)
    if(x<30)y=Math.min(y,-.87+2.9*smooth(.48,1.27,abs(z-30.1)))
  }
  return y
}
export function buildValley(root:T.Group){
  const nx=488,nz=480,grid=new T.PlaneGeometry(244,240,nx,nz).rotateX(-Math.PI/2)
  const p=grid.getAttribute('position'),colors=new T.BufferAttribute(new Float32Array(p.count*3),3)
  const c=new T.Color(),cliff=new T.Color('#927d64'),forest=new T.Color('#478153'),grass=new T.Color('#abc858')
  const cobble=new T.Color('#cdb792'),bankEdge=new T.Color('#e9d4a3')
  const h=new Float32Array(p.count)
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),d=clearance(x,z)
    h[i]=surface(x,z,d);p.setY(i,h[i]!)
  }
  grid.computeVertexNormals()
  const normals=grid.getAttribute('normal')
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),d=clearance(x,z)
    const g=fbm(x*.14,z*.14),f=noise(x*2.9,z*2.9),ny=normals.getY(i)
    c.copy(forest).lerp(grass,smooth(.12,.86,g)*.88)
    if(p.getY(i)>3)c.lerp(forest,.42)
    c.lerp(cliff,smooth(.87,.38,ny+(g-.5)*.32))
    c.lerp(cobble,smooth(1.9,-.4,d+g*.95)).lerp(bankEdge,.45*smooth(1.1,-.1,d))
    if(x>5&&x<30&&z>12&&z<28){
      const face=smooth(.86,.32,ny)*smooth(.4,2,p.getY(i))
      c.lerp(cliff,face*.88).lerp(cobble,.31*face*(.5+.5*Math.sin(p.getY(i)*3.7+g)))
    }
    if(abs(z-shoalZ)<13&&d<-3&&p.getY(i)>-.6){
      c.copy(cobble).lerp(bankEdge,f*.8).lerp(cliff,.36*noise(1.8*x,z))
    }
    c.multiplyScalar(.76+.3*f+.18*g)
    colors.setXYZ(i,c.r,c.g,c.b)
  }
  grid.setAttribute('color',colors)
  const stone=new T.MeshLambertMaterial({vertexColors:true})
  const terrain=new T.Mesh(grid,stone)
  root.add(terrain)
  function sample(heights:Float32Array,x:number,z:number){
    const a=clamp((x+122)*2,0,nx-.0001),b=clamp((z+120)*2,0,nz-.0001)
    const i=Math.floor(a),j=Math.floor(b),k=j*(nx+1)+i,dx=a-i,dz=b-j
    return dx+dz<=1?heights[k]!*(1-dx-dz)+heights[k+1]!*dx+heights[k+nx+1]!*dz:
      heights[k+nx+2]!*(dx+dz-1)+heights[k+1]!*(1-dz)+heights[k+nx+1]!*(1-dx)
  }
  const ground=(x:number,z:number)=>sample(h,x,z)
  // 假设没有渠首，保留两岸山地，只在河谷重建主槽、低滩和相连的山脊。
  // 预先计算两套高程，切换时不重建画布，也不重新分配顶点缓冲。
  const old=grid.clone(),op=old.getAttribute('position'),oc=old.getAttribute('color')
  const dry=new T.Color('#bbac6d'),meadow=new T.Color('#8ea949')
  for(let i=0;i<op.count;i++){
    const x=op.getX(i),z=op.getZ(i)
    const left=bank(z,1),east=bank(z,4)
    // 右岸引水渠和分隔堤只在有工程时存在。还原天然岸坡，也还原河滩的颜色。
    if(z>=tipZ-4&&x<left+8){
      const d=left-x
      const y=surface(x,z,d)
      op.setY(i,y)
      c.copy(grass).lerp(forest,.25+.55*fbm(.14*x,.14*z)).lerp(cobble,smooth(2,-.5,d))
      oc.setXYZ(i,c.r,c.g,c.b)
    }
    if(x<left-1.25||z<tipZ-11){
      // 水面网格覆盖整个谷底，河岸以外不能把封闭洼地误画成河水。
      if(x<left-1.25||x>east+1.25)op.setY(i,max(op.getY(i),1.32))
      continue
    }
    // 从上游峡口逐渐转向外江。下游复原整个田面，不能沿用引水渠的旧高程。
    const inland=T.MathUtils.lerp(east+3,66,smooth(22,27,z))
    const blend=smooth(tipZ-11,tipZ-1,z)*smooth(left+3,left+8,x)*(1-smooth(inland,inland+6,x))
    if(!blend)continue
    const g=fbm(x*.12,z*.12),grain=noise(x*.73,z*.73)
    const right=T.MathUtils.lerp(east,bank(z,2),smooth(tipZ-6,-4,z))+1.19*Math.sin(.18*z)
    const edge=x-right+(g-.5)*2.8
    const bar=.39+g*.56+.1*grain+.13*Math.sin(.41*x+.17*z)
    const bankY=T.MathUtils.lerp(-1.72,bar,smooth(-4,1.65,edge))
    const plain=smooth(4.7,14,edge+1.65*Math.sin(.21*z))
    // 玉垒山与离堆共用山地起伏，以连续山脊连接，避免留下一段宝瓶口凹槽。
    const ridge=smooth(1,0,hypot((x-20.5)/15,(z-20)/10.5))
    const relief=max(hills(x,z),ridge*8.4)*(.65+.68*fbm(.075*x,.075*z)+.14*noise(x*.35,z*.35))
    const y=T.MathUtils.lerp(bankY,1.77+g*.92,plain)+relief*smooth(0,6,edge)
    const height=T.MathUtils.lerp(op.getY(i),y,blend)
    op.setY(i,height)
    c.copy(cobble).lerp(dry,plain).lerp(meadow,smooth(.29,.73,g)*plain)
    c.lerp(forest,smooth(3,7,height)*.82).multiplyScalar(.7+.33*grain+.3*g)
    oc.setXYZ(i,T.MathUtils.lerp(oc.getX(i),c.r,blend),T.MathUtils.lerp(oc.getY(i),c.g,blend),T.MathUtils.lerp(oc.getZ(i),c.b,blend))
  }
  old.computeVertexNormals()
  const oldH=new Float32Array(op.count)
  for(let i=0;i<op.count;i++)oldH[i]=op.getY(i)
  const setBuilt=dressValley(root,ground,clearance,grid,old,(x,z)=>sample(oldH,x,z))
  const setRim=valleyRim(root,grid,old)
  const original=new T.Mesh(old,stone)
  root.add(original)
  const built={value:1},inflow={value:1},time={value:0},gate={value:0},crest={value:0}
  // 改变窄口时将两岸网格一起移动，岩壁不与水面脱节。
  const warp=`
    float dist=position.x-21.;
    float lip=smoothstep(0.,2.8,abs(dist))*(1.-smoothstep(3.6,7.,abs(dist)));
    transformed.x+=sign(dist)*lip*gateShift*(1.-smoothstep(1.5,7.,abs(position.z-21.)));
  `
  stone.onBeforeCompile=s=>{
    s.uniforms.gateShift=gate
    s.fragmentShader='varying vec3 stonePos;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 grain=stonePos.xz+stonePos.y*vec2(.31,1.39);
      float fleck=fract(sin(dot(floor(grain*9.),vec2(11.18,37.81)))*238.27);
      float stria=sin(stonePos.y*3.1+sin(grain.y*1.8)+sin(grain.x));
      float fade=1.-smoothstep(.03,.18,length(fwidth(grain)));
      diffuseColor.rgb*=1.+fade*(fleck-.5)*.17+.049*stria;
    `)
    s.vertexShader='varying vec3 stonePos;\n'+s.vertexShader.replace('#include <project_vertex>', 'stonePos=transformed;\n#include <project_vertex>')
    s.vertexShader='uniform float gateShift;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+warp)
  }
  // 水面与河床共用岸线。随水位改变露出砾滩，以深浅设色，动态表现贴岸水纹。
  const plane=new T.PlaneGeometry(80,240,160,480+2*rows).rotateX(-Math.PI/2)
  const a=plane.getAttribute('position'),depth=new T.BufferAttribute(new Float32Array(a.count),1)
  const undisturbed=new T.BufferAttribute(new Float32Array(a.count),1)
  for(let i=0;i<a.count;i++){
    const row=Math.floor(i/161)-240-rows
    const z=Math.sign(row)*(abs(row)<=240?abs(row)*.5:120+outside(abs(row)-240))
    const x=a.getX(i)
    depth.setX(i,ground(x,z))
    undisturbed.setX(i,sample(oldH,x,z))
    a.setXYZ(i,x+bend(x,z),0,z)
  }
  plane.setAttribute('bed',depth)
  plane.setAttribute('oldBed',undisturbed)
  const blue=new T.MeshBasicMaterial({color:'#109ea9',transparent:true})
  blue.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{engineered:built,tick:time,gateShift:gate,weirHead:crest,inflow})
    const vars='uniform float engineered,tick,gateShift,weirHead,inflow; varying vec3 river; varying float depthHere;\n'
    s.vertexShader=vars+'attribute float bed,oldBed;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      ${warp}
      vec2 d=position.xz-vec2(7.,8.);
      vec2 uvw=vec2(dot(d,vec2(-.88,.475)),dot(d,vec2(.475,.88)));
      float reach=1.-smoothstep(5.,6.4,abs(uvw.y));
      float local=engineered*reach*smoothstep(-5.,-1.,uvw.x)*(1.-smoothstep(11.,17.,uvw.x));
      depthHere=transformed.y-mix(oldBed,bed,engineered);
      river=vec3(position.xz,local);`)
    s.fragmentShader=vars+`
      vec2 ripples(float x,float along){
        float f=sin(2.8*x+along*.5+1.6*sin(along*.87))+sin(x*4.3+along*.83);
        return vec2(f,sin(2.9*along+f*1.3)+sin(4.1*x+along*.85));
      }
    `+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 d=river.xy-vec2(7.,8.);
      float u=dot(d,vec2(-.88,.475));
      float v=dot(d,vec2(.475,.88));
      float spill=step(.355,weirHead)*river.z;
      // 水纹相位沿河道前进，侧溢段沿堰面法向流向外江。
      float along=u-tick*2.35;
      vec2 waves=mix(ripples(river.x,river.y-tick*2.35),ripples(v,along),spill);
      float f=waves.x,r=waves.y;
      float deep=smoothstep(.05,2.7,depthHere+f*.18);
      vec3 waterColor=mix(vec3(.18,.71,.56),vec3(.019,.30,.31),deep);
      float white=(1.-smoothstep(.03,.41,depthHere+.06*r))*mix(.32,1.,engineered);
      float amount=clamp((weirHead-.39)/.378,0.,1.);
      float foam=spill*smoothstep(.91,1.65,u)*(1.-smoothstep(1.8+amount,3.5+4.*amount,u));
      foam*=.45+.75*sqrt(amount);
      float lip=spill*(1.-smoothstep(.77,1.33,abs(u)));
      // 鱼嘴堤头两侧的碎浪沿护坡下移，靠近桥台逐渐平息。
      float t=clamp((river.y-(${tipZ.toFixed(1)}))/19.,0.,1.);
      float head=abs(river.x+4.8-2.8*t*(.53+.47*t));
      float flank=head-1.58*sqrt(1.-pow(1.-t,12.))-1.42*t;
      float bow=engineered*smoothstep(0.,.16,t)*(1.-smoothstep(.32,.85,t));
      float wake=bow*(1.-smoothstep(.1,1.26,abs(flank-.19+.15*f)));
      white+=wake*(.42+.2*r+.15*sin(8.*river.y-13.*tick+f));
      // 每个开启的孔下游各有一股短尾流，斜接的两孔进水闸单独求出水位置。
      vec2 g=river.xy-vec2(${gateLeft},${gateZ.toFixed(1)});
      float reachWidth=g.x<0.?${(branchEndX-gateLeft).toFixed(3)}:${(gateRight-gateLeft).toFixed(3)};
      float offset=g.x/reachWidth;
      float run=g.y-(g.x<0.?${(branchEndZ-gateZ).toFixed(1)}*offset:0.);
      if(engineered>.5&&offset<1.&&run>0.&&run<9.){
        float bore=abs(fract(offset*(g.x<0.?2.:${gateCount.toFixed(1)}))-.5);
        float jet=1.-smoothstep(.12,.47,bore+.04*f);
        white+=jet*smoothstep(.6,1.6,run)*(1.-smoothstep(1.7,4.+4.*inflow,run))
          *(.24+.32*inflow+.11*r+.07*f);
      }
      diffuseColor.a=1.-(.72-.24*amount)*lip;
      float spray=.43+.14*r+.11*f;
      if(foam>0.){
        vec2 p=vec2(14.*v,9.*along);
        spray+=.15*sin(p.y+sin(p.x*1.5)+cos(p.x))+.09*sin(p.x*3.1+sin(p.y*4.));
      }
      diffuseColor.rgb=mix(waterColor*(1.+.048*f),vec3(.88,.99,1.),clamp(.68*white+.12*smoothstep(1.67,2.,r)+foam*spray,0.,1.));
    `)
  }
  const river=new T.Mesh(plane,blue)
  river.renderOrder=-1
  root.add(river)
  const mix=T.MathUtils.lerp
  let lastTime=0,lastKey=-1
  let upstream=0,naturalTail=0,inside=0,outsideHead=0,outerTail=0,intake=0
  // 相对水位仅作教学示意。上游由来水决定，宝瓶口的壅水主要发生在内江。
  // 越堰后水面向外江降低，田间支渠低于取水口。示踪粒子共用这套高程。
  function waterAt(x:number,z:number){
    if(!built.value)return mix(upstream,naturalTail,smooth(tipZ-2,bridgeZ-1,z))
    if(z<=tipZ+2)return upstream
    const inner=mix(inside,intake,smooth(14,24,z))
    // 沙黑总河在飞沙堰上游已引走，不跟着越堰回流量涨落。
    const canal=z>bridgeZ&&x<riverEdge(z)&&x<canalX(z)+canalHalfWidth(z)+1.25
    const outer=canal?outsideHead-.0017*Math.min(152,z-bridgeZ):mix(outsideHead,outerTail,smooth(12,22,z))
    let y=mix(upstream,mix(outer,inner,smooth(-5,2,x)),smooth(tipZ+2,bridgeZ+1,z))
    if(z>-3&&z<25&&x>-13&&x<16){
      const [u,v]=spillUV(x,z)
      const spillway=smooth(-5,-1,u)*(1-smooth(13,17,u))*(1-smooth(5.8,8,abs(v)))
      y=mix(y,mix(crest.value,outer,smooth(.9,14,u)),spillway)
    }
    if(x>26&&z>27){
      const farm=smooth(27,29.5,z)*(1-smooth(50,54,z))
      y=mix(y,channelLevel(x,z),farm*smooth(26+2.45*smooth(31,34,z),29.,x))
      y=mix(y,-1.36,farm*smooth(29.5,30,x))
    }
    return y
  }
  const animate=(s:WaterState,t:number)=>{
    time.value+=max(0,t-lastTime)*(.8+.2*s.source)
    lastTime=t
    const q=flow(s.source,s.condition)
    const key=s.source*4+(s.built?s.condition:3)
    if(lastKey!==key){
      lastKey=key
      built.value=s.built?1:0
      setBuilt(s.built);setRim(s.built);terrain.visible=s.built;original.visible=!s.built
      gate.value=s.built?(s.condition-1)*1.34:0
      upstream=headwater[s.source]!
      inflow.value=q.total/180
      naturalTail=naturalLevel[s.source]!
      crest.value=q.spill>0?.39+q.spill*.009:[-.23,.16,.26][s.source]!
      inside=crest.value+(q.spill>0?.033:0)
      outsideHead=[-.36,-.24,-.02][s.source]!
      outerTail=outsideHead-.12+q.spill*.0025
      intake=-.31+(q.intake-26)*.012
      for(let i=0;i<a.count;i++)a.setY(i,waterAt(a.getX(i),a.getZ(i)))
      a.needsUpdate=true
    }
    return {waterAt,weir:crest.value,flow:q}
  }
  return Object.assign(animate,{ground:(x:number,z:number)=>sample(built.value?h:oldH,x,z)})
}
