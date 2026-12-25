import * as T from 'three'
import {fbm,hash,noise,smooth} from '@/components/common/landform-lab/math'
import {branchGeometry,broadleafMaterial} from '@/components/common/landform-lab/broadleaf'
import {Yard,type Point} from './voyageArt'

const {sin,cos,abs,PI}=Math

function tower(a:Yard,x:number,y:number,z:number){
  const dark=0x233b4a,red=0xc23724
  const ring=(h:number,k:number,r:number,c:number,b=r)=>a.rod([x,y+h,z],[x,y+k,z],r,c,20,b)
  ring(-y,.25,1.68,0x747363,1.3)
  ring(.25,.47,1.31,0xebd49e)
  for(let i=0;i<4;i++)ring(.47+1.36*i,1.83+1.36*i,.98-.1*i,i%2?red:0xfffce4,.88-.1*i)
  ring(5.91,6.18,.68,dark,1.03)
  ring(6.18,6.3,1.06,dark)
  ring(6.3,7.3,.56,0xffd15f)
  ring(7.3,7.44,.77,dark)
  ring(7.44,8.02,.81,red,.08)
  ring(8.02,8.62,.06,dark,.02)
  a.box(x,y+1.05,z+.94,.49,1.2,.14,dark)
  for(const h of [2.67,4.12,5.28])a.box(x,y+h,z+1.02-h*.072,.25,.37,.07,dark)
  for(let j=0;j<12;j++){
    const p=(i:number,h:number,r=.97):Point=>[x+r*cos(i*PI/6),y+h,z+r*sin(i*PI/6)]
    a.rod(p(j,6.3),p(j,6.76),.029,dark)
    a.rod(p(j,6.76),p(j+1,6.76),.029,dark)
    if(j%2===0)a.rod(p(j,6.3,.57),p(j,7.3,.57),.044,dark)
  }
}

export function island(rx:number,rz:number,height:number,seed:number,beacon:boolean):T.Group{
  const root=new T.Group(),a=new Yard()
  let seq=seed*37
  const rand=()=>hash(++seq),phi=rand()*6.28,shift=hash(seed+8)*100
  // 同一组极坐标采样决定海岸、浅礁和林线，给碎浪与独立礁石预留外圈。
  const shore=(u:number)=>.651+.084*sin(u*3+phi)+.054*cos(u*2-phi)+.036*sin(u*7-phi)+
    .074*(noise(cos(u)*4+shift,sin(u)*4)-.5)
  function level(u:number,t:number){
    const r=t*shore(u),x=r*cos(u),z=r*sin(u)
    const n=fbm(x*3+shift,z*3)
    const ridge=1-abs(noise(x*6+shift,z*5)*2-1)
    const b=.42+.58*n+.17*ridge+.12*sin(x*4+z*3+phi)
    return height*(.065*smooth(0,.21,1-t)+b*smooth(.08,.85,1-t))-.48*smooth(1,1.07,t)
  }
  const n=124,m=39,g=new T.PlaneGeometry(1,1,n,m),pos=g.getAttribute('position')
  const reef=new T.PlaneGeometry(1,1,n,8),q=reef.getAttribute('position')
  const col=new T.Color(),basalt=new T.Color(0x474e4c),turf=new T.Color(0x8eb442),sand=new T.Color(0xf7dda0)
  const colors=new Float32Array(pos.count*3)
  for(let i=0;i<=n;i++){
    const u=(i%n)*2*PI/n,r=shore(u),x=rx*cos(u),z=rz*sin(u)
    for(let j=0;j<=m;j++){
      const t=j/36,h=level(u,t),index=j*(n+1)+i
      pos.setXYZ(index,x*t*r,h,z*t*r)
      const grain=noise(x*t*.8+shift,z*t*.8)
      const slope=abs(level(u,t+.03)-h)*24/height
      col.setHex(0x287047).lerp(turf,grain)
      col.lerp(basalt,smooth(.53,1.55,slope)*.91)
      col.lerp(sand,smooth(.82,.98,t+grain*.076))
      col.multiplyScalar(.76+.26*grain+.12*sin(h*7+grain))
      col.toArray(colors,index*3)
    }
    for(let j=0;j<=8;j++){
      const d=r-.015+j*.019
      q.setXYZ(j*(n+1)+i,x*d,.057,z*d)
    }
  }
  g.setAttribute('color',new T.BufferAttribute(colors,3));g.computeVertexNormals()
  root.add(new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})))
  root.add(new T.Mesh(reef,new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 st;void main(){
      float u=st.x*6.2831853,d=st.y;
      float p=d+.038*sin(37.*u)+.022*cos(86.*u+4.*d);
      float k=smoothstep(.64,.96,sin(p*21.))*smoothstep(.25,1.,d);
      gl_FragColor=vec4(mix(vec3(.12,.81,.66),vec3(1.),k),(.5+.46*k)*smoothstep(.0,.72,d));
      #include <colorspace_fragment>
    }`
  })))
  const angle=.86+rand()*1.39,rad=shore(angle)*.61
  const bx=rx*rad*cos(angle),bz=rz*rad*sin(angle)
  if(beacon)tower(a,bx,level(angle,.61),bz)
  const trees=new T.InstancedMesh(branchGeometry(1),broadleafMaterial(),335),o=new T.Object3D()
  let total=0
  for(let i=0;i<335;i++){
    const u=rand()*6.28,t=.84*Math.sqrt(rand()),r=t*shore(u),x=rx*r*cos(u),z=rz*r*sin(u),y=level(u,t)
    if(beacon&&Math.hypot(x-bx,z-bz)<2.36)continue
    if(noise(x*.18+shift,z*.19)+rand()*.38<.53||abs(level(u,t+.03)-y)>height*.054)continue
    const h=1.32+rand()*1.98
    o.position.set(x,y-.29,z);o.rotation.y=u;o.scale.set(h*.63,h,h*.62);o.updateMatrix()
    trees.setMatrixAt(total,o.matrix)
    trees.setColorAt(total++,new T.Color([0x356936,0x76a739,0x2c774d,0x538f39][Math.floor(rand()*4)]!))
  }
  trees.count=total;root.add(trees)
  for(let i=0;i<98;i++){
    const u=rand()*6.28,t=.81+rand()*.28,r=shore(u)*t,x=rx*r*cos(u),z=rz*r*sin(u),y=level(u,t)
    if(noise(x*.19,z*.18+shift)<.44)continue
    const size=Math.min((1-r)*Math.min(rx,rz)*.8,.17+rand()**2*1.33)
    a.rod([x,y-.65*size,z],[x+.17*size,y+.92*size,z-.11*size],size,rand()<.42?0x827971:0x565b56,6,.58*size)
  }
  root.add(a.build())
  return root
}
