import * as T from 'three'
import type {FlowTravel,VisualState} from './visual'
import {precipitation,randomMap,sequence,streamGeometry} from './flow'

type Point=[number,number,number]
type Label={name:string,at:Point,dx:number,dy:number}
const {abs,sin,cos,max,min,exp}=Math
const smooth=T.MathUtils.smoothstep,mix=T.MathUtils.lerp
const bend=(z:number)=>sin(z*.146)*2.31+sin(z*.061)*3.98
const stage=(s:VisualState)=>s.discharge>0?.15+1.14*s.discharge:-2.32
const base=(x:number)=>-7.53+.51*sin(.23*x)+.22*cos(.54*x)+.096*cos(1.18*x)
const slope=(s:VisualState)=>.83+2.18*s.ground

// Gaining reach. The water table meets the stream at its current banks.
// The lower clay-rich layer bounds the unconfined gravel aquifer.
function terrain(x:number,z:number){
  const u=x-bend(z),d=abs(u),far=smooth(-z,7,65)
  const hills=1.29*sin(.35*x+.11*z)+.42*cos(.76*x-.32*z)+.61*sin(.49*z)
  const bank=-1.94+4.45*smooth(d,1.03,4.7)
  const rise=(u<0?4.74:3.78)*smooth(d,3.7,18.9)
  return bank+rise+hills*smooth(d,4.35,18.6)+far*smooth(d,4,35)*(13+6*sin(x*.14+z*.18)+4*cos(x*.31-z*.25))
}
function waterTable(x:number,s:VisualState){
  const y=stage(s),d=abs(x)
  return min(terrain(x,0),y+slope(s)*(1-exp(-.109*max(0,d-3.54))))
}
export function aquiferLabels(s:VisualState):Label[]{
  const tags:Label[]=[
    {name:s.discharge<=0?'干河床':s.ground>.002?'地下水补给河流':'河流',at:[0,max(-1.94,stage(s)-.46),.32],dx:22,dy:-45},
    {name:'地下水位',at:[-8,waterTable(-8,s),.26],dx:-37,dy:-39},
    {name:'含水层',at:[10,-3.96,.24],dx:42,dy:34},
    {name:'隔水层',at:[-6.2,base(-6.2)-1.18,.24],dx:-42,dy:27}
  ]
  if(s.infiltration>.005)tags.push({name:s.precipitation>.005?'降水下渗':'融水下渗',at:[-13,terrain(-13,0)-.77,.23],dx:14,dy:-56})
  return tags
}

function gravelMap(){
  const size=384,rand=sequence(33891)
  const buf=new Uint8Array(size*size)
  for(let i=0;i<buf.length;i++)buf[i]=87+rand()*43
  for(let k=0;k<4600;k++){
    const x=Math.floor(rand()*size),y=Math.floor(rand()*size)
    const r=1.7+rand()**3*8.5,b=r*(.42+.48*rand()),t=rand()-.5
    const tint=87+rand()*101
    for(let j=-Math.ceil(r);j<=r;j++)for(let i=-Math.ceil(r);i<=r;i++){
      const v=(j+i*t*.66)/b, u=i/r
      const d=u*u+v*v
      if(d>1)continue
      const idx=((y+j+size)%size)*size+(x+i+size)%size
      buf[idx]=d>.85?77:tint+(v-u)*25+rand()*8
    }
  }
  const map=new T.DataTexture(buf,size,size,T.RedFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

// Match the cut to the land vertex for vertex. A coarse apron beyond the
// teaching section keeps its edges out of sight while the camera flies in.
const axis=[0]
for(let x=.15;x<186;x+=x<6?.15:x<23?.38:x<56?.84:3.8)axis.push(x,-x)
axis.sort((a,b)=>a-b)

function substrate(root:T.Group){
  const pos:number[]=[],strata:number[]=[],idx:number[]=[]
  for(let i=0;i<axis.length;i++){
    const x=axis[i]!,y=terrain(x,0),k=i*2
    pos.push(x,-92,0,x,y,0)
    strata.push(y,base(x),0,y,base(x),1)
    if(i)idx.push(k-2,k,k+1,k-2,k+1,k-1)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('strata',new T.Float32BufferAttribute(strata,3))
  g.setIndex(idx)
  const grain=gravelMap(),noise=randomMap(8304)
  const uniforms={pebbles:{value:grain},noiseMap:{value:noise},water:{value:1},head:{value:1},clock:{value:0}}
  const mat=new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,
    vertexShader:`
      attribute vec3 strata;
      uniform float water;
      varying vec2 p,levels;
      void main(){
        vec3 pt=position;
        if(strata.z>.5)pt.y=max(pt.y,water);
        levels=strata.xy;
        p=pt.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(pt,1.);
      }`,
    fragmentShader:`
      varying vec2 p,levels;
      uniform sampler2D pebbles,noiseMap;
      uniform float water,head,clock;
      float n(vec2 uv){return texture2D(noiseMap,uv/128.).r;}
      void main(){
        float d=abs(p.x), soil=levels.x, clay=levels.y;
        float table=water+head*(1.-exp(-.109*max(0.,d-3.54)));
        float grain=texture2D(pebbles,p/vec2(12.,11.)).r;
        float strata=p.y-.37*sin(p.x*.19)-.145*sin(.58*p.x)+.09*n(p*.41);
        float broad=n(vec2(.35*p.x,.84*strata));
        float fine=n(vec2(.91*p.x,6.3*strata));
        float h=soil-p.y;
        vec3 col;
        if(h<0.){
          float shimmer=n(vec2(.73*p.x,6.*p.y-clock*.78));
          col=mix(vec3(.018,.17,.223),vec3(.027,.526,.591),smoothstep(-2.1,water,p.y));
          col+=vec3(.044,.132,.146)*shimmer;
          col+=vec3(.18,.39,.41)*smoothstep(water-.137,water,p.y);
          col*=.61+.39*smoothstep(0.,.25,-h);
        }else if(p.y<clay-3.05){
          float folds=.5+.5*sin(2.44*strata+3.*broad);
          col=mix(vec3(.122,.069,.065),vec3(.333,.213,.152),.52*folds+.48*fine);
          col*=.64+.35*grain+.21*smoothstep(.0,.16,fract(1.8*strata));
        }else if(p.y<clay){
          float y=p.y-clay;
          float seam=smoothstep(0.,.17,fract(y*3.28+.17*sin(.73*p.x)));
          col=mix(vec3(.086,.081,.099),vec3(.256,.197,.157),.4*broad+.36*fine+.24*grain);
          col*=.72+.28*seam;
          col+=.064*smoothstep(-.11,0.,y);
        }else{
          float wet=1.-smoothstep(table-.1,table+.1,p.y);
          vec3 dry=mix(vec3(.42,.224,.082),vec3(.795,.53,.236),.5*fine+.5*broad);
          vec3 saturated=mix(vec3(.023,.179,.24),vec3(.114,.433,.46),smoothstep(clay,table,p.y));
          col=mix(dry,saturated,wet)*(.47+.89*grain+.18*broad);
          float band=n(vec2(.34*p.x,1.43*strata));
          col*=.81+.27*band;
          float soilSkin=(.75+.34*broad)*smoothstep(2.75,6.,d);
          if(h<soilSkin){
            col=mix(vec3(.105,.054,.031),vec3(.269,.151,.052),grain+.17*fine);
            col=mix(col,vec3(.23,.395,.077),1.-smoothstep(.04,.17,h));
          }
          // The line terminates at the bank. Saturated pores continue beneath the bed.
          float w=max(.062,fwidth(p.y)*.95);
          float boundary=(1.-smoothstep(.5*w,1.65*w,abs(p.y-table)))*smoothstep(-.05,.16,soil-table);
          col=mix(col,vec3(.40,.935,.916),boundary);
          col*=.87+.13*smoothstep(0.,.18,p.y-clay);
        }
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`
  })
  mat.addEventListener('dispose',()=>{grain.dispose();noise.dispose()})
  const mesh=new T.Mesh(g,mat)
  mesh.name='河谷剖面 · 表土、包气带、饱水砂砾层及隔水层'
  root.add(mesh)
  return (s:VisualState,time:number)=>{
    uniforms.water.value=stage(s)
    uniforms.head.value=slope(s)
    uniforms.clock.value=time
  }
}

function riverValley(root:T.Group){
  const rand=sequence(817)
  const pos:number[]=[],color:number[]=[],index:number[]=[]
  const waterPos:number[]=[],heights:number[]=[],waterIndex:number[]=[]
  const c=new T.Color(),rock=new T.Color(0xbfa579),green=new T.Color(0x7f9d48),pine=new T.Color(0x426c55)
  const nx=axis.length
  for(let j=0;j<=111;j++){
    const z=-j*(j<52?.41:.41+.0097*(j-52))
    for(let i=0;i<nx;i++){
      const x=axis[i]!,y=terrain(x,z),k=pos.length/3
      pos.push(x,y,z)
      c.copy(rock).lerp(green,smooth(y,1.5,2.57))
      c.lerp(pine,smooth(-z+abs(x)*.36,8,43)*(.83+.17*sin(.34*x+.24*z)))
      c.multiplyScalar(.87+.145*rand()+.071*cos(.86*x+z)+.049*sin(x*.18+z*1.8))
      color.push(c.r,c.g,c.b)
      if(i&&j)index.push(k-nx-1,k-nx,k,k-nx-1,k,k-1)
    }
    for(let i=0;i<=60;i++){
      const x=bend(z)+(i-30)*.17,k=heights.length
      heights.push(terrain(x,z))
      waterPos.push(x,0,z)
      if(i&&j)waterIndex.push(k-62,k-61,k,k-62,k,k-1)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(color,3))
  g.setIndex(index);g.computeVertexNormals()
  const land=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true}))
  land.receiveShadow=true
  land.name='地表与河岸'
  root.add(land)
  const wg=new T.BufferGeometry()
  wg.setAttribute('position',new T.Float32BufferAttribute(waterPos,3))
  wg.setAttribute('floorY',new T.Float32BufferAttribute(heights,1))
  wg.setIndex(waterIndex)
  const noise=randomMap(67831)
  const uniforms={river:{value:1},clock:{value:0},noiseMap:{value:noise}}
  const mat=new T.ShaderMaterial({
    uniforms,
    vertexShader:`
      attribute float floorY;
      varying vec3 p;
      void main(){
        p=vec3(position.xz,floorY);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float river,clock;
      uniform sampler2D noiseMap;
      varying vec3 p;
      void main(){
        vec2 uv=p.xy;
        uv.x-=sin(uv.y*.146)*2.31+sin(uv.y*.061)*3.98;
        uv.y-=clock*2.;
        float a=texture2D(noiseMap,uv/vec2(31.,114.)).r;
        float b=texture2D(noiseMap,uv/vec2(75.,29.)).r;
        float d=river-p.z;
        vec3 color=mix(vec3(.159,.519,.409),vec3(.022,.327,.391),smoothstep(.0,2.65,d));
        color*=.78+.194*a+.23*b;
        color+=vec3(.41,.46,.45)*(smoothstep(1.49,1.95,a+b)+.46*(1.-smoothstep(0.,.25,d)));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  })
  mat.addEventListener('dispose',()=>noise.dispose())
  const river=new T.Mesh(wg,mat)
  river.name='与地下水位相接的河流'
  root.add(river)
  const canopy=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshLambertMaterial(),2150)
  const trunks=new T.InstancedMesh(new T.CylinderGeometry(.045,.11,1,6),new T.MeshLambertMaterial({color:0x64442b}),860)
  canopy.count=trunks.count=0
  const matrix=new T.Matrix4()
  const palette=[0x78a44d,0x3d7651,0x608941,0x9bac46,0x467946]
  for(let i=0;i<820;i++){
    const z=-2.8-rand()*47,x=bend(z)+(rand()<.5?1:-1)*(5+rand()*35)
    if(abs(z)<10&&abs(x)<14&&rand()<.91)continue
    const y=terrain(x,z)
    const r=.49+rand()*.77
    trunks.setMatrixAt(trunks.count++,matrix.makeScale(r,1.82*r,r).setPosition(x,y+.76*r,z))
    c.setHex(palette[Math.floor(rand()*5)]!)
    for(let j=0;j<2;j++){
      const k=canopy.count++
      canopy.setMatrixAt(k,matrix.makeScale(r*(j?.62:.91),r*(j?.97:1.39),r*.92)
        .setPosition(x+j*.53*r,y+(1.88-j*.39)*r,z-j*.17*r))
      canopy.setColorAt(k,c)
      c.multiplyScalar(.69)
    }
  }
  canopy.name='河谷林带'
  trunks.name='树干'
  root.add(canopy,trunks)
  return (s:VisualState,time:number)=>{
    river.position.y=uniforms.river.value=stage(s)
    river.visible=s.discharge>0
    uniforms.clock.value=time
  }
}

// Separate non-steady recharge from the slower flow of stored groundwater.
// Long flow lines penetrate farther into the gravel than short bank-side paths.
function seepage(root:T.Group,vertical:boolean){
  const paths:Point[][]=[]
  const sources=vertical?[-18.2,-15.3,-11.8,-9.6,-7.1,7.5,10.6,14.2,16.77,19.17]:[-18,-11.5,-6.9,7.1,12.8,19]
  const segments=68
  const coords=(x:number,i:number,t:number,s:VisualState):Point=>{
    const side=Math.sign(x),pore=waterTable(x,s)
    if(vertical){
      const dx=.118*sin(12.25*t+4.7*i)+.045*cos(26*t+i)-side*t*.29
      return [x+dx,mix(terrain(x,0)-.15,pore-.19,t),.095]
    }
    const deep=smooth(abs(x),5.6,20)
    const stop=.44+1.76*(1-deep)
    const u=mix(abs(x),stop,1-(1-t)**1.33)
    const end=terrain(side*stop,0)+.72
    const h=mix(pore-.28,end,t)-(.86+3.89*deep)*sin(t*Math.PI)
    return [side*u,max(base(u*side)+.39,h+.072*sin(11*t+i)),.116]
  }
  for(let i=0;i<sources.length;i++){
    paths.push(Array.from({length:segments+1},(_,j):Point=>[j,0,0]))
  }
  const geometry=streamGeometry(paths,true)
  const vertices=geometry.getAttribute('position') as T.BufferAttribute
  const edge=geometry.getAttribute('sideDir') as T.BufferAttribute
  const along=geometry.getAttribute('along') as T.BufferAttribute
  const uniforms={travel:{value:0},strength:{value:0}}
  const mat=new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec3 sideDir,along;
      varying vec3 f;
      uniform float strength;
      void main(){
        f=along;
        vec3 p=position+sideDir*(.67+.33*strength)*${vertical?'.225':'.396'};
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 f;
      uniform float strength,travel;
      void main(){
        float along=f.z;
        float direction=fract((along-travel)/${vertical?'3.8':'6.8'});
        float edge=abs(f.y);
        float beam=smoothstep(.19,.84,direction)*(1.-smoothstep(.858,.92,direction));
        float width=.145+beam*.15;
        float core=1.-smoothstep(width*.36,width+.052,edge);
        float arrow=smoothstep(.829,.855,direction)*(1.-smoothstep(.905,.995,direction));
        float taper=clamp((1.-direction)*6.5,0.,1.);
        float tip=arrow*(1.-smoothstep(taper-.12,taper+.035,edge));
        float alpha=.18*(1.-smoothstep(.1,1.,edge))+max(core*(.43+.54*beam),tip);
        alpha*=smoothstep(.0,.055,f.x)*(1.-smoothstep(.95,1.,f.x));
        vec3 color=mix(vec3(.105,.704,.892),vec3(.76,1.,.968),max(beam,tip));
        gl_FragColor=vec4(color,alpha*(.64+.35*strength));
        #include <colorspace_fragment>
      }`
  })
  mat.forceSinglePass=true
  const mesh=new T.Mesh(geometry,mat)
  mesh.name=vertical?'地表水入渗':'地下水经河床排泄'
  mesh.frustumCulled=false
  mesh.renderOrder=6
  root.add(mesh)
  let lastStage=-1,lastHead=-1
  return (s:VisualState,travel:FlowTravel)=>{
    const amount=vertical?s.infiltration:s.ground
    mesh.visible=amount>.002
    if(!mesh.visible)return
    uniforms.travel.value=vertical?travel.infiltration:travel.ground
    uniforms.strength.value=amount
    if(lastStage===stage(s)&&lastHead===slope(s))return
    // 固定沿程坐标，水位改变只移动剖面几何，不重置流向标记。
    const first=lastStage===-1
    lastStage=stage(s);lastHead=slope(s)
    for(let i=0;i<sources.length;i++){
      const x=sources[i]!
      let length=0
      let last=coords(x,i,0,s)
      for(let j=0;j<=segments;j++){
        const p=coords(x,i,j/segments,s)
        const next=coords(x,i,min(1,(j+1)/segments),s)
        const dx=next[0]-last[0],dy=next[1]-last[1]
        const d=max(.00001,Math.hypot(dx,dy))
        if(first)length+=Math.hypot(p[0]-last[0],p[1]-last[1])
        for(let k=0;k<=1;k++){
          const n=2*(i*(segments+1)+j)+k,sign=k*2-1
          vertices.setXYZ(n,...p)
          edge.setXYZ(n,-sign*dy/d,sign*dx/d,0)
          if(first)along.setZ(n,length+i*.71)
        }
        last=p
      }
    }
    vertices.needsUpdate=edge.needsUpdate=true
    if(first)along.needsUpdate=true
  }
}

export function aquifer(root:T.Group){
  const earth=substrate(root),valley=riverValley(root)
  const recharge=seepage(root,true),outflow=seepage(root,false)
  const rain=[-13,13].map(x=>precipitation(root,[x,19,-5],8.6,4.82,550,terrain))
  return (s:VisualState,time:number,travel:FlowTravel)=>{
    earth(s,time);valley(s,time)
    recharge(s,travel);outflow(s,travel)
    for(const shower of rain)shower(s.precipitation,time)
  }
}
