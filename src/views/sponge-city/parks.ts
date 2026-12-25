import * as T from 'three'
import {group,kit,random,slab} from './draw'
import type {Plan,Hydro} from './hydrology'

const {sin,cos,abs,PI}=Math
const tau=2*PI

// 纹理沿水平世界坐标采样，水面升降只改变实际岸线，保持水纹尺度一致。
function poolSurface(){
  const clock={value:0},rain={value:0}
  function attach(m:ReturnType<typeof slab>){
    m.material.onBeforeCompile=(shader)=>{
      shader.uniforms.poolTime=clock;shader.uniforms.poolRain=rain
      shader.vertexShader='varying vec2 scPool;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        scPool=(modelMatrix*vec4(transformed,1.)).xz;
      `)
      shader.fragmentShader='varying vec2 scPool;uniform float poolTime,poolRain;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 p=scPool;
        float drift=sin(p.x*2.55+p.y*3.87-poolTime*1.06)+sin(p.x*.9-p.y*5.2+poolTime*.74);
        float gleam=smoothstep(1.5,1.95,drift+sin(p.y*19.+sin(p.x*3.)+poolTime)*.38);
        diffuseColor.rgb*=.95+.1*drift+.09*sin(p.x*.7+p.y*.45);
        vec2 cell=floor(p*1.53),uv=fract(p*1.53)-.5;
        vec2 seed=fract(sin(vec2(dot(cell,vec2(42.3,33.9)),dot(cell,vec2(15.7,13.6))))*2174.3);
        float age=fract(poolTime*1.48+seed.x);
        float r=length(uv-(seed-.5)*.54);
        float ring=(1.-smoothstep(.009,.048,abs(r-age*.27)))*(1.-age)*step(seed.y,poolRain);
        diffuseColor.rgb+=vec3(.52,.76,.79)*(.34*gleam+.74*ring);
      `)
    }
    m.material.customProgramCacheKey=()=>'sponge-pool'
    return m
  }
  return {attach,update(t:number,wet:number){clock.value=t;rain.value=wet}}
}
type Pool=ReturnType<typeof poolSurface>

// 按离开湿地中心的方向改变岸线和坡脚。蓄水抬升时水面与同一条岸坡相交。
const shore=(t:number)=>.89+.1*sin(t*3+.1)+.07*sin(5*t+2)+.05*cos(8*t)
function wetland(root:T.Group,pool:Pool){
  const park=group(root,'滨河湿地'),plain=group(root,'普通街心公园')
  const rnd=random(301),{box,post,link,tuft,tree,finish}=kit(park,'滨河栈桥与芦苇')
  const center=-28,cz=13.5
  const g=new T.BufferGeometry(),pos:number[]=[],colors:number[]=[],indices:number[]=[]
  const rows=[0,.46,.69,.81,.98,1.04,1.16,1.24]
  const y=[-1.53,-1.43,-1.11,-.78,-.16,.06,.12,.13]
  const shades=['#497e71','#5b8a6d','#9fb257','#bbc84f','#86b142','#60963d','#8fb942','#b1cc62']
  for(let i=0;i<=128;i++){
    const a=tau*i/128
    const sx=cos(a),sz=sin(a),edge=Math.min(11.4/abs(sx),10.9/abs(sz))
    for(let j=0;j<rows.length;j++){
      const d=j===rows.length-1?edge:rows[j]!*7.93*shore(a)
      // 等角采样不会正好经过矩形地块的四角，外环单独吸附到角点。
      if(j===rows.length-1&&i%32===16)pos.push(center+Math.sign(sx)*11.4,y[j]!,cz+Math.sign(sz)*10.9)
      else pos.push(center+d*sx,y[j]!,cz+d*sz)
      colors.push(...new T.Color(shades[j]).multiplyScalar(.93+.12*cos(a*9+j)).toArray())
      if(i&&j){
        const k=i*rows.length+j
        indices.push(k-9,k-1,k-8,k-8,k-1,k)
      }
    }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals()
  const earth=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
  earth.name='湿地岸坡';earth.receiveShadow=true;park.add(earth)
  const lake=pool.attach(slab(park,'湿地水面',[center,-1,cz],[17.9,.024,17.9],'#3baab1'))
  for(let i=0;i<85;i++){
    const a=6.28*rnd(),d=(.94+.14*rnd())*7.93*shore(a),x=center+cos(a)*d,z=cz+sin(a)*d
    if(z>17.8&&z<21.3)continue
    for(let j=0;j<5;j++){
      const u=x+.58*(rnd()-.5),v=z+.52*(rnd()-.5),h=.25+.54*rnd()
      link([u,-.48,v],[u+sin(a+j)*.17,h,v+cos(a+j)*.13],.039,j%2?'#709a34':'#bed350')
      if(!j)tuft(u+sin(a)*.17,h,v+cos(a)*.13,.057,.17,.057,'#efa143')
    }
  }
  for(let i=0;i<12;i++){
    const a=tau*i/12,x=center+cos(a)*9.8,z=cz+sin(a)*9.1
    if(z>17.3&&z<21.7)continue
    tree(x,z,2.25+2.35*rnd(),.1,i%5===0)
    for(let j=0;j<6;j++)tuft(x+rnd()*2-1,.34,z+rnd()*2-1,.57,.42,.61,j===2?'#ffd361':'#70a73c')
  }
  const deckZ=(x:number)=>18.7+.92*cos((x+27)*.33)
  for(let j=0;j<92;j++){
    const x=-39.4+(j+.5)*22.8/92,z=deckZ(x)
    box(x,.37,z,.239,.12,1.36,j%3?'#c68d54':'#dea867')
    if(j%4===0)for(const sign of [-1,1]){
      post(x,-.32,z+.62*sign,.05,2.43,'#765135')
      const u=x+Math.min(1,-16.6-x)
      link([x,.89,z+.62*sign],[u,.89,deckZ(u)+.62*sign],.031,'#edbc76')
    }
  }
  for(const x of [-39.1,-16.9])box(x,.23,deckZ(x),.6,.24,1.36,'#f2d6a9')
  finish()
  const old=kit(plain,'常规硬地')
  old.box(-28,-.18,13.5,22.8,.56,21.8,'#decaa3')
  for(let i=0;i<6;i++){
    old.box(-28,.107,4.5+3.4*i,21,.012,.09,'#fff2cf')
    old.tree(-37,4.2+3.65*i,3.15,.12)
  }
  for(let i=0;i<4;i++){
    old.box(-27+i*2.4,.36,14,1.8,.51,5.6,'#f1e2c5')
    old.tuft(-27+i*2.4,.85,14,.77,.53,2.46,'#81a943')
  }
  old.finish()
  return (plan:Plan,h:Hydro)=>{
    park.visible=plan.wetland;plain.visible=!plan.wetland
    lake.position.y=-.94+.78*h.level.wetland
    lake.material.color.set('#36adb1').lerp(new T.Color('#61b9ab'),h.level.wetland)
  }
}

// 临时警戒带的立柱落在最外层台阶上，带下留出地表来水通道。
function plazaBarrier(bowl:T.Group){
  const fence=group(bowl,'广场临时围栏')
  const {box,post,finish}=kit(fence,'广场警戒带')
  const red='#e64d24',cream='#fff7e4'
  function edge(x:number,z:number,dx:number,dz:number){
    const n=5,segments=n*7
    for(let i=0;i<n;i++){
      const a=x+dx*i/n,b=z+dz*i/n
      post(a,.116,b,.146,.092,'#344854')
      post(a,.39,b,.056,.51,red)
      post(a,.383,b,.057,.105,cream)
      post(a,.68,b,.076,.087,'#ffc042')
    }
    for(let j=0;j<segments;j++){
      const t=(j+.5)/segments
      box(x+dx*t,.548,z+dz*t,dx?Math.abs(dx)/segments:.032,.116,
        dz?Math.abs(dz)/segments:.032,j%2?cream:red)
    }
  }
  edge(-.26,8.84,10.52,0)
  edge(10.26,8.84,0,9.52)
  edge(10.26,18.36,-10.52,0)
  edge(-.26,18.36,0,-9.52)
  finish()
  fence.children.forEach(o=>o.castShadow=false)
  return fence
}

function square(root:T.Group,pool:Pool){
  const ordinary=group(root,'普通石板'),sponge=group(root,'透水砖与砾石层')
  const flat=group(root,'平地广场'),bowl=group(root,'下沉广场')
  const plaza=kit(root,'广场步道')
  plaza.box(-6.4,-.18,13.5,10,.36,21.8,'#e2c69b')
  plaza.box(5,-.15,5.6,12.8,.44,6,'#f3dcb3')
  plaza.box(5,-.15,21.5,12.8,.44,5.8,'#f3dcb3')
  for(const side of [-1,1]){
    plaza.box(5+side*5.95,-.15,13.6,.9,.44,10,'#ebd1a9')
    for(const z of [4.5,22.1]){
      plaza.box(5+side*3.8,.22,z,2,.38,2,'#fff4d5')
      plaza.tree(5+side*3.8,z,3.8,.33,side<0)
    }
    for(let j=0;j<6;j++){
      const x=-6.4+side*3.85,z=4.2+j*3.61
      if(j%2===0){
        plaza.box(x,.19,z,1.28,.32,1.56,'#dac4a6')
        plaza.tree(x,z,3.54,.28)
      }else{
        plaza.box(x,.22,z,.54,.39,1.72,'#7a8e79')
        plaza.box(x,.46,z,.64,.12,1.8,'#ce8354')
      }
    }
  }
  plaza.finish()
  const porous=kit(sponge,'透水砖'),solid=kit(ordinary,'花岗石')
  for(let j=0;j<28;j++)for(let i=0;i<9;i++){
    const x=-10.84+i*1.11,z=2.99+j*.778
    porous.box(x,.042,z,1.042,.081,.714,i===2||i===6?'#b67a57':(i+j)%3?'#edba82':'#d79b6b')
  }
  for(let j=0;j<11;j++)for(let i=0;i<5;i++)solid.box(-10.4+i*2,.036,3.59+j*1.98,1.98,.072,1.96,'#c8ccc3')
  porous.finish();solid.finish()
  slab(flat,'平地铺装',[5,-.15,13.6],[11,.44,10],'#d3c3ab')
  const stairs=kit(bowl,'多级台阶')
  for(let i=0;i<=5;i++){
    const w=11-i*.94,d=10-i*.94,y=.07-i*.263
    if(i===5)stairs.box(5,y-.16,13.6,w,.32,d,'#c7905d')
    else for(const side of [-1,1]){
      const tint=i%2?'#e2b27a':'#ffe2ae'
      stairs.box(5+side*(w-.47)/2,y-.16,13.6,.47,.32,d,tint)
      stairs.box(5,y-.16,13.6+side*(d-.47)/2,w-.94,.32,.47,tint)
    }
  }
  stairs.finish()
  const fence=plazaBarrier(bowl)
  const fill=pool.attach(slab(bowl,'广场蓄水面',[5,-1.26,13.6],[10.03,.022,9.03],'#46c8cf'))
  return (plan:Plan,h:Hydro)=>{
    ordinary.visible=!plan.paving;sponge.visible=plan.paving
    flat.visible=!plan.plaza;bowl.visible=plan.plaza
    fence.visible=fill.visible=plan.plaza&&h.level.plaza>.0001
    fill.position.y=-1.249+1.181*h.level.plaza
  }
}

function library(root:T.Group){
  const {box,post,tuft,tree,link,finish}=kit(root,'滨江图书馆与花园')
  const pipes=group(root,'落水管与回用喷头'),rain=kit(pipes,'收雨构件')
  box(28,.038,13.5,22.8,.076,21.8,'#ead7ac')
  box(28,.102,19,19,.053,7.5,'#88b747')
  for(let j=0;j<10;j++){
    box(28,.144,15.85+j*.78,1.5,.046,.73,'#f9e7b1')
    for(const x of [18,37.85])tuft(x,.42,15.82+j*.71,.56,.55,.62,j%3?'#579451':'#ffc75d')
  }
  for(let j=0;j<3;j++){
    const x=28+j*.44,r=5.61-j*.54,y=j*2.31
    post(x,y+1.21,9,r,2.28,j===1?'#367395':'#408ba0')
    post(x,y+.18,9,r+.59,.31,'#fae7be')
    post(x,y+2.35,9,r+.58,.24,'#fff7db')
    for(let k=0;k<36;k++){
      const a=k*tau/36
      post(x+r*cos(a),y+1.26,9+r*sin(a),.066,2.15,k%3===0?'#f5c379':'#ffedc6')
    }
  }
  post(28.88,7.2,9,2.95,.35,'#57a5ad')
  for(let i=0;i<5;i++)link([26.8+i,7.39,7.6],[26.8+i,7.39,10.4],.056,'#eae5d5')
  for(const x of [20,36])for(const z of [5,21.39])tree(x,z,3.7,.08,z<10)
  rain.link([24.65,6.99,11.7],[21.1,6.62,12.84],.122,'#79d5d1')
  rain.post(21.1,3.33,12.84,.139,6.62,'#36788a')
  rain.box(21.1,.41,12.84,1.22,.79,1.22,'#3b727b')
  rain.post(21.1,.85,12.84,.42,.15,'#b7eee9')
  for(const x of [23.8,32.2])rain.post(x,.29,18.45,.125,.43,'#206d70')
  rain.finish();finish()
  return (plan:Plan)=>{pipes.visible=plan.storage}
}
export function parks(root:T.Group){
  const pool=poolSurface(),pond=wetland(root,pool),steps=square(root,pool),tank=library(root)
  return (plan:Plan,h:Hydro,t:number,wet:number)=>{
    pool.update(t,wet);pond(plan,h);steps(plan,h);tank(plan)
  }
}
