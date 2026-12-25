import * as T from 'three'
import {hash, smooth} from '@/components/common/landform-lab/math'
import {bandTurn,rotationSign,frontAxis,frontalOffset,center, frontX, warmX, weatherAt, type Experiment} from './model'

// 每个云团由不同尺度的椭球组成。把椭球投影到相机平面，俯视仍有进深，
// 侧视可以区分云底和对流塔。全体云团共享一个纹理和一次绘制。
const capacity=760
const vertex=/* glsl */`
  attribute vec4 hub, extent, light;
  uniform float clock,section;
  varying float top,layer;
  varying vec2 local;
  varying vec4 style;
  varying vec3 offset;
  varying vec3 flashOffset;
  uniform vec4 flash;
  void main(){
    vec3 c=hub.xyz;
    float seed=hub.w, swell=sin(.24*clock+seed*50.);
    c.y+=.32*swell;
    vec4 eye=viewMatrix*vec4(c,1.);
    mat3 axes=mat3(viewMatrix);
    vec3 right=vec3(axes[0].x,axes[1].x,axes[2].x)*extent.xyz;
    vec3 up=vec3(axes[0].y,axes[1].y,axes[2].y)*extent.xyz;
    float width=length(right);
    float slope=dot(right,up)/max(width,.01);
    float height=sqrt(max(.01,dot(up,up)-slope*slope));
    vec2 d=position.xy;
    vec2 p=vec2(d.x*width,d.x*slope+d.y*height);
    layer=light.w;
    // 暖锋的层云沿倾斜的凝结带上扬。只有剖视时才投影出真实的高度差。
    p.y+=d.x*max(0.,layer)*viewMatrix[0].x*viewMatrix[1].y*4.32;
    flashOffset=c-flash.xyz+vec3(axes[0].x,axes[1].x,axes[2].x)*p.x+vec3(axes[0].y,axes[1].y,axes[2].y)*p.y;
    eye.xy+=p*(1.+.025*swell);
    gl_Position=projectionMatrix*eye;
    local=d;
    // 根据镜头真实仰角恢复完整云带，避免切换时在飞行开始前突变。
    top=smoothstep(.24,.85,abs(viewMatrix[1].z));
    vec3 toward=vec3(viewMatrix[0].z,0.,viewMatrix[2].z);
    float foreground=1.-(1.-top)*smoothstep(14.,46.,dot(c,toward))*mix(.1,1.,max(section, smoothstep(24.,58.,cameraPosition.y)));
    float nearFade=smoothstep(11.,48.,-eye.z);
    float alpha=extent.w*foreground*nearFade*(1.-smoothstep(116.,192.,abs(c.z)))*(1.-.34*section);
    if(alpha<.003)gl_Position=vec4(2.,2.,2.,1.);
    style=vec4(light.xy,alpha,light.z);
    offset=vec3(seed*7.,seed*23.,c.y+p.y*(1.-top));
  }
`
const fragment=/* glsl */`
  uniform sampler2D wisps;
  uniform float clock;
  varying float top,layer;
  varying vec2 local;
  varying vec4 style;
  varying vec3 offset;
  varying vec3 flashOffset;
  uniform vec4 flash;
  void main(){
    float sheet=abs(layer);
    vec2 uv=offset.xy+vec2(.212+.054*sheet,.194+.128*sheet)*local;
    vec2 t=vec2(-.0038,.002)*clock;
    vec3 billow=texture2D(wisps,uv+t).rgb-.5;
    vec2 ridgeUV=uv*2.74+t*.56+.057*billow.xy;
    vec3 curl=texture2D(wisps,ridgeUV).rgb-.5;
    vec2 q=local+.44*billow.xy+.15*curl.yz;
    float rim=1.-dot(q,q)+.37*billow.z+.15*curl.x;
    float density=smoothstep(-.043-sheet*.084,.148+sheet*.37,rim);
    float fluff=smoothstep(-.18,.11,rim)*.08;
    float alpha=(fluff+density*.97)*style.z;
    if(alpha<.003) discard;
    float base=mix(smoothstep(16.,38.,offset.z),.61,top);
    // 用朝光方向的密度差塑造云缘的小尺度明暗，云底始终接受天空散射光。
    vec2 sun=vec2(-.014,.024);
    float fold=billow.z+.5-texture2D(wisps,uv+t+sun).b;
    float grain=curl.x+.5-texture2D(wisps,ridgeUV+sun).x;
    float storm=style.x;
    float roll=step(1.1,sheet);
    float light=.17+.55*base+(.34*q.y-.22*q.x)*(.96-.34*top);
    light+=fold*.42+grain*.29+.39*billow.z+.16*curl.x;
    float silver=(1.-smoothstep(.06,.48,rim))*(.11+.36*max(0.,q.y-q.x));
    light+=style.w+.1*billow.x-.2*storm+silver;
    vec3 deep=mix(vec3(.24,.41,.588),vec3(.035,.071,.133),storm);
    vec3 dusk=mix(vec3(.55,.713,.874),vec3(.19,.29,.443),storm);
    vec3 col=mix(deep,dusk,smoothstep(-.22,.18,light));
    col=mix(col,vec3(.67,.797,.91),smoothstep(.22,.35,light)*.83);
    col=mix(col,vec3(.885,.948,.985),smoothstep(.38,.57,light));
    col=mix(col,vec3(1.,.992,.921),smoothstep(.64,.73,light));
    col+=.036*curl.y;
    // 厚层云内部偏冷灰，暗部保留散射光，薄卷云边缘保持透亮。
    float luminance=dot(col,vec3(.221,.703,.076));
    col=mix(col,vec3(luminance),.32*sheet+.1*storm);
    col=mix(col,vec3(.653,.837,.956),.22*style.y);
    // 弧状云下缘卷起的条纹随湍流起伏，朝向亮区的一侧更明亮。
    float lip=q.y+.23*billow.z+.12*curl.x;
    vec3 edge=mix(vec3(.067,.115,.19),vec3(.49,.655,.745),smoothstep(-.71,.21,lip+.34*grain));
    edge+=vec3(.23,.235,.22)*exp(-13.*abs(lip-.27+.24*fold));
    col=mix(col,edge,roll*(1.-top)*.89);
    if(flash.w>0.){
      vec3 d=flashOffset/vec3(12.,9.,14.);
      float illumination=flash.w*exp(-dot(d,d))*(.83+fold*.61+curl.y*.29);
      col+=vec3(.48,.58,.94)*illumination;
    }
    gl_FragColor=vec4(col,alpha);
  }
`

export function clouds(wisps:T.Texture,clock:{value:number},flash:T.Vector4){
  const geo=new T.InstancedBufferGeometry()
  geo.setIndex([0,1,2,0,2,3])
  geo.setAttribute('position',new T.Float32BufferAttribute([-1.28,-1.28,0,1.28,-1.28,0,1.28,1.28,0,-1.28,1.28,0],3))
  function buffer(name:string){
    const a=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4)
    a.setUsage(T.DynamicDrawUsage)
    geo.setAttribute(name,a)
    return a
  }
  const hub=buffer('hub'),extent=buffer('extent'),light=buffer('light')
  const section={value:0}
  const material=new T.ShaderMaterial({
    vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:false,
    uniforms:{wisps:{value:wisps},clock,section,flash:{value:flash}},
  })
  const mesh=new T.Mesh(geo,material)
  mesh.name='weather-clouds'
  mesh.renderOrder=4;mesh.frustumCulled=false
  let n=0
  function puff(seed:number,x:number,y:number,z:number,rx:number,ry:number,rz:number,
      opacity:number,wet:number,illumination=0,layer=0) {
    if(opacity<.002||n>=capacity)return
    hub.setXYZW(n,x,y,z,hash(seed+111.3))
    extent.setXYZW(n,rx,ry,rz,opacity)
    light.setXYZW(n,wet,smooth(5,115,-z),illumination,layer)
    n++
  }
  // 同一视线会穿过多层云团。干燥条件下按光学厚度减少叠加，保留稀薄高云。
  function thickness(q:number){
    return smooth(.065,.845,q)*smooth(.04,.61,q)
  }
  function fronts(s:Experiment,warm:boolean){
    const anvil=s.mode==='cold'||(!warm&&s.mode==='frontal')
    const spacing=anvil?13:11
    const axis=frontAxis(s)
    const from=s.mode==='frontal'?-frontalOffset:-182
    const iMax=Math.floor(((s.mode==='frontal'?98:149)-from)/spacing)
    for(let i=0;i<=iMax;i++){
      const z=axis*(from+spacing*i)
      const fx=warm&&s.mode==='frontal'?warmX(s,z):frontX(s,z)
      const seed=34*i+12+(warm?893:0)
      const focus=fx+(anvil?-10:warm?21:-3)
      const x=focus+4*(hash(seed)-.5)
      const w=weatherAt(s,x,z)
      const wet=w.rain
      const a=thickness(w.cloud)
      if(!anvil){
        // 暖锋向东推进。远处先是高而薄的卷状云；越靠近锋线，云底越低、厚度越大。
        // 准静止锋的云带没有同样的单向倾斜和远端高云序列。
        if(warm){
          for(let j=0;j<3;j++){
            const px=fx+41+17*j+5*hash(seed+3*j)
            const q=weatherAt(s,px,z).cloud
            const opacity=(.78-.13*j)*smooth(.005,.42,q)*smooth(.16,.74,w.cloud)
            puff(seed+63+j,px,27.5+6.2*j+2*hash(seed+20),z,
                31+7*hash(seed+71+j),5.3-j*1.7,17,opacity,wet*.37,.01+.073*j,.86)
          }
        }
        puff(seed+3,x+4,25.4,z,31,6.2,16,.72*a,wet,-.084,warm?.85:-.88)
        puff(seed+9,x-3,21.5,z,24,4.9,12,.79*a,wet,-.104,warm?.46:-.68)
        for(let j=0;j<4;j++){
          const px=x-18+j*11+3*hash(seed+j)
          const local=weatherAt(s,px,z)
          const opacity=thickness(local.cloud)
          const lift=warm?j*j*.51:0
          puff(seed+21+j,px,20+1.6*hash(seed+31+j)+lift,z+4*axis,
            8+7*hash(seed+44+j),3.55+hash(seed+29+j),9,.78*opacity,local.rain,-.12,warm?.22:-.52)
        }
        puff(seed+44,x-2,17.35,z+6*axis,24,3.6,12,.68*a,wet,-.17,-.58)
        continue
      }
      // 对流较强时，锋面附近形成低暗的云底和陡峭的积雨云，云砧向上方铺开。
      const vertical=(10+14*hash(seed+1))*(.46+.66*wet)
      const high=29+8*hash(seed+2)+10.6*wet
      puff(seed,x-6,high,z,23,6.5,15,.66*a,wet*.5,.042)
      puff(seed+2,x-16,high+2.1,z,24,3.65,14,.47*a,wet*.4,.056)
      for(let j=0;j<5;j++){
        const t=j/4,phase=seed+4*j,dx=(t-.5)*23
        const px=x+dx,pz=z+6*axis*hash(phase+9)
        const local=weatherAt(s,px,pz)
        const tower=vertical*(.48+.52*hash(phase+16))*(1-.52*Math.abs(2*t-1))
        const opacity=thickness(local.cloud)
        const y=22+tower*.72+2*hash(phase+10)
        puff(phase+31,px,y,pz,9+5*hash(phase+12),tower+2,10,.96*opacity,local.rain,-.056)
        puff(phase+11,px+1,y+tower*.74,pz,7+5*hash(phase+17),tower*.55+1,8,.89*opacity,local.rain,.056)
        puff(phase+7,px+1,19+2.1*hash(phase+14),pz+1.8*axis,6+7*hash(phase+22),3+2*hash(phase+18),8,.89*opacity,local.rain,-.138)
      }
      puff(seed+3,x+3,18.3,z+4*axis,15,3.12,11,.76*a,wet,-.21,-.47)
      puff(seed+16,fx-1,19+hash(seed+8),z+5*axis,8.8,5.8,11,.8*a,wet,-.153,-.32)
      const gust=a*smooth(.24,.8,wet)
      const dip=1.1*Math.sin(axis*z*.22)+.8*hash(seed+15)
      // 强对流条件下的低层弧状云与上方母云相接，受风推动的碎云落在前缘。
      puff(seed+20,fx+1,16.6+dip,z,9,4.7,14,.87*gust,wet,-.2,-.45)
      puff(seed+21,fx+4,15.1+dip,z+2*axis,6.9,3.1,13,.74*gust,wet,-.18,-1.14)
      puff(seed+28,fx+4.8,13.9+dip,z+5*axis,4,2,9,.54*gust,wet,-.28,-.61)
      puff(seed+29,fx+2.6,12.4+dip,z-4*axis,3,1.26,7,.38*gust,wet,-.26,-.5)
    }
  }
  function vortex(s:Experiment){
    const {x,z}=center(s)
    // 螺旋雨带的脊线对应 weatherAt 中的极坐标抬升峰值，眼内保留晴空。
    const sign=rotationSign(s.mode,s.south),turn=bandTurn(s)
    function piece(a:number,r:number,seed:number,eye:boolean){
      const cx=x+r*Math.cos(a),cz=z+r*Math.sin(a)
      const local=weatherAt(s,cx,cz)
      const f=thickness(local.cloud)
      const dy=eye?7+4.5*hash(seed+31):3+5*hash(seed+4)
      const size=eye?4+2*hash(seed):3+6*hash(seed+1)
      const shade=.78+.22*hash(seed+17)
      puff(seed,cx,20+dy*.77,cz,size,dy,size,.92*f*shade,local.rain)
      puff(seed+4,cx+2*hash(seed+90)-1,21+1.46*dy,cz,size*.93,dy*.66,size*.96,.76*f,local.rain,.1)
    }
    for(let j=0;j<31;j++)piece(j*Math.PI*2/31+turn,14.7+1.8*hash(j),1027+j,true)
    for(let i=0;i<3;i++)for(let j=0;j<67;j++){
      const seed=410+i*73+j,f=j/66
      const r=19+50*f
      const a=(i*Math.PI*2+.185*r)/3*sign+turn
      // 接近脊线的积雨云和外围稀疏的碎云相间。
      const k=j%3===0?1.9:1.
      piece(a+(hash(seed+75)-.5)*.31*k,r+(hash(seed)-.5)*9*k,seed,false)
    }
  }
  function update(s:Experiment){
    section.value=Number(s.view==='section')
    mesh.visible=s.clouds
    if(!mesh.visible)return
    n=0
    if(s.mode==='cyclone')vortex(s)
    if(s.mode==='high'){
      for(let i=0;i<41;i++){
        const x=220*hash(i+515)-110,z=159*hash(i+615)-80
        const w=weatherAt(s,x,z)
        puff(i,x,26+hash(i+715)*6,z,6+7*hash(i+915),1.5+2*hash(i+815),5,w.cloud,0,.05)
      }
    }else if(s.mode!=='cyclone'){
      fronts(s,s.mode==='warm')
      if(s.mode==='frontal')fronts(s,true)
    }
    geo.instanceCount=n
    hub.needsUpdate=extent.needsUpdate=light.needsUpdate=true
  }
  return {mesh,update}
}
