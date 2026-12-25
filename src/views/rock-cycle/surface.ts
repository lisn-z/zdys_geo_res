import * as THREE from 'three'
import { clamp, fbm, hash, mix, noise, smooth } from '@/components/common/landform-lab/math'

const { cos, sin, abs, hypot, max, min, exp } = Math
const bell = (x: number) => exp(-x*x)
export const riverZ = (x: number) => {
  const d = max(0,13-x)
  return -1.02-d*(.32+.012*d)-1.42*sin(d*.88)*smooth(1,6,d)
}
export const riverY = (x: number) => 1.02+max(0,13-x)*(.106+.012*max(0,13-x))+1.07*smooth(11,-2,x)
const riverRadius = (x: number) => .52+.44*smooth(-4,13,x)+.09*sin(x*1.92)

type Point = [number,number,number]
const slopeX = -11.2
const slopeZ = -2.8*Math.tan(.18)
const entryX = (volcano:boolean) => volcano ? -4 : 1.5

// 坡面、滚动碎屑和示踪点共用由露头通向河道的汇流线。
export function weatherApproach(volcano:boolean,t:number):Point {
  if(volcano&&t===0)return lavaPoint(1)
  const end=entryX(volcano)
  const x=mix(volcano?slopeX:-2,end,t)
  const z=mix(volcano?slopeZ:0,riverZ(end),t)
  const y=mix(volcano?slopeY:6,riverY(end),t)
  return [x,y+mix(volcano?.055:0,.13,t),z]
}

export function weatherDelivery(volcano:boolean,t:number):Point {
  const x=mix(entryX(volcano),12.6,t)
  return [x,riverY(x)+.13,riverZ(x)]
}

// 补足火山侧坡与河源之间的山肩，保持河床低于水面。
function runoffSlope(h:number,x:number,z:number,volcano:boolean) {
  const start=volcano?slopeZ:0
  const end=entryX(volcano)
  const t=(z-start)/(riverZ(end)-start)
  if(t<=0||t>=1)return h
  const [cx,cy]=weatherApproach(volcano,t)
  const lateral=abs(x-cx)
  const width=volcano?4.65:1.5
  if(lateral>=width)return h
  const bed=cy-mix(volcano?.055:0,.13,t)
  const bank=smooth(.6,1.5,abs(z-riverZ(x))/riverRadius(x))
  const strength=(volcano?smooth(0,.065,t):1)*(1-smooth(.91,1,t))*(1-smooth(.18,width,lateral))*bank
  return mix(h,bed+.09*smooth(.12,.63,lateral),strength)
}

/** The front row is shared with the geological section. Positive depth runs inland. */
export function heightAt(x: number, z: number): number {
  const d = -z
  const relief = smooth(0,5,d)
  const hills = fbm(x*.19,d*.22)-.5
  const shore = x-13-relief*(3.1*sin(d*.32)+2.2*sin(d*.12)+3*hills)
  const foot = 1-min(0,shore)*.223-.41*max(0,shore)-1.65*smooth(2,11,shore)
  const inland = smooth(.3,6,-shore)
  let h = max(-5.6,foot+inland*(
    1.655*bell((x+2)/3.5) - max(0,-x-4)*.17
    + smooth(.1,2,abs(x+2))*smooth(.5,3,abs(x-13))*(.46*sin(.83*(x+2))+.62*hills)
    + relief*(2.5*hills+.75*sin(x*.52+d*.38)+.9*sin(.83*d))
  ))
  if (d>12) {
    const ridges = 1-abs(2*fbm(x*.09+24,d*.093)-1)
    const crests = 1-abs(2*noise(x*.21,d*.16)-1)
    const ridgeY = 1.2+(.32+.42*ridges+.28*crests+.48*hills)*(
      6.8*bell((d-24-3*sin(x*.29))/6) + 8.6*bell((d-39-6*sin(x*.16))/10)
      + 4.8*bell((d-61)/9))
    h = mix(h, max(h,ridgeY), smooth(12,26,d)*smooth(-9,2,18-x+10*sin(.16*d)))
  }
  const r = hypot(x+14,d)
  if (r<11) {
    const a = Math.atan2(d,x+14)
    const flutes = .21*sin(11*a+.54*r)+.14*sin(23*a-r*.3)+.09*sin(41*a+r)
    const cone = 12+.77*smooth(.28,1.14,r)-.9*max(0,r-1.06)
      + smooth(.36,2,r)*(flutes+.57*(noise(x*1.47,d*1.47)-.5))
    h = mix(h,max(h,cone),1-smooth(8,11,r))
  }
  if (x>-7 && x<14) {
    const reach = z-riverZ(x), dist = abs(reach)/riverRadius(x)
    const cut = smooth(-7,-5,x)*(1-smooth(12.4,13.7,x))*(1-smooth(.88,2.25,dist))*smooth(0,.36,d)
    const source = 1.05*(1-smooth(-5.8,-4.7,x))
    h = mix(h,riverY(x)-.28+.39*dist*dist+source,cut)
    // Leave a low floodplain on the cutaway side. The high bank remains behind the stream.
    if(reach>0){
      const bank=riverY(x)+.038+.042*reach+source
      h=mix(h,min(h,bank),smooth(-7,-5,x))
    }
  }
  if(d<11&&d>0&&x<4){
    h=runoffSlope(h,x,z,true)
    h=runoffSlope(h,x,z,false)
  }
  // 远景向海平线收束，避免俯仰时网格终点切出一道实色边。
  return mix(h,min(1,h),smooth(43,57,d))
}

const slopeY=heightAt(slopeX,slopeZ)

function grid(nx: number, nz: number, sample: (u:number,v:number)=>[number,number,number]) {
  const vertices = new Float32Array(nx*nz*3), faces:number[]=[]
  for(let j=0;j<nz;j++) for(let i=0;i<nx;i++){
    const k = j*nx+i
    vertices.set(sample(i,j),k*3)
    if (i && j) faces.push(k-nx-1,k-nx,k,k-nx-1,k,k-1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.BufferAttribute(vertices,3))
  g.setIndex(faces)
  return g
}

const fog = new THREE.Color('#c6e5f0')
function ground(root: THREE.Group) {
  const geom = grid(481,149,(i,j)=>{
    const x = i<60 ? i-90 : i>420 ? i-390 : (i-240)/6
    const z = j<=30 ? -j/6 : j<=58 ? -5-(j-30)*.25 : j<=138 ? -12-(j-58)*.5 : -52-(j-138)*.5
    return [x,heightAt(x,z),z]
  })
  geom.computeVertexNormals()
  const coords = geom.getAttribute('position'), normals = geom.getAttribute('normal')
  const colors = new Float32Array(coords.count*3)
  const color = new THREE.Color()
  const meadow = new THREE.Color('#bfd475'), forest = new THREE.Color('#3e905a')
  const stone = new THREE.Color('#a69985'), sand = new THREE.Color('#f5d498')
  const basalt = new THREE.Color('#695550'), ash = new THREE.Color('#b98f77')
  const snow = new THREE.Color('#fffdf7'), shade = new THREE.Color('#4988a6')
  const light = new THREE.Vector3(-.65,1,.65).normalize()
  const n = new THREE.Vector3()
  for(let i=0;i<coords.count;i++){
    const x=coords.getX(i),y=coords.getY(i),z=coords.getZ(i)
    n.fromBufferAttribute(normals,i)
    const r = hypot(x+14,z), patch = fbm(x*.41,z*.38), grain = noise(x*3,z*3)
    color.copy(forest).lerp(meadow,smooth(.25,.71,patch+.1*grain))
    color.lerp(stone,1-smooth(.6,.85,n.y+.18*(grain-.5)))
    if(r<10) {
      const bare = 1-smooth(4,8.5,r+3*patch-1.4)
      color.lerp(basalt,bare).lerp(ash,bare*smooth(.36,.88,patch+.12*grain))
    }
    if (z<-20) color.lerp(snow,smooth(7.8,9.8,y+2.6*(n.y-.56)+1.8*(patch-.5)))
    color.lerp(sand,1-smooth(1.12,1.88,y+.48*(patch-.5)))
    color.multiplyScalar((.43+.81*max(0,n.dot(light)))*(.82+.29*grain))
    color.lerp(shade,.49*smooth(8,36,-z))
    color.lerp(fog,smooth(16,54,-z-.6*y))
    color.toArray(colors,i*3)
  }
  geom.setAttribute('color',new THREE.BufferAttribute(colors,3))
  root.add(new THREE.Mesh(geom,new THREE.MeshBasicMaterial({vertexColors:true})))
}

function water(root: THREE.Group) {
  const time = {value:0}, sediment={value:0}, source={value:0}
  const columns=157
  function paint(geometry:THREE.BufferGeometry,stream:boolean){
    const coords = geometry.getAttribute('position')
    const depths = new Float32Array(coords.count)
    for(let i=0;i<coords.count;i++) depths[i]=coords.getY(i)-heightAt(coords.getX(i),coords.getZ(i))
    geometry.setAttribute('depth',new THREE.BufferAttribute(depths,1))
    // 河道按中心线弧长取样。直接用世界 x、z 叠加波纹，回弯段会出现逆向亮纹。
    const path=new Float32Array(coords.count*2)
    if(stream){
      let distance=0
      for(let i=0;i<columns;i++){
        const x=coords.getX(i),z=riverZ(x)
        if(i){
          const previous=coords.getX(i-1)
          distance+=hypot(x-previous,z-riverZ(previous),coords.getY(i)-coords.getY(i-1))
        }
        for(let j=i;j<coords.count;j+=columns){
          path[j*2]=distance
          path[j*2+1]=(coords.getZ(j)-z)/riverRadius(x)
        }
      }
    }
    geometry.setAttribute('channel',new THREE.BufferAttribute(path,2))
    const mat = new THREE.ShaderMaterial({
      uniforms:{time,sediment,source,stream:{value:stream?1:0}},side:THREE.DoubleSide,
      vertexShader:`
        attribute float depth;
        attribute vec2 channel;
        varying vec2 reach;
        varying vec3 P;
        void main(){
          reach=channel;
          P=vec3(position.x,depth,position.z);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        uniform float time,sediment,source,stream;
        varying vec2 reach;
        varying vec3 P;
        void main(){
          float a,b,c;
          if(stream>.5){
            float s=reach.x-time*.98;
            a=sin(s*2.7+reach.y*4.3);
            b=sin(s*5.+reach.y*16.+a);
            c=sin(s*6.3-reach.y*21.+a*2.);
          }else{
            a=sin(P.x*2.7+P.z*4.3-time*1.8);
            b=sin(P.z*16.+a+time*2.7);
            c=sin(P.x*6.3-P.z*21.+a*2.-time*2.3);
          }
          float glint=smoothstep(1.65,2.,b+c);
          float deep=smoothstep(.1,4.8,P.y+.1*a);
          vec3 col=mix(vec3(.119,.744,.682),vec3(.025,.246,.539),deep);
          col=mix(col,vec3(.042,.48,.581),stream*.79);
          float plume=exp(-.10*pow(abs(P.x-13.),2.)-.57*pow(abs(P.z+1.2+.25*a),2.));
          float arrival=.48+.36*clamp((P.x-source)/(12.6-source),0.,1.);
          float load=smoothstep(arrival,arrival+.04,sediment)*(1.-smoothstep(arrival+.07,arrival+.16,sediment));
          float estuary=smoothstep(.84,.90,sediment)*(1.-smoothstep(.92,1.,sediment));
          col=mix(col,vec3(.71,.421,.163),.8*mix(estuary*plume,load*smoothstep(source-.15,source+.18,P.x),stream));
          col+=vec3(.026,.043,.055)*(b*.4+a*.7+c*.3);
          float foam=1.-smoothstep(.02,.18,P.y+.03*b+.05*a);
          col=mix(col,vec3(.93,1.,.94),clamp(.56*glint+.84*foam,0.,1.));
          col=mix(col,vec3(.565,.784,.871),smoothstep(15.,54.,-P.z));
          gl_FragColor=vec4(col,1.);
          #include <colorspace_fragment>
        }`
    })
    root.add(new THREE.Mesh(geometry,mat))
  }
  paint(grid(70,78,(i,j)=>[i<49 ? i* .5 : 24+(i-48)*66/21,1,j<51 ? -j*.5 : -25-(j-50)*32/27]),false)
  paint(grid(columns,11,(i,j)=>{
    const x=-5.5+i*19/(columns-1)
    return [x,riverY(x),min(0,riverZ(x)+(1-j/5)*riverRadius(x)*1.06)]
  }),true)
  return (t:number,s:number,volcano:boolean)=>{time.value=t;sediment.value=s;source.value=entryX(volcano)}
}

function instances(root:THREE.Group, geometry:THREE.BufferGeometry, material:THREE.Material, count:number) {
  const mesh = new THREE.InstancedMesh(geometry,material,count)
  mesh.frustumCulled=false
  root.add(mesh)
  const point = new THREE.Object3D()
  function place(i:number,x:number,y:number,z:number,w:number,h=w,l=w,spin=0) {
    point.position.set(x,y,z)
    point.scale.set(w,h,l)
    point.rotation.y=spin
    point.updateMatrix()
    mesh.setMatrixAt(i,point.matrix)
  }
  return {mesh,place}
}

function forest(root:THREE.Group) {
  const pine = new THREE.BufferGeometry(), vertices:number[]=[], colors:number[]=[]
  for(let layer=0;layer<4;layer++){
    const h = layer===0 ? -.12 : layer*.19
    const w = layer===0 ? .055 : .355-.052*layer
    const top = layer===0 ? .76 : h+.54
    for(let j=0;j<6;j++) {
      const a=j*Math.PI/3, b=a+Math.PI/3
      const r=w*(.85+hash(j)*.35), s=w*(.85+hash(j+1)*.35)
      vertices.push(r*cos(a),h,r*sin(a),0,top,0,s*cos(b),h,s*sin(b))
      const shade=layer===0 ? .24 : .31+.11*layer+.25*hash(j+layer*8)
      colors.push(shade,shade,shade,shade*1.63,shade*1.68,shade*1.18,shade,shade,shade)
    }
  }
  pine.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  pine.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  pine.computeVertexNormals()
  const trees=instances(root,pine,new THREE.MeshLambertMaterial({vertexColors:true}),900)
  const stones=instances(root,new THREE.IcosahedronGeometry(1),new THREE.MeshLambertMaterial({flatShading:true}),310)
  const c=new THREE.Color()
  const dark=new THREE.Color('#1e5e4a'), bright=new THREE.Color('#86a54b')
  let n=0,r=0
  for(let i=1;i<4000;i++){
    const x=-31+48*hash(i), z=-.45-23*hash(i+8000)
    const y=heightAt(x,z)
    if(y<1.02 || y>8.8 || abs(z-riverZ(x))<riverRadius(x)+.18) continue
    const rocky=hypot(x+14,z)<7 || abs(heightAt(x+.22,z)-y)>.18 || y<1.55
    if(rocky && r<310 && hash(i+9600)>.63) {
      const w=.05+.35*hash(i+9100)**3
      stones.place(r,x,y-.035,z,w,w*(.5+hash(i+6300)),w*.7,i)
      stones.mesh.setColorAt(r++,c.set(y<2 ? '#b8a17e' : '#826e60').multiplyScalar(.65+hash(i+11400)))
    }
    if(rocky || n>=900 || (x>-5 && z>riverZ(x)-.7) || noise(x*.41,z*.45)<.37+.29*hash(i+6400)) continue
    const h=.29+.87*hash(i+14100)**2
    trees.place(n,x,y-.05,z,h*(.74+hash(i+6500)*.56),h,h,i)
    trees.mesh.setColorAt(n++,c.copy(dark).lerp(bright,hash(i+13000)**2))
  }
  trees.mesh.count=n
  stones.mesh.count=r
}

// 三条熔岩流都在火山口的六分之一单位网格内。
// 与 grid 的对角线一致，直接落在绘制的三角面上，斜看时流带也不会埋进山坡。
function lavaBed(x:number,z:number){
  const i=Math.floor(x*6),j=Math.floor(-z*6)
  const u=x*6-i,v=-z*6-j
  const a=heightAt(i/6,-j/6),c=heightAt((i+1)/6,-(j+1)/6)
  return u>=v ? a*(1-u)+heightAt((i+1)/6,-j/6)*(u-v)+c*v
    : a*(1-v)+heightAt(i/6,-(j+1)/6)*(v-u)+c*u
}

export function lavaPoint(t:number):Point {
  const a=.18+.105*sin(t*2*Math.PI)*sin(t*Math.PI)
  const r=mix(.17,2.8/cos(.18),t)
  const x=-14+r*cos(a),z=-r*sin(a)
  return [x,lavaBed(x,z)+.055,z]
}

function eruption(root:THREE.Group){
  const embers=instances(root,new THREE.IcosahedronGeometry(1),new THREE.MeshBasicMaterial(),118)
  const ash=instances(root,new THREE.IcosahedronGeometry(1,1),new THREE.MeshLambertMaterial({
    color:'#817879',transparent:true,depthWrite:false
  }),48)
  const c=new THREE.Color()
  for(let i=0;i<118;i++) embers.mesh.setColorAt(i,c.set(hash(i)>.5?'#ff7624':'#ffdb53'))
  const lava = [0,1,2].map(k=>{
    const geom=grid(9,100,(i,j)=>{
      const u=j/99
      const a=(k===1?2.94:.75)+.068*sin(12*u+k)+.041*sin(u*24)
      const r=.17+u*(k===1?6.3:4.43)
      const s=(i/4-1)*(.2+.1*sin(15*u+k)**2+.25*(1-smooth(0,.24,u)))
      const [cx,,cz]:Point=k===0?lavaPoint(u):[-14+r*cos(a),0,-r*sin(a)]
      const x=cx-s*sin(k===0?.18:a),z=min(-.012,cz-s*cos(k===0?.18:a))
      return [x,lavaBed(x,z)+.055,z]
    })
    const colors=new Float32Array(900*3)
    for(let i=0;i<900;i++) c.set(abs(i%9-4)<1.65+hash(i)?'#ffbd25':'#ff4819').toArray(colors,i*3)
    geom.setAttribute('color',new THREE.BufferAttribute(colors,3))
    const mesh = new THREE.Mesh(geom,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}))
    root.add(mesh)
    return mesh
  })
  return (p:number)=>{
    const f=smooth(.46,.53,p)*(1-smooth(.69,.82,p))
    embers.mesh.visible=ash.mesh.visible=f>.001
    lava.forEach((flow,k)=>{
      flow.visible=p>.46
      const extent=k===0 ? clamp((p-.46)/.28) : smooth(.46+.018*k,.74,p)
      flow.geometry.setDrawRange(0,48*Math.floor(99*extent+1e-7))
      flow.material.color.set('#ffffff').lerp(c.set('#644a48'),smooth(.74,1,p))
    })
    if(f<=.001)return
    for(let i=0;i<118;i++){
      const u=((p-.46)*6.8+hash(i+560))%1
      const x=-14+(hash(i+1100)-.5)*11*u
      const z=-.16-hash(i+970)*u*3
      const y=12.45+4*u*(1-u)*(1+hash(i+151)*5)*f-(12.45-heightAt(x,z))*u*u
      const r=(.042+.11*hash(i+1210))*sin(Math.PI*u)*f
      embers.place(i,x,y,z,r,r*1.4,r,i+p*12)
    }
    embers.mesh.instanceMatrix.needsUpdate=true
    ;(ash.mesh.material as THREE.MeshLambertMaterial).opacity=.78*f
    for(let i=0;i<48;i++){
      const u=((p-.46)*3.4+hash(i+67))%1
      const w=(.15+1.41*u)*sin(Math.PI*u)**.46
      ash.place(i,-14+u*u*2.7+(hash(i)-.5)*u*5,12.3+7.6*u,-.83-u*hash(i+138)*1.7,w,w*.84,w,i+p)
    }
    ash.mesh.instanceMatrix.needsUpdate=true
  }
}

// The same soft-edged noise mask gives the distant wisps and the local rain
// cloud a consistent shape without adding many transparent layers.
function clouds(root:THREE.Group) {
  const w=224,h=64,pixels=new Uint8Array(w*h*4)
  for(let j=0;j<h;j++)for(let i=0;i<w;i++) {
    const u=i/w,v=j/h
    const billow=fbm(u*11,v*4+31)*.7+fbm(u*4,v*2)*.3
    const edge=smooth(.01,.24,u)*smooth(.99,.76,u)
    const a=smooth(.04,.3,billow-.09-abs(v-.35)*(.8+.3*(1-v)))*edge*smooth(.03,.32,v)
    const b=clamp(.53+v*.61+.21*billow)
    pixels.set([b*240,b*250,255,a*255],(i+j*w)*4)
  }
  const map=new THREE.DataTexture(pixels,w,h)
  map.magFilter=THREE.LinearFilter
  map.minFilter=THREE.LinearFilter
  map.needsUpdate=true
  function bank(x:number,y:number,z:number,sx:number,sy:number,opacity:number) {
    const material=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,opacity})
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(sx,sy),material)
    mesh.position.set(x,y,z)
    mesh.rotation.x=-.21
    root.add(mesh)
    return mesh
  }
  bank(-16,8.4,-30,32,3.2,.57)
  bank(10,6.1,-23,21,1.8,.43)
  bank(27,7.3,-49,24,2.2,.67)
  bank(-26,13.8,-39,26,2.8,.54)
  const rain=bank(-.15,14.35,-5.5,21.6,5.1,0)
  rain.material.color.set('#adb6c5')
  return (amount:number,volcano:boolean)=>{
    rain.position.set(volcano?-8.4:-.15,volcano?16.45:14.35,-5.5)
    rain.visible=amount>.001
    rain.material.opacity=amount*.92
  }
}

function rainfall(root:THREE.Group){
  const sky=clouds(root)
  const drops=new Float32Array(6*510)
  const geom=new THREE.BufferGeometry()
  geom.setAttribute('position',new THREE.BufferAttribute(drops,3))
  const rain=new THREE.LineSegments(geom,new THREE.LineBasicMaterial({color:'#d1f3ff',transparent:true,depthWrite:false}))
  rain.frustumCulled=false
  root.add(rain)
  const dust=instances(root,new THREE.IcosahedronGeometry(1),new THREE.MeshLambertMaterial(),108)
  const c=new THREE.Color()
  for(let i=0;i<108;i++) dust.mesh.setColorAt(i,c.set(i%3===0?'#be7c41':'#ffda86'))
  const origins=(volcano:boolean)=>Array.from({length:510},(_,i)=>{
    const x=(volcano?-15.25:-7)+15*hash(i+98), z=-.15-11*hash(i+818)
    return {x,z,y:heightAt(x,z),top:(volcano?15.1:13)+hash(i+1900)*1.7+.175*(5.5+z)}
  })
  const plainRain=origins(false),coneRain=origins(true)
  const debris=Array.from({length:108},(_,i)=>{
    const x=12.72+1.42*hash(i+639),z=-.15-1.26*hash(i+168)
    const w=.059+.103*hash(i+513)
    return {delay:.064*hash(i),lateral:hash(i+127)-.5,w,x,z,y:heightAt(x,z)+w*.48}
  })
  return (p:number,volcano=false)=>{
    const f=smooth(.01,.13,p)*(1-smooth(.58,.84,p))
    sky(f,volcano)
    rain.visible=f>.001
    if(rain.visible){
      rain.material.opacity=f*.8
      const field=volcano?coneRain:plainRain
      field.forEach(({x,z,y,top},i)=>{
        const u=1-(p*10+hash(i))%1, j=6*i
        drops[j]=x-.13*(top-y)*u; drops[j+1]=mix(y,top,u); drops[j+2]=z
        drops[j+3]=drops[j]!-.065; drops[j+4]=drops[j+1]!+.5; drops[j+5]=z
      })
      geom.getAttribute('position').needsUpdate=true
    }
    dust.mesh.visible=p>.32
    if(!dust.mesh.visible)return
    debris.forEach((grain,i)=>{
      // 先从露头进入河道，再随水到达河口。滞后的颗粒在同一阶段末落定。
      const t=p-grain.delay
      const roll=clamp((t-.32)/.16)
      const [cx,cy,cz]=t<.48 ? weatherApproach(volcano,roll) : weatherDelivery(volcano,clamp((t-.48)/.36))
      const settle=smooth(.84+grain.delay,1,p)
      const x=mix(cx,grain.x,settle)
      const z=mix(min(-.01,cz+grain.lateral*riverRadius(x)*1.28*roll),grain.z,settle)
      const w=grain.w*smooth(.32,.35,t)
      const y=mix(max(cy,heightAt(x,z)+w*.54)+.1*sin(96*t)**2,grain.y,settle)
      dust.place(i,x,y,z,w,w*.89,w,i+min(t,.84)*57)
    })
    dust.mesh.instanceMatrix.needsUpdate=true
  }
}

export function createSurface(root: THREE.Group) {
  ground(root)
  const waves = water(root)
  forest(root)
  const erupt=eruption(root), weather=rainfall(root)
  erupt(0)
  weather(0)
  return {
    update(t:number,effect:string,p:number,from?:string) {
      waves(t,effect==='weather'?p:0,from==='basalt')
      erupt(effect==='erupt'?p:0)
      weather(effect==='weather'?p:0,from==='basalt')
    }
  }
}
