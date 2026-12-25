import * as T from 'three'
import {bankImpact} from './impact'
import {bed,gauges,halfWidth,profile,smooth,waveMarks,type Bore} from './model'
import {axis,east,span,station,randomSource} from './coast'

// 纵向坐标按距离采样，前缘最陡时仍有十余排顶点。近岸水面延伸入堤坡，
// 以真实交线决定干湿边界，避免改变潮位时整片滩涂跳变。
function waterGrid(){
  const line=[0]
  for(let x=.5;x<785;x+=x<148?.5:x<194?1:x<274?3:9)line.push(x,-x)
  line.sort((a,b)=>a-b)
  const cols=49
  const position=new T.BufferAttribute(new Float32Array(line.length*cols*3),3)
  const shape=new T.BufferAttribute(new Float32Array(line.length*cols*4),4)
  const crestMix=new T.BufferAttribute(new Float32Array(line.length*cols*2),2)
  const index:number[]=[]
  for(let j=1;j<line.length;j++)for(let i=1;i<cols;i++){
    const k=j*cols+i
    index.push(k-cols-1,k-1,k,k-cols-1,k,k-cols)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',position);g.setAttribute('channel',shape);g.setAttribute('crestMix',crestMix)
  g.setIndex(index)
  let last=''
  const apply=(v:Bore)=>{
    const key=[v.mouth,v.depth,v.tide].join('/')
    if(last===key)return
    last=key
    for(let j=0;j<line.length;j++){
      const x=line[j]!,p=station(x),center=axis(x),r=halfWidth(v,p)
      const f=profile(v,p)
      const dx=Math.min(...gauges.map(site=>Math.abs(x-east(site))))
      for(let i=0;i<cols;i++){
        const u=i/(cols-1)*2-1,k=j*cols+i,d=u*(r+4.2)
        const dz=Math.max(0,Math.abs(d+r-8)-2*(r+4.2)/(cols-1))
        crestMix.setXY(k,smooth(.4,4.4,Math.hypot(dx,dz)),r+4.2)
        position.setXYZ(k,x,f.base,center+d)
        shape.setXYZW(k,f.range,f.spread*span,u,-bed(v,p))
      }
    }
    position.needsUpdate=shape.needsUpdate=crestMix.needsUpdate=true
  }
  return {g,apply}
}
function grain(){
  const random=randomSource(732)
  const tex=new T.DataTexture(Uint8Array.from({length:256*256*4},()=>Math.floor(random()*256)),256,256)
  tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=true;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.needsUpdate=true
  return tex
}
const crestShape=`
  // 让水尺附近保留一小块平稳水面，便于读出纵剖面上的平均水位。
  float gaugeGap(float x,float fromBank){
    vec3 dist=abs(vec3(x)-vec3(${gauges.map(site=>east(site).toFixed(3)).join(',')}));
    float nearest=min(dist.x,min(dist.y,dist.z));
    return smoothstep(.75,3.25,length(vec2(nearest,fromBank-8.)));
  }
  float plume(float z,float time){
    float group=.5+.5*sin(z*.73-time*2.8+.8*sin(z*1.32+time*1.3));
    return group*group;
  }
  float distortion(float u,float z,float time){
    // 滩缘相对滞后，中槽先到。中轴与左侧水面纵剖面共用同一位置。
    return 1.66*u*u+abs(u)*(.55*sin(z*.47)+.33*sin(z*.94+time)+.12*sin(z*2.7-1.46*time));
  }
`

export function tide(root:T.Group){
  const sheet=waterGrid(),tex=grain()
  const swells=new T.Vector3()
  let marksFor:Bore|undefined
  const common={
    swells:{value:swells},
    ...T.UniformsUtils.clone(T.UniformsLib.fog),clock:{value:0},front:{value:0},power:{value:0},
    spread:{value:0},width:{value:0},center:{value:0},rise:{value:0},base:{value:0},arrows:{value:1},grain:{value:tex},
  }
  const material=new T.ShaderMaterial({
    fog:true,uniforms:common,side:T.DoubleSide,
    vertexShader:`
      attribute vec4 channel;
      attribute vec2 crestMix;
      uniform float front,clock,power;
      uniform vec3 swells;
      varying vec4 field;
      varying vec3 tide;
      varying vec3 surfaceWave;
      varying vec3 world;
      #include <fog_pars_vertex>
      ${crestShape}
      void main(){
        vec3 p=position;
        float u=channel.z;
        // 保留三处水尺的模型原值，水尺外叠加横向不齐的波峰。
        float choppy=power*crestMix.x;
        float d=p.x-front-choppy*distortion(u,p.z,clock);
        float s=channel.y;
        float phase=smoothstep(-s,s,d);
        float bank=1.-smoothstep(.68,1.,abs(u));
        float roller=exp(-pow(abs(d-.26*s)/1.13,2.));
        float heave=choppy*bank*roller*(.34+.28*sin(p.z*1.42+clock*3.8)+.16*cos(p.z*3.2+clock*5.3));
        // 碎浪尾部的次级波列在潮后逐渐耗散。
        float backwash=choppy*bank*smoothstep(.38,2.8,d)*exp(-abs(d)*.094)
          *(sin(d*1.41+clock*2.04+u*3.1)+.55*cos(d*.82+clock*1.4+p.z*.7));
        float impact=exp(-pow(abs(d+2.57)/1.38,2.));
        float swash=choppy*bank*impact*(.31+.16*cos(d*3.1+clock*6.+p.z*2.2)+.18*plume(p.z,clock));
        // 未破碎的涨潮波上叠加起伏。两处观测位置随同一波面靠近，
        // 临近陡化时平滑并入翻卷水面。水尺附近的附加位移收敛到零。
        surfaceWave=vec3(0.);
        if(swells.z>0.){
          float z=p.z;
          float crossSea=sin(.26*z+clock*1.14)+.53*sin(.67*z-1.83*clock);
          vec2 offset=vec2(1.82*sin(.104*z+.86*clock)+crossSea,
                          1.44*cos(.146*z-1.06*clock)-.82*crossSea);
          vec2 delta=vec2(p.x)-swells.xy-offset-2.15*u*u;
          vec2 face=delta/mix(vec2(1.66),vec2(4.1),smoothstep(-1.,1.,delta));
          vec2 ridge=exp(-face*face);
          vec2 trough=exp(-.18*(delta+3.6)*(delta+3.6));
          float swell=swells.z*bank*crestMix.x*min(1.,.45+.22*channel.x);
          vec2 height=vec2(.84+.18*sin(z*.33+clock),.64+.18*cos(z*.41-clock));
          p.y+=swell*dot(height,ridge-.22*trough);
          surfaceWave=vec3(delta,swell);
        }
        p.y+=phase*channel.x+heave+.57*backwash+swash;
        field=vec4(u,channel.w,p.y,d);
        tide=vec3(s,phase,crestMix.y);
        world=p;
        vec4 mvPosition=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      varying vec4 field;
      varying vec3 tide;
      varying vec3 surfaceWave;
      varying vec3 world;
      uniform float front,clock,power,arrows;

      uniform sampler2D grain;
      #include <fog_pars_fragment>
      ${crestShape}
      vec3 sampleWater(vec2 q){
        float a=texture2D(grain,q/vec2(2440.,1720.)).b;
        float b=texture2D(grain,(q+1.4*a)/vec2(405.,694.)).r;
        float c=texture2D(grain,(q+vec2(.51*b,a))/vec2(104.,326.)).g;
        return vec3(a,b,c);
      }
      float arrow(float h,float lane){
        float x=mod(h+10.,20.)-10.;
        // 箭头按场景长度绘制，避免宽阔的湾口把箭头横向拉成横杠。
        float r=abs(lane)*tide.z*.49;
        float tip=abs(x-2.3+r*1.26);
        float aa=clamp(fwidth(x),.06,.58);
        float head=(1.-smoothstep(.15,.32+aa,tip))*(1.-smoothstep(1.02,1.18,r));
        float tail=(1.-smoothstep(.13,.23+aa*.43,r))*smoothstep(-2.6,-2.32,x)*(1.-smoothstep(1.8,2.24,x));
        return max(head,tail);
      }
      void main(){
        float u=field.x,d=field.w,w=tide.x;
        float flood=tide.y;
        float inland=smoothstep(-129.,51.,-world.x);
        float shallow=1.-smoothstep(1.5,6.5,field.y);
        float outer=smoothstep(.68,1.,abs(u));
        vec2 uv=world.xz;
        // 平移量不随潮头强度回算，否则减弱段会将累积的水纹反向拖走。
        vec3 runoff=sampleWater(uv-vec2(clock*2.41,0.));
        vec3 incoming=sampleWater(uv+vec2(clock*3.02,0.));
        vec3 wave=mix(runoff,incoming,flood);
        float swell=wave.x,detail=wave.y,ripple=wave.z;
        float glint=smoothstep(1.47,1.83,detail+ripple*.71+swell*.36);
        float streak=smoothstep(.78,.94,.39*detail+.61*ripple);
        float land=clamp(.9*inland+shallow*.36+.07*swell-.14,0.,1.);
        vec3 sea=mix(vec3(.015,.224,.315),vec3(.044,.415,.502),.35+.37*swell);
        vec3 river=mix(vec3(.178,.27,.218),vec3(.362,.322,.172),.63*shallow+.27*detail);
        vec3 color=mix(sea,river,land);
        color=mix(color,vec3(.304,.461,.344),.61*outer);
        color*=.76+.17*swell+.24*detail+.09*ripple;
        color+=vec3(.63,.75,.81)*(.34*glint+.38*streak);
        // 潮前为向海的径流，潮后展示选定涨潮情景中向陆的流动。波前并非同一团水。
        float a=arrow(world.x-clock*2.41,u-.17);
        float b=arrow(-world.x-clock*3.02,u+.17);
        float signedFlow=mix(a,b,smoothstep(.33,.67,flood));
        float visible=smoothstep(3.,7.,abs(d))*arrows*(1.-smoothstep(153.,204.,abs(world.x)));
        color=mix(color,mix(vec3(.76,.965,1.),vec3(1.,.717,.18),flood),signedFlow*visible*.97);
        // 陡立迎潮面、翻滚的白顶和其后破碎的泡沫层次。
        float line=min(w*.82,3.2);
        float foamFlow=d+clock*3.65;
        float boil=texture2D(grain,vec2(foamFlow*.0035,uv.y*.0044)).b;
        float lace=texture2D(grain,vec2(foamFlow*.0094,uv.y*.011)+.007*boil).g;
        float churn=texture2D(grain,vec2(foamFlow*.035,uv.y*.022)+.008*lace).r;
        float foamNoise=.50*boil+.31*lace+.19*churn;
        float seam=.56+foamNoise+.45*power;
        float crest=1.-smoothstep(.15,1.,abs((d-line*.44)/seam));
        float fall=smoothstep(-line-1.,-.18,d)*(1.-smoothstep(.33,line+2.,d));
        float apron=smoothstep(-1.5,.56,d)*exp(-abs(d)*.11);
        float wake=smoothstep(.56,.81,foamNoise+.23*apron)*apron;
        float toe=1.-smoothstep(.21,1.62,abs(d+line*.61+.91*foamNoise));
        float surge=smoothstep(.03,.50,power);
        // 混水卷入空气后拖出不连续的白沫。潮后第二列碎浪随距离衰减。
        float trail=smoothstep(1.,4.,d)*exp(-abs(d)*.061);
        float cells=texture2D(grain,vec2(foamFlow*.0018+boil*.004,uv.y*.0037)+lace*.003).g;
        float laceWake=smoothstep(.50,.84,.47*foamNoise+.43*cells+.24*churn)*trail;
        float foam=surge*clamp(.52*crest+fall*(.03+.52*foamNoise)+toe*.52+wake*1.48+laceWake*1.35,0.,1.);
        color=mix(color,vec3(.12,.238,.236),surge*fall*.66);
        vec3 white=mix(vec3(.27,.50,.52),vec3(1.,1.,.96),smoothstep(.11,1.,foamNoise+.27*crest+.22*churn));
        // 落水处向前摊开的泡沫，边缘随卷浪破碎，露出浑水。
        float splash=1.-smoothstep(.35,2.8,abs(d+2.36+1.6*(boil-.5)+.67*plume(uv.y,clock)));
        float edgeFoam=splash*smoothstep(.32,.72,foamNoise+.25*splash+.15*cells);
        color=mix(color,white,max(foam,power*edgeFoam));
        color+=vec3(.17,.14,.09)*power*edgeFoam*churn;
        // 由缓坡上的受光面、背光面和零散的碎沫表现浪脊。
        if(surfaceWave.z>0.){
          vec2 delta=surfaceWave.xy+.83*(boil-.5)+.43*(lace-.5);
          vec2 high=exp(-delta*delta*.48);
          vec2 shade=exp(-.38*(delta+2.08)*(delta+2.08));
          float amount=surfaceWave.z;
          float ridge=max(high.x,high.y);
          float shadow=max(shade.x,shade.y);
          float froth=smoothstep(.43,.79,foamNoise*.69+churn*.31+.09*ridge);
          color*=1.+amount*(.31*ridge-.44*shadow);
          color=mix(color,vec3(.92,.977,.94),amount*ridge*(.11+.76*froth));
        }
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `
  })
  const mesh=new T.Mesh(sheet.g,material)
  mesh.name='涨潮波面、径流与潮后碎浪';mesh.frustumCulled=false
  material.addEventListener('dispose',()=>tex.dispose())
  root.add(mesh)
  const spray=breakingCrest(common),roller=whiteWater(common)
  root.add(roller,spray)
  const hit=bankImpact(root,tex)
  return (v:Bore,time:number,detail:boolean)=>{
    sheet.apply(v)
    const x=east(v.progress),f=profile(v,v.progress)
    if(marksFor!==v){
      const {rear,lead}=waveMarks(v)
      swells.set(east(rear),east(lead),1-smooth(14,43,v.strength))
      marksFor=v
    }
    common.clock.value=time
    common.front.value=x
    common.power.value=smooth(.08,.9,v.strength/100)
    common.width.value=halfWidth(v,v.progress)
    common.center.value=axis(x)
    common.spread.value=f.spread*span
    common.rise.value=f.range
    common.base.value=f.base
    common.arrows.value=Number(detail)
    spray.visible=roller.visible=v.formed
    hit(v,time)
  }
}

// 以小水滴和半透明泡沫团两类短抛物线表现冲破潮头的飞沫。只在陡潮面出现。
function breakingCrest(uniforms:Record<string,T.IUniform>){
  const random=randomSource(572),a:number[]=[],b:number[]=[],ix:number[]=[]
  for(let i=0;i<2200;i++){
    const u=random()*1.92-.96,phase=random(),velocity=.58+.48*random(),size=random()
    for(const [x,y] of [[-1,-1],[1,-1],[-1,1],[1,1]] as const){
      a.push(x,y,size);b.push(u,phase,velocity,i<760?1:i<1750?0:2)
    }
    const k=4*i
    ix.push(k,k+1,k+2,k+2,k+1,k+3)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(a,3))
  g.setAttribute('seed',new T.Float32BufferAttribute(b,4));g.setIndex(ix)
  const mat=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,fog:true,
    vertexShader:`
      attribute vec4 seed;
      varying vec3 mist,speck;
      uniform float clock,front,center,width,rise,base,power;
      #include <fog_pars_vertex>
      ${crestShape}
      void main(){
        float u=seed.x, puff=min(1.,seed.w), toe=step(1.5,seed.w);
        float t=fract(seed.y+clock*(.69+.39*seed.z));
        float z=center+width*u;
        float offset=power*distortion(u,z,clock);
        float gust=.18+.82*plume(z,clock);
        float kick=(.46+.76*seed.z*seed.z)*power;
        float x=front+offset-.54-5.65*kick*t;
        // 卷浪砸落后在浪脚溅起第二层细沫，沿前缘散开。
        x=mix(x,front+offset-1.38-kick*(.61+2.6*t),toe);
        z+=(position.z-.5)*t*2.4;
        float activeFoam=smoothstep(.12,.71,power)*gaugeGap(x,z-center+width);
        float y=base+rise*(.59+.37*power-.97*t*t)+power*(.37+18.9*gust*seed.z*t*(1.-t));
        y=mix(y,base+power*(.16+(.46+.54*gust)*seed.z*6.8*t*(1.-t)),toe);
        float r=mix(.024+.084*position.z,(.27+.83*position.z)*(.55+t),puff)*power;
        mist=vec3(position.xy,activeFoam*smoothstep(.02,.14,t)*(1.-smoothstep(.53,.97,t))*mix(1.,.23+.055*toe,puff));
        speck=vec3(seed.xy,puff);
        vec4 mvPosition=modelViewMatrix*vec4(x,y,z,1.);
        mvPosition.xy+=position.xy*r;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      varying vec3 mist,speck;
      uniform sampler2D grain;
      #include <fog_pars_fragment>
      void main(){
        float a=mist.z*(1.-smoothstep(.03,1.,dot(mist.xy,mist.xy)));
        float holes=texture2D(grain,mist.xy*.072+speck.xy).b;
        a*=mix(1.,.26+1.26*holes,speck.z);
        gl_FragColor=vec4(.98,.99,.97,a);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `
  })
  const spray=new T.Mesh(g,mat)
  spray.name='潮头飞沫';spray.renderOrder=2;spray.frustumCulled=false
  return spray
}

// 涌潮前缘的含气水体沿潮头起伏、前倾和破碎。两端沉入基础水面，
// 水尺附近收回翻卷的部分，保证读数仍对应下方的平均水位。
function whiteWater(uniforms:Record<string,T.IUniform>){
  const g=new T.PlaneGeometry(2,2,256,24)
  const material=new T.ShaderMaterial({
    uniforms,fog:true,side:T.DoubleSide,
    vertexShader:`
      varying vec3 pos;
      varying vec2 detail;
      uniform float clock,front,center,width,rise,base,power,spread;
      #include <fog_pars_vertex>
      ${crestShape}
      void main(){
        float u=position.x, t=position.y;
        float z=center+u*width;
        float d=min(spread,3.3)*t;
        float gap=gaugeGap(front+d,z-center+width);
        float a=smoothstep(.12,.92,power)*gap*(1.-smoothstep(.91,1.,abs(u)));
        float eddy=sin(z*1.62-clock*2.35)+.68*sin(z*3.53+clock*3.2)+.4*cos(z*7.11+clock*4.8);
        float pulse=plume(z,clock)+.15*eddy;
        float lip=exp(-pow(abs(t-.48)*2.25,2.));
        float curl=sin(7.4*t+4.85*clock+z*1.2+eddy);
        float fall=sin(14.*t+6.*clock+z*3.3+.77*eddy);
        float x=front+d+power*distortion(u,z,clock)*gap;
        x-=a*(lip*(1.14+1.28*pulse)+.51+.20*eddy+.28*curl+.09*fall);
        float surge=rise*smoothstep(-spread,spread,d);
        float y=base+surge+a*(.43+.22*curl+.13*fall+lip*(.55+1.07*pulse)+.19*eddy);
        y-=smoothstep(.7,1.,abs(t))*1.23+.23;
        pos=vec3(x,y,z);
        detail=vec2(t,eddy);
        vec4 mvPosition=modelViewMatrix*vec4(pos,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      uniform sampler2D grain;
      uniform float clock,front;
      varying vec3 pos;
      varying vec2 detail;
      #include <fog_pars_fragment>
      void main(){
        vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
        float sun=clamp(.46+.4*dot(n,normalize(vec3(-.62,.94,.43))),.15,1.);
        // 泡沫顺着迎潮面向下翻动。大块白浪中留出含沙水和阴影。
        vec3 q=pos-vec3(front,-clock*3.46,0.);
        // 两个斜向的取样面共同描述旋涡，侧向翻卷时也能保留小泡沫的形状。
        vec2 p=vec2(q.z-.5*q.x,q.y+.4*detail.x+.28*sin(q.z*2.5+q.x));
        vec2 r=vec2(q.x+.51*q.z,q.y-.24*q.z);
        vec2 swirl=texture2D(grain,p*.0032+r*.0009).bg;
        vec2 foamField=texture2D(grain,r*.007+.007*swirl).gr;
        float foam=texture2D(grain,p*.011+.005*foamField).r;
        float micro=texture2D(grain,p*.029+r*.012+.01*foamField).r;
        float froth=smoothstep(.26,.81,.22*swirl.x+.23*foamField.x+.36*foam+.31*micro+.03*detail.y+.13*detail.x);
        vec3 shadow=vec3(.19,.156,.087)*(.93+.31*micro);
        vec3 white=mix(vec3(.45,.435,.35),vec3(1.,1.,.976),sun);
        float sprayEdge=(1.-smoothstep(-.68,-.09,detail.x))*(.26+.67*micro);
        vec3 color=mix(shadow,white,max(sprayEdge,froth));
        color+=vec3(.40,.37,.29)*smoothstep(.63,.91,micro)*foam;
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `
  })
  const lip=new T.Mesh(g,material)
  lip.frustumCulled=false
  lip.name='涌潮迎水面与翻滚白沫'
  return lip
}
