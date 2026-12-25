import * as THREE from 'three'
import { branchGeometry, broadleafMaterial } from '@/components/common/landform-lab/broadleaf'
import { clamp, fbm, hash, mix, smooth, noise } from '@/components/common/landform-lab/math'
import { front } from './lesson'
import { createLake } from './water'
import { createLakeSupply, runoffShader, runoffOrigin } from './lakeSupply'

const { sin, cos, atan2, hypot, abs } = Math
export const lakeX = -53, lakeZ = -31
const lakeDistance = (x:number,z:number) => hypot(x-lakeX,(z-lakeZ)*1.12) + 2.1*(noise(x*.15,z*.15)-.5)
const river = (x:number) => 61+8*sin(x*.09)+5*cos(x*.16)

export const lakeCollapse=(p:number)=>smooth(.11,.42,p)
const floorY=2.8
export function lakeLevel(p:number) {
  const t=clamp((p-.64)/.36)
  return mix(floorY,8.7,mix(t,smooth(0,1,t),.3))
}
function roofHeight(x:number,z:number,d:number) {
  return 15.3+3.8*(1-d/12)+fbm(x,z)
}
// 低机位和标注使用相同的实时湖底、顶板和湖面，避免绕到背面时穿入水下。
export function lakeSurfaceY(x:number,z:number,p:number) {
  const h=height(x,z), d=lakeDistance(x,z)
  if(d>=12)return h
  const roof=h+(roofHeight(x,z,d)-h)*(1-smooth(9,12,d))*(1-lakeCollapse(p))
  return Math.max(lakeLevel(p),roof)
}
export function runoffAnchor(p:number):[number,number,number] {
  const [dx,dz]=runoffOrigin(0)
  const x=lakeX+dx,z=lakeZ+dz
  return [x,lakeSurfaceY(x,z,p),z]
}

// 与下方着色器同源，让熔岩流经的沟槽低于两侧山脊。
export function channel(r:number) {
  return .085*sin(r*.25) + .037*cos(r*.51)
}

// 山脊与沟谷沿径向延伸，细沟在山麓汇入旧熔岩台地。
export function height(x:number,z:number) {
  const r = hypot(x,z)
  const a = atan2(x,z)
  const detail = fbm(.14*x,.14*z)
  const hills = fbm(.036*x,.036*z)
  const riverD = abs(z-river(x))
  const foot = 1.1 + 7*(hills-.43) + detail*.88
  let y = mix(-1.6,foot,smooth(2,9,riverD))
  if (r<70) {
    const b = a + .047*sin(.33*r+sin(a*6)) + .03*sin(r*.78+3*a)
    const spur = .56*sin(7*b) + .45*sin(13*b+2) + .27*cos(21*b-1) + .18*sin(33*b)
    const flutes = Math.pow(abs(sin(9*b+.6*cos(5*a))), .44)
    const rim = 5.2 + .4*sin(4*a)+.22*cos(9*a)
    const shoulder = clamp(1 - (r-rim)/54)
    const relief = (spur*1.7 + (flutes-.68)*3.3 + 3.1*(detail-.5))*smooth(2,13,r)*(1-smooth(21,58,r))
    const notch = 1.4*Math.exp(-Math.pow((a-.32)*5,2))
    const edge = (.67*sin(6*a) + .26*cos(15*a) - notch)*smooth(2,4,r)*(1-smooth(5,11,r))
    const summit = r<rim ? 26.6 + 5.75*smooth(1,rim,r) : 2.35+30*Math.pow(shoulder,1.61)
    y = mix(summit + relief + edge + .65*(noise(x*.8,z*.8)-.5)*smooth(1,5,r), y, smooth(28,60,r))
    const bend=channel(r)
    const s=(a-.19-bend)*r
    const distance=Math.min(abs(s),abs(s+Math.max(0,r-13)*.61+.58*sin(r*.6))+Math.max(0,13-r),
      abs(a-1.09+bend*.84)*r,abs(a+.66+.68*bend)*r,abs(a+2.27-bend)*r)
    const thalweg=(1-smooth(.34,3.5,distance))*smooth(3.4,5.25,r)*(1-smooth(39,52,r))
    const bed=1.85+28.6*Math.pow(clamp(1-(r-5)/55),1.52)
    y=mix(y,bed+.16*(detail-.5),thalweg)
  }
  const d = lakeDistance(x,z)
  if (d < 30) {
    const crest = 13.5+1.18*sin(atan2(x-lakeX,z-lakeZ)*5)+detail*3.2+sin(z*1.5+x*.3)*.58
    y = mix(crest,y,smooth(12,30,d))
    // 连续凹底让水从最低处向岸坡扩张，避免水位刚过平底时整片湖面跳出。
    if (d<12) {
      const radius=hypot(x-lakeX,(z-lakeZ)*1.12)
      const bowl=floorY+.052*radius*radius+.36*(detail-.5)*smooth(1,6,radius)
      y=mix(bowl,crest,smooth(7,12,d))
    }
  }
  const distance = smooth(78,165,r)
  return y + distance * (3+55*fbm(.018*x,.018*z)+13*hills+4*detail)
}

// 不同轮次的同一基底供地形、剖面和落点共用。
export function foundation(x:number,z:number,h:number){
  const r=hypot(x,z)
  return r>=51?h:mix(.62+.68*noise(x*.09,z*.09),h,smooth(29,51,r))
}
export function surfaceHeight(x:number,z:number,growth:number){
  const h=height(x,z)
  return growth>=1?h:mix(foundation(x,z,h),h,growth)
}

// 纹理在地表和熔岩之间共用，避免把透明薄片叠在坡面上造成深度闪烁。
function rockNoise() {
  const size = 256
  const data = new Uint8Array(size*size*4)
  for(let i=0;i<size*size;i++){
    const x=i%size, z=Math.floor(i/size)
    data[i*4]=hash(i)*255
    data[i*4+1]=noise(x*.125,z*.125)*255
    data[i*4+2]=noise(x*.25,z*.25)*255
    data[i*4+3]=255
  }
  const map = new THREE.DataTexture(data,size,size)
  map.magFilter=THREE.LinearFilter
  map.minFilter=THREE.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.wrapS=map.wrapT=THREE.RepeatWrapping
  map.needsUpdate=true
  return map
}

const lavaShader = `
  vec2 ground = vPoint.xz;
  float r = length(ground);
  vec3 grain = texture2D(grit, ground * .071).rgb;
  vec3 fleck = texture2D(grit, ground * .018).rgb;
  float mottling = .32*grain.r + .28*grain.g + .16*grain.b + .24*fleck.b;
  outgoingLight *= .63 + .75*mottling;
  if (r < 55.) {
    outgoingLight=mix(vec3(.12,.205,.052)*(.4+1.2*fleck.g),outgoingLight,max(smoothstep(.0,.35,growth),smoothstep(20.,41.,r)));
    float a = atan(ground.x,ground.y+.00001);
    float bend = .085*sin(r*.25) + .037*cos(r*.51) + (fleck.g-.5)*.053;
    float width = 1.05+.42*sin(r*.52)+.48*fleck.b;
    float s = (a-.19-bend)*r;
    float branch = s + max(0.,r-13.)*.61+.58*sin(r*.6);
    float east = (a-1.09+bend*.84)*r;
    float west = (a+.66+.68*bend)*r;
    float back = (a+2.27-bend)*r;
    float rim = 4.1 + .27*fleck.b;
    float river = min(abs(s)/width, min(abs(branch)/.84+max(0.,13.-r),abs(east)/1.05));
    river = min(river,min(abs(west)/.87,abs(back)/.91));
    float distanceAlong = r * (1.+smoothstep(width,width*1.8,abs(s))*smoothstep(5.,10.,r)*
        mix(.21,.3+.17*smoothstep(1.,3.,abs(east)),smoothstep(.9,2.2,abs(branch))));
    float d = min(r-rim,river-1.) + (mottling-.5)*1.14;
    float lava = max(d,(distanceAlong-limit)*.76+1.5*(fleck.b-.5));
    float covered = (1.-smoothstep(-.11,.13,lava))*smoothstep(.285,.33,stage);
    float heat = smoothstep(.28,.36,stage)*(1.-smoothstep(.655,.94,stage + .042*(fleck.g-.5) - .043*r/40.));
    vec3 clinker = vec3(.033,.024,.032)*(.43+1.1*grain.g);
    outgoingLight=mix(outgoingLight,clinker,covered);
    if(heat>0.) {
      vec3 moving = texture2D(grit,vec2(s*.064,(r-seconds*1.6)*.04)).rgb;
      float core = clamp(-d+.42,0.,1.)*.34 + .37*moving.b+.27*grain.g+.1*moving.r;
      float energy = smoothstep(.29,.94,core+.42*heat-.38);
      vec3 molten=mix(vec3(.47,.012,.002),vec3(1.65,.145,.003),smoothstep(.09,.58,energy));
      molten=mix(molten,vec3(2.1,.95,.22),smoothstep(.53,1.,energy));
      float skin=smoothstep(.44,.68,moving.g*.64+grain.b*.38+.045*grain.r);
      molten=mix(molten,clinker,skin*.83*smoothstep(5.,16.,r));
      outgoingLight=mix(outgoingLight,molten,covered*heat);
      outgoingLight+=heat*vec3(.66,.052,.005)*(exp(-max(.0,lava)*1.82)*.79+1.-smoothstep(2.,8.,r));
    }
    float ash = smoothstep(.37,.68,stage)*blast*smoothstep(-2.,11.,ground.x)*(1.-smoothstep(11.,48.,r))*(.7+.28*fleck.g);
    outgoingLight=mix(outgoingLight, vec3(.18,.153,.144)*(.6+grain.b),ash*(1.-covered));
  }
`

function surface(sampleX:number[],sampleZ:number[]) {
  const n=sampleX.length,m=sampleZ.length
  const positions=new Float32Array(n*m*3), colors=new Float32Array(n*m*3)
  const indices=new Uint32Array((n-1)*(m-1)*6)
  const base=new Float32Array(n*m)
  const grass=new THREE.Color(0xb2c35c), woods=new THREE.Color(0x387250), fern=new THREE.Color(0x759b47)
  const basalt=new THREE.Color(0x393141), ash=new THREE.Color(0x907371), scoria=new THREE.Color(0xb45333)
  const skyRock=new THREE.Color(0x636d82), snow=new THREE.Color(0xfff8e8), beach=new THREE.Color(0xe4bb76)
  const color=new THREE.Color(),rock=new THREE.Color()
  let cursor=0
  for(let j=0;j<m;j++) for(let i=0;i<n;i++) {
    const k=j*n+i, x=sampleX[i]!, z=sampleZ[j]!, y=height(x,z)
    positions[k*3]=x; positions[k*3+1]=y; positions[k*3+2]=z
    base[k]=foundation(x,z,y)
    const r=hypot(x,z), a=atan2(x,z), f=fbm(x*.23,z*.23)
    const ridge=sin(a*15+.4*sin(r*.32)+1.6*cos(a*6))*.22 + f
    color.copy(woods).lerp(fern,smooth(.15,.52,f)).lerp(grass,smooth(.48,.84,f))
    rock.copy(basalt).lerp(ash,smooth(.28,.86,ridge)).lerp(scoria,smooth(.46,.82,f)*.84)
    color.lerp(rock, 1-smooth(23,42,r+13*(ridge-.55)))
    color.lerp(beach,1-smooth(-.4,1.2,y))
    const d=lakeDistance(x,z)
    if (d<20) {
      const cliff=1-smooth(11,16,d+3.5*(f-.5))
      color.lerp(rock.lerp(ash,.4),cliff).lerp(beach,cliff*(1-smooth(8.6,9.4,y)))
    }
    if (y>0 && r>42) color.multiplyScalar(.74+.26*smooth(.25,.78,noise(x*.12,z*.12)))
    color.lerp(skyRock,smooth(12,29,y)*smooth(75,125,r))
    color.lerp(snow,smooth(44,49,y+12*(f-.5))*smooth(100,155,r))
    color.multiplyScalar(.81+.35*noise(.93*x,.93*z))
    color.toArray(colors,k*3)
    if (i===n-1||j===m-1) continue
    indices[cursor++]=k;indices[cursor++]=k+n;indices[cursor++]=k+1
    indices[cursor++]=k+1;indices[cursor++]=k+n;indices[cursor++]=k+n+1
  }
  const geo=new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.BufferAttribute(positions,3))
  geo.setAttribute('color',new THREE.BufferAttribute(colors,3))
  geo.setIndex(new THREE.BufferAttribute(indices,1))
  geo.setAttribute('baseLevel',new THREE.BufferAttribute(base,1))
  geo.computeVertexNormals()
  return geo
}

function woodland(root:THREE.Group) {
  const leaves=broadleafMaterial(undefined,'outgoingLight *= vec3(.77,.89,.79);')
  const wood=new THREE.MeshLambertMaterial({color:0x5f4933})
  const dummy=new THREE.Object3D(), color=new THREE.Color()
  for(let j=0;j<2;j++){
    const canopy=new THREE.InstancedMesh(branchGeometry(j),leaves,4300)
    const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.06,.09,1,4,1,true),wood,4300)
    let n=0
    for(let i=0;i<18000 && n<4300;i++) {
      const seed=(j*18000+i)*7
      const x=hash(seed)*202-101, z=hash(seed+1)*89*(j?1:-1)
      const r=hypot(x,z)
      if (r<51 || (r<52 && z>0 && x>-28) || lakeDistance(x,z)<14 || noise(x*.12,z*.12)+.48*hash(seed+2)<.81) continue
      const y=height(x,z)
      if (y<.78 || y>15) continue
      const scale=.65+1.16*hash(seed+3)
      dummy.position.set(x,y+.19*scale,z)
      dummy.rotation.y=hash(seed+4)*6.28
      dummy.scale.set(scale,scale*1.16,scale);dummy.updateMatrix()
      canopy.setMatrixAt(n,dummy.matrix)
      color.setHSL(.23+hash(seed+5)*.072,.52,.22+hash(seed+6)*.24)
      canopy.setColorAt(n,color)
      dummy.position.y=y+.09*scale
      dummy.scale.set(scale,.97*scale,scale);dummy.updateMatrix()
      trunks.setMatrixAt(n,dummy.matrix)
      n++
    }
    trunks.count=canopy.count=n
    root.add(trunks,canopy)
    if (j) { trunks.userData.foreground=true; canopy.userData.foreground=true }
  }
}


export function landscape(root:THREE.Group){
  // 截面处保持半单位采样；主锥略加密，远山逐步降采样。
  function samples(high:number){
    const axis=[0]
    for(let i=.5;i<=high;i+=.5) axis.push(i)
    for(let i=high+1.5;i<=120;i+=1.5) axis.push(i)
    for(let i=125;i<=380;i+=5) axis.push(i)
    return [...axis.slice(1).reverse().map(v=>-v),...axis]
  }
  const xs=samples(120)
  const geo=surface(xs,samples(48))
  const supply=createLakeSupply(root,height,lakeX,lakeZ)
  const uniforms={
    ...supply.uniforms,
    growth:{value:1},
    grit:{value:rockNoise()},stage:{value:0},seconds:{value:0},limit:{value:0},blast:{value:0},
  }
  const material=new THREE.MeshLambertMaterial({vertexColors:true})
  material.onBeforeCompile=(shader)=>{
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader='varying vec3 vPoint; attribute float baseLevel; uniform float growth;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.y=mix(baseLevel,position.y,growth); vPoint=transformed;')
      .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nobjectNormal.xz*=mix(growth,1.,smoothstep(30.,51.,length(position.xz)));')
    shader.fragmentShader='varying vec3 vPoint; uniform sampler2D grit, runoffMap; uniform vec2 lakeCenter; uniform float stage,seconds,limit,blast,growth,supplyProgress,waterY;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',lavaShader+runoffShader+'\n#include <opaque_fragment>')
  }
  const mountain=new THREE.Mesh(geo,material)
  root.add(mountain)
  const water=new THREE.MeshLambertMaterial({color:0x29aec2})
  const lake=createLake(height,lakeX,lakeZ)
  const stream=new THREE.Mesh(new THREE.PlaneGeometry(227,70),water)
  stream.position.set(0,-.25,60)
  stream.rotation.x=-Math.PI/2
  stream.userData.foreground=true
  root.add(lake,stream)
  woodland(root)

  // 另一座火山的顶板塌陷动画独立于主锥的单次喷发。
  const position=geo.getAttribute('position')
  const normals=geo.getAttribute('normal')
  const crown:{k:number;low:number;delta:number}[]=[]
  for(let k=0;k<position.count;k++) {
    const x=position.getX(k), z=position.getZ(k)
    if (abs(x-lakeX)>14 || abs(z-lakeZ)>14) continue
    const d=lakeDistance(x,z)
    if(d<12) crown.push({k,low:position.getY(k),delta:(roofHeight(x,z,d)-position.getY(k))*(1-smooth(9,12,d))})
  }
  let lastLake=1
  return {
    update(p:number, time:number, power:number, reach:number, section:boolean, lakeProgress:number, growth:number, lakeMode=false) {
      uniforms.growth.value=growth
      uniforms.stage.value=p
      uniforms.seconds.value=time
      uniforms.blast.value=power
      uniforms.limit.value=front(p,reach)*(.45+.55*growth)
      geo.setDrawRange(0,geo.index!.count/(section?2:1))
      for (const item of root.children) if (item.userData.foreground) item.visible=!section
      const waterY=lakeLevel(lakeProgress)
      lake.position.y=waterY
      lake.visible=lakeProgress>.64
      supply.update(lakeMode&&!section?lakeProgress:0,waterY)
      const collapse=lakeCollapse(lakeProgress)
      if (lastLake!==collapse) {
        const uplift = 1-collapse
        for (const {k,low,delta} of crown) position.setY(k,low+delta*uplift)
        const normal=new THREE.Vector3()
        for (const {k} of crown) {
          normal.set(position.getY(k-1)-position.getY(k+1),1,position.getY(k-xs.length)-position.getY(k+xs.length)).normalize()
          normals.setXYZ(k,normal.x,normal.y,normal.z)
        }
        normals.needsUpdate=position.needsUpdate=true
        lastLake=collapse
      }
    },
    dispose(){ uniforms.grit.value.dispose(); supply.dispose() },
  }
}
