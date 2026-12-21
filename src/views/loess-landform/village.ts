import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { branchGeometry, broadleafMaterial } from '@/components/common/landform-lab/broadleaf'
import { processes, ramp, type Model, type Surface } from './contract'

type Point=[number,number,number]
const {sin,cos,PI}=Math
function sequence(seed:number){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
}

// 整个院落合成一次绘制。拱口、内壁和木隔扇有不同进深，斜看能看到窑洞的侧壁。
function courtyard(){
  const xyz:number[]=[],rgb:number[]=[],color=new THREE.Color()
  const random=sequence(881)
  function quad(a:Point,b:Point,c:Point,d:Point,tint:number,light=1){
    color.setHex(tint).multiplyScalar(light)
    for(const p of [a,b,c,c,d,a]){
      xyz.push(...p)
      rgb.push(color.r,color.g,color.b)
    }
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,light=1){
    const x0=x-w*.5,x1=x+w*.5,z0=z-d*.5,z1=z+d*.5
    const a:Point=[x0,y,z1],b:Point=[x1,y,z1],c:Point=[x1,y,z0],e:Point=[x0,y,z0]
    const A:Point=[x0,y+h,z1],B:Point=[x1,y+h,z1],C:Point=[x1,y+h,z0],E:Point=[x0,y+h,z0]
    quad(a,b,B,A,tint,light);quad(b,c,C,B,tint,light)
    quad(c,e,E,C,tint,light);quad(e,a,A,E,tint,light)
    quad(A,B,C,E,tint,light);quad(e,c,b,a,tint,light)
  }
  function vessel(x:number,y:number,z:number,profile:[number,number][],tint:number){
    for(let i=1;i<profile.length;i++){
      const point=(k:number,j:number):Point=>{
        const [r,v]=profile[k]!
        return [x+r*cos(j*PI/6),y+v,z+r*sin(j*PI/6)]
      }
      for(let j=0;j<12;j++){
        quad(point(i-1,j),point(i,j),point(i,j+1),point(i-1,j+1),tint,.84+.16*random())
      }
    }
  }
  const stone=0xbea17d,brick=0x8b7864,wood=0x63321e,red=0xc73721
  box(0,-.59,2.69,13,.66,7.98,0xc9a16b)
  box(0,.071,1.55,12,.035,1.88,brick)
  for(let i=0;i<26;i++)box(-5.77+i*.462,.108,1.55,.454,.021,1.81,0xccac85,.87+.17*random())
  // 日光从左前方照射；将窑檐、墙脚及院内物件的投影直接烘在台阶和院坪上。
  quad([-6.04,.079,-.3],[-5.38,.079,-.3],[-5.38,.079,6.02],[-6.04,.079,6.23],0xab8056)
  for(const side of [-1,1]){
    const x=side*3.55
    quad([x-2.44,.078,6.34],[x-1.98,.078,5.95],[x+2.44,.078,5.95],[x+2.44,.078,6.34],0x9e744c)
  }
  for(let j=0;j<5;j++){
    const width=1.1+random()*.19
    box(.26-.063*j,.075,2.92+.72*j,width,.052,.588,0xc4b39b,.83+.15*random())
  }
  for(const [x,z,r,y] of [[-1.98,1.88,.23,.135],[-2.64,1.88,.23,.135],[5.32,1.88,.23,.135],
    [2.16,3.61,.75,.076],[4.88,3.16,.48,.077]] as const){
    const pt=(angle:number):Point=>[x+r*(.66+1.42*cos(angle)),y,z+r*(-.38+.96*sin(angle))]
    for(let j=1;j<=9;j+=2)quad(pt(0),pt(j*PI/6),pt((j+1)*PI/6),pt((j+2)*PI/6),0x956941)
  }
  for(const x of [-4,0,4]){
    const spring=1.60,r=1.39,front=.96
    const at=(angle:number,radius:number,z:number):Point=>[x+cos(angle)*radius,spring+sin(angle)*radius,z]
    for(let i=0;i<19;i++){
      const a=i*PI/19,b=(i+1)*PI/19
      const top=(angle:number):Point=>[x+r*cos(angle),3.36,front]
      // 拱顶上方填实，内拱向深处收暗，门窗嵌在窑口内。
      quad(at(a,r,front),top(a),top(b),at(b,r,front),stone,.94+.05*random())
      quad(at(a,r,.03),at(a,r,front),at(b,r,front),at(b,r,.03),brick,.63)
      quad(at(a,r,.03),at(b,r,.03),[x+cos(b)*r,spring,.03],[x+cos(a)*r,spring,.03],0x392718)
      const outer=i===9?1.69:1.62
      const z=1.055+random()*.035
      quad(at(a,r,z),at(a+.009,outer,z),at(b-.009,outer,z),at(b,r,z),0xe7c697,.76+random()*.26)
      quad(at(a,r,z),at(b,r,z),at(b,r,front),at(a,r,front),brick)
      quad(at(a,outer,z),at(a,outer,front),at(b,outer,front),at(b,outer,z),stone)
    }
    quad([x-1.4,.131,.16],[x+1.39,.131,.16],[x+1.39,.131,1.06],[x-.83,.131,1.06],0x926942)
    box(x,.08,.003,2*r,1.53,.05,0x3f2b20)
    for(const side of [-1,1]){
      box(x+side*(1+r*.5),-.12,-.76,2-r,3.48,3.44,stone)
      for(let j=0;j<6;j++)box(x+side*1.51,.06+j*.257,1,.246,.249,.166,0xd7b886,.87+.16*random())
      box(x+side*1.695,.14,1,.587,.15,.23,brick)
      box(x+side*1.76,.32,.978,.133,1.44,.033,red)
      for(let j=0;j<5;j++)box(x+side*1.76,.46+.269*j,1,.052,.081,.02,0xffce60)
    }
    // 上部拱形窗格随弧线收短。中间窑口留一扇敞开的门。
    const door=x===4?-.48:.48
    for(let i=-5;i<=5;i++){
      const u=i*.232,top=spring+Math.sqrt(r*r-(Math.abs(u)+.112)**2)
      const start=Math.abs(u-door)<.48?1.80:.51
      box(x+u,start,.086,.197,top-start,.054,0xf2d79e,.54+.23*random())
      box(x+u-.111,start-.08,.124,.035,top-start+.08,.051,wood)
    }
    for(const y of [.78,1.1,1.42,1.76,2.07,2.37,2.64]){
      const half=Math.sqrt(r*r-Math.max(0,y-spring)**2)
      box(x,y,.144,2*half,.044,.056,wood)
    }
    box(x+door,.11,.186,.95,1.67,.045,x===0?0x201914:wood)
    for(const side of [-1,1])box(x+door+side*.492,.11,.18,.076,1.74,.13,0x834529)
    if(x!==0)for(const side of [-1,1]){
      box(x+door+side*.22,.29,.219,.366,.49,.046,0x85452a)
      box(x+door+side*.22,.91,.219,.366,.73,.046,0x7a4023)
      box(x+door+side*.087,.837,.275,.047,.078,.06,0xe8b361)
    }
    box(x,3.36,-.64,4,.132,3.72,brick)
    box(x,3.49,-.64,4,.125,3.53,0xb89a70)
    for(let i=0;i<16;i++)box(x-1.871+.25*i,3.473,.94,.22,.072,.66,0x645848,.69+.32*random())
    for(const side of [-1,1]){
      const u=x+side*1.77
      box(u,2.83,1.11,.049,.55,.048,wood)
      vessel(u,2.51,1.11,[[.075,0],[.155,.075],[.147,.25],[.08,.33]],0xe24026)
      box(u,2.35,1.11,.044,.17,.044,0xf2a92e)
    }
  }
  // 窑脸外缘是砌石，檐后仍然是连续的黄土。两侧的土肩过渡到原崖面。
  const cap=(x:number,z:number):Point=>[x,3.59+ramp(.95,-1.65,z)*(.28+.07*sin(2*x+z)+.04*cos(7*x)),z]
  for(let i=0;i<32;i++){
    const a=i*.375-6,b=a+.375
    for(let j=0;j<5;j++){
      const z=.922-.56*j
      quad(cap(a,z),cap(b,z),cap(b,z-.56),cap(a,z-.56),0xe6af66,.91+.09*random())
    }
    if(random()<.51){
      const [x,y,z]=cap(a+.15,.33-random())
      for(let j=0;j<8;j++){
        const dx=(random()-.5)*.54
        const foot:Point=[x+dx,y-.07,z+random()*.17]
        const tip:Point=[x+dx*1.37,y+.046+random()*.103,z]
        quad(foot,[foot[0]+.061,foot[1],foot[2]],tip,tip,0x9b9b3f,.66+random()*.55)
      }
    }
  }
  for(const side of [-1,1]){
    const edge=(i:number,t:number):Point=>{
      const z=.93-.71*i
      const x=5.92+(1-t)*(.87+.2*sin(i+side)+.14*sin(t*11+i))
      return [x*side,-.29+t*(cap(side*6,z)[1]+.29),z-.1*cos(i+4*t)]
    }
    for(let i=0;i<4;i++)for(let j=0;j<6;j++){
      const u=j/6,v=(j+1)/6
      quad(edge(i,u),edge(i,v),edge(i+1,v),edge(i+1,u),0xffc172,.85+.12*random())
      if(!i)quad(edge(0,u),[5.94*side,edge(0,u)[1],.9],[5.94*side,edge(0,v)[1],.9],edge(0,v),0xeab16b)
    }
  }
  // 院墙、磨盘、水缸、畦田和晾晒的谷物，院门朝向沟谷。
  for(const side of [-1,1]){
    box(side*6.24,-.36,2.88,.36,1.18,7.41,0xb28d65)
    box(side*6.24,.82,2.88,.41,.093,7.46,brick)
    for(let i=0;i<10;i++){
      const x=side*(1.36+.49*i)
      box(x,-.34,6.48,.496,.975,.346,0xb89367,.86+.14*random())
      box(x,.635,6.48,.482,.112,.389,brick,.91+.13*random())
    }
    box(side*1.08,-.16,6.48,.41,1.21,.5,stone)
    box(side*1.08,1.05,6.48,.49,.14,.56,brick)
  }
  for(const x of [-1.98,-2.64,5.32]){
    vessel(x,.125,1.88,[[.14,0],[.244,.26],[.245,.41],[.154,.52],[.197,.56],[.14,.56],[0,.49]],0x83533a)
    vessel(x,.125,1.88,[[.244,.26],[.248,.295]],0xc28955)
  }
  vessel(2.16,.07,3.61,[[.84,0],[.84,.06],[.762,.07],[0,.23]],0xf4bb3d)
  vessel(4.88,.07,3.16,[[.37,0],[.32,.37],[.55,.39],[.55,.55],[0,.55]],0x938a77)
  for(let i=0;i<5;i++){
    const x=-5.49+i*.522
    box(x,.071,4.41,.47,.077,2.78,0x996738)
    for(let j=0;j<16;j++)box(x,.14,3.135+.171*j,.37,.087+.102*random(),.143,0x859b37,.68+.34*random())
  }
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3))
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3))
  geometry.computeVertexNormals()
  const house=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}))
  house.name='靠崖式窑洞与院落'
  return house
}

// 树干延入表土，在坡面上分出三枝；树冠的三簇叶片有独立朝向和高度。
function stemGeometry(){
  const parts=[new THREE.CylinderGeometry(.025,.049,.78,5,1,true).translate(0,.19,0)]
  for(let i=0;i<3;i++){
    parts.push(new THREE.CylinderGeometry(.010,.026,.36,4,1,true)
      .rotateZ(-.67).translate(.105,.41+.074*i,0).rotateY(i*2.37))
  }
  const geometry=mergeGeometries(parts)
  parts.forEach(part=>part.dispose())
  return geometry
}
function leavesGeometry(){
  const parts=[
    branchGeometry(0).scale(.296,.64,.316).translate(0,.415,0),
    branchGeometry(1).scale(.264,.475,.25).rotateY(1.71).translate(.18,.285,.021),
    branchGeometry(2).scale(.226,.511,.247).rotateY(-.81).translate(-.142,.326,-.066),
  ]
  const geometry=mergeGeometries(parts)
  parts.forEach(part=>part.dispose())
  return geometry
}
function shadowGeometry(){
  const pos=[0,0,0],colors=[.08,.031,.009,.41],indices:number[]=[]
  for(let j=0;j<9;j++){
    const u=j*2*PI/9
    pos.push(.47*cos(u),0,.41*sin(u))
    colors.push(.09,.042,.015,0)
    indices.push(0,1+(j+1)%9,1+j)
  }
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,4))
  geometry.setIndex(indices)
  return geometry
}

export function addVillage(scene:THREE.Scene,surface:Surface){
  const house=courtyard()
  const random=sequence(437229)
  const trees:{x:number;z:number;spin:number;size:number;width:number;tint:THREE.Color;limit:number;orchard:boolean}[]=[]
  function plant(x:number,z:number,orchard:boolean){
    if(Math.abs(x)>111||Math.abs(z)>109||Math.abs(x)<7.8)return
    if(x>20&&x<75&&z>7&&z<53||x> -35&&x< -11&&z>19&&z<42)return
    if(x> -54&&x< -38&&z> -3&&z<12)return
    const tint=new THREE.Color().setHSL(.195+.073*random(),.406+.145*random(),.152+.174*random())
    trees.push({x,z,tint,size:.82+1.95*random(),width:.68+.45*random(),spin:2*PI*random(),limit:random(),orchard})
  }
  for(let j=0;j<228;j++){
    const originX=random()*212-106,originZ=random()*208-104
    const angle=random()*PI
    for(let i=0;i<14;i++){
      const u=(random()-.5)*20,v=(random()-.5)*8
      plant(originX+cos(angle)*u+sin(angle)*v,originZ-sin(angle)*u+cos(angle)*v,false)
    }
  }
  // 防护林疏密不一，木本植被与边缘灌丛相接。
  for(let i=0;i<245;i++){
    const a=random()*PI*2,r=Math.sqrt(random())
    plant(-61+13*cos(a)*r,-23+9*sin(a)*r,true)
  }
  for(const x of [-54.1,-37.9])for(const z of [-.36,2.54,4.3])plant(x,z,true)
  const leaves=broadleafMaterial(undefined,'')
  leaves.addEventListener('dispose',()=>leaves.map?.dispose())
  const canopy=new THREE.InstancedMesh(leavesGeometry(),leaves,trees.length)
  const trunks=new THREE.InstancedMesh(stemGeometry(),new THREE.MeshLambertMaterial({color:0x69402a}),trees.length)
  const shadows=new THREE.InstancedMesh(shadowGeometry(),new THREE.MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  }),trees.length)
  canopy.name='坡面林草与防护林'
  trunks.name='树干和分枝'
  shadows.name='林下阴影'
  const instances=[canopy,trunks,shadows]
  for(const mesh of instances){
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,20,0),166)
  }
  scene.add(house,...instances)
  const obj=new THREE.Object3D(),up=new THREE.Vector3(0,1,0),normal=new THREE.Vector3()
  let previous=''
  return (m:Model)=>{
    const {manage}=processes(m)
    house.visible=m.human&&manage>.7
    if(house.visible)house.position.set(-46,surface(-46,1),0)
    const key=[m.p,m.cover,m.rain,m.resistance,m.human,m.terrace,m.dam].join('/')
    if(previous===key)return
    previous=key
    const growth=ramp(.17,.32,m.p)
    const cover=[.064,.343,.74][m.cover]!
    let count=0
    if(growth>0)for(const tree of trees){
      const {x,z,size,width,spin,tint,limit,orchard}=tree
      const shelter=m.cover===0&&z< -8?.19:.54
      const density=orchard?cover*.54+(m.human?manage*shelter:0):cover
      const emergence=growth*ramp(limit-.04,limit+.05,density)
      if(emergence<=.01)continue
      const y=surface(x,z)
      if(y<=7)continue
      const dx=surface(x-.4,z)-surface(x+.4,z),dz=surface(x,z-.4)-surface(x,z+.4)
      const scale=size*emergence*ramp(1.14,.52,dx*dx+dz*dz)*ramp(7,12,y)
      if(scale<.08)continue
      obj.position.set(x,y-.015,z)
      obj.rotation.set(0,spin,0)
      obj.scale.set(scale*width,scale,scale*width)
      obj.updateMatrix()
      canopy.setMatrixAt(count,obj.matrix)
      canopy.setColorAt(count,tint)
      trunks.setMatrixAt(count,obj.matrix)
      normal.set(dx,.8,dz).normalize()
      obj.quaternion.setFromUnitVectors(up,normal)
      obj.position.y=y+.022
      obj.updateMatrix()
      shadows.setMatrixAt(count,obj.matrix)
      count++
    }
    if(canopy.instanceColor)canopy.instanceColor.needsUpdate=true
    for(const mesh of instances){
      mesh.count=count
      mesh.instanceMatrix.needsUpdate=true
    }
  }
}
