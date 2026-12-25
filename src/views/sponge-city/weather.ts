import * as T from 'three'
import {group,kit,random,type P} from './draw'
import {blockRoutes} from './blocks'
import {cutZ,overflowPath} from './section'
import {streetLimits,type Feature} from './hydrology'
import {outletArc,pumpX,rainSplash,riverMouths} from './waterfront'
import type {Frame} from './lesson'

// 两条低洼路分别在 15、30 cm 封闭。两端的路障位于斑马线内侧，
// 避开检查井、篦子和交叉口。道路中断总数还包含下穿，后者单独判定。
function streetBarriers(root:T.Group){
  const barriers=[[-14,streetLimits[0],'西侧低洼路封闭'],[14,streetLimits[1],'东侧低洼路封闭']] as const
  const sections=barriers.map(([x,limit,name])=>{
    const block=group(root,name)
    const {box,link,post,finish}=kit(block,'红白路障')
    for(const z of [4.22,23.18]){
      for(const side of [-1,1]){
        const leg=x+side*1.95
        box(leg,.089,z,.27,.118,.48,'#37414a')
        post(leg,.42,z,.062,.64,'#37414a')
        post(leg,.794,z,.099,.144,'#ffad22')
      }
      for(let i=-7;i<=7;i++)box(x+.328*i,.49,z,.328,.352,.114,i%2?'#e52e23':'#fff6df')
      link([x,.579,z-.092],[x,.579,z+.092],.311,'#fff8ee',.311,24)
      link([x,.579,z-.099],[x,.579,z+.099],.276,'#d71625',.276,24)
      box(x,.579,z,.389,.102,.207,'#fffbee')
    }
    finish()
    block.children.forEach(o=>o.castShadow=false)
    return {block,limit}
  })
  return (v:Frame,cut:boolean)=>{
    for(const {block,limit} of sections)block.visible=!cut&&v.water.streetCm>=limit
  }
}

// 雨线共用一次绘制。每条线有独立的起点和速度，改变雨强只改变可见密度。
function drizzle(root:T.Group){
  const rnd=random(610),positions:number[]=[],params:number[]=[],faces:number[]=[]
  const count=16_400
  for(let i=0;i<count;i++){
    const x=rnd()*152-76,z=rnd()*74-34,k=positions.length/3
    const u=rnd(),a=(i+rnd())/count,speed=rnd()
    for(let j=0;j<4;j++){
      positions.push(x,0,z)
      params.push(u,a,speed,j)
    }
    faces.push(k,k+1,k+2,k+2,k+1,k+3)
  }
  const geom=new T.BufferGeometry()
  geom.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geom.setAttribute('params',new T.Float32BufferAttribute(params,4))
  geom.setIndex(faces)
  const uniforms={clock:{value:0},amount:{value:0}}
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,uniforms,
    vertexShader:`
    uniform float clock,amount;
    attribute vec4 params;
    varying float alpha;
    void main(){
      float v=step(1.5,params.w);
      float h=fract(params.x-clock*(.63+params.z*.18))*21.;
      float y=h+v*(.52+.57*params.z);
      vec4 pos=modelViewMatrix*vec4(position.x-y*.09,y,position.z,1.);
      pos.x+=(mod(params.w,2.)-.5)*clamp(-pos.z*.0014,.037,.21);
      alpha=step(params.y,amount)*mix(.44,.025,v)*(1.+.6*smoothstep(45.,95.,-pos.z))*smoothstep(.05,.7,h)*(1.-smoothstep(15.,21.,h));
      gl_Position=projectionMatrix*pos;
    }`,
    fragmentShader:`varying float alpha;
      void main(){
        gl_FragColor=vec4(.61,.91,1.,alpha);
        #include <colorspace_fragment>
      }`,
  })
  const rain=new T.Mesh(geom,mat)
  rain.name='街区降雨';rain.frustumCulled=false;rain.renderOrder=5;root.add(rain)
  return (amount:number,t:number)=>{
    rain.visible=amount>0
    geom.setDrawRange(0,6*Math.ceil(count*amount))
    uniforms.clock.value=t;uniforms.amount.value=amount
  }
}

// 水深读数取模型实值，路面只在路缘高度内表现低洼处覆水；用范围及颜色表现深浅。
const roadY=(cm:number)=>.071+.028*(1-Math.exp(-cm/12))
function streets(root:T.Group){
  const uniforms={cm:{value:0},sectionZ:{value:30},wet:{value:0},clock:{value:0}}
  const mat=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      varying vec2 pos;
      void main(){
        pos=position.xz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 pos;
      uniform float cm,wet,clock,sectionZ;
      ${rainSplash}
      void main(){
        if(pos.y>sectionZ)discard;
        float lane=min(abs(abs(pos.x)-14.),min(abs(pos.y),abs(pos.y-27.)));
        float depression=(.42+.2*sin(pos.y*.29+pos.x*.71)+.14*cos(pos.x*.91-pos.y*.41)+.24*lane)*15.;
        float edge=smoothstep(0.,.5,cm)*smoothstep(.05*depression,depression+1.5,cm);
        float ripple=.5+.5*sin(pos.x*4.+sin(pos.y*7.+clock)*2.-clock*3.);
        float w=clamp(edge*(.46+.32*smoothstep(0.,28.,cm)),0.,.86);
        float sparkle=rainSplash(pos,clock,wet)*.54;
        vec3 water=mix(vec3(.018,.10,.18),vec3(.048,.46,.69),edge)+vec3(.04,.15,.16)*ripple;
        gl_FragColor=vec4(water+sparkle,clamp(w+.035*wet+sparkle*.5,0.,.91));
        #include <colorspace_fragment>
      }`,
  })
  const pos:number[]=[],ids:number[]=[]
  function panel(x:number,z:number,w:number,d:number){
    const k=pos.length/3
    for(const dx of [-w/2,w/2])for(const dz of [-d/2,d/2])pos.push(x+dx,0,z+dz)
    ids.push(k,k+1,k+2,k+1,k+2,k+3)
  }
  for(const z of [0,27])panel(0,z,78.8,5.14)
  for(const x of [-14,14]){
    panel(x,-15,5.14,24.86)
    panel(x,13.5,5.14,21.86)
  }
  const geom=new T.BufferGeometry()
  geom.setIndex(ids);geom.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  const sheet=new T.Mesh(geom,mat)
  sheet.renderOrder=2;sheet.name='低洼路面积水';root.add(sheet)
  return (v:Frame,t:number,cut:boolean,amount:number)=>{
    uniforms.cm.value=v.water.streetCm
    sheet.position.y=roadY(v.water.streetCm)
    uniforms.wet.value=amount
    uniforms.clock.value=t
    // 自定义着色器不会自动裁切。保留剖切线后方的路面积水，井口才与地表相连。
    uniforms.sectionZ.value=cut?cutZ:30
    sheet.visible=amount>0||v.water.ponded>.000001
  }
}

// 堵塞时，积水先在被落叶盖住的篦子周围扩开。未堵塞而管网满流时，
// 用检查井处的中心水花示意冒溢。两种表现都只读本分钟新增的地面积水。
function manholes(root:T.Group){
  const cluster=group(root,'路面检查井'),cover=kit(cluster,'井盖')
  const leaves=group(cluster,'雨水篦子堵塞'),piles=kit(leaves,'落叶')
  const rnd=random(418)
  const uniforms={clock:{value:0},amount:{value:0},jet:{value:0}}
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms,forceSinglePass:true,side:T.DoubleSide,
    vertexShader:`
      varying vec2 p;
      uniform float clock,amount,jet;
      void main(){
        p=position.xy;
        float r=length(p);
        float wobble=sin(p.x*31.+p.y*4.+clock*6.)*cos(p.y*17.-clock*3.);
        vec3 v=position;
        v.z=(1.-smoothstep(.03,.38,r))*(.33+.11*wobble)*amount*jet;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);
      }`,
    fragmentShader:`
      varying vec2 p;
      uniform float clock,amount,jet;
      void main(){
        float r=length(p)+.034*sin(p.x*11.5+p.y*16.+clock*2.);
        float ring=smoothstep(.64,.99,sin(r*24.-clock*6.8));
        float foam=(1.-smoothstep(.08,.28,r))*jet+ring*.82;
        vec3 c=mix(vec3(.012,.32,.55),vec3(.77,.96,1.),min(foam,1.));
        float edge=(1.-smoothstep(.43,1.,r))*(.45+.55*amount);
        gl_FragColor=vec4(c,edge*(.5+.49*min(foam,1.)));
        #include <colorspace_fragment>
      }`,
  })
  const geom=new T.PlaneGeometry(2,2,22,22)
  const pools:{surface:T.Mesh;gutter:boolean}[]=[]
  for(const x of [-14,14]){
    cover.post(x,.049,20.6,.355,.017,'#35464a')
    cover.post(x,.058,20.6,.305,.014,'#87908b')
    for(let i=-2;i<=2;i++)cover.box(x,.067,20.6+i*.089,.5-i*i*.035,.005,.038,'#3e4b4c')
    for(const s of [-1,0,1]){
      const u=x+s*2.19
      const surface=new T.Mesh(geom,mat)
      surface.rotation.x=-Math.PI/2
      surface.position.set(u,.078,s?22:20.6)
      surface.name=s?'篦子周边积水':'检查井冒溢'
      surface.renderOrder=3;cluster.add(surface);pools.push({surface,gutter:!!s})
      if(!s)continue
      for(let i=0;i<43;i++){
        const shade=['#e7a435','#ce6028','#774b2c','#f7d363','#a77c31'][i%5]!
        piles.tuft(u+(rnd()-.5)*.44,.092+(.032*rnd()),22+(rnd()-.5)*1.08,.056,.024,.126,shade,rnd()*Math.PI)
      }
    }
  }
  cover.finish();piles.finish()
  leaves.children.forEach(o=>o.castShadow=false)
  return (v:Frame,t:number,cut:boolean)=>{
    cluster.visible=!cut
    const {clog}=v.conditions
    leaves.visible=clog
    uniforms.clock.value=t
    uniforms.jet.value=clog?0:1
    const amount=Math.min(1,Math.sqrt(v.water.overflow/100))
    uniforms.amount.value=amount
    for(const {surface,gutter} of pools){
      surface.visible=v.water.overflow>.001&&gutter===clog
      surface.position.y=roadY(v.water.streetCm)+.015
      const radius=.67+.68*amount
      surface.scale.set(gutter?.37:radius,radius,1)
    }
  }
}

function outlets(root:T.Group){
  const uniforms={clock:{value:0},silt:{value:0}}
  const vertexShader=`
    varying vec2 st;
    void main(){
      st=uv;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`
  const noise=`
    varying vec2 st;
    uniform float clock,silt;
    float hash(vec2 p){
      vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
      a+=dot(a,a.yzx+33.33);
      return fract((a.x+a.y)*a.z);
    }
    float n(vec2 p){
      vec2 i=floor(p),f=fract(p);
      f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                 mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
    }`
  // 沿水舌输送细长亮纹，边缘逐渐破碎，接近落点时混入更多气泡。
  const material=new T.ShaderMaterial({uniforms,vertexShader,transparent:true,side:T.DoubleSide,
    depthWrite:false,forceSinglePass:true,fragmentShader:noise+`
    void main(){
      float v=1.-st.y;
      vec2 p=vec2(st.x*14.,(v-clock*1.25)*4.);
      float warp=n(p*.63)-.5;
      p.x+=warp*(.8+1.7*v);
      float streak=n(p)+.36*n(p*vec2(2.4,1.8));
      float rim=abs(st.x-.5)*2.+.18*warp;
      float gloss=smoothstep(.78,1.16,streak+.16*rim);
      float foam=smoothstep(.65,1.,v)*(.42+.58*n(p*3.));
      vec3 c=mix(vec3(.013,.27,.47),vec3(.13,.79,.89),clamp(streak*.78+warp*.32,0.,1.));
      c=mix(c,vec3(.56,.31,.105)*(.65+.46*streak),clamp(1.44*silt,0.,.94));
      c=mix(c,vec3(.86,1.,1.),clamp(gloss*.78+foam+.45*smoothstep(.77,.98,rim),0.,1.));
      gl_FragColor=vec4(c,(.66+.29*gloss)*(1.-smoothstep(.86,1.,rim)));
      #include <colorspace_fragment>
    }`})
  // 撞水点附近是翻白的水花，外缘散成顺江向 +x 漂移的小片泡沫。
  const foam=new T.ShaderMaterial({uniforms,vertexShader,transparent:true,depthWrite:false,
    fragmentShader:noise+`
    void main(){
      vec2 p=(st-.5)*vec2(4.8,3.);
      vec2 flow=p-vec2(.74*clock,0.);
      float a=n(flow*3.1);
      float b=n(flow*8.5+2.*a)+.34*n(flow*19.);
      float d=length(vec2(p.x*(1.-.22*smoothstep(0.,1.,p.x)),p.y*1.69))+.48*(a-.5);
      float white=1.-smoothstep(.35,1.03,d);
      float flecks=smoothstep(.74,.98,b+.2*white);
      float alpha=(.13+.71*flecks+.48*white)*(1.-smoothstep(.82,1.62,d));
      gl_FragColor=vec4(mix(vec3(.16,.69,.76),vec3(.94,1.,1.),max(white,flecks)),min(alpha,.94));
      #include <colorspace_fragment>
    }`})
  const mouths=riverMouths.map(x=>{
    const curtain=new T.Mesh(new T.PlaneGeometry(1,1,18,14),material)
    curtain.name=x===pumpX?'泵排水舌':'排口水舌';curtain.frustumCulled=false;curtain.renderOrder=2
    const froth=new T.Mesh(new T.PlaneGeometry(4.8,3),foam)
    froth.name=x===pumpX?'泵排泡沫':'入江泡沫';froth.rotation.x=-Math.PI/2;froth.renderOrder=3
    root.add(curtain,froth)
    return {curtain,froth,x}
  })
  return (v:Frame,t:number,cut:boolean)=>{
    uniforms.clock.value=t
    uniforms.silt.value=v.water.outletSilt
    for(const {curtain,froth,x} of mouths){
      const {k,z,start,drop,reach,width,active}=outletArc(v.water,x)
      curtain.visible=froth.visible=!cut&&active
      if(!curtain.visible)continue
      const {position,uv}=curtain.geometry.attributes
      for(let i=0;i<position!.count;i++){
        const u=uv!.getX(i)-.5,v=1-uv!.getY(i)
        const ripple=.035*Math.sin(36*u-13*v+t*6+x)
        position!.setXYZ(i,x+u*(width+.29*v)*k,start-drop*v*v+ripple,z+v*(reach+ripple*k))
      }
      position!.needsUpdate=true
      froth.position.set(x,v.water.sea+.022,z+reach)
      froth.scale.setScalar(x===pumpX?k*.74:k)
    }
  }
}

// 用沿曲线推进的亮纹和窄箭头标记流向，位置取自街区、落水管和剖面的模型坐标。
function routes(root:T.Group){
  type Show=(v:Frame,wet:boolean,cut:boolean)=>boolean
  const paths:{mesh:T.Mesh<T.BufferGeometry,T.ShaderMaterial>;show:Show}[]=[]
  function trail(points:P[],show:Show,gold=false){
    const turns=points.map(p=>new T.Vector3(...p))
    const uv:number[]=[],verts:number[]=[],along:number[]=[],ix:number[]=[]
    let d=0
    turns.forEach((p,i)=>{
      if(i)d+=p.distanceTo(turns[i-1]!)
      const dir=turns[Math.min(turns.length-1,i+1)]!.clone().sub(turns[Math.max(0,i-1)]!).normalize()
      for(const side of [-1,1]){verts.push(...p.toArray());along.push(...dir.toArray());uv.push(d,side)}
      const k=2*i
      if(i)ix.push(k-2,k-1,k,k,k-1,k+1)
    })
    const geo=new T.BufferGeometry()
    geo.setIndex(ix)
    geo.setAttribute('position',new T.Float32BufferAttribute(verts,3))
    geo.setAttribute('along',new T.Float32BufferAttribute(along,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    const mat=new T.ShaderMaterial({side:T.DoubleSide,forceSinglePass:true,depthWrite:false,transparent:true,
      uniforms:{clock:{value:0},tint:{value:new T.Color(gold?'#ffab2a':'#03adf7')},reach:{value:d}},
      vertexShader:`
        attribute vec3 along;
        varying vec2 flow;
        void main(){
          vec4 p=modelViewMatrix*vec4(position,1.);
          vec3 dir=mat3(modelViewMatrix)*along;
          vec2 side=vec2(-dir.y,dir.x);
          p.xy+=side/max(length(side),.05)*uv.y*clamp(-p.z*.0048,.145,.58);
          gl_Position=projectionMatrix*p;
          flow=uv;
        }`,
      fragmentShader:`
        varying vec2 flow;uniform float clock,reach;uniform vec3 tint;
        void main(){
          float a=abs(flow.y);
          float s=fract((flow.x-clock*2.4)/min(reach,3.5));
          float light=1.-smoothstep(.06,.43,abs(s-.54));
          float arrow=(1.-smoothstep(.024,.07,abs(s-.67+a*.14)))*(1.-smoothstep(.76,.88,a));
          float fade=smoothstep(0.,.15,min(flow.x,reach-flow.x));
          float k=(1.-smoothstep(.04,.76,a))*(.46+light*.48);
          gl_FragColor=vec4(mix(tint,vec3(1.),arrow),max(k,arrow)*fade);
          #include <colorspace_fragment>
        }`,
    })
    const mesh=new T.Mesh(geo,mat)
    mesh.name=gold?'回用方向':'雨水路径';mesh.renderOrder=4;root.add(mesh);paths.push({mesh,show})
    return mesh
  }
  const surface=(key:Feature):Show=>(v,wet,cut)=>!cut&&v.plan[key]&&wet
  trail(blockRoutes.plainRoof,(v,wet,cut)=>!cut&&!v.plan.roof&&wet).name='普通屋面直排'
  trail(blockRoutes.roof,surface('roof')).name='绿屋面汇流'
  trail(blockRoutes.roofDrain,(v,wet,cut)=>!cut&&v.plan.roof&&(wet||v.water.level.roof>0)).name='绿屋顶落水管缓排'
  for(const key of ['garden','bridge'] as const)trail(blockRoutes[key],surface(key))
  trail([[-4,.18,-1],[-4,.16,-2.62],[-4,.13,-5],[-2,.08,-6.1]],(v,wet,cut)=>!v.conditions.worn&&surface('garden')(v,wet,cut))
  trail([[-4,.18,-1],[-4,.16,-2.21],[-6,.16,-2.23],[-10,.16,-2.23],[-13.7,.14,-2.23]],
    (v,wet,cut)=>v.conditions.worn&&surface('garden')(v,wet,cut))
  // 三档箭头按步道实际入渗量分级。雨停后砾石层仍有存水时也能继续下渗。
  const seepage:ReturnType<typeof trail>[]=[]
  for(const [x,minRate] of [[-9.3,.85],[-6.4,0],[-3.6,1.7]] as const){
    trail([[x,.25,6],[x,.22,10],[x,.13,11.8]],surface('paving'))
    const seep=trail([[x,.28,13.47],[x,-1.5,13.47],[x,-4.1,13.47]],(v,_,cut)=>cut&&v.water.pavingSeep>minRate)
    seep.name='步道下渗'
    seepage.push(seep)
  }
  for(const x of [1.5,8.5]){
    trail([[x,.24,5],[x,.19,8.4],[x,.14,9],[x,-1.15,11.48]],surface('plaza'))
  }
  for(const x of [-32,-26])trail([[x,.29,4],[x,.26,6],[x+1,-.37,10]],surface('wetland'))
  trail([[24.6,7.22,11.9],[20.88,6.82,13],[20.88,.94,13]],(v,wet)=>v.plan.storage&&wet)
  // 管口分成入池和溢流两路。临近蓄满的一分钟内可以同时有两股水。
  trail([[21.1,1.12,13.46],[21.1,-.86,13.46]],(v,wet,cut)=>cut&&wet&&v.plan.storage).name='回用池落水管'
  trail([[21.1,-.86,13.46],[22.62,-.86,13.46],[22.62,-5.62,13.46]],
    (v,wet,cut)=>cut&&wet&&v.plan.storage&&v.water.level.storage<1).name='回用池进水方向'
  trail(overflowPath,(v,_,cut)=>cut&&v.plan.storage&&v.water.storageOverflow>0).name='回用池溢流方向'
  const reuse:Show=(v,_,cut)=>cut&&v.water.reuseRate>0
  trail([[30,-5.52,13.43],[33.4,-5.52,13.43],[33.4,.38,13.43]],reuse,true)
  const discharge:{x:number;mesh:T.Mesh}[]=[]
  // 满管顶托时，雨水仍可向篦子汇集。停雨后只有地面积水消退才保留路面流向。
  const streetFlow=({water:h}:Frame,wet:boolean)=>{
    return wet?(h.rate>0||h.vaultFlow>0||h.overflow>.001):h.ponded>0&&h.drawdown>0
  }
  for(const x of [-14,14]){
    for(const n of [-1,1]){
      const gutter=x+n*2.19
      trail([[x,.22,9],[gutter,.21,12],[gutter,.2,22]],(v,wet,cut)=>!cut&&streetFlow(v,wet))
    }
    trail([[x,.28,13.48],[x,-1.67,13.48]],(v,wet,cut)=>cut&&v.water.overflow<=.001&&streetFlow(v,wet))
    trail([[x,-1.67,13.48],[x,.34,13.48]],(v,_,cut)=>cut&&v.water.overflow>.001&&!v.conditions.clog)
  }
  for(const x of riverMouths){
    // 在归一化抛物线上取点，再按水舌高差与射程缩放，末端顺着江水流向延伸。
    const curve:P[]=Array.from({length:13},(_,i)=>{
      const u=i/12
      return [x,-u*u,u]
    })
    curve.push([x+.29,-1,1.1],[x+2,-1,1.24])
    const mesh=trail(curve,(v,_,cut)=>!cut&&outletArc(v.water,x).active)
    mesh.name=x===pumpX?'泵排方向':'自排方向'
    discharge.push({x,mesh})
  }
  // 调蓄池顶板及其支管横跨步道下方，箭头到原土为止，不穿入池内。
  let aboveVault=false
  return (v:Frame,t:number,cut:boolean,wet:boolean)=>{
    if(aboveVault!==v.conditions.vault){
      aboveVault=v.conditions.vault
      const bottom=aboveVault?-2.05:-4.1
      for(const seep of seepage){
        const pos=seep.geometry.getAttribute('position'),uv=seep.geometry.getAttribute('uv')
        for(const i of [4,5]){
          pos.setY(i,bottom)
          uv.setX(i,.28-bottom)
        }
        pos.needsUpdate=uv.needsUpdate=true
        seep.material.uniforms.reach!.value=.28-bottom
        seep.geometry.computeBoundingBox()
        seep.geometry.computeBoundingSphere()
      }
    }
    for(const {x,mesh} of discharge){
      const {start,drop,reach,z}=outletArc(v.water,x)
      mesh.position.set(0,start+.13,z+.08)
      mesh.scale.set(1,drop,reach)
    }
    for(const {mesh,show} of paths){
      mesh.visible=v.paths&&show(v,wet,cut)
      mesh.material.uniforms.clock!.value=t
    }
  }
}

function sprinklers(root:T.Group){
  const pipes=new T.Group();root.add(pipes);pipes.name='雨后灌溉'
  for(const x of [23.8,32.2]){
    const head=new T.Group();head.position.set(x,.52,18.45);pipes.add(head)
    const mat=new T.MeshBasicMaterial({color:'#92f6fd',transparent:true,opacity:.8})
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3
      const points=Array.from({length:15},(_,j)=>{
        const t=j/14
        return new T.Vector3(2.28*Math.cos(a)*t,3.82*t*(1-t)-.39*t,2.28*Math.sin(a)*t)
      })
      head.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),16,.026,4,false),mat))
    }
  }
  return (v:Frame,t:number,cut:boolean)=>{
    pipes.visible=!cut&&v.water.reuseRate>0
    for(const g of pipes.children)g.rotation.y=t*1.7
  }
}
export function weather(root:T.Group){
  const debris=group(root,'花园入口淤积'),bank=kit(debris,'淤泥与枯枝'),rand=random(406)
  for(let i=0;i<78;i++){
    const dx=rand()-.5,dz=rand()-.5
    const y=.046+.107*(1-dx*dx*2.4-dz*dz*2.1)
    bank.tuft(-4+dx*1.48,y,-2.72+dz*.83,.09+.12*rand(),.049+.065*rand(),.055+.089*rand(),
      ['#926141','#ab734a','#c99445','#9a7343'][i%4]!,rand()*3)
  }
  bank.link([-4.54,.19,-2.52],[-3.52,.16,-2.92],.043,'#765035')
  bank.link([-4.26,.2,-2.64],[-4.05,.2,-2.38],.025,'#785236')
  bank.finish()
  const barriers=streetBarriers(root)
  const drops=drizzle(root),drains=outlets(root),flow=routes(root),road=streets(root),irrigate=sprinklers(root),cover=manholes(root)
  return (v:Frame,t:number,cut:boolean,intensity:number)=>{
    debris.visible=v.conditions.worn&&v.plan.garden
    drops(cut?0:Math.min(1,v.currentRain/240),t)
    drains(v,t,cut)
    cover(v,t,cut)
    barriers(v,cut)
    road(v,t,cut,intensity)
    flow(v,t,cut,intensity>0);irrigate(v,t,cut)
  }
}
