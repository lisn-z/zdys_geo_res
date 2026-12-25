import * as T from 'three'
import {height,step,mix,creek,yellow as middleYellow} from './middle-land'
import {grade,yang,yellow as eastYellow} from './east-land'
import {canopy,leaves} from './groves'

const {sin,cos,abs,max,min,floor}=Math
const hash=(x:number,z:number)=>{
  const n=sin(x*117.7+z*317.41)*43125.975
  return n-floor(n)
}
function noise(x:number,z:number){
  const i=floor(x),j=floor(z),u=step(i,i+1,x),v=step(j,j+1,z)
  return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v)
}
const ridge=(x:number,z:number)=>1-abs(2*noise(x,z)-1)
const rim=(mid:boolean)=>mid?100:99
const riverZ=(mid:boolean,upper:boolean,x:number)=>{
  const d=abs(x)-rim(mid)
  const near=mid?(upper?middleYellow:creek):(upper?eastYellow:yang)
  const center=mid?(upper?-45:-5):(upper?-50:81)
  return mix(near(x),center+(sin(.042*x)*6.6+sin(.016*x)*6.3)*(mid||upper?1:.53),step(0,94,d))
}
const riverLevel=(mid:boolean,upper:boolean)=>mid?(upper?8:2):(upper?16.8:.8)
const riverWidth=(mid:boolean,upper:boolean,x:number)=>{
  const w=mid?(upper?8:4.6):(upper?6.1:7.6)
  return w*(1+step(0,62,abs(x)-rim(mid))*(.17+.12*cos(.079*x)))
}

// 核心区保留教学模型的精确高程。沿岸续接河床和滩地，平原外再升起多层山脊。
export function outerHeight(x:number,z:number,mid:boolean){
  const r=rim(mid),outside=max(abs(x),abs(z))-r
  const side=abs(x)>r
  const dist=Math.hypot(x,z)
  const detail=noise(x*.087,z*.087)
  const plain=(mid?11.1:mix(14.2,1.8,step(-30,61,z)))+detail*.83+noise(x*.027,z*.027)*2.4
  const rolling=step(3,54,outside)*(mid?9:3.6)*ridge(.019*x,.025*z)
  const ridgeA=ridge(.009*x+1.41,.008*z+3.35)
  const ridgeB=ridge(.027*x,.03*z)
  const slope=step(mid?126:174,mid?249:295,dist+51*noise(.023*x,.023*z)-19)
  const valley=step(0,68,outside)*slope*(mid?.32:.22)
  const far=step(220,390,dist)
  const bulk=noise(x*.006+5.4,z*.008+8.52)
  const rock=(13+64*bulk+54*ridgeA+27*ridgeB+9*detail)*(1+far*.39)
  let land=plain+rolling+valley*rock*(.37+.58*ridgeA+.38*bulk)
  if(side&&abs(z)<115){
    for(const upper of [false,true]){
      const w=riverWidth(mid,upper,x),dy=abs(z-riverZ(mid,upper,x))/w
      if(dy>3.8)continue
      const water=riverLevel(mid,upper),lip=water+1.25+detail*.8
      const bank=mix(water-2.1,lip,step(.35,1.32,dy))
      land=mix(bank,max(land,lip),step(1.22,3.8,dy))
    }
  }
  if(outside<23){
    const a=T.MathUtils.clamp(x,-r,r),b=T.MathUtils.clamp(z,-r,r)
    const edge=mid?height(a,b):grade(a,b)
    land=mix(edge,land,step(0,23,outside))
  }
  return land
}

// 越远的网格越稀。内边沿严格复用原模型的采样坐标，避免接缝露天空。
function coordinates(r:number){
  const outer:number[]=[]
  for(let d=0;d<960;){
    d+=d<12?1:d<50?2.5:d<118?5:d<224?11:d<440?23:47
    outer.push(r+d)
  }
  const axis=outer.map(x=>-x).reverse()
  for(let i=-r;i<=r;i++)axis.push(i)
  return axis.concat(outer)
}
function connectRivers(root:T.Group,mid:boolean,water:(upper:boolean)=>T.Material){
  const r=rim(mid)
  for(const upper of [false,true]){
    const xyz:number[]=[],ids:number[]=[],y=riverLevel(mid,upper)
    for(const dir of [-1,1]){
      for(let d=0;d<=920;d+=d<200?1:2){
        const x=dir*(r+d),z=riverZ(mid,upper,x)
        const w=riverWidth(mid,upper,x)*1.56,b=xyz.length/3
        xyz.push(x,y,z-w,x,y,z+w)
        if(d>0)ids.push(b-2,b-1,b,b,b-1,b+1)
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    if(!mid){
      const tint=new T.Color(upper?0xc69953:0x258eaa)
      const colors=new Float32Array(xyz.length)
      for(let k=0;k<colors.length;k+=3)tint.toArray(colors,k)
      g.setAttribute('color',new T.BufferAttribute(colors,3))
    }
    g.setIndex(ids)
    const river=new T.Mesh(g,water(upper))
    river.name=upper?'黄河远景':mid?'山前河谷远景':'长江远景'
    root.add(river)
  }
}

function woodlands(root:T.Group,mid:boolean,ground:(x:number,z:number)=>number){
  const rimSize=rim(mid),size=mid?1620:820
  const trees=new T.InstancedMesh(canopy(),leaves(),size)
  trees.name=mid?'丘陵林冠':'田间防护林'
  const matrix=new T.Matrix4(),scale=new T.Vector3(),color=new T.Color(),leaf=new T.Color(0x90ae46)
  let seed=254917,count=0
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  for(let i=0;i<3000&&count<size;i++){
    const d=rand()**2*115,r=rimSize+d
    const side=rand()<.5?1:-1
    const a=side*r,b=(rand()-.5)*r*2
    const row=rand()<.5
    const X=row?a:b,Z=row?b:a
    if(!mid&&abs(X)<45&&Z<0&&d<17&&rand()<.42)continue
    if(rand()<step(34,112,d)*.72)continue
    const spread=1+d*.003
    const group=(mid?4:2)+rand()*(mid?6:4)
    for(let j=0;j<group&&count<size;j++){
      const x=X+(rand()-.5)*7*spread,z=Z+(rand()-.5)*6*spread
      if(max(abs(x),abs(z))<rimSize+.12)continue
      if(abs(x)>rimSize&&[true,false].some(upper=>abs(z-riverZ(mid,upper,x))<riverWidth(mid,upper,x)*1.23))continue
      const h=ground(x,z),w=(.89+rand()*.79)*spread*(mid?1.06:.86)
      const tall=w*(.92+rand()*.46)
      matrix.makeRotationY(rand()*6.28).scale(scale.set(w,tall,w)).setPosition(x,h+tall*.34,z)
      trees.setMatrixAt(count,matrix)
      color.setHex(0x22634b).lerp(leaf,rand()*.85).multiplyScalar(1-.35*step(15,64,h))
      trees.setColorAt(count++,color)
    }
  }
  trees.count=count
  root.add(trees)
}

export function landscape(root:T.Group,mid:boolean,water:(upper:boolean)=>T.Material){
  const r=rim(mid),axis=coordinates(r),n=axis.length
  const points:number[]=[],ids:number[]=[],colors:number[]=[]
  const map=new Int32Array(n*n)
  const shade=new T.Color(),meadow=new T.Color(mid?0xa9c963:0xacc965),wood=new T.Color(mid?0x377852:0x477f53)
  const stone=new T.Color(0x80949c),highland=new T.Color(0x527b83),bank=new T.Color(0xd5b882)
  function vertex(x:number,z:number){
    const y=outerHeight(x,z,mid),k=points.length/3
    const variation=noise(x*.041+.5,z*.041)
    shade.copy(meadow).lerp(wood,.14+.81*variation)
    if(!mid&&y<20){
      const i=floor(x/10),j=floor((z+sin(i)*4)/9)
      shade.lerp(meadow,hash(i,j)*.83)
    }
    shade.lerp(highland,step(18,47,y)*.93).lerp(stone,step(38,88,y)*.83)
    if(abs(x)>=r){
      for(const upper of [false,true]){
        const d=abs(z-riverZ(mid,upper,x))/riverWidth(mid,upper,x)
        shade.lerp(bank,(1-step(.87,1.4,d))*.93)
      }
    }
    shade.multiplyScalar(.83+.22*hash(x,z))
    points.push(x,y,z)
    colors.push(shade.r,shade.g,shade.b)
    return k
  }
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=axis[i]!,z=axis[j]!
    if(max(abs(x),abs(z))>=r)map[j*n+i]=vertex(x,z)
  }
  for(let j=0;j<n-1;j++)for(let i=0;i<n-1;i++){
    const x=axis[i]!,z=axis[j]!,X=axis[i+1]!,Z=axis[j+1]!
    if(x>=-r&&X<=r&&z>=-r&&Z<=r)continue
    const a=j*n+i
    const p=map[a]!,q=map[a+n]!,u=map[a+1]!,v=map[a+n+1]!
    // 中线块体边沿每半个单位有一个顶点，首排三角形补齐这些中点。
    if(mid&&x===r&&z>=-r&&Z<=r){
      const m=vertex(x,z+.5);ids.push(p,m,u,m,q,u)
    }else if(mid&&z===r&&x>=-r&&X<=r){
      const m=vertex(x+.5,z);ids.push(p,q,m,m,q,u)
    }else ids.push(p,q,u)
    if(mid&&X===-r&&z>=-r&&Z<=r){
      const m=vertex(X,z+.5);ids.push(q,v,m,q,m,u)
    }else if(mid&&Z===-r&&x>=-r&&X<=r){
      const m=vertex(x+.5,Z);ids.push(q,m,u,m,v,u)
    }else ids.push(q,v,u)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(ids);g.computeVertexNormals()
  const mat=new T.MeshLambertMaterial({vertexColors:true})
  mat.onBeforeCompile=p=>{
    p.vertexShader='varying vec3 land; varying float slope;\n'+p.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nland=position;slope=normal.y;')
    p.fragmentShader='varying vec3 land; varying float slope;\n'+p.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float rock=1.-smoothstep(.52,.82,slope);
      float ledge=.91+.09*sin(land.y*1.4+land.x*.12+.7*sin(land.z*.42));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.29,.35,.37)*ledge,.62*rock);
      float grains=sin(dot(land.xz,vec2(.45,.72))+sin(land.x*.57)+sin(land.z*.74));
      diffuseColor.rgb*=1.+.053*grains;
      #ifdef EAST_PLAIN
        vec2 cell=vec2(land.x/7.,(land.z+mod(floor(land.x/7.)*73.,8.))/6.);
        float field=fract(sin(dot(floor(cell),vec2(57.,9.)))*728.36);
        vec3 crop=mix(vec3(.14,.31,.096),vec3(.64,.55,.145),smoothstep(.12,.98,field));
        float mixIn=smoothstep(94.,140.,abs(land.x))*(1.-smoothstep(168.,230.,abs(land.x)));
        float dist=max(abs(land.x),abs(land.z));
        crop=mix(crop,vec3(.13,.29,.112),smoothstep(39.,54.,abs(land.x))*(1.-mixIn)*.86);
        float bed=min(abs(land.z+50.),abs(land.z-81.));
        vec2 edge=abs(fract(cell+.5)-.5);
        float ridge=min(edge.x,edge.y);
        crop*=.75+.25*smoothstep(.0,.03,ridge);
        crop*=1.+.058*sin(land.x*14.)*(1.-smoothstep(.03,.5,fwidth(land.x)));
        diffuseColor.rgb=mix(diffuseColor.rgb,crop,.91*(1.-smoothstep(157.,250.,dist))*smoothstep(8.,19.,bed));
      #endif
    `)
  }
  if(!mid)mat.defines={EAST_PLAIN:1}
  const hills=new T.Mesh(g,mat)
  hills.name=mid?'汉江丘陵与山前平原':'江淮平原与远山'
  root.add(hills)
  // 远景地表网格随距离变疏，树根按所在三角形插值，避免直接采样噪声导致离地。
  function cell(p:number){
    let lo=0,hi=n-1
    while(hi-lo>1){
      const m=(lo+hi)>>1
      if(axis[m]!>p)hi=m
      else lo=m
    }
    return lo
  }
  woodlands(root,mid,(x,z)=>{
    const i=cell(x),j=cell(z),a=j*n+i
    const u=(x-axis[i]!)/(axis[i+1]!-axis[i]!),v=(z-axis[j]!)/(axis[j+1]!-axis[j]!)
    const h=(k:number)=>points[map[k]!*3+1]!
    return u+v<1?h(a)*(1-u-v)+h(a+1)*u+h(a+n)*v:
      h(a+n+1)*(u+v-1)+h(a+n)*(1-u)+h(a+1)*(1-v)
  })
  connectRivers(root,mid,water)
}
