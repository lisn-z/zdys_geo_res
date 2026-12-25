import * as THREE from 'three'
import { clamp, fbm, noise, smooth } from '@/components/common/landform-lab/math'
import { type Setting, type Profile, type Cover, locate, profile, tianchiAltitude } from './belts'
import { plantForest } from './forest'

const {abs,hypot,max,min,sin,cos,pow,round,floor}=Math
const radius=160, n=400, step=radius*2/n, pitch=n+1
const ridge=(x:number,z:number)=>1-abs(noise(x,z)*2-1)
const upland=(x:number,z:number,rx:number,rz:number,fall:number)=>
  pow(max(0,1-hypot(x/rx,z/rz)),fall)
const tints:Record<Cover,string[]>={
  desert:['#baa061','#e7c279'],steppe:['#85923f','#c6cb5a'],mixed:['#346638','#89ad43'],
  conifer:['#204b42','#629144'],birch:['#547940','#c5c657'],meadow:['#699f49','#c2d966'],
  tundra:['#7e734a','#c4a462'],rock:['#505769','#948c7c'],snow:['#bad7ef','#fffdf3']
}
const colors=Object.fromEntries(Object.entries(tints).map(([k,v])=>[k,v.map(c=>new THREE.Color(c))])) as Record<Cover,[THREE.Color,THREE.Color]>

// 用不同尺度的切沟和相交山脊构成山体。主剖面穿过 x=0，保持连续，便于沿坡定位。
function relief(x:number,z:number,caldera:boolean){
  const d=hypot(x,z)
  const rough=fbm(x*.07+18,z*.07)-.5
  const warp=(noise(x*.043,z*.043)-.5)*9+rough*6
  const u=x+warp,v=z+(noise(12+x*.031,z*.038)-.5)*8
  if(caldera){
    const r=hypot(u*.96,v)
    const rim=.86+.14*noise(x*.075,z*.075)
    const cone=pow(clamp(1-max(0,r-12)/97),1.76)
    const folds=sin(17*Math.atan2(x,z)+rough*2+d*.06)*.027*smooth(4,26,d)
    return max(0,cone*(rim+folds+rough*.12)-.42*smooth(12,5,r)+.1*upland(u-43,v+16,34,46,1.4))
  }
  const t=Math.atan2(x,z)
  const ribs=(.55*sin(t*11+rough*1.3+d*.062)+.2*sin(t*19+d*.048)+.11*cos(t*32+rough))
  const spine=1-.12*smooth(0,10,abs(x))*(.6+.4*sin(z*.26))
  const face=pow(clamp(1-hypot(x*.85,z)/96),1.36)*spine
  const jagged=.115*(ridge(u*.057,v*.058)-.55)+.095*(ridge(x*.15,z*.15)-.5)+.035*rough
  const shoulders=max(.88*upland(u+36,v+12,58,83,1.5),
    .73*upland(u-36,v+8,61,68,1.5),.89*upland(u-20,v+27,62,76,1.3),
    .57*upland(u+48,v-21,46,56,1.54),.56*upland(u-52,v-18,38,64,1.4))
  // 两侧向外延伸起伏的支脊，中央南北测线仍按同一个山峰和高度基准取样。
  const outlier=max(.65*upland(u+82,v-6,59,78,1.35),.56*upland(u-76,v+11,67,86,1.32))
  const spur=smooth(27,69,abs(x))*(.47+.49*ridge(x*.038+z*.014,z*.032))*outlier
  const y=max(shoulders,spur,face*(1+smooth(2,23,abs(x))*.235*ribs))
  const steep=y*(1+jagged*smooth(0,10,abs(x)))+.026*rough*smooth(0,12,abs(x))*smooth(.01,.09,y)
  return clamp(steep,0,1-.05*smooth(0,23,d))
}
const ridgeWeight=(x:number,z:number)=>smooth(-.35,.35,z/max(1,hypot(x,z)))
function along(p:Profile,a:number){
  return (a-p.foot)/(p.top-p.foot)
}
// 岩石噪声与山体条件无关，避免每次换山重复生成。
let texturePixels:Uint8Array<ArrayBuffer>|undefined
function rockPixels(){
  if(texturePixels)return texturePixels
  const detail=new Uint8Array(256*256*4)
  for(let i=0;i<detail.length;i+=4){
    const u=i/4%256,v=floor(i/1024)
    const tile=(freq:number)=>{
      const a=u*freq/256,b=v*freq/256
      const mix=(a:number,b:number,t:number)=>a+(b-a)*t
      return mix(mix(noise(a,b),noise(a-freq,b),u/256),mix(noise(a,b-freq),noise(a-freq,b-freq),u/256),v/256)
    }
    const f=tile(12)*.47+tile(29)*.31+tile(61)*.22
    detail[i]=round(255*clamp((f-.5)*1.95+.5));detail[i+1]=round(255*noise(u*1.17,v*.89))
    detail[i+2]=round(255*tile(7));detail[i+3]=255
  }
  texturePixels=detail
  return detail
}

export function buildMountain(s:Setting){
  const root=new THREE.Group(),north=profile({...s,side:1}),south=profile({...s,side:-1})
  const caldera=s.kind==='bai'
  // 山麓向远景延伸，避免荒漠或森林在圆形边缘突兀中断。
  const base=north.bands[0]!.cover
  const plain=colors[base][0].clone().lerp(colors[base][1],.5)
  root.add(horizon(plain,s.kind==='tian'||(s.kind==='lab'&&north.snow!==null)))
  const summit=caldera?50:s.kind==='lab'?65*pow((north.top-north.foot)/4600,.78):65
  const h=new Float32Array(pitch*pitch)
  let high=0,peak=0
  for(let j=0,k=0;j<=n;j++)for(let i=0;i<=n;i++,k++){
    const x=(i-n/2)*step,z=(j-n/2)*step
    const f=relief(x,z,caldera)
    h[k]=f
    if(f>high){high=f;peak=k}
  }
  for(let i=0;i<h.length;i++)h[i]=h[i]!*summit/high
  const lake=caldera?summit*along(north,tianchiAltitude):-2
  const peakX=(peak%pitch-n/2)*step,peakZ=(floor(peak/pitch)-n/2)*step
  const nodes=new THREE.PlaneGeometry(radius*2,radius*2,n,n).rotateX(-Math.PI/2)
  const pos=nodes.getAttribute('position')
  const color=new THREE.BufferAttribute(new Float32Array(h.length*3),3)
  const altitude=(y:number)=>north.foot+(north.top-north.foot)*clamp(y/summit)
  const palette=(z:number)=>z>=0?north:south
  for(let i=0;i<h.length;i++)pos.setY(i,h[i]!)
  nodes.computeVertexNormals()
  const normals=nodes.getAttribute('normal')
  const covers:Cover[]=new Array(h.length),tangent=new Float32Array(h.length)
  const c=new THREE.Color(),stone=new THREE.Color(),frost=new THREE.Color('#f3fbff')
  for(let k=0;k<h.length;k++){
    const y=h[k]!,x=pos.getX(k),z=pos.getZ(k),ny=clamp(normals.getY(k),.025,1)
    const slope=Math.sqrt(1-ny*ny)/ny
    tangent[k]=slope
    const detail=fbm(x*.13,z*.13), granular=noise(x*1.25+5,z*.72)
    const aspect=ridgeWeight(x,z)
    const vary=smooth(1,16,abs(x))
    const bandHeight=altitude(y)+(detail-.5)*vary*270
    const p=palette(z)
    const mixWeight=(1-abs(2*aspect-1))*vary
    const cover=locate(mixWeight>.01?(aspect>noise(x*.055,z*.055)?north:south):p,bandHeight).cover
    const tint=clamp(.06+detail*.74+granular*.2)
    c.copy(colors[cover][0]).lerp(colors[cover][1],tint)
    if(caldera&&altitude(y)<500)c.lerp(colors.birch[1],.32)
    if(s.kind==='lab'&&cover==='mixed'&&locate(p,bandHeight).name.startsWith('常绿'))c.multiplyScalar(.74)
    const cracks=.5+.5*cos(y*2.4+detail*5+granular*1.4)
    stone.copy(colors.rock[0]).lerp(colors.rock[1],.19+granular*.24+cracks*.16+.24*detail)
    const bare=smooth(.76,1.75,slope+detail*.36-.19)
    if(cover==='snow'){
      c.copy(frost).lerp(colors.snow[0],.45*(1-tint)).lerp(stone,smooth(1.07,2.42,slope+(detail-.5)*.6))
    }else{
      c.lerp(stone,cover==='rock'?.65:bare)
      if(cover==='rock'&&p.snow!==null)c.lerp(frost,.86*smooth(p.snow-260,p.snow,bandHeight)*smooth(1.25,.28,slope))
    }
    // 谷底遮蔽与较宽的坡面色斑，避免等高线像贴在模型上的硬色带。
    const pocket=k>pitch*3&&k<h.length-pitch*3?(h[k+pitch*3]!+h[k-pitch*3]!+h[k+3]!+h[k-3]!)*.25-y:0
    c.multiplyScalar((1-.25*clamp(pocket*.58))*(.78+noise(x*.028,z*.028)*.32+.13*granular))
    const outer=smooth(112,153,hypot(x,z))
    if(outer>0)c.lerp(plain,.92*outer)
    color.setXYZ(k,c.r,c.g,c.b)
    covers[k]=caldera&&hypot(x,z)<17?'rock':bare>.68?'rock':cover
  }
  nodes.setAttribute('color',color)

  // 与 PlaneGeometry 的对角线一致，树、标记和路径都使用三角面内插。
  function ground(x:number,z:number){
    const a=clamp(x/step+n/2,0,n-.0001),b=clamp(z/step+n/2,0,n-.0001)
    const i=floor(a),j=floor(b),k=j*pitch+i,dx=a-i,dz=b-j
    return dx+dz<=1?h[k]!*(1-dx-dz)+h[k+1]!*dx+h[k+pitch]!*dz:
      h[k+pitch+1]!*(dx+dz-1)+h[k+1]!*(1-dz)+h[k+pitch]!*(1-dx)
  }
  const shade=plantForest(root,(x,z)=>{
    const k=clamp(round(z/step)+n/2,0,n)*pitch+clamp(round(x/step)+n/2,0,n)
    const y=ground(x,z)
    return {y,cover:covers[k]!,slope:tangent[k]!,needleMix:caldera&&altitude(y)>=500?.39:0}
  },37+(caldera?120:0))
  // 用局部三维坐标采样，陡崖上的岩层纹理不会被纵向拉长。
  const detail=rockPixels()
  const grain=new THREE.DataTexture(detail,256,256)
  grain.wrapS=grain.wrapT=THREE.RepeatWrapping
  grain.generateMipmaps=true;grain.magFilter=THREE.LinearFilter;grain.minFilter=THREE.LinearMipmapLinearFilter;grain.needsUpdate=true
  const marker={value:-100}, side={value:1}, opacity={value:1}
  const mat=new THREE.MeshLambertMaterial({vertexColors:true,map:shade})
  mat.addEventListener('dispose',()=>grain.dispose())
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{rockTexture:{value:grain},bandLevel:marker,bandSide:side,bandVisible:opacity})
    shader.vertexShader='varying float steepness; varying vec3 site;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n site=position; steepness=1.-abs(normal.y);')
    shader.fragmentShader='varying float steepness; varying vec3 site; uniform sampler2D rockTexture; uniform float bandLevel,bandSide,bandVisible;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 uvRock=(site.xz+site.y*vec2(.57,.81))*.061;
      vec3 field=texture2D(rockTexture,uvRock).rgb;
      vec2 crags=texture2D(rockTexture,uvRock*vec2(1.8,3.4)+field.b*.16).rg;
      float crest=texture2D(rockTexture,site.xy*.036+site.z*.013).r;
      float lit=field.r*.27+field.g*.16+crags.x*.23+crags.y*.1+crest*.24;
      float mask=smoothstep(.18,.66,steepness);
      // 岩壁有冷暖分明的明暗面，等高线最后绘制，避免颜色受光照吞没。
      vec3 n=normalize(cross(dFdx(site),dFdy(site)));
      float facing=dot(n,normalize(vec3(-.89,.89,-.28)));
      float sun=smoothstep(.05,.23,facing);
      outgoingLight=mix(outgoingLight,outgoingLight*mix(vec3(.80,.92,1.08),vec3(1.13,1.08,.99),sun),.72);
      outgoingLight+=vec3(.012,.023,.043)*(1.-sun);
      outgoingLight*=clamp(1.+(lit-.53)*1.03,.59,1.29);
      outgoingLight*=1.-.38*mask*smoothstep(.62,.87,field.r+.29*(crags.y-.45));
      float dy=abs(site.y-bandLevel);
      float span=clamp(fwidth(site.y)*.85,.035,.34);
      float path=(1.-smoothstep(.032,span+.048,dy))*smoothstep(-4.,2.,site.z*bandSide);
      outgoingLight=mix(outgoingLight,vec3(1.,.69,.16),path*bandVisible*.84);
      #include <opaque_fragment>`)
  }
  const surface=new THREE.Mesh(nodes,mat)
  root.add(surface)
  if(caldera){
    const pool=new THREE.Mesh(new THREE.CircleGeometry(14.5,72),new THREE.MeshPhongMaterial({color:'#247ca4',specular:'#a9eeee',shininess:16}))
    pool.rotation.x=-Math.PI/2;pool.position.y=lake;root.add(pool)
  }
  function station(p:Profile,a:number){
    const target=summit*clamp(along(p,a))
    const x=caldera?peakX:0
    const origin=caldera?peakZ:0
    let lo=0,hi=110
    for(let i=0;i<19;i++){
      const d=(lo+hi)/2
      if(ground(x,origin+p.side*d)>target)lo=d
      else hi=d
    }
    const z=origin+p.side*lo
    return new THREE.Vector3(x,ground(x,z),z)
  }
  return {root,ground,station,altitude,surface,summit,lake,
    highlight(p:Profile,a:number,on:boolean){
      marker.value=Math.max(.17,along(p,a)*summit)
      side.value=p.side;opacity.value=on&&a>p.foot?1:0
    }}
}

// 远处的群峰只用于表现空间深度，不作为测量对象。
function horizon(plain:THREE.Color,snowy:boolean){
  const geo=new THREE.PlaneGeometry(1760,1760,280,280).rotateX(-Math.PI/2)
  const positions=geo.getAttribute('position')
  const colors=new THREE.BufferAttribute(new Float32Array(positions.count*3),3),c=new THREE.Color()
  const pale=new THREE.Color('#547ea0'),snowCap=new THREE.Color('#e9f7ff'),lower=new THREE.Color('#486c67')
  for(let k=0;k<positions.count;k++){
    const x=positions.getX(k),z=positions.getZ(k),r=hypot(x,z)
    const range=fbm(x*.011+11,z*.014)
    const crest=ridge(x*.023+range*.76,z*.018)
    const shoulder=pow(range,1.56)*54+crest*17
    const rim=smooth(185,255,r)*(range*28+pow(crest,2)*range*52)
    const y=-1+smooth(125,200,r)*(1+shoulder+rim)*(snowy?1:.70)
    positions.setY(k,y)
    c.copy(plain).lerp(lower,smooth(0,19,y)).lerp(pale,smooth(18,52,y))
    if(snowy)c.lerp(snowCap,smooth(59,70,y+7*crest))
    c.multiplyScalar(.82+.32*noise(x*.07,z*.07))
    colors.setXYZ(k,c.r,c.g,c.b)
  }
  geo.setAttribute('color',colors)
  geo.computeVertexNormals()
  const mat=new THREE.MeshLambertMaterial({vertexColors:true})
  // 远山只作背景。镜头拉远时压低相机这一侧的山脊，避免山麓视角被挡住。
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float r=length(position.xz);
      float alongCamera=dot(cameraPosition.xz,position.xz)/max(r,1.);
      transformed.y=mix(-1.,position.y,smoothstep(0.,95.,r-alongCamera));
    `)
  }
  return new THREE.Mesh(geo,mat)
}
