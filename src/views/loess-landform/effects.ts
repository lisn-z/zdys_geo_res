import * as THREE from 'three'
import { clamp, headFront, processes, ramp, type Model, type Stream, type Surface } from './contract'

const {sin,cos,min,max,hypot,abs}=Math
function generator(seed:number){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
}
const attribute=(count:number,size:number)=>new THREE.BufferAttribute(new Float32Array(count*size),size).setUsage(THREE.DynamicDrawUsage)
type Phase=ReturnType<typeof processes>

// 风尘、入水泥沙、落块与飞沫合批绘制。光点边缘按像素大小渐隐，避免远景闪烁。
function particlePool(scene:THREE.Scene){
  const count=5200
  const pos=attribute(count,3),data=attribute(count,4)
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',pos)
  geometry.setAttribute('style',data)
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec4 style;
      varying vec4 v;
      void main(){
        vec4 eye=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*eye;
        float size=style.x*1090./max(eye.z*-1.,1.);
        gl_PointSize=clamp(size,1.75,style.z>2.5 ? 212.:15.);
        v=style;
        v.y*=smoothstep(2.,7.,-eye.z)*smoothstep(.06,1.,size);
      }
    `,
    fragmentShader:`
      varying vec4 v;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float r=dot(p,p);
        vec3 col;
        float alpha;
        if(v.z>2.5){
          float w=sin(v.w*37.+p.y*5.-p.x*7.)*sin(p.x*6.+p.y*8.);
          r+=w*.18+.11*sin(p.x*12.+sin(p.y*9.)+v.w*2.);
          col=mix(vec3(.86,.63,.34),vec3(1.,.89,.64),v.w);
          alpha=pow(max(0.,1.-r),2.)*.72;
        }else{
          col=mix(vec3(.95,.64,.25),vec3(1.,.95,.65),v.w);
          if(v.z>.5)col=mix(vec3(.58,.30,.12),vec3(.93,.62,.23),v.w);
          if(v.z>1.5)col=vec3(.86,.96,1.);
          col*=.88-.22*p.y-.10*p.x;
          alpha=1.-smoothstep(.31,1.,r);
        }
        gl_FragColor=vec4(col,alpha*v.y);
      }
    `,
  })
  const mesh=new THREE.Points(geometry,material)
  mesh.name='风尘、泥沙、碎屑与飞沫'
  mesh.renderOrder=6
  mesh.frustumCulled=false
  scene.add(mesh)
  let n=0
  return {
    emit(x:number,y:number,z:number,size:number,alpha:number,mode:number,tint:number){
      if(alpha<=.002||n>=count)return
      pos.setXYZ(n,x,y,z)
      data.setXYZW(n++,size,alpha,mode,tint)
    },
    flush(){
      mesh.visible=n>0
      geometry.setDrawRange(0,n)
      if(n)pos.needsUpdate=data.needsUpdate=true
      n=0
    },
  }
}
type Emit=ReturnType<typeof particlePool>['emit']

function atmosphere(scene:THREE.Scene,surface:Surface,emit:Emit){
  const random=generator(12531)
  const seeds=Array.from({length:2400},()=>({x:random(),z:random(),age:random(),scale:random(),shade:random()}))
  const geometry=new THREE.BufferGeometry(),pos=attribute(seeds.length*2,3)
  const tint=new Float32Array(seeds.length*6)
  for(let i=0;i<seeds.length;i++)tint.set([.055,.18,.28,.97,1,1],i*6)
  geometry.setAttribute('position',pos)
  geometry.setAttribute('color',new THREE.BufferAttribute(tint,3))
  const rain=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({transparent:true,vertexColors:true,depthWrite:false}))
  rain.name='降雨'
  rain.frustumCulled=false
  rain.renderOrder=5
  scene.add(rain)
  return (m:Model,q:Phase,t:number)=>{
    const dust=m.effects?1-ramp(.174,.21,m.p):0
    if(dust>0){
      for(let i=0;i<seeds.length;i++){
        const {x,z,age,scale,shade}=seeds[i]!
        const phase=(age+t*(.105+.057*scale))%1
        const px=(x-.5)*178+phase*54-26
        const pz=(z-.5)*123+phase*6+sin(t*.81+shade*40)
        const h=(1-phase)*(7+scale*17)+.8*sin(phase*6.28)*scale
        const alpha=dust*ramp(0,.19,phase)*ramp(1,.92,phase)
        if(i<160)emit(px,surface(px,pz)+h+2,pz,12+scale*23,alpha*.31,3,shade)
        else emit(px,surface(px,pz)+h,pz,.108+scale*.19,alpha*.84,0,shade)
      }
    }
    const shower=ramp(.2,.234,m.p)*ramp(.81,.64,m.p)
    rain.visible=m.effects&&shower>.02
    if(!rain.visible)return
    const power=[.42,.68,1][m.rain]!
    const limit=Math.floor(seeds.length*power)
    for(let i=0;i<limit;i++){
      const {x,z,age,scale}=seeds[i]!
      const f=(age+t*(1.08+.4*scale))%1
      const px=(x-.5)*154+3*f,pz=(z-.5)*115
      const y=surface(px,pz)+29*(1-f),length=1.15+scale*.73
      pos.setXYZ(i*2,px-length*.10,y+length,pz)
      pos.setXYZ(i*2+1,px,y,pz)
      if(f>.89)emit(px,y-29*(1-f)+.055,pz,.16+scale*.24,q.storm*ramp(1,.9,f)*.85,2,scale)
    }
    geometry.setDrawRange(0,limit*2)
    pos.needsUpdate=true
    rain.material.opacity=(.45+.15*power)*shower
  }
}

// 在两侧坡面抽取细小汇流路径，沿实时高程向低处逐步追踪。流束末端遇洼地自然收束。
function sheetFlow(scene:THREE.Scene,surface:Surface,streams:Stream[]){
  const random=generator(1093)
  const sites=streams.flatMap(({path},id)=>Array.from({length:id===0?22:id===1?16:7},(_,j)=>{
    const i=1+Math.floor(random()*(path.length-3))
    const [x,z]=path[i]!,[u,v]=path[i+1]!
    const a=(j%2===0?-1:1)*(3.5+random()*7)/(hypot(u-x,v-z)||1)
    return {x:x+(v-z)*a,z:z-(u-x)*a,phase:random()*9}
  }))
  const steps=17,total=sites.length*steps*2
  const g=new THREE.BufferGeometry(),pos=attribute(total,3),info=attribute(total,3),indices=[]
  for(let i=0;i<sites.length;i++)for(let j=1;j<steps;j++){
    const k=2*(i*steps+j)
    indices.push(k-2,k-1,k,k,k-1,k+1)
  }
  g.setIndex(indices)
  g.setAttribute('position',pos)
  g.setAttribute('run',info)
  const time={value:0},strength={value:0}
  const mat=new THREE.ShaderMaterial({
    transparent:true,side:THREE.DoubleSide,forceSinglePass:true,depthWrite:false,
    uniforms:{time,strength},
    vertexShader:`
      attribute vec3 run;
      varying vec3 v;
      void main(){v=run;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      uniform float time,strength;
      varying vec3 v;
      void main(){
        float phase=v.x-time;
        float shine=smoothstep(.16,.92,sin(phase*1.5+.27*v.y)*.73+.39*sin(phase*3.73));
        float rim=1.-smoothstep(.05,1.,abs(v.y));
        vec3 col=mix(vec3(.13,.28,.36),vec3(.87,.98,1.),shine+.14*rim);
        gl_FragColor=vec4(col, v.z*rim*strength*(.70+.30*shine));
      }
    `,
  })
  const mesh=new THREE.Mesh(g,mat)
  mesh.name='坡面细流'
  mesh.renderOrder=1
  mesh.frustumCulled=false
  scene.add(mesh)
  return (m:Model,q:Phase,t:number,refresh:boolean)=>{
    strength.value=ramp(.208,.24,m.p)*ramp(.57,.32,m.p)*(.68+.48*q.runoff)
    mesh.visible=m.effects&&strength.value>.005
    if(!mesh.visible)return
    time.value=t
    if(!refresh)return
    let cursor=0
    for(const site of sites){
      let {x,z}=site,dx=0,dz=0
      const first=cursor
      for(let j=0;j<steps;j++){
        const gx=surface(x-.48,z)-surface(x+.48,z),gz=surface(x,z-.48)-surface(x,z+.48)
        const norm=hypot(gx,gz)
        if(norm<.015)break
        dx=.57*dx+gx/norm
        dz=.57*dz+gz/norm
        const d=hypot(dx,dz)||1
        dx/=d;dz/=d
        const width=(.16+.016*j)*(.65+.84*q.runoff)
        for(const side of [-1,1]){
          const px=x+side*width*dz,pz=z-side*width*dx
          pos.setXYZ(cursor,px,surface(px,pz)+.066,pz)
          info.setXYZ(cursor++,site.phase+j*.61,side,ramp(0,4,j)*ramp(16,11,j))
        }
        const nx=x+.61*dx,nz=z+.61*dz
        if(surface(nx,nz)>=surface(x,z))break
        x=nx;z=nz
      }
      while(cursor<first+2*steps){
        pos.setXYZ(cursor,x,surface(x,z)+.066,z)
        info.setXYZ(cursor++,0,0,0)
      }
    }
    pos.needsUpdate=info.needsUpdate=true
  }
}

// 波纹坐标沿实际流程增加。沟头向上游延伸时，流纹与泥沙依然向下游运动。
function channel(scene:THREE.Scene,surface:Surface,stream:Stream,id:number,emit:Emit){
  const rows=stream.path.length,cols=id===0?11:7
  const pos=attribute(rows*cols,3),info=attribute(rows*cols,3),indices=[]
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',pos)
  geometry.setAttribute('river',info)
  for(let i=1;i<rows;i++)for(let j=1;j<cols;j++){
    const k=i*cols+j
    indices.push(k-cols-1,k-1,k,k-cols-1,k,k-cols)
  }
  geometry.setIndex(indices)
  let length=0
  const samples=stream.path.map(([x,z],i)=>{
    const [x0,z0]=stream.path[max(0,i-1)]!,[x1,z1]=stream.path[min(rows-1,i+1)]!
    const scale=1/(hypot(z1-z0,x1-x0)||1)
    length+=hypot(x-x0,z-z0)
    return {x,z,s:length,nx:(z1-z0)*scale,nz:(x0-x1)*scale,y:0,w:0,alpha:0}
  })
  const time={value:0},silt={value:0}
  const material=new THREE.ShaderMaterial({
    transparent:true,side:THREE.DoubleSide,depthWrite:false,forceSinglePass:true,
    uniforms:{time,silt},
    vertexShader:`
      attribute vec3 river;
      varying vec3 span;
      varying float visible;
      void main(){
        span=river;
        vec4 eye=modelViewMatrix*vec4(position,1.);
        visible=1.-.67*smoothstep(155.,290.,-eye.z);
        gl_Position=projectionMatrix*eye;
      }
    `,
    fragmentShader:`
      uniform float time,silt;
      varying vec3 span;
      varying float visible;
      float hash(vec2 p){
        vec3 a=fract(p.xyx*vec3(.1031,.1173,.1261));
        a+=dot(a,a.yzx+19.19);
        return fract((a.x+a.y)*a.z);
      }
      float ripple(vec2 p){
        vec2 a=floor(p),b=fract(p);
        b=b*b*(3.-2.*b);
        float v=mix(mix(hash(a),hash(a+vec2(1,0)),b.x),mix(hash(a+vec2(0,1)),hash(a+1.),b.x),b.y);
        vec2 spanWidth=fwidth(p);
        return mix(v,.5,smoothstep(.5,1.72,max(spanWidth.x,spanWidth.y)));
      }
      void main(){
        float x=span.x, y=span.y-.84*time;
        float mask=1.-smoothstep(.82,1.,abs(x));
        float u=x+.08*sin(y*1.73+3.*x)+.04*cos(y*.92-5.1*x);
        float large=ripple(vec2(u*2.66,y*.38));
        float gleam=ripple(vec2(u*5.2,(span.y-time)*2.75+u*u*1.03));
        float foam=ripple(vec2(u*16.2,y*1.84+u*3.));
        vec3 mud=mix(vec3(.133,.46,.49),vec3(.609,.43,.217),silt);
        vec3 edge=mix(vec3(.63,.805,.728),vec3(.99,.787,.49),silt);
        vec3 water=mix(mud,edge,.07+.47*abs(x)+.39*large);
        water+=vec3(.27,.32,.34)*smoothstep(.59,.88,gleam*.82+foam*.18)+.14*(gleam-.5);
        water+=vec3(.29)*smoothstep(.59,.95,abs(x))*smoothstep(.36,.79,foam);
        gl_FragColor=vec4(water,span.z*mask*visible);
      }
    `,
  })
  const mesh=new THREE.Mesh(geometry,material)
  mesh.name=id===0?'主沟浑水':'汇入主沟的支流'
  mesh.frustumCulled=false
  mesh.renderOrder=id===0?3:2
  scene.add(mesh)
  const random=generator(211+id)
  const grains=Array.from({length:min(id===0?195:id===1?87:39,Math.ceil(length*1.7))},()=>({s:random(),a:random(),b:random(),c:random()}))
  function update(m:Model,q:Phase){
    const front=id===1?headFront(m.p):0
    const reach=id===0?ramp(.207,.33,m.p):id===1?ramp(.33,.38,m.p):ramp(.24,.39,m.p)
    const wet=reach*(id===0?.94:id===1?.51+.44*q.storm:.94*q.storm)
    mesh.visible=wet>.003
    if(!mesh.visible)return
    silt.value=clamp(.16+q.runoff*(.43+.72*q.storm)*ramp(.24,.4,m.p))
    const trunk=.33+.67*ramp(.23,.39,m.p)
    for(let i=0;i<rows;i++){
      const a=samples[i]!,u=i/(rows-1)
      const tip=id===1?ramp(front-.028,front+.026,u):id===0?1:ramp(front,front+.069,u)
      const width=stream.width*(.51+.07*sin(a.s*1.19)+.062*cos(a.s*.37))
      const throat=id===0?trunk:id===1?.82+.24*u:.43+.66*u
      a.w=width*(.64+.45*q.runoff)*throat*tip
      a.alpha=wet*tip
      a.y=surface(a.x,a.z)+.10+a.w*(id===0?.144:.113)
    }
    // 从下游反推水位，在小洼地蓄平水面；丘间鞍部尚未切开时只保留实际汇水段。
    for(let i=rows-2;i>=0;i--){
      const a=samples[i]!,next=samples[i+1]!
      const excess=max(0,next.y-a.y)
      const gap=id===0?.58:.26
      a.y+=min(excess,gap)
      a.alpha*=ramp(gap,gap*.78,excess)
    }
    // 以实测河床为准，上游未冲开的沟头无水。岸边由地形深度裁切，避免悬浮。
    for(let i=0;i<rows;i++){
      const {x,y,z,nx,nz,w,alpha,s}=samples[i]!
      const before=samples[max(0,i-2)]!,after=samples[min(rows-1,i+2)]!
      const active=alpha*ramp(.16,.01,after.y-before.y)
      for(let j=0;j<cols;j++){
        const k=i*cols+j,u=2*j/(cols-1)-1
        const px=x+nx*u*w,pz=z+nz*u*w
        const depth=y-surface(px,pz)
        pos.setXYZ(k,px,y,pz)
        info.setXYZ(k,u,s,active*ramp(-.09,.073,depth))
      }
    }
    pos.needsUpdate=info.needsUpdate=true
  }
  return (m:Model,q:Phase,travel:number,sediment:number,refresh:boolean)=>{
    if(refresh)update(m,q)
    time.value=travel
    if(!m.effects||!mesh.visible||q.storm<.01)return
    for(const {s,a,b,c} of grains){
      const u=(s+sediment*(.73+.42*a)/length)%1
      const f=u*(rows-1),i=Math.floor(f),v=f-i
      const p=samples[i]!,r=samples[i+1]!
      const side=(b-.5)*p.w
      const x=p.x+(r.x-p.x)*v+side*p.nx,z=p.z+(r.z-p.z)*v+side*p.nz
      const y=p.y+(r.y-p.y)*v+.035
      if(y<surface(x,z)||r.y>p.y+.01)continue
      emit(x,y,z,.14+.17*c,p.alpha*q.storm*ramp(1,.963,u),c>.8?2:1,a)
    }
  }
}

// 汇水区上游一小段坡面上的细流和崩下的土粒。横向只随地形路径变化，不跟随镜头。
function gullyHead(surface:Surface,path:Stream['path'],emit:Emit){
  const random=generator(875)
  const seeds=Array.from({length:160},()=>({s:random(),a:random(),b:random(),c:random()}))
  return (m:Model,q:Phase,t:number)=>{
    if(!m.effects||m.p<=.35||m.p>=.68)return
    const active=ramp(.35,.39,m.p)*ramp(.68,.65,m.p)
    const f=headFront(m.p)*(path.length-1)
    const i=min(Math.floor(f),path.length-2)
    const [x,z]=path[i]!,[x1,z1]=path[i+1]!
    const d=hypot(x1-x,z1-z)||1
    const ux=(x1-x)/d,uz=(z1-z)/d
    const cx=x+(x1-x)*(f-i),cz=z+(z1-z)*(f-i)
    for(let k=0;k<seeds.length;k++){
      const {s,a,b,c}=seeds[k]!
      const age=(s+t*(.73+b*.61))%1
      const spray=k<50
      const along=spray?1.35+age*1.54:-1.6+age*(4.85+1.17*b)
      const cross=(a-.5)*(spray?.98+age*1.1:3.7-2.8*age)
      const px=cx+along*ux+cross*uz,pz=cz+along*uz-cross*ux
      const h=surface(px,pz)
      const lift=(spray?.28+c*.53:.12)*sin(Math.PI*age)
      emit(px,h+.053+lift,pz,.09+.22*c,active*sin(Math.PI*age)*(.49+.61*q.runoff),spray||c>.78?2:1,a)
    }
  }
}

// 与陡崖共用 0.5 网格和三角形方向。裂隙从崖顶沿近直立的节理下延，
// 水分在两侧洇开，崩落后移除原崖面上的痕迹。
function joints(scene:THREE.Scene,surface:Surface){
  const cols=27,rows=17
  const pos=attribute(cols*rows,3),depth=attribute(cols*rows,1),indices=[]
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',pos)
  geometry.setAttribute('drop',depth)
  for(let j=0;j<rows-1;j++)for(let i=0;i<cols-1;i++){
    const a=j*cols+i
    indices.push(a,a+cols,a+1,a+1,a+cols,a+cols+1)
  }
  geometry.setIndex(indices)
  const opening={value:0},soak={value:0},fade={value:0}
  const mat=new THREE.ShaderMaterial({
    uniforms:{opening,soak,fade},
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    vertexShader:`
      attribute float drop;
      varying vec3 loc;
      void main(){
        loc=vec3(position.x,drop,position.z);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      varying vec3 loc;
      uniform float opening,soak,fade;
      float joint(float at,float s,float tilt,float reach){
        float f=sin(14.3*s+at)+.41*sin(41.*s-at)+.17*cos(127.*s+at);
        float d=loc.x-at-tilt*s-.12*f;
        float fork=abs(d+.98*(s-.42))+.12+2.2*max(.0,.42-s);
        return min(abs(d),fork)+4.3*max(.0,s-reach*(.19+.81*opening));
      }
      void main(){
        float x=loc.x;
        float rear=loc.z+18.43+.22*sin(2.31*x)+.083*sin(7.3*x)+.041*cos(18.*x);
        float s=loc.y*.78+.102*max(0.,rear);
        float d=min(joint(34.8,s,-.18,.87),joint(37.45,s,.33,1.04));
        d=min(d,min(joint(39.22,s,-.19,.67),joint(41.84,s,.31,.97)));
        d=min(abs(rear)+max(0.,abs(x-38.42)-3.54),d+max(0.,-rear));
        float width=(.044+.123*opening)*(.87+.18*sin(31.*s+x*4.)+.11*sin(16.*x-s));
        float aa=min(.14,.5*fwidth(d)+.009);
        float crack=1.-smoothstep(width-aa,width+aa,d);
        float wet=1.-smoothstep(.07,.34+.59*soak,d+.072*sin(11.*x+23.*s));
        float edge=1.-smoothstep(1.01,1.19,s);
        gl_FragColor=vec4(mix(vec3(.29,.15,.058),vec3(.118,.062,.029),crack),
          fade*edge*max(.53*soak*wet,crack*(.49+.45*opening)));
      }
    `,
  })
  const mesh=new THREE.Mesh(geometry,mat)
  mesh.name='崖顶张裂与雨水入渗'
  mesh.frustumCulled=false
  scene.add(mesh)
  return (p:number)=>{
    mesh.visible=p>.632&&p<.724
    if(!mesh.visible)return
    opening.value=ramp(.649,.68,p)
    soak.value=ramp(.645,.67,p)
    fade.value=ramp(.632,.651,p)*ramp(.724,.677,p)
    for(let i=0;i<cols;i++){
      const x=32+i*.5,top=surface(x,-20.5)
      const height=max(1,top-surface(x,-13.5))
      for(let j=0;j<rows;j++){
        const z=-21+j*.5,y=surface(x,z),k=j*cols+i
        pos.setXYZ(k,x,y,z)
        depth.setX(k,clamp((top-y)/height))
      }
    }
    pos.needsUpdate=depth.needsUpdate=true
  }
}

// 每个块体均以相对演变进度而非播放时间求解，回拖时落点、大小和崩塌顺序可复现。
function collapse(scene:THREE.Scene,surface:Surface,emit:Emit){
  const cracks=joints(scene,surface)
  const random=generator(6211)
  const debris=Array.from({length:118},(_,i)=>{
    const large=i<6
    const x=large?34.3+1.53*i:34.3+8*random()
    const r=large?.84+random()*.37:.075+.42*random()**2
    return {x,r,large,offset:random(),delay:.673+(large?.012:.035)*random()+.001*abs(x-38),h:.3+.68*random(),
      lateral:(random()-.5)*(large?1.62:5.5),run:random(),spin:random()}
  }).sort((a,b)=>a.delay-b.delay)
  const stone=new THREE.DodecahedronGeometry(1,0)
  const v=stone.getAttribute('position')
  for(let i=0;i<v.count;i++){
    const x=v.getX(i),y=v.getY(i),z=v.getZ(i)
    v.setXYZ(i,x*(1-.12*y)+.15*y*z,y+.19*x+.12*x*z,z*(1+.24*x))
  }
  stone.computeVertexNormals()
  const pile=new THREE.InstancedMesh(stone,new THREE.MeshLambertMaterial(),debris.length)
  pile.name='黄土崩塌与崖脚堆积'
  pile.frustumCulled=false
  pile.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  scene.add(pile)
  const dummy=new THREE.Object3D(),color=new THREE.Color()
  const a=new THREE.Color(0xad6939),b=new THREE.Color(0xe4ad6b)
  debris.forEach(({spin},i)=>pile.setColorAt(i,color.lerpColors(a,b,spin)))
  return (m:Model,refresh:boolean)=>{
    if(refresh)cracks(m.p)
    pile.visible=m.p>.673
    if(!pile.visible||!refresh)return
    let count=0
    for(const frag of debris){
      const {x,r,large,offset,delay,h,lateral,run,spin}=frag
      const f=clamp((m.p-delay)/(.042+.014*offset))
      if(f<=0)continue
      const peak=surface(x,-20.5),base=surface(x,-13.8)
      const grow=ramp(0,.135,f),fall=ramp(.09,.77,f)
      const px=x+lateral*fall,pz=-16.5+(2.9+run*(large?2.56:5.2))*(f<.71?f:.71+.29*ramp(.71,1,f))
      const y0=base+(peak-base)*(large?.78:h)
      const local=surface(px,pz)
      const impact=max(0,(f-.71)/.29)
      const bounce=r*(1-impact)*abs(sin(impact*5.8))*1.25
      const py=max(local+r*.38,y0-(y0-local-r*.38)*min(1,(f/.71)**2))+bounce
      dummy.position.set(px,py,pz)
      dummy.rotation.set(spin*.4+fall*(large?1.31:5.3),offset*1.46+lateral*f,spin-.5+fall*(large?.58:1.84))
      dummy.scale.set(r*grow,r*grow*(large?2.11:1.06),r*grow*.84)
      dummy.updateMatrix()
      pile.setMatrixAt(count++,dummy.matrix)
    }
    pile.count=count
    pile.instanceMatrix.needsUpdate=true
    if(!m.effects||m.p>=.77)return
    for(const {x,run,spin,delay,offset,lateral} of debris){
      const t=(m.p-delay-(.042+.014*offset)*.71)/.061
      if(t<=0||t>=1)continue
      const px=x+lateral*t,pz=-14.3+run*4.2+t*3
      const y=surface(px,pz)+.24+t*(1.7+2.6*spin)
      emit(px,y,pz,(1.84+run*4.1)*(.32+1.2*t),.43*ramp(0,.17,t)*ramp(1,.37,t)*ramp(.77,.754,m.p),3,spin)
    }
  }
}

export function addEffects(scene:THREE.Scene,surface:Surface,streams:Stream[]){
  const pool=particlePool(scene)
  const weather=atmosphere(scene,surface,pool.emit)
  const slopes=sheetFlow(scene,surface,streams)
  const rivers=streams.map((s,i)=>channel(scene,surface,s,i,pool.emit))
  const head=gullyHead(surface,streams[1]!.path,pool.emit)
  const blocks=collapse(scene,surface,pool.emit)
  let previous=''
  // 降雨和植被只改变之后的流速，不能用新流速重算已走过的路程。
  let slopeTravel=0,streamTravel=0,grainTravel=0
  return (m:Model,clock:number,dt:number)=>{
    const key=[m.p,m.rain,m.cover,m.resistance,m.dam,m.terrace,m.effects,m.human].join('/')
    const refresh=key!==previous
    const q=processes(m)
    weather(m,q,clock)
    slopeTravel+=dt*(1.8+2.5*q.runoff)
    streamTravel+=dt*(2.1+q.runoff*2.4)
    grainTravel+=dt*(2.9+3.5*q.runoff)
    slopes(m,q,slopeTravel,refresh)
    for(const flow of rivers)flow(m,q,streamTravel,grainTravel,refresh)
    head(m,q,clock)
    blocks(m,refresh||(m.effects&&m.p>.70&&m.p<.77))
    pool.flush()
    previous=key
  }
}
