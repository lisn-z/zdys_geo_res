import * as T from 'three'
import {aquifer} from './aquifer'
import {groundY,waterY,lakeSurfaceY,icePath,rainPath,snowPath,lakePath,riverX} from './terrain'
import {precipitation,randomMap,sequence,streamGeometry} from './flow'
import type {FlowTravel,VisualState} from './visual'

export {aquiferLabels} from './aquifer'

type Point=[number,number,number]
type Plan=[number,number]
type Kind='rain'|'ice'|'snow'|'lake'
const smooth=T.MathUtils.smoothstep
const {max,min,abs,sin,cos,hypot}=Math

// Work uphill from the carved tributary to find short converging rills.
// Reject counter-slopes. The return path always runs downhill to the stream.
function runoff(path:(t:number)=>Plan,kind:Kind):Point[][]{
  const rand=sequence(kind==='ice'?352:kind==='rain'?823:1261)
  const lines:Point[][]=[]
  const count=kind==='ice'?5:14
  for(let i=0;i<count;i++){
    const t=.035+.71*(i+rand()*.7)/count
    const [x,z]=path(t),[x1,z1]=path(t+.01)
    const norm=hypot(x1-x,z1-z)
    const sign=i%2?1:-1
    const u=(z1-z)*sign/norm,w=-(x1-x)*sign/norm
    const a=x,b=z
    const row:Point[]=[[a,groundY(a,b)+.142,b]]
    const n=kind==='ice'?20:28+Math.floor(14*rand())
    for(let j=0;j<n;j++){
      const [px,py,pz]=row[row.length-1]!
      const side=j*.15+i*2.4
      let score=-Infinity,next:Point|undefined
      for(let k=-3;k<=3;k++){
        const heading=k*.34+.49*sin(side)
        const dx=u*cos(heading)-w*sin(heading), dz=w*cos(heading)+u*sin(heading)
        const ex=px+.225*dx,ez=pz+.225*dz,ey=groundY(ex,ez)+.142
        if(ey<py+.003||ey>py+.54)continue
        const rank=min(.183,ey-py)-.012*k*k+.029*rand()
        if(rank>score){next=[ex,ey,ez];score=rank}
      }
      if(!next)break
      row.push(next)
    }
    if(row.length>7)lines.push(row.reverse())
  }
  return lines
}

// Width, direction, foam, surface speed and short overland rills all derive
// from the same source. The lake uses the existing channel and only adds drift.
function tributary(root:T.Group,kind:Kind,path:(t:number)=>Plan,radius:number){
  const lake=kind==='lake'
  const points:Point[]=[]
  const steps=152
  const n=kind==='ice'?steps+22:steps
  for(let i=0;i<=n;i++){
    const downstream=-39+13*(i/steps-1)
    const [x,z]=i>steps?[riverX(downstream),downstream]:path(i/steps)
    points.push([x,groundY(x,z),z])
  }
  const lines=lake?[points]:[points,...runoff(path,kind)]
  const g=streamGeometry(lines,false)
  const pos=g.getAttribute('position') as T.BufferAttribute
  const edge=g.getAttribute('sideDir') as T.BufferAttribute
  const main=new Float32Array(pos.count)
  main.fill(1,0,2*n+2)
  g.setAttribute('trunk',new T.BufferAttribute(main,1))
  // Terrain channels have been incised at constant z. Match each bank using
  // this transverse direction, even where the water turns sharply to the east.
  if(!lake)for(let j=0;j<=n;j++){
    edge.setXYZ(2*j,-1,0,0)
    edge.setXYZ(2*j+1,1,0,0)
  }
  const noise=randomMap(lake?4301:7275)
  const uniforms={travel:{value:0},amount:{value:0},mainWidth:{value:radius},focus:{value:0},direction:{value:1},noiseMap:{value:noise}}
  const mat=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      attribute vec3 along,sideDir;
      attribute float trunk;
      uniform float amount,mainWidth;
      varying vec3 uvw;
      varying float isMain;
      void main(){
        uvw=along;
        isMain=trunk;
        float t=along.x;
        float width;
        ${lake?`
          width=mainWidth*(.86+1.2*(1.-smoothstep(.14,.63,t))+.2*smoothstep(.9,1.,t));
        `:`
          float v=.56+.48*sqrt(amount);
          float delta=.056*sin(7.31*along.z)+.069*cos(3.71*along.z);
          float wide=mainWidth*(.91+delta)*v*mix(.42,1.,smoothstep(0.,.17,t));
          width=mix((.077+.118*t+.029*sin(5.*along.z))*v,wide,trunk);
        `}
        vec3 p=position+sideDir*width;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 uvw;
      varying float isMain;
      uniform float travel,amount,focus,direction;
      uniform sampler2D noiseMap;
      void main(){
        float t=uvw.x;
        float v=uvw.y;
        float s=uvw.z-travel;
        float eddy=texture2D(noiseMap,vec2(v*.087,s*.011)).r;
        float sheen=texture2D(noiseMap,vec2(v*.186+eddy*.016,s*.042)).r;
        float trail=texture2D(noiseMap,vec2(v*.135+.022*sin(s*.73),s*.008)).r;
        float edge=abs(v);
        float pulse=fract(s*direction/${lake?'9.64':'10.1'});
        float cap=abs(pulse-.78+edge*.231);
        float tip=(1.-smoothstep(.022,.067,cap))*(1.-smoothstep(.52,.78,edge));
        float shaft=smoothstep(.09,.70,pulse)*(1.-smoothstep(.71,.79,pulse))*(1.-smoothstep(.053,.158,edge));
        float arrow=max(tip,shaft);
        float wave=clamp((eddy+sheen+trail)*.53,0.,1.);
        vec3 col;
        float a;
        ${lake?`
          vec3 tint=direction>0.?vec3(.13,.96,.72):vec3(.99,.66,.19);
          float streak=smoothstep(.73,1.,trail)*(.27+.63*wave);
          float path=(.23+.32*streak)*(1.-smoothstep(.44,1.,edge));
          col=mix(tint,vec3(1.,.995,.82),.54*arrow+.27*wave);
          a=max(path,.998*arrow)*(.64+.36*focus)*smoothstep(.002,.08,amount);
          a*=smoothstep(.01,.19,t)*(1.-smoothstep(.933,1.,t));
        `:`
          float froth=smoothstep(1.25,1.95,eddy+sheen)+smoothstep(1.34,1.98,trail+sheen)*.43;
          float chalk=smoothstep(.6,.93,edge)*.53;
          vec3 clear=mix(vec3(.018,.248,.348),vec3(.033,.534,.586),wave);
          col=mix(clear,vec3(.74,.968,.972),clamp(froth+chalk+.23*(1.-isMain),0.,.96));
          col=mix(col,vec3(.92,1.,.96),arrow*focus*isMain*.98);
          a=(.68+.32*sqrt(amount))*(1.-smoothstep(.67+.12*sheen,1.,edge));
          a*=smoothstep(.0,.044,t)*(1.-smoothstep(.931,1.,t));
          if(isMain<.5)a*=smoothstep(.004,.30,amount)*smoothstep(.0,.24,t)*(.42+.53*wave);
        `}
        gl_FragColor=vec4(col,a);
        #include <colorspace_fragment>
      }`
  })
  mat.forceSinglePass=true
  mat.addEventListener('dispose',()=>noise.dispose())
  const mesh=new T.Mesh(g,mat)
  mesh.name={lake:'河湖双向水流',ice:'冰川融水',rain:'降雨汇流',snow:'季节性积雪融水'}[kind]
  mesh.frustumCulled=false
  mesh.renderOrder=4
  root.add(mesh)
  let last=''
  return (s:VisualState,travel:FlowTravel)=>{
    const flow=kind==='snow'?s.melt:s[kind]
    mesh.visible=abs(flow)>0
    uniforms.travel.value=travel[kind]
    if(!mesh.visible)return
    uniforms.amount.value=abs(flow)
    uniforms.focus.value=Number(s.focus===kind)
    uniforms.direction.value=flow>0?1:-1
    const key=flow+'/'+s.discharge+'/'+s.storage
    if(key===last)return
    last=key
    let next=-Infinity
    for(let i=n;i>=0;i--){
      const t=i/n
      const [,,z]=points[i]!
      let y:number
      if(lake)y=lakeSurfaceY(t,s.storage,s.discharge,flow)+.087
      else{
        const waterline=waterY(kind==='ice'?max(z,-39):z,s.discharge)+.065
        const channel=points[i]![1]+.216+flow*.245
        // The confluence is pinned to the main-river stage; propagate
        // backwater upstream if necessary to avoid a short uphill run.
        const mouth=T.MathUtils.lerp(channel,waterline,smooth(t,.87,1))
        y=max(next,mouth,t>.64?waterline:-Infinity)
        next=y
      }
      pos.setY(i*2,y)
      pos.setY(i*2+1,y)
    }
    pos.needsUpdate=true
  }
}

export function effects(root:T.Group){
  const above=new T.Group(),section=new T.Group()
  above.name='河流补给过程'
  section.name='地下水补给近景剖面'
  root.add(above,section)
  const flows=[
    tributary(above,'snow',snowPath,1.85),tributary(above,'ice',icePath,1.42),
    tributary(above,'rain',rainPath,2.41),tributary(above,'lake',lakePath,1.59)
  ]
  const rain=precipitation(above,[-23.3,36,-22.6],12.2,9.4,2030,groundY)
  const snow=precipitation(above,[22,44,-36],10.4,11.7,1440,groundY,true)
  let ground:ReturnType<typeof aquifer>|undefined
  return (state:VisualState,time:number,travel:FlowTravel)=>{
    section.visible=state.focus==='ground'
    above.visible=!section.visible
    if(section.visible){
      ground??=aquifer(section)
      ground(state,time,travel)
      return
    }
    for(const update of flows)update(state,travel)
    rain(state.precipitation,time)
    snow(state.snowfall,time)
  }
}
