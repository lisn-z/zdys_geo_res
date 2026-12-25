import * as T from 'three'
import {rotationSign,frontAxis,frontalOffset,center,coldDepth,frontX,vortex,warmX,type Experiment} from './model'

const V=T.Vector3
type Ground=(x:number,z:number)=>number
// 一组随相机转向的流线。每帧只改相位，改变锋位时再更新几何。
function streamlines(){
  const samples=68,maxLines=22,n=(samples+1)*2
  const geometry=new T.BufferGeometry()
  const pos=new T.BufferAttribute(new Float32Array(n*maxLines*3),3)
  const dir=new T.BufferAttribute(new Float32Array(n*maxLines*3),3)
  const info=new T.BufferAttribute(new Float32Array(n*maxLines*4),4)
  const opacity=new T.BufferAttribute(new Float32Array(n*maxLines),1)
  const index:number[]=[]
  for(let j=0;j<maxLines;j++)for(let i=0;i<samples;i++){
    const a=j*n+i*2
    index.push(a,a+1,a+2,a+2,a+1,a+3)
  }
  geometry.setIndex(index)
  geometry.setAttribute('lineOpacity',opacity)
  geometry.setAttribute('position',pos);geometry.setAttribute('axis',dir);geometry.setAttribute('info',info)
  const clock={value:0},rate={value:1}
  const mat=new T.ShaderMaterial({
    uniforms:{clock,rate},side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
    vertexShader:`
      attribute vec3 axis;
      attribute vec4 info;
      attribute float lineOpacity;
      varying vec4 mark;
      varying float alpha;
      void main(){
        mark=info;
        alpha=lineOpacity;
        float visible=smoothstep(9.,60.,distance(position,cameraPosition));
        mark.z*=.21+.79*visible;
        mark.y*=.21+.79*visible;
        vec3 across=cross(cameraPosition-position,axis);
        across/=max(length(across),.00001);
        vec3 v=position+across*mark.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);
      }`,
    fragmentShader:`
      varying vec4 mark;
      varying float alpha;
      uniform float clock,rate;
      void main(){
        float t=mark.x, y=abs(mark.y);
        float side=y/max(.01,abs(mark.z));
        float delta=fract(mark.w-clock*rate*.56);
        float edge=smoothstep(0.,.105,t)*(1.-smoothstep(.89,1.,t));
        float p=delta+.245*side;
        float aa=min(.075,.65*fwidth(mark.w)+.012);
        float head=(1.-smoothstep(.042-aa,.042+aa,abs(p-.79)))*(1.-smoothstep(.49,.72,side));
        float shaft=(1.-smoothstep(.05,.19,side))*(1.-smoothstep(.63,.75,delta))*smoothstep(.1,.55,delta);
        float glow=exp(-4.1*side*side)*(.64+.31*smoothstep(.0,.6,delta));
        float stroke=max(head,shaft*.6);
        vec3 col=mix(vec3(.12,.64,1.),vec3(1.,.44,.13),step(0.,mark.z));
        col=mix(col,vec3(.99,1.,.98),stroke);
        gl_FragColor=vec4(col,alpha*edge*max(stroke,glow));
      }`
  })
  const mesh=new T.Mesh(geometry,mat)
  mesh.renderOrder=13;mesh.frustumCulled=false
  const points=Array.from({length:samples+1},()=>new V())
  const tangent=new V()
  let count=0
  function line(warm:boolean,width:number,point:(v:T.Vector3,t:number)=>void,alpha=1){
    opacity.array.fill(alpha,count*n,(count+1)*n)
    let length=0
    for(let i=0;i<=samples;i++){
      const v=points[i]!
      point(v,i/samples)
      if(i)length+=v.distanceTo(points[i-1]!)
      const k=count*n+2*i
      pos.setXYZ(k,v.x,v.y,v.z);pos.setXYZ(k+1,v.x,v.y,v.z)
      for(let j=0;j<2;j++)info.setXYZW(k+j,i/samples,j?width:-width,warm?width:-width,length/13+count*.18)
    }
    for(let i=0;i<=samples;i++){
      tangent.subVectors(points[Math.min(i+1,samples)]!,points[Math.max(0,i-1)]!).normalize()
      for(let j=0;j<2;j++)dir.setXYZ(count*n+2*i+j,tangent.x,tangent.y,tangent.z)
    }
    count++
  }
  function rebuild(s:Experiment){
    count=0
    rate.value=.6+.67*s.strength
    const top=s.view==='top',cut=s.view==='section',pair=s.mode==='frontal'
    if(vortex(s.mode)||pair&&top){
      const c=center(s),out=s.mode==='high',sign=rotationSign(s.mode,s.south)
      // 低强度时，示踪箭头沿切线的速度也要足以分辨气压中心自身的东移。
      rate.value=(pair?1.5:1.15)+.52*s.strength
      const start=out?14:60,end=out?58:16
      const sweep=Math.abs(Math.log(end/start))/(pair?.3:.35)
      for(let j=0;j<7;j++)line(out,1.92,(v,t)=>{
        // 对数螺线的径向与切向分量之比固定，与 weatherAt 的近地风一致。
        const a=j*2*Math.PI/7-sign*t*sweep
        const r=start*(end/start)**t
        v.set(c.x+r*Math.cos(a),top?6:5.5+1.3*Math.sin(t*Math.PI),c.z+r*Math.sin(a))
      })
      if(!top){
        // 淡化垂直气流，仍可透过箭头辨认眼墙。水平环流保留原对比度。
        const verticalOpacity=.75
        for(let i=0;i<5;i++)line(!out,1.75,(v,t)=>{
          const a=i*Math.PI*.4-sign*t*1.6
          const p=out?1-t:t,r=16+p**3*10
          v.set(c.x+r*Math.cos(a),5+33*p,c.z+r*Math.sin(a))
        },verticalOpacity)
        line(false,1.85,(v,t)=>v.set(c.x,(out?42:33)-(out?36:25)*t,c.z),verticalOpacity)
        for(const k of [-1,1])line(!out,1.8,(v,t)=>{
          const p=out?1-t:t
          v.set(c.x+k*(13+43*p),35+4*Math.sin(p*2.6),c.z)
        })
      }
    }else{
      // 逆着锋面东移方向抬升的暖流，沿线传播速度要大于锋线平移速度。
      if(pair)rate.value=1.53+.47*s.strength
      else if(s.mode==='cold')rate.value=.91+.62*s.strength
      const stalled=s.mode==='stationary'
      for(const offset of cut?[0]:top?[-20,0,25]:[-9,13]){
        const z=offset*frontAxis(s)
        const west=frontX(s,z),east=warmX(s,z)
        const run=pair?Math.max(12,Math.min(36,(east-west)*.44)):49
        if(s.mode!=='warm'){
          line(false,2.05,(v,t)=>v.set(west-54+51*t,5.7-.8*t,z))
          line(true,2.15,(v,t)=>{
            const lift=t*t*(1.35-.35*t)
            const rise=stalled?24:31
            const x=west+run*(1-t)**3-rise*lift/(stalled?.61:1.08+.38*s.strength)
            v.set(x,8+rise*lift,z)
          })
        }
        if(s.mode==='warm'||pair){
          line(true,2.13,(v,t)=>{
            const x=east-run*(1-t)**3+63*t*t
            v.set(x,7.5+29*t*t,z)
          })
          line(false,1.92,(v,t)=>v.set(east+14+50*t,4.6+.6*t,z))
        }
      }
    }
    geometry.setDrawRange(0,count*samples*6)
    pos.needsUpdate=dir.needsUpdate=info.needsUpdate=opacity.needsUpdate=true
  }
  return {mesh,clock,rebuild}
}

// 同一剖线直接采样冷空气厚度。剖面有明暗渐变，地景仍能透出。
function crossSection(){
  const mode={value:0},top={value:0}
  const geometry=new T.PlaneGeometry(1,1,380,1)
  const depth=new T.BufferAttribute(new Float32Array(geometry.attributes.position!.count),1)
  geometry.setAttribute('depthAtX',depth)
  const material=new T.ShaderMaterial({
    uniforms:{mode,top},side:T.DoubleSide,transparent:true,forceSinglePass:true,depthWrite:false,
    vertexShader:`
      attribute float depthAtX;
      varying vec3 plane;
      void main(){
        plane=vec3(position.xy,depthAtX);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 plane;uniform float mode,top;
      void main(){
        float height=plane.y,d=height-plane.z;
        vec3 blue=vec3(.035,.55,.98),amber=vec3(1.,.37,.075);
        float aa=max(.08,fwidth(d));
        vec3 col=mix(blue,amber,smoothstep(-aa,aa,d));
        float edge=exp(-abs(d)*1.9)*smoothstep(.45,1.5,height);
        float strength=(1.-smoothstep(31.,44.,height))*(1.-smoothstep(75.,108.,abs(plane.x)));
        float alpha=mix(.22,.36,mode)*strength;
        alpha+=strength*edge*.65;
        gl_FragColor=vec4(mix(col,vec3(1.,.98,.86),edge*.95),alpha*(1.-top));
      }`
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false;mesh.renderOrder=10
  function rebuild(s:Experiment){
    mode.value=Number(s.view==='section');top.value=Number(s.view==='top')
    const pos=geometry.getAttribute('position'),uv=geometry.getAttribute('uv')
    for(let i=0;i<pos.count;i++){
      const x=218*(uv.getX(i)-.5)
      pos.setXYZ(i,x,uv.getY(i)*45,0)
      depth.setX(i,coldDepth(s,x,0))
    }
    pos.needsUpdate=depth.needsUpdate=true
  }
  return {mesh,rebuild}
}

function groundFront(ground:Ground){
  const geometry=new T.BufferGeometry()
  const pos=new T.BufferAttribute(new Float32Array(4200*3),3)
  const rgb=new T.BufferAttribute(new Float32Array(4200*3),3)
  // xy 是锋线在地面上的单位切向，zw 是沿切向、法向的局部坐标。
  const frame=new T.BufferAttribute(new Float32Array(4200*4),4)
  geometry.setAttribute('position',pos);geometry.setAttribute('color',rgb);geometry.setAttribute('frame',frame)
  const diagram={value:false},opacity={value:.96}
  const mat=new T.ShaderMaterial({
    vertexColors:true,transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true,
    uniforms:{diagram,opacity},
    vertexShader:`
      attribute vec4 frame;
      uniform bool diagram;
      varying vec3 ink;
      void main(){
        ink=color;
        vec3 p=position;
        if(diagram){
          // 先投影基点与切线，再在视平面作垂线。斜看时三角和半圆仍保持原比例。
          vec2 tangent=frame.xy;
          p.xz-=tangent*frame.z+vec2(tangent.y,-tangent.x)*frame.w;
          vec4 base=modelViewMatrix*vec4(p,1.);
          vec3 dir=mat3(modelViewMatrix)*vec3(tangent.x,0.,tangent.y);
          vec2 t=dir.xy*(-base.z)+base.xy*dir.z;
          float span=length(t);
          t/=max(.0001,span);
          // 沿锋线看去时等比缩小符号，避免远近两枚挤在一起。
          float scale=min(1.,1.35*span/max(.001,-base.z));
          base.xy+=(t*frame.z+vec2(-t.y,t.x)*frame.w)*scale;
          gl_Position=projectionMatrix*base;
        }else{
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }
      }`,
    fragmentShader:`
      uniform float opacity;
      varying vec3 ink;
      void main(){
        gl_FragColor=vec4(ink,opacity);
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(geometry,mat)
  mesh.frustumCulled=false
  let n=0
  const warm=new T.Color(0xff5129),cold=new T.Color(0x1873f4),white=new T.Color(0xd6faff)
  function put(x:number,z:number,color:T.Color,tx=0,tz=0,u=0,v=0){
    frame.setXYZW(n,tx,tz,u,v)
    pos.setXYZ(n,x+tx*u+tz*v,Math.max(0,ground(x,z))+.65,z+tz*u-tx*v)
    rgb.setXYZ(n++,color.r,color.g,color.b)
  }
  // 沿曲线按弧长等距排符号，法向取有向东分量的一侧。准静止锋的半圆在另一侧。
  function branch(s:Experiment,east:boolean){
    const pair=s.mode==='frontal',axis=frontAxis(s),stalled=s.mode==='stationary'
    const start=pair?-frontalOffset:-60,end=s.view==='section'?3:52
    const lineX=east?warmX:frontX
    function slope(offset:number){
      const a=axis*Math.max(start,offset-.1),b=axis*(offset+.1)
      return (lineX(s,b)-lineX(s,a))/(b-a)
    }
    function colorAt(i:number){
      return stalled?(i%2?warm:cold):s.mode==='warm'||east?warm:cold
    }
    function edge(offset:number,v:number,color:T.Color){
      const z=offset*axis,m=pair&&offset===start?0:slope(offset),tz=1/Math.hypot(m,1)
      put(lineX(s,z),z,color,m*tz,tz,0,v)
    }
    function glyph(offset:number,color:T.Color){
      const z=offset*axis,x=lineX(s,z),m=slope(offset),tz=1/Math.hypot(m,1)
      const tx=m*tz
      if(color===cold){
        put(x,z,color,tx,tz,-2.25,0)
        put(x,z,color,tx,tz,2.25,0)
        put(x,z,color,tx,tz,0,2.25*Math.sqrt(3))
      }else{
        const radius=2.65,side=stalled?-1:1
        for(let j=0;j<16;j++){
          const a=j*Math.PI/16,b=(j+1)*Math.PI/16
          put(x,z,color,tx,tz,0,0)
          put(x,z,color,tx,tz,radius*Math.cos(a),side*radius*Math.sin(a))
          put(x,z,color,tx,tz,radius*Math.cos(b),side*radius*Math.sin(b))
        }
      }
    }
    const spacing=pair?11:8
    let length=0,next=spacing/2
    for(let i=start;i<end;i++){
      const dx=lineX(s,axis*(i+1))-lineX(s,axis*i)
      const step=Math.hypot(dx,1)
      const color=colorAt(Math.floor((i-start)/spacing))
      edge(i,-.34,color);edge(i,.34,color);edge(i+1,-.34,color)
      edge(i+1,-.34,color);edge(i,.34,color);edge(i+1,.34,color)
      if(length+step>=next){
        const at=i+(next-length)/step
        if(at+2.7/step<=end)glyph(at,color)
        next+=spacing
      }
      length+=step
    }
  }
  function rebuild(s:Experiment){
    n=0
    diagram.value=!vortex(s.mode)&&(s.view==='world'||s.view==='top')
    opacity.value=s.view==='station'?.28:.96
    // 导览图层画在屋顶和气流上方，进站后仍按场景深度遮挡。
    mat.depthTest=!diagram.value
    mesh.renderOrder=diagram.value?15:11
    if(vortex(s.mode)){
      const c=center(s)
      for(const radius of [15,30,48]){
        for(let i=0;i<192;i++){
          if(i%6>=4)continue
          for(const j of [0,1,2,2,1,3]){
            const a=(i+(j>>1))*Math.PI/96,r=radius+(j%2-.5)*.32
            put(c.x+r*Math.cos(a),c.z+r*Math.sin(a),white)
          }
        }
      }
    }else{
      branch(s,false)
      if(s.mode==='frontal')branch(s,true)
    }
    geometry.setDrawRange(0,n);pos.needsUpdate=rgb.needsUpdate=frame.needsUpdate=true
  }
  return {mesh,rebuild}
}

export function createAir(ground:Ground){
  const root=new T.Group(),lines=streamlines(),slice=crossSection(),footprint=groundFront(ground)
  root.add(lines.mesh,slice.mesh,footprint.mesh)
  let last=''
  function update(s:Experiment,time:number){
    const key=[s.mode,s.view,s.t,s.strength,s.south].join('/')
    if(key!==last){
      lines.rebuild(s);slice.rebuild(s);footprint.rebuild(s)
      last=key
    }
    lines.clock.value=time
    lines.mesh.visible=s.flow
    slice.mesh.visible=s.air&&!vortex(s.mode)&&s.view==='section'
    footprint.mesh.visible=s.air
  }
  return {root,update}
}
