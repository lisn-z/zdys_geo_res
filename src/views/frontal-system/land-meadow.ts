import * as T from 'three'
import {hash} from '@/components/common/landform-lab/math'
import {ground} from './land-valley'

// Close to the station each tuft is built from arched blades. Blades taper
// gradually as the eye moves back to the full valley to avoid a field of dots.
export function meadow(root:T.Group,station:number){
  const points:number[]=[],shade:number[]=[],uv:number[]=[]
  const clock={value:0},wind={value:new T.Vector2()},ink=new T.Color()
  let seed=13527+Math.floor(station*7.5)
  const rand=()=>hash(++seed)
  const palette=[0x618c2f,0x639931,0xbcca3e,0x83b035,0x498438,0x689336]
  for(let n=0;n<1450;n++){
    const dx=(rand()-.5)*10,z=5.4-10*rand(),x=station+dx
    if(Math.abs(dx-2.19)<.58||Math.abs(z+1.91)<.21||Math.abs(dx)<1.25&&Math.abs(z)<.62)continue
    const y=ground(x,z)
    const h=.085+rand()**2*.19
    for(let i=0;i<4;i++){
      const a=i*1.78+rand()*1.39
      const u=Math.cos(a),v=Math.sin(a),w=.017+.024*rand()
      const height=h*(.69+rand()*.63),reach=height*(.25+.48*rand())
      const dx=x+.04*u,dz=z+.04*v
      points.push(dx-w*v,y-.04,dz+w*u,dx+w*v,y-.04,dz-w*u,dx+reach*u,y+height,dz+reach*v)
      const phase=dx*1.5+Math.sin(dz*.53)
      uv.push(phase,0,phase,0,phase,height)
      ink.setHex(palette[Math.floor(rand()*palette.length)]!)
      shade.push(ink.r*.55,ink.g*.71,ink.b*.69,ink.r*.55,ink.g*.71,ink.b*.69,ink.r*1.52,ink.g*1.38,ink.b*.98)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('color',new T.Float32BufferAttribute(shade,3))
  const normals=new Float32Array(points.length)
  for(let i=1;i<points.length;i+=3)normals[i]=1
  g.setAttribute('normal',new T.BufferAttribute(normals,3))
  const m=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  m.onBeforeCompile=shader=>{
    shader.uniforms.breeze=wind
    shader.uniforms.clock=clock
    shader.vertexShader='uniform vec2 breeze;uniform float clock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float d=length(cameraPosition-position);
      float wave=.44+.16*sin(uv.x+clock*3.7)+.12*sin(position.z*3.+clock*4.73);
      transformed.xz+=uv.y*wave*breeze;
      transformed.y-=smoothstep(10.,29.,d)*(uv.y+.10);
    `)
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal*=faceDirection;')
  }
  const tufts=new T.Mesh(g,m)
  root.add(tufts)
  return (time:number,wx:number,wz:number)=>{
    clock.value=time
    wind.value.set(wx,wz).multiplyScalar(1/Math.max(6,Math.hypot(wx,wz)))
  }
}
