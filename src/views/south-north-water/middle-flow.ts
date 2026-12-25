import * as T from 'three'
import type { Transfer } from './model'
import {axis,level,height} from './middle-land'
import {middleLayout} from './reach-layout'
import {landscape} from './landscape'

// 管内的进度按弧长分配。竖井也占据行程，剖面不能按平面距离估算。
const entry=(75+28)/160,exit=(75+62)/160,segments=126
function tunnel(x:number){
  return new T.CatmullRomCurve3([
    new T.Vector3(x,level(-27)-1.17,-26.7),new T.Vector3(x,level(-28)-1.25,-28.7),
    new T.Vector3(x,level(-28)-2.6,-29.7),new T.Vector3(x,-4,-29.7),
    new T.Vector3(x,-6,-32),new T.Vector3(x,-6,-58),
    new T.Vector3(x,-4,-60.3),new T.Vector3(x,level(-62)-2.6,-60.3),
    new T.Vector3(x,level(-62)-1.25,-61.3),new T.Vector3(x,level(-62)-1.17,-63.3),
  ],false,'catmullrom',.16)
}
const tunnelProgress=(t:number)=>entry+t*(exit-entry)
export function middleProfile():[number,number][]{
  const points:[number,number][]=[[0,level(75)],[entry,level(-28)]]
  const path=tunnel(0)
  for(let i=1;i<segments;i++)points.push([tunnelProgress(i/segments),path.getPointAt(i/segments).y])
  points.push([exit,level(-62)],[1,level(-85)])
  return points
}

export function flow(root:T.Group,hidden:T.Group,cut:T.Group){
  const clock={value:0},canalClock={value:0},amount={value:1},progress={value:0}
  function water(kind:number){
    return new T.ShaderMaterial({
      side:T.DoubleSide,fog:true,uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),clock,canalClock,amount,progress,kind:{value:kind}},
      vertexShader:`
        #include <fog_pars_vertex>
        varying vec2 site;
        varying vec2 path;
        void main(){
          site=position.xz; path=uv;
          vec4 mvPosition=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader:`
        #include <fog_pars_fragment>
        uniform float clock,canalClock,amount,progress,kind;
        varying vec2 site;
        varying vec2 path;
        float grain(vec2 p){
          vec3 q=fract(p.xyx*.1031);
          q+=dot(q,q.yzx+33.33);
          return fract((q.x+q.y)*q.z);
        }
        float mist(vec2 p){
          vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(grain(i),grain(i+vec2(1,0)),f.x),
            mix(grain(i+vec2(0,1)),grain(i+vec2(1)),f.x),f.y);
        }
        void main(){
          bool canal=kind<1.5;
          float t=canal?canalClock:clock;
          // 总干渠和双隧洞在进出口共用展示坐标，竖井中由中心线弧长插值。
          float travel=kind<.5?-site.y:path.y*160.-${(75+middleLayout.world(-28)+28).toFixed(1)};
          vec2 p=canal?vec2(path.x*2.,travel-t*3.5):site.yx-vec2(.22,.91)*t;
          float n=mist(p*vec2(.67,.36));
          float v=mist(p*vec2(3.,1.2)+n);
          float r=mist(p*vec2(1.65,2.7)+n*1.4+.21*t);
          vec3 color=kind>3.5?vec3(.42,.245,.074):kind>2.5?vec3(.028,.251,.249):kind>1.5?vec3(.013,.215,.338):vec3(.007,.248,.492);
          color*=.71+.33*n+.18*r+.23*v;
          color+=vec3(.069,.126,.122)*smoothstep(1.14,1.64,r+v);
          color+=vec3(.37,.46,.50)*smoothstep(1.58,1.97,r+v);
          if(canal) {
            float side=abs(path.x);
            if(kind<.5)color+=vec3(.04,.24,.15)*smoothstep(.77,1.,side);
            float d=abs(path.y-progress)*160.;
            float plume=(1.-smoothstep(.0,5.3,d))*(.67+.33*n);
            float at=abs(mod(travel-3.5*t+side*1.53+4.,8.)-4.);
            float arrow=(1.-smoothstep(.11,.23,at))*(1.-smoothstep(.47,.55,side));
            color=mix(color,vec3(.31,1.,1.),plume*step(.001,amount));
            color+=vec3(.86,1.,1.)*arrow*step(.001,amount);
            color+=vec3(.46,.84,.87)*step(.001,amount)*(1.-smoothstep(.22,.67,d));
          }
          gl_FragColor=vec4(color,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    })
  }
  function stream(parent:T.Group,kind:number,x:number,z:number,w:number,d:number,y:number){
    const mesh=new T.Mesh(new T.PlaneGeometry(w,d).rotateX(-Math.PI/2).translate(x,y,z),water(kind))
    parent.add(mesh)
  }
  landscape(root,true,upper=>water(upper?4:3))
  stream(root,2,0,86.99,200,26,14)
  stream(root,3,0,-5,200,23,2)
  stream(root,4,-53,-45,94,38,8)
  stream(hidden,4,47,-45,106,38,8)
  // At the excavation lip the river section is filled only down to the actual bed.
  function section(parent:T.Group,x:number,z:number,y:number,length:number,tint:number){
    const profile:number[]=[],xx=x+(x===-100?-.026:.026)
    for(let i=0;i<length*2;i++){
      const a=z+i*.5,b=a+.5,ya=Math.min(y,height(x,a)),yb=Math.min(y,height(x,b))
      if(ya===y&&yb===y)continue
      profile.push(xx,ya,a,xx,y,a,xx,y,b,xx,ya,a,xx,y,b,xx,yb,b)
    }
    const face=new T.BufferGeometry()
    face.setAttribute('position',new T.Float32BufferAttribute(profile,3));face.computeVertexNormals()
    parent.add(new T.Mesh(face,new T.MeshLambertMaterial({color:tint,side:T.DoubleSide})))
  }
  section(cut,-6,-64,8,38,0xad8142)
  section(root,-100,-64,8,38,0xad8142)
  section(hidden,100,-64,8,38,0xad8142)
  for(const edge of [-100,100])section(root,edge,-16.5,2,23,0x1a7c89)
  function channel(first:number,last:number){
    const pts:number[]=[],uv:number[]=[],ids:number[]=[]
    for(let z=first;z>=last;z-=.25){
      const x=axis(z),y=level(z),k=pts.length/3
      for(const a of [-1,1]){pts.push(x+2.8*a,y,z);uv.push(a,(75-z)/160)}
      if(k)ids.push(k-2,k-1,k,k-1,k,k+1)
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pts,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(ids);root.add(new T.Mesh(g,water(0)))
  }
  channel(74,-28);channel(-62,-86)
  for(const x of [-1.68,1.68]){
    const path=tunnel(x)
    const g=new T.TubeGeometry(path,segments,1.16,20,false)
    const uv=g.getAttribute('uv')
    for(let i=0;i<uv.count;i++)uv.setXY(i,Math.sin(uv.getY(i)*Math.PI*2),tunnelProgress(uv.getX(i)))
    const jacket=new T.Mesh(new T.TubeGeometry(path,segments,1.33,20,false),new T.MeshPhongMaterial({
      transparent:true,opacity:.21,color:0xc3e4ec,depthWrite:false,
    }))
    const rings=new T.InstancedMesh(new T.TorusGeometry(1.28,.125,6,22),new T.MeshLambertMaterial({color:0x7a909b}),21)
    const rotation=new T.Quaternion(),normal=new T.Vector3(0,0,1),one=new T.Vector3(1,1,1)
    for(let i=0;i<=20;i++){
      const t=i/20
      rings.setMatrixAt(i,new T.Matrix4().compose(path.getPointAt(t),rotation.setFromUnitVectors(normal,path.getTangentAt(t)),one))
    }
    cut.add(new T.Mesh(g,water(1)),jacket,rings)
  }
  let prev=0
  return (v:Transfer,t:number)=>{
    if(v.motion&&prev>0){
      const dt=Math.max(0,Math.min(.2,t-prev))
      clock.value+=dt
      if(v.built)canalClock.value+=dt*v.amount
    }
    prev=t;amount.value=v.built?v.amount:0;progress.value=v.progress
  }
}
