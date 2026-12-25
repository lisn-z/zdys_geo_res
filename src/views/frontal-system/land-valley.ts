import * as T from 'three'
import { fbm, hash, mix, noise, smooth } from '@/components/common/landform-lab/math'

const {abs,sin,cos,max,min,exp,hypot}=Math
export const span=(z:number)=>4.2+.54*sin(z*.139)+.33*cos(z*.221)+smooth(26,120,z)*3+smooth(156,312,abs(z))*2.6
export const axis=(z:number)=>-17.6+.08*z+smooth(327,144,abs(z))*(8.7*sin(z*.075+.44)-10*sin(.025*z))
const road0=(x:number)=>-8.7+1.45*sin(.12*x)+.9*cos(.175*x)
const road1=(x:number)=>25+2.45*cos(.095*x)-1.45*sin(.155*x)
export const route=(x:number,i:number)=>i?road1(x):road0(x)
export {stations} from './model'
const mountain=(x:number,z:number,cx:number,cz:number,a:number,b:number)=>exp(-(((x-cx)/a)**2+((z-cz)/b)**2))
const spine=(x:number,z:number)=>1-abs(2*noise(x,z)-1)
function elevation(x:number,z:number){
  const u=abs(x-axis(z))-span(z)
  const bank=u-.43*noise(x*.64,z*.55)
  if(bank<-2.5)return -2.5
  const basin=smooth(-2.5,2.75,bank)
  const relief=fbm(x*.037,z*.032)
  const flat=.09+.53*relief+.1*noise(x*.33,z*.38)
  const apron=max(smooth(23,99,-z),smooth(58,162,abs(x)),smooth(39,145,z))
  const shelf=smooth(69,179,hypot(x,z))
  const meadow=apron*(2+6.3*relief+2.6*noise(x*.067,z*.072))
  let hills=0
  if(apron>.01){
    const r=spine(x*.019+relief*.23,z*.024+.1*cos(x*.04))
    const jag=spine(x*.053,z*.061+.22*relief)
    const broad=spine(.009*x+.09*relief,.012*z)
    const far=smooth(155,340,hypot(x,z))
    const peaks=59*mountain(x,z,-122,-251,44,50)+70*mountain(x,z,103,-294,69,52)
      +43*mountain(x,z,205,-175,55,44)+42*mountain(x,z,-38,-339,44,81)
    const near=19*mountain(x,z,-69,-56,23,19)+22*mountain(x,z,55,-66,29,24)
      +12*mountain(x,z,0,-93,18,21)+9*mountain(x,z,-47,34,21,15)
    const ridge=(.49+.28*r+.08*jag+.27*broad)
    hills=(near*apron+peaks)*ridge+shelf*(11*broad+19*r+5*jag+12*relief-4)*(1+far*.99)
    hills*=.57*smooth(4,33+14*far,u)
  }
  return mix(-2.5,flat+(meadow+hills)*smooth(1,15,u),basin)
}

const nx=316,nz=274
const grid=(n:number,size:number,stretch:number)=>Float32Array.from({length:n+1},(_,i)=>{
  const t=i*2/n-1
  return t*(size+stretch*t**6)
})
const xs=grid(nx,99,470),zs=grid(nz,77,455)
const heights=new Float32Array((nx+1)*(nz+1))
for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++)heights[j*(nx+1)+i]=elevation(xs[i]!,zs[j]!)
function locate(grid:Float32Array,v:number){
  let a=0,b=grid.length-1
  while(a+1<b){
    const m=(a+b)>>>1
    if(grid[m]!>v)b=m;else a=m
  }
  return a
}
// Landmarks, trees, rain impacts and cameras use the actual triangle underfoot.
export function ground(x:number,z:number){
  const i=locate(xs,x),j=locate(zs,z),p=i+(nx+1)*j
  const u=(x-xs[i]!)/(xs[i+1]!-xs[i]!),v=(z-zs[j]!)/(zs[j+1]!-zs[j]!)
  const a=heights[p]!,b=heights[p+1]!,c=heights[p+nx+1]!,d=heights[p+nx+2]!
  return u+v<=1?a+(b-a)*u+(c-a)*v:d+(b-d)*(1-v)+(c-d)*(1-u)
}

// Terrain samples are concentrated around the river. Fine fields and soft painted
// shadows share a single mipmapped surface, independent of the viewing angle.
export function valley(root:T.Group){
  const geo=new T.PlaneGeometry(2,2,nx,nz).rotateX(-Math.PI/2)
  const p=geo.getAttribute('position'),uv=geo.getAttribute('uv')
  const colors=new Float32Array(3*p.count)
  for(let i=0;i<p.count;i++){
    const x=xs[i%(nx+1)]!,z=zs[Math.floor(i/(nx+1))]!
    p.setXYZ(i,x,heights[i]!,z)
    uv.setXY(i,.5+x/290,.5+z/290)
  }
  geo.computeVertexNormals()
  const normals=geo.getAttribute('normal'),c=new T.Color()
  const paints=['#50905a','#bbd763','#466948','#ae8a51','#b3a376','#717573','#637e96','#eaf6fb'].map(v=>new T.Color(v))
  const ink=(i:number)=>paints[i]!
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),y=p.getY(i),d=hypot(x,z)
    const grass=fbm(x*.147,z*.153),rock=noise(.047*x+.01*z,.059*z)
    const steep=smooth(.84,.53,normals.getY(i)+.25*(grass-.5))
    const horizon=smooth(63,207,d)
    c.copy(ink(0)).lerp(ink(1),smooth(.13,.78,.56*grass+.44*rock))
      .lerp(ink(2),smooth(.8,13,y)*.74)
      .lerp(ink(3),smooth(.23,-.08,y))
      .lerp(ink(4),smooth(-.03,-.79,y))
      .lerp(ink(5),steep)
      .lerp(ink(6),horizon*.68)
      .multiplyScalar(.78+.28*grass+.12*noise(.81*x,.72*z))
      .lerp(ink(7),smooth(41,49,y+.07*(d-255)+10*grass-12*steep)*smooth(188,250,d))
    c.toArray(colors,i*3)
  }
  geo.setAttribute('color',new T.BufferAttribute(colors,3))
  const size=1536,pix=size/290,buffer=new Uint8Array(size*size*4)
  const fields=[[1,.86,.43],[.93,.96,.42],[.46,.83,.37],[.45,.73,.46],[1,.67,.26],[.75,.96,.59]]
  for(let i=0;i<buffer.length;i+=4){
    const a=(i/4)%size,b=Math.floor(i/4/size),z=(b-size*.5)/pix,x=(a-size*.5)/pix
    let q=1,v=1,w=1
    if(abs(z)<53&&abs(x)<79&&abs(x-axis(z))>span(z)+3){
      const row=Math.floor((z+3)/7.2)
      const s=(x+.14*z+row*1.3)/12,t=(z+3)/7.2
      const j=Math.floor(s)
      const n=hash(j+113*row+44)
      if(n<.85&&s-j>.038&&t-row>.05&&(z>9||z<-22||abs(x)>53)){
        const hue=fields[Math.floor(6*hash(403+j+137*row))]!
        const stripe=.92+.08*sin(n>.42?t*44:s*81)
        q=hue[0]!*stripe;v=hue[1]!*stripe;w=hue[2]!*stripe
      }
    }
    buffer[i]=255*q;buffer[i+1]=255*v;buffer[i+2]=255*w;buffer[i+3]=255
  }
  // Write thin paths directly into the ground rather than floating separate surfaces.
  function path(x:number,z:number,radius:number,strength=1){
    const a=(x+145)*pix,b=(z+145)*pix
    for(let j=max(1,Math.floor(b-radius*pix));j<min(size-1,b+radius*pix+1);j++){
      for(let i=max(1,Math.floor(a-radius*pix));i<min(size-1,a+radius*pix+1);i++){
        const u=(i-a)/(pix*radius),v=(j-b)/(pix*radius)
        const k=4*(j*size+i)+3
        buffer[k]=Math.min(buffer[k]!,255*(1-strength*smooth(1,.43,u*u+v*v)))
      }
    }
  }
  function shadow(x:number,z:number,rx:number,rz:number,weight:number){
    if(abs(x)>136||abs(z)>136)return
    const a=(x+145)*pix,b=(z+145)*pix
    for(let j=max(1,Math.floor(b-rz*pix));j<min(size-1,b+rz*pix);j++){
      for(let i=max(1,Math.floor(a-rx*pix));i<min(size-1,a+rx*pix);i++){
        const u=(i-a)/(pix*rx),v=(j-b)/(pix*rz)
        const shade=1-weight*smooth(1,.12,u*u+v*v)
        const k=4*(j*size+i)
        buffer[k]=buffer[k]!*shade;buffer[k+1]=buffer[k+1]!*shade;buffer[k+2]=buffer[k+2]!*(.75*shade+.25)
      }
    }
  }
  const texture=new T.DataTexture(buffer,size,size)
  texture.magFilter=T.LinearFilter;texture.generateMipmaps=true;texture.minFilter=T.LinearMipmapLinearFilter
  texture.needsUpdate=true
  const mat=new T.MeshLambertMaterial({map:texture,vertexColors:true})
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 turf;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nturf=position;')
    shader.fragmentShader='varying vec3 turf;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    float foliage=1.-smoothstep(3.,15.,turf.y);
    float h=sin(turf.x*14.+5.*cos(turf.z*6.))*sin(turf.z*11.+3.*sin(turf.x*5.));
    float grain=h*(1.-smoothstep(.04,.37,length(fwidth(turf.xz))));
    float field=sin(2.5*turf.z+.56*sin(1.8*turf.x))*cos(turf.x*2.12+turf.z*.39);
    float contour=sin(turf.z*2.+.82*turf.y+.87*sin(turf.x+.19*turf.y));
    vec3 clay=vec3(.568,.372,.178)*(1.+.09*field);
    diffuseColor.rgb=mix(clay,diffuseColor.rgb,diffuseColor.a);
    diffuseColor.rgb*=1.+.17*grain+.047*field*foliage+.06*contour*(1.-foliage);
    diffuseColor.a=1.;
    `)
  }
  const floor=new T.Mesh(geo,mat)
  floor.name='river-valley'
  root.add(floor)
  const stream=new T.PlaneGeometry(2,2,12,540).rotateX(-Math.PI/2)
  const pos=stream.getAttribute('position'),v=stream.getAttribute('uv')
  for(let i=0;i<pos.count;i++){
    const u=pos.getX(i),t=pos.getZ(i),z=t*(130+t**6*371)
    pos.setXYZ(i,axis(z)+u*(span(z)+3.6),-.55,z)
    v.setXY(i,u,z)
  }
  const clock={value:0},water=new T.MeshLambertMaterial({color:0xffffff})
  water.onBeforeCompile=shader=>{
    shader.uniforms.running=clock
    shader.vertexShader='varying vec2 streamUv;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstreamUv=uv;')
    shader.fragmentShader='varying vec2 streamUv;uniform float running;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
    vec2 st=streamUv;
    float ripple=sin(st.y*3.3-running*2.1+2.4*sin(st.x*13.+st.y*.82-running*.62));
    float crosswave=sin(st.y*8.41+st.x*12.-running*5.1+sin(st.x*23.));
    float glint=smoothstep(1.23,1.64,ripple+.65*crosswave)*(1.-smoothstep(.1,.95,fwidth(st.y)));
    float edge=smoothstep(.41,.84,abs(st.x)+ripple*.029);
    vec3 stream=mix(vec3(.03,.33,.46),vec3(.055,.56,.53),edge);
    stream=mix(stream,vec3(.52,.98,1.),glint*.59+smoothstep(.61,.78,abs(st.x)+.04*crosswave)*.68);
    diffuseColor.rgb=stream;`)
  }
  const waterBody=new T.Mesh(stream,water);waterBody.name='valley-river'
  root.add(waterBody)
  return {shadow,clock,mat,water,path}
}
