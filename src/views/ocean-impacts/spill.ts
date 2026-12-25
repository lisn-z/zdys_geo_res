import * as T from 'three'
import {beach,drift,startZ,stampRadius} from './drift'
import {shoreline} from './spillCoast'
import {surfaceCurrent} from './current'
import {band} from './climate-flow'
import {tanker} from './voyageShip'
import type {World,State,Pin} from './types'

const {sin}=Math
export function spill():World{
  const root=new T.Group(),clock=shoreline(root),ship=tanker()
  ship.position.set(-2.3,0,startZ-1.69)
  ship.rotation.y=-.11
  root.add(ship)
  // 将等质量示踪物绘成相连的薄膜，并沿海岸截断，避免色块穿过陆地。
  const map=document.createElement('canvas')
  map.width=1024;map.height=512
  const ctx=map.getContext('2d')!
  const radius=stampRadius*map.width/176
  const stamp=document.createElement('canvas');stamp.width=stamp.height=radius*2
  const brush=stamp.getContext('2d')!,g=brush.createRadialGradient(radius,radius,0,radius,radius,radius)
  g.addColorStop(0,'rgba(250,250,250,.16)');g.addColorStop(.45,'rgba(255,255,255,.08)');g.addColorStop(1,'rgba(255,255,255,0)')
  brush.fillStyle=g;brush.fillRect(0,0,stamp.width,stamp.height)
  const tex=new T.CanvasTexture(map);tex.flipY=false;tex.generateMipmaps=false;tex.minFilter=T.LinearFilter
  const film=new T.Mesh(new T.PlaneGeometry(176,88).rotateX(-Math.PI/2),new T.ShaderMaterial({
    uniforms:{mask:{value:tex},time:clock},transparent:true,depthWrite:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 v;uniform sampler2D mask;uniform float time;
      void main(){
        vec2 p=vec2(v.x,1.-v.y);
        float f=sin(p.x*317.+sin(p.y*96.)*3.)+cos(p.y*372.+sin(p.x*143.)*2.);
        float a=texture2D(mask,p+.0017*vec2(f,sin(p.x*187.+p.y*256.))).a;
        if(a<.008)discard;
        float x=p.x*176.-88.,z=p.y*88.-37.;
        float shore=-14.+4.3*cos(.105*x)+1.9*sin(.23*x)+.48*sin(.63*x);
        float wet=smoothstep(-.015,.21,z-shore);
        float phase=a*6.+f*.34+.27*sin(p.x*73.+time*.38);
        vec3 spectrum=.5+.5*cos(vec3(.5,2.65,4.78)+phase);
        vec3 oil=mix(vec3(.018,.026,.044),vec3(.042,.013,.016),a);
        vec3 cover=oil+(.012+.077*(1.-a))*spectrum*spectrum;
        cover=mix(cover,vec3(.49,.234,.042),.48*(1.-smoothstep(.025,.21,a)));
        gl_FragColor=vec4(cover,wet*(.85*smoothstep(.008,.19,a)+.11));
        #include <colorspace_fragment>
      }`}))
  film.position.set(0,.115,7);film.renderOrder=5
  root.add(film)
  const arrows=new T.Group()
  arrows.name='drift-current'
  const v=(x:number,z:number)=>new T.Vector3(x,.075,z)
  const flow=surfaceCurrent([v(-107,15),v(-50,15),v(0,15),v(50,15),v(107,15)],49,clock,{value:.32},0,13,true)
  arrows.add(flow.mesh)
  const wind=band('drift-wind',[-39,-19,4,25,42].map((x,i)=>({
    curve:[new T.Vector3(x,4,26),new T.Vector3(x,5,12),new T.Vector3(x,5.5,-7)],
    width:1.21,offset:i*3.4
  })),true)
  root.add(arrows,wind)
  let last='',result:ReturnType<typeof drift>
  return {
    root,polar:1.31,azimuth:1.08,
    update(s){
      clock.value=s.time
      ship.rotation.z=.009*sin(s.time*1.2)
      const key=[s.t,s.wind,s.currentSpeed,s.spread].join('/')
      if(key!==last){
        result=drift(s);last=key
        ctx.clearRect(0,0,map.width,map.height)
        for(let i=0;i<result.points.length;i+=2){
          ctx.drawImage(stamp,(result.points[i]!+88)*map.width/176-radius,(result.points[i+1]!+37)*map.height/88-radius)
        }
        tex.needsUpdate=true
      }
      arrows.visible=!!s.currentSpeed
      flow.arrows.value=Number(s.arrows)
      arrows.rotation.y=s.currentSpeed<0?Math.PI:0
      arrows.position.z=s.currentSpeed<0?30:0
      wind.visible=s.arrows&&!!s.wind
      wind.material.uniforms.travel!.value=s.time*2.2*s.wind
      wind.material.uniforms.opacity!.value=.4+.23*s.wind
      wind.material.uniforms.widthScale!.value=.66+.29*s.wind
    },
    pose(view,s){
      if(view===1)return {eye:[0,123,7],target:[0,0,5]}
      if(view===2){
        const p=drift(s)
        return {eye:[p.trackX+5,22,p.trackZ+31],target:[p.trackX,0,p.trackZ]}
      }
      return {eye:[0,57,118],target:[0,5,2]}
    },
    pins(s:State){
      const labels:Pin[]=[{name:'泄漏点',at:[-2,4,startZ]},{name:'西岸养殖区',at:[-36,1,beach(-38)+9]},{name:'东岸村镇',at:[36,4,beach(36)-9]}]
      if(s.t>.16)labels.push({name:'油膜追踪点',at:[result.trackX,.32,result.trackZ],color:'#ffc777'})
      return labels
    }
  }
}
