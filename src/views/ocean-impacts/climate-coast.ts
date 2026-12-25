import * as T from 'three'
import { fbm, hash, noise, smooth } from '@/components/common/landform-lab/math'
import { branchGeometry, broadleafMaterial } from '@/components/common/landform-lab/broadleaf'
import { surf } from './climate-air'

const { sin, cos, abs, pow, PI, exp, min, max, floor } = Math
const shore=(x:number)=>3.1*sin(x*.13)+2.7*cos(x*.24)+1.7*sin(x*.45)+16*exp(-((x+24)**2)/68)+9*exp(-((x-36)**2)/91)+.38*sin(x*1.4)
const bay=(x:number,z:number)=>shore(x)-z
const hill=(x:number,z:number,cx:number,cz:number,wx:number,wz:number)=>exp(-(((x-cx)/wx)**2+((z-cz)/wz)**2))
export function ground(x:number,z:number) {
  const d=bay(x,z)
  if (d < -3) return -1.7
  const w=fbm(x*.052,z*.053), r=fbm(x*.16,z*.145)
  const mountain=13*hill(x,z,-37,-20,13,20)+21*hill(x,z,37,-23,22,17)+
    28*hill(x,z,-16,-44,22,22)+34*hill(x,z,12,-66,24,25)+10*hill(x,z,8,-39,25,14)
  const spine=pow(abs(sin(.059*x+.035*z+2*w)),2.3)
  const back=smooth(34,96,-z)+smooth(52,90,abs(x))*.55
  const crag=6*hill(x,z,-24,9,7,9)+5*hill(x,z,34,5,7,10)
  const beach=smooth(-1,6,d+w+r-1)
  const lowland=(1.8+.6*w+.35*r+.32*sin(x*.56+z*.28)*smooth(7,22,d))*beach
  const cliff=crag*smooth(0,3.5,d)*(.63+.72*w)
  const coast=lowland+cliff+min(d*.29,0)
  const mountains=smooth(8,29,d)*smooth(6,28,-z)*(
    mountain*(.44+.29*w+.09*spine)+back*(7+14*w)+
    smooth(10,32,-z)*(3.4*spine+6*(w-.4)+4.3*r+1.6*noise(x*.54+z*.21,z*.17)))
  return coast+max(0,mountains)
}

// Share geometry and bake repeated detail (windows, balustrades, trunks) into a handful of draws.
function pieces(group:T.Group, geometry:T.BufferGeometry, material:T.Material){
  const positions:T.Matrix4[]=[], colors:T.Color[]=[], o=new T.Object3D()
  return {
    put(x:number,y:number,z:number,w:number,h:number,d:number,c:number|string,turn=0,tilt=0,pitch=0) {
      o.position.set(x,y,z);o.rotation.set(pitch,turn,tilt,'YXZ');o.scale.set(w,h,d);o.updateMatrix()
      positions.push(o.matrix.clone());colors.push(new T.Color(c))
    },
    build(){
      const mesh=new T.InstancedMesh(geometry,material,positions.length)
      positions.forEach((m,i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,colors[i]!)})
      mesh.computeBoundingSphere();group.add(mesh)
      return mesh
    }
  }
}
export function coast(root:T.Group) {
  const surfLine=surf(root,shore)
  const N=332,M=208
  const mesh=new T.PlaneGeometry(2,2,N,M).rotateX(-PI/2)
  const p=mesh.attributes.position!,dry:number[]=[],lush:number[]=[]
  const beige=new T.Color('#f8d692'), wheat=new T.Color('#d9a545'), dune=new T.Color('#b97746')
  const green=new T.Color('#306e47'), meadow=new T.Color('#a7cf51'),rock=new T.Color('#827e70')
  const a=new T.Color(), b=new T.Color()
  for(let i=0;i<p.count;i++) {
    // More tessellation at the waterline and around the village.
    const u=p.getX(i), f=p.getZ(i)
    const x=u*(70+180*u**4), z=-20+f*(54+(f<0?116:0)*f**4)
    const y=ground(x,z)
    p.setXYZ(i,x,y,z)
    const slope=Math.hypot(ground(x+.43,z)-y,ground(x,z+.43)-y)/.43
    const relief=fbm(x*.18,z*.24),grain=noise(x*1.5,z*1.4)
    const cliff=smooth(.83,1.65,slope+.49*relief)
    const beach=smooth(1.45,.12,y+.42*grain)
    const far=smooth(25,115,Math.max(abs(x),-z))
    const lighting=(.67+.31*relief+.21*grain)*(1-.12*cliff)
    const hue=.6*relief+.4*noise(x*.053,z*.058)
    a.copy(dune).lerp(wheat,hue).lerp(rock,cliff*.87)
    b.copy(green).lerp(meadow,smooth(.22,.82,hue)).lerp(rock,cliff)
    for(const [t,l] of [[a,dry],[b,lush]] as const){
      t.lerp(beige,beach).multiplyScalar(lighting).lerp(rock,far*.79)
      t.b+=.145*far
      t.g+=.048*far
      l.push(t.r,t.g,t.b)
    }
  }
  mesh.computeVertexNormals()
  mesh.setAttribute('color',new T.Float32BufferAttribute(dry,3))
  mesh.setAttribute('lush',new T.Float32BufferAttribute(lush,3))
  const cover={value:.5}
  const turf=new T.MeshLambertMaterial({vertexColors:true})
  turf.onBeforeCompile=shader=>{
    shader.uniforms.cover=cover
    shader.vertexShader='attribute vec3 lush;uniform float cover;varying vec3 crag,cliffNormal;\n'+shader.vertexShader.replace('#include <color_vertex>','#include <color_vertex>\nvColor.rgb=mix(color.rgb,lush,cover);crag=position;cliffNormal=normal;')
    shader.fragmentShader=`
      varying vec3 crag,cliffNormal;
      float fleck(vec2 a){
        vec3 b=fract(a.xyx*vec3(.271,.127,.387));
        b+=dot(b,b.zxy+43.1);
        return fract((b.x+b.z)*b.y);
      }
      float erosion(vec2 a){
        vec2 k=floor(a),u=fract(a);
        u=u*u*(3.-2.*u);
        return mix(mix(fleck(k),fleck(k+vec2(1,0)),u.x),mix(fleck(k+vec2(0,1)),fleck(k+vec2(1,1)),u.x),u.y);
      }
    \n`+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float rock=1.-smoothstep(.50,.85,normalize(cliffNormal).y);
      vec2 cut=crag.xy+vec2(.54*crag.z+.16*crag.y,.14*crag.x);
      float tilt=erosion(cut*.57);
      float vein=erosion(cut*vec2(1.4,.37)+.64*tilt);
      float grain=erosion(cut*5.1);
      float bed=erosion(cut*vec2(.34,2.2)+.36*tilt);
      float shadow=1.-smoothstep(.025,.083,abs(vein-.39)+.06*grain);
      float relief=.28+.6*vein+.42*grain+.27*bed-.36*shadow+.14*tilt;
      outgoingLight*=mix(.92+.14*tilt,relief,rock);
      outgoingLight=mix(outgoingLight,vec3(.37,.68,.86),smoothstep(33.,145.,-crag.z)*.8);
      #include <opaque_fragment>
    `)
  }
  root.add(new T.Mesh(mesh,turf))

  const lambert=new T.MeshLambertMaterial()
  const box=pieces(root,new T.BoxGeometry(),lambert)
  const rod=pieces(root,new T.CylinderGeometry(.5,.5,1,12),lambert)
  const stones=pieces(root,new T.DodecahedronGeometry(.5),lambert)
  let seed=67153
  const rnd=()=>hash(++seed)
  const wall=0xfff0cd, navy=0x204151, red=0xd3412c, golden=0xffb62b
  const house=(x:number,z:number,s:number,turn:number)=>{
    const y=ground(x,z)
    const put=(dx:number,dy:number,dz:number,w:number,h:number,d:number,color:number,pitch=0)=>{
      box.put(x+s*(cos(turn)*dx+sin(turn)*dz),y+s*dy,z+s*(cos(turn)*dz-sin(turn)*dx),w*s,h*s,d*s,color,turn,0,pitch)
    }
    put(0,.11,0,1.98,1.91,1.46,[wall,0xf2d8a3,0xffedbf,0xedceb6][floor(4*rnd())]!)
    put(0,.12,0,2.03,.19,1.53,0x9b8266)
    const roof=[red,0xce5730,0x8b4131,0x385f6a][floor(rnd()*4)]!
    for(const side of [-1,1]){
      put(0,1.23,side*.42,2.26,.135,1.05,roof,side*.59)
      put(0,.54,side*.739,.39,.73,.03,navy)
      for(const end of [-1,1]){
        put(end*.61,.67,side*.74,.33,.38,.04,navy)
        put(end*1.0,.67,side*.33,.04,.38,.26,navy)
      }
    }
    put(.65,1.4,-.16,.23,.59,.23,0xe3d3ad)
    put(.65,1.71,-.16,.29,.08,.29,roof)
    put(0,1.56,0,2.33,.09,.14,roof)
    put(0,.92,.91,1.8,.078,.49,roof,.2)
    for(const end of [-1,1])put(.81*end,.46,1,.06,1.04,.06,0x805136)
  }
  for(let j=0;j<3;j++)for(let i=0;i<7;i++){
    const x=-1+i*3.55+rnd()*.83, z=-7-j*3.7+1.2*sin(i*.77)+rnd()*.74
    if(rnd()>.10&&ground(x,z)>1.55)house(x,z,.93+rnd()*.50,(rnd()-.5)*.76)
  }
  const lx=-24,lz=10,ly=ground(lx,lz)
  const tower=(base:number,h:number,w:number,color:number)=>rod.put(lx,ly+base+h/2,lz,w,h,w,color)
  tower(-2.7,3.35,3.34,0xb3ada0)
  for(let j=0;j<5;j++)tower(.65+j*1.07,1.08,2.24-.14*j,j%2?red:wall)
  tower(6,.26,2.7,navy);tower(6.25,1.22,1.48,golden);tower(7.43,.3,2,navy);tower(7.73,.28,1.48,red)
  tower(8,.36,.72,red);tower(8.25,1.1,.09,navy)
  for(let i=0;i<12;i++){
    const angle=i*PI/6
    rod.put(lx+sin(angle)*.7,ly+6.88,lz+cos(angle)*.7,.085,1.22,.085,navy)
    rod.put(lx+sin(angle)*1.25,ly+6.53,lz+cos(angle)*1.25,.06,.6,.06,navy)
    box.put(lx+sin(angle)*1.212,ly+6.82,lz+cos(angle)*1.212,.68,.067,.056,navy,angle)
  }
  for(let i=0;i<580;i++){
    const x=(rnd()-.5)*158,z=shore(x)-rnd()*3+1.75,y=ground(x,z),s=.32+rnd()**3*1.5
    if(y>.8||y<-.49)continue
    stones.put(x,y-.12,z,s*1.32,s,s*.86,[0x8e856f,0x77685c,0xa2957c][i%3]!,rnd()*6,rnd())
  }
  for(let i=0;i<198;i++){
    const x=(i%2?-24:35)+(rnd()-.5)*13
    const z=shore(x)-rnd()*6+1.67,s=.32+2.04*rnd()
    const h=s+(4*hill(x,z,-24,10,6,7)+1.65*hill(x,z,36,6,6,7))*(rnd()+.3)
    stones.put(x,h*.38-.64,z,s,h,s*1.32,[0x73675d,0x988677,0x8e836f,0xb29779][i%4]!,rnd()*6,rnd()*.21)
  }
  // Narrow timber jetty and moored boats in the sheltered inlet.
  const pier=6, start=shore(pier)-3.6
  for(let j=0;j<40;j++){
    const z=start+j*.30, y=1.15-.24*smooth(0,14,j)
    box.put(pier,y,z,1.68,.145,.287,j%2?0xb9885a:0xc49567)
    if(j%5===0)for(const side of [-1,1])rod.put(pier+.71*side,-.26,z,.16,3.38,.16,0x64412c)
  }
  for(let i=0;i<3;i++){
    const x=pier+(i===1?-2.1:2.1),z=start+5+i*3
    const c=[0xff7540,0x3075bc,0xf6b02f][i]!
    stones.put(x,.13,z,1.55,.97,3.45,c)
    box.put(x,.47,z,1.08,.16,2.65,wall)
    box.put(x,.67,z,1.0,.38,1.05,navy)
    box.put(x,.92,z,1.18,.15,1.14,wall)
    rod.put(x,1.3,z+.42,.052,2.24,.052,navy)
    box.put(x+.22,2.28,z+.42,.43,.28,.032,c)
  }
  stones.build();box.build();rod.build()

  const crowns=pieces(root,branchGeometry(2),broadleafMaterial())
  const wood=pieces(root,new T.CylinderGeometry(.30,.58,1,5),lambert)
  for(let i=0;i<17300;i++){
    const x=(rnd()-.5)*154,z=16-rnd()*75,y=ground(x,z)
    if(y<1.75||hill(x,z,lx,lz,3,3)>.2||(x>-2&&x<23&&z>-16&&z< -4))continue
    if(abs(y-ground(x+.5,z+.27))>.64||noise(x*.098,z*.105)+rnd()*.25<.52)continue
    const h=(1.12+2.11*rnd())*(1-.32*smooth(20,37,y))
    crowns.put(x,y+.18*h,z,.62*h,.97*h,.62*h,[0x347249,0x578e3c,0x2b7542,0x66983b,0x839f43][i%5]!,rnd()*6)
    wood.put(x,y+.22*h,z,h*.058,h*.82,h*.058,0x61452d)
  }
  const forest=crowns.build(),trunks=wood.build(), count=forest.count
  return (moisture:number,time:number)=>{
    surfLine(time)
    cover.value=moisture
    forest.count=trunks.count=floor(count*(.018+.982*moisture**1.62))
  }
}
