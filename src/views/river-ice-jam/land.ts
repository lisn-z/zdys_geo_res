import * as T from 'three'
import type {IceState} from './model'
import {bedWater,center,width,ground,cutBank,valleyAxis,stations,channelX} from './terrain'
import {settlement} from './land-village'
import {instance,randomizer,willows} from './land-trees'

const {min,max,abs,sin,cos,floor}=Math
function smooth(a:number,b:number,x:number){
  const t=max(0,min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
function ridge(x:number,z:number){
  function f(i:number,j:number){const q=sin(17.13*i+j*347.72)*31212.43;return q-floor(q)}
  const i=floor(x),j=floor(z),u=smooth(0,1,x-i),v=smooth(0,1,z-j)
  const a=f(i,j)*(1-u)+f(i+1,j)*u,b=f(i,j+1)*(1-u)+f(i+1,j+1)*u
  return 1-abs(1-2*(a*(1-v)+b*v))
}
function highland(x:number,z:number){
  const y=ground(x,z)
  // Keep the riverbed, the floodplain and the settlement on the common DEM.
  if(y<16)return y
  const w=smooth(16,43,y)
  const bend=.43*z+x+4*sin(x*.157)
  const fold=ridge(bend*.061,z*.043),ravine=ridge(.127*bend,z*.08)
  const rough=18*fold+7*ravine+2.1*ridge(.23*x,.29*z)-8
  const d=abs(x-center(z))
  const radius=Math.hypot(x,z)
  const warp=x+10*sin(z*.044)+7*sin(.057*x+.03*z)
  const spur=ridge(.014*warp,.012*z+.004*warp)
  const crest=ridge(.032*warp+.014*z,.025*z)
  const far=20+8*sin(warp*.029-z*.022)+22*spur+8*crest+rough*.5
  const near=y+w*rough*.68
  const transition=smooth(32,73,d)
  const base=near*(1-transition)+(14+9*spur+4*crest+rough*.28)*transition
  const snowy=smooth(29,89,d)*smooth(76,147,radius)
  return base*(1-snowy)+far*snowy
}

// 相机采用渲染网格上的三角形插值，包含真实坡面、远山和局部沟槽。
const xs=valleyAxis(42),zs=stations,cols=xs.length
const heights=new Float32Array(cols*zs.length)
zs.forEach((z,j)=>xs.forEach((x,i)=>{heights[j*cols+i]=highland(x,z)}))
function interval(axis:number[],coord:number){
  let low=0,high=axis.length-1
  while(high-low>1){
    const mid=(low+high)>>1
    if(axis[mid]!<=coord)low=mid
    else high=mid
  }
  return low
}
export function terrainHeight(x:number,z:number){
  const i=interval(xs,x),j=interval(zs,z),k=j*cols+i
  const u=(x-xs[i]!)/(xs[i+1]!-xs[i]!),v=(z-zs[j]!)/(zs[j+1]!-zs[j]!)
  return heights[k]!*(1-max(u,v))+heights[k+cols+1]!*min(u,v)+heights[k+(v>u?cols:1)]!*abs(v-u)
}

function slopes(root:T.Group){
  const points:number[]=[],grad:number[]=[],ix:number[]=[]
  const cuts:{k:number,natural:number,open:number}[]=[]
  for(let j=0;j<zs.length;j++){
    const z=zs[j]!,cx=center(z),w=width(z)
    for(let i=0;i<xs.length;i++){
      const x=xs[i]!,k=j*cols+i
      const natural=heights[k]!,open=cutBank(x,z,natural)
      if(natural!==open)cuts.push({k,natural,open})
      points.push(x,natural,z)
      grad.push(abs(x-cx)-w,bedWater(z))
      if(i&&j)ix.push(k-cols-1,k-1,k,k-cols-1,k,k-cols)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('bank',new T.Float32BufferAttribute(grad,2))
  g.setIndex(ix);g.computeVertexNormals()
  const m=new T.MeshLambertMaterial()
  const snow={value:.52},contrast={value:0}
  m.onBeforeCompile=shader=>{
    shader.uniforms.snow=snow
    shader.uniforms.contrast=contrast
    const header='varying vec3 site;varying vec3 shadeZone;varying vec3 slopeNormal;\n'
    shader.vertexShader=header+'attribute vec2 bank;\n'+shader.vertexShader.replace('#include <begin_vertex>',
       '#include <begin_vertex>\nsite=position;shadeZone=vec3(bank,normal.y);slopeNormal=normal;')
    shader.fragmentShader=header+`
      uniform float snow,contrast;
      float fleck(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float snowField(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(fleck(i),fleck(i+vec2(1.,0.)),f.x),mix(fleck(i+vec2(0.,1.)),fleck(i+1.),f.x),f.y);
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p=site.xz+vec2(.21,-.46)*site.y;
      float broad=snowField(p*.21);
      float crag=snowField(p*.86+.41*broad);
      float rock=snowField(vec2(p.x*.48+p.y*.23,site.y*3.27+crag));
      float speck=snowField(p*4.3);
      float nearDetail=1.-smoothstep(.06,.35,fwidth(site.z)+fwidth(site.x));
      float gravel=mix(.5,snowField(p*11.7),nearDetail);
      float altitude=site.y-shadeZone.y;
      float incline=shadeZone.z;
      vec3 dry=mix(vec3(.165,.143,.059),vec3(.67,.474,.187),.74*broad+.26*crag);
      vec3 stone=mix(vec3(.042,.081,.159),vec3(.375,.35,.339),.74*rock+.26*speck);
      vec3 base=mix(stone,dry,smoothstep(.54,.87,incline)*(1.-smoothstep(13.,43.,altitude)));
      base=mix(base,vec3(.38,.285,.201),1.-smoothstep(-.3,2.,shadeZone.x));
      float dust=.36*broad+.28*crag+.19*speck+.11*rock+.06*gravel;
      float localSnow=clamp(snow+contrast*(2.*smoothstep(-24.,24.,site.z)-1.),0.,1.);
      float frost=mix(localSnow,1.,smoothstep(21.,43.,altitude));
      float drift=smoothstep(.79,1.22,.75*frost+dust+.12*incline);
      drift*=smoothstep(.15,1.5,shadeZone.x)*smoothstep(.28,.86,incline+.18*speck);
      vec3 white=mix(vec3(.172,.35,.545),vec3(.947,.974,.998),smoothstep(.39,1.,.71*incline+.29*crag));
      vec3 groundTone=mix(base,white,drift);
      // 暖光落在脊顶，背坡保留反射的天光。
      vec3 hillside=normalize(slopeNormal);
      float sunlight=smoothstep(.32,.76,dot(hillside,normalize(vec3(-.77,.76,.39))));
      groundTone*=mix(vec3(.56,.79,1.1),vec3(1.07,1.03,.95),sunlight);
      diffuseColor.rgb=groundTone*(.855+.212*speck+.07*gravel);
    `)
  }
  const land=new T.Mesh(g,m);land.name='冬季河床、低滩与雪岭';land.receiveShadow=true;land.castShadow=true;root.add(land)
  const pos=g.getAttribute('position')
  let open=false,shape:IceState['channel']='narrow'
  return (v:IceState)=>{
    snow.value=v.snow
    contrast.value=v.winterIce?(v.downTemp-v.upTemp)*.048:0
    if(open===(v.defense==='divert')&&shape===v.channel)return
    if(shape!==v.channel){
      shape=v.channel
      for(let j=0;j<zs.length;j++){
        const z=zs[j]!
        if(z<=-55||z>=17)continue
        for(let i=0;i<cols;i++)pos.setX(j*cols+i,channelX(xs[i]!,z,shape))
      }
    }
    open=v.defense==='divert'
    // 只在切换工程时开挖或还原进水渠，不在每帧重建地形。
    for(const cut of cuts)pos.setY(cut.k,open?cut.open:cut.natural)
    pos.needsUpdate=true
    g.computeVertexNormals()
  }
}

// 三层错落的枝盘和覆雪共用一个轮廓。两个批次绘制整片山林。
function spruce(snow:boolean){
  const vertices:number[]=[],indices:number[]=[]
  for(let level=0;level<3;level++){
    const top=vertices.length/3,base=level*.32
    vertices.push(.05*level,base+.76+(snow?.053:0),-.03*level)
    vertices.push(0,base+(snow?.09:-.24),0)
    for(let j=0;j<8;j++){
      const angle=j*Math.PI/4+level*2.31
      const radius=(1-.183*level)*(j%2?.77:1)*(snow?.81:1)
      const y=base+.053*sin(j*5+level*1.7)+(snow?.194:0)
      vertices.push(radius*sin(angle),y,radius*cos(angle))
      const a=top+2+j,b=top+2+(j+1)%8
      indices.push(a,b,top,b,a,top+1)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.setIndex(indices);g.computeVertexNormals()
  return g
}

function grove(root:T.Group){
  const rand=randomizer(1767)
  const tree=instance(root,spruce(false),5300),cap=instance(root,spruce(true),5300,false)
  const color=new T.Color(),light=new T.Color(0xf5fbff)
  const stone=instance(root,new T.DodecahedronGeometry(1),750)
  for(let i=0;i<16000;i++){
    const z=rand()*206-103,d=6+rand()*64,dir=rand()<.5?-1:1,x=center(z)+dir*(width(z)+d)
    if(dir>0&&z>12&&z<57&&d<31||dir<0&&z>10&&z<61&&d<42)continue
    if(rand()>.41+.26*sin(.28*x+.26*z)+.32*cos(.61*z))continue
    const y=terrainHeight(x,z)
    if(y>36||y>19&&rand()<.32)continue
    const h=(.65+1.8*rand())*(.97+.31*smooth(8,29,y))
    if(abs(highland(x+.5,z)-highland(x-.5,z))>1.8||abs(highland(x,z+.5)-highland(x,z-.5))>1.77)continue
    const r=h*(.30+.16*rand()),angle=i*2.4
    const a=[0x235351,0x335541,0x436049,0x194752,0x264941][i%5]!
    tree.at(x,y,z,r,h,r,a,angle)
    cap.at(x,y,z,r,h,r,i%2?0xd3ebfe:0xbad8e8,angle)
  }
  for(let i=0;i<760;i++){
    const z=rand()*185-92,d=rand()*2.6-.61,dir=rand()<.5?-1:1
    if(dir>0&&z>16&&z<54||dir<0&&z>26&&z<38)continue
    const x=center(z)+dir*(width(z)+d),r=.05+rand()**3*.46
    stone.at(x,ground(x,z),z,r,.57*r,.72*r,rand()>.5?0xb2a393:0x776c62,rand()*3)
  }
  return (snow:number)=>{
    color.setHex(0x33554d).lerp(light,smooth(.12,1,snow))
    cap.mesh.material.color.copy(color)
  }
}
export function land(root:T.Group){
  const forest=new T.Group()
  root.add(forest)
  const hill=slopes(root),village=settlement(root),woods=grove(forest)
  willows(forest)
  // 树、岸石等随横断面一起平移，原坐标只保存一次，反复切换不会累积误差。
  const shift:((c:IceState['channel'])=>void)[]=[]
  for(const obj of forest.children){
    if(!(obj instanceof T.Mesh||obj instanceof T.LineSegments))continue
    const litter=obj instanceof T.InstancedMesh
    const points=litter?obj.instanceMatrix:obj.geometry.getAttribute('position')
    const count=litter?obj.count:points.count, stride=litter?16:3, start=litter?12:0
    const original=Float32Array.from({length:count},(_,i)=>points.array[i*stride+start]!)
    shift.push(shape=>{
      for(let i=0;i<count;i++){
        const j=i*stride+start,z=points.array[j+2]!
        if(z>-55&&z<17)points.array[j]=channelX(original[i]!,z,shape)
      }
      points.needsUpdate=true
      if(litter)obj.computeBoundingSphere()
      else obj.geometry.computeBoundingSphere()
    })
  }
  let channel:IceState['channel']='narrow'
  return (v:IceState,_t:number)=>{
    if(v.channel!==channel){
      channel=v.channel
      for(const update of shift)update(channel)
    }
    hill(v);village(v.snow);woods(v.snow)
  }
}
