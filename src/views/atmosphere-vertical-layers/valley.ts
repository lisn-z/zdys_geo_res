import * as THREE from 'three'
import { fbm, hash, mix, smooth } from '@/components/common/landform-lab/math'
import { branchGeometry, broadleafMaterial } from '@/components/common/landform-lab/broadleaf'

const {abs,sin,cos,hypot} = Math
const meander=(z:number)=>1.09*sin(z*.66)+.48*sin(z*1.21)+.12*cos(z*2.31)
const width=(z:number)=>.145+.07*sin(z*.95)+.031*cos(z*2.35)+.18*smooth(8,18,abs(z))
function ground(x:number,z:number){
  const r=hypot(x,z)
  const bank=abs(x-meander(z))
  const g=fbm(.57*x,.57*z)
  const edge=width(z)
  const range=smooth(2.3,8.6,bank+.94*sin(z*.83)+g*2)+.78*smooth(14,34,r)
  const spurs=1-abs(.97-2*fbm(x*.23,z*.25))
  const mass=range*(.23+.67*g+Math.pow(spurs,2)*1.77+1.06*fbm(.14*x,.155*z))
  const foothills=(.26*g+.1*fbm(2*x,2*z))*smooth(.42,2.14,bank)
  return mix(-.036,.039+foothills+mass+g*.019,smooth(edge-.08,edge+.09,bank))
}
const grainCode=`
  vec2 p=vPoint.xz;
  vec3 grid=fract(floor(p.xyx*441.)*vec3(.1031,.103,.0973));
  grid+=dot(grid,grid.yzx+33.33);
  // 纹理的波长小于一个像素时，混回平均亮度，防止远景细纹和水面白点闪动。
  float dx=length(fwidth(p));
  float stone=mix(fract((grid.x+grid.y)*grid.z),.5,smoothstep(.0009,.004,dx));
  float shade=smoothstep(-.75,.43,sin(p.x*1.8+.8*sin(p.y))*.7+sin(p.y*1.3)*.3);
  float grass=.5+(.3*sin(p.x*94.+sin(p.y*72.))+.2*cos(p.y*41.))*(1.-smoothstep(.011,.045,dx));
  outgoingLight*=.856+.086*stone+.048*grass+.112*shade;
  float riparian=abs(p.x-1.09*sin(p.y*.66)-.48*sin(p.y*1.21)-.12*cos(p.y*2.31));
  float edge=.145+.07*sin(p.y*.95)+.031*cos(p.y*2.35)+.18*smoothstep(8.,18.,abs(p.y));
  float water=1.-smoothstep(edge-.035,edge+.005,riparian);
  if(water>0.){
    float roll=sin(vPoint.z*192.+17.*p.x+sin(p.x*46.+clock)+clock*.73)*.5+.5;
    vec3 current=mix(vec3(.038,.218,.33),vec3(.123,.535,.55),.58*shade+.32*grass);
    current+=vec3(.47,.69,.72)*smoothstep(.91,1.,roll)*smoothstep(.54,.92,grass)*(1.-smoothstep(.004,.022,dx));
    outgoingLight=mix(outgoingLight,current,water);
  }
  vec3 dusk=vec3(.021,.039,.106);
  vec2 cell=p*32.;
  float settlement=fract(sin(dot(floor(cell),vec2(11.1,37.7)))*173.7);
  float town=step(.897,settlement)*(1.-smoothstep(.02,.24,length(fract(cell)-.5)))
    *(1.-smoothstep(.004,.015,dx))*(1.-smoothstep(.065,.16,vPoint.y))*smoothstep(.4,1.,length(p))*(1.-water);
  outgoingLight=mix(outgoingLight,outgoingLight*vec3(.049,.063,.196)+dusk*.16+town*vec3(.98,.44,.13),night);
  float veil=smoothstep(6.,51.,length(vViewPosition));
  outgoingLight=mix(outgoingLight,mix(vec3(.49,.742,.85),dusk,night),.78*veil);
  float alpha=1.-smoothstep(32.,60.,length(vPoint.xz));
  diffuseColor.a*=alpha*(1.-smoothstep(11.,38.,cameraPosition.y));
`

export function createValley(root:THREE.Group){
  const coords=[0]
  for(let i=1;i<=186;i++)coords.push(.031*i+.00016*i*i+.000006*i**3)
  const axis=[...coords.slice(1).reverse().map(x=>-x),...coords]
  const geo=new THREE.PlaneGeometry(1,1,axis.length-1,axis.length-1)
  geo.rotateX(-Math.PI/2)
  const pos=geo.getAttribute('position')
  const colors=new Float32Array(pos.count*3)
  const woods=new THREE.Color(0x1f6451),high=new THREE.Color(0x829f47),meadow=new THREE.Color(0xc8cf5d)
  const stone=new THREE.Color(0x716e73),snow=new THREE.Color(0xfffcf2),bank=new THREE.Color(0xe4c389)
  const color=new THREE.Color()
  for(let i=0;i<pos.count;i++){
    const x=axis[i%axis.length]!,z=axis[Math.floor(i/axis.length)]!,y=ground(x,z)
    const f=fbm(1.43*x,1.51*z), grain=fbm(5*x,5*z)
    color.copy(woods).lerp(high,smooth(.12,.55,f)).lerp(meadow,smooth(.46,.85,grain))
    color.lerp(bank,1-smooth(.021,.062,y))
    color.lerp(stone,smooth(.7,2.4,y+.58*(grain-.45)))
    color.lerp(snow,smooth(2.72,3.14,y+.74*(f-.5)+.55*(grain-.5)))
    color.multiplyScalar(.72+.33*grain)
    color.toArray(colors,3*i)
    pos.setXYZ(i,x,Math.max(.008,y),z)
  }
  geo.setAttribute('color',new THREE.BufferAttribute(colors,3))
  geo.computeVertexNormals()
  const material=new THREE.MeshLambertMaterial({vertexColors:true,transparent:true})
  const uniforms={clock:{value:0},night:{value:0}}
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader='varying vec3 vPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPoint=position;')
    shader.fragmentShader='varying vec3 vPoint; uniform float clock,night;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',grainCode+'\n#include <opaque_fragment>')
  }
  const surface=new THREE.Mesh(geo,material)
  surface.renderOrder=-10
  root.add(surface)
  const trees=new THREE.InstancedMesh(branchGeometry(1),broadleafMaterial(undefined,
    'outgoingLight*=.8; diffuseColor.a*=1.-smoothstep(6.,10.,cameraPosition.y);'),8600)
  const wood=new THREE.InstancedMesh(new THREE.CylinderGeometry(.002,.003,.04,4,1,true),new THREE.MeshLambertMaterial({color:0x5c3927}),8600)
  const obj=new THREE.Object3D()
  let n=0
  for(let i=0;i<20000&&n<8600;i++){
    const z=hash(7*i)*14-10
    const x=meander(z)+(hash(7*i+1)-.5)*8.5
    const y=ground(x,z)
    if(y<.05||y>.85||fbm(2.15*x,2.15*z)+.33*hash(7*i+5)<.63)continue
    const size=.56+hash(7*i+2)*1.1
    obj.position.set(x,y+.014*size,z)
    obj.rotation.y=hash(7*i+3)*6.28
    obj.scale.set(.039*size,.064*size,.039*size);obj.updateMatrix()
    trees.setMatrixAt(n,obj.matrix)
    trees.setColorAt(n,color.setHSL(.237+.11*hash(7*i+4),.47,.24+.22*hash(7*i+6)))
    obj.position.y=y+.009*size
    obj.scale.setScalar(size)
    obj.updateMatrix();wood.setMatrixAt(n,obj.matrix)
    n++
  }
  trees.count=wood.count=n
  root.add(trees,wood)
  const skyLight=new THREE.HemisphereLight(0xfff8eb,0xadbee3,1.75)
  const sun=new THREE.DirectionalLight(0xffe6ba,2.45)
  sun.position.set(-.63,.65,-.45)
  root.add(sun,skyLight)
  return (km:number,time:number,night:number)=>{
    root.visible=km<38
    trees.visible=km<10
    wood.visible=km<6
    skyLight.intensity=1.75*(1-.92*night)
    sun.intensity=2.45*(1-.96*night)
    uniforms.clock.value=time
    uniforms.night.value=night
  }
}
