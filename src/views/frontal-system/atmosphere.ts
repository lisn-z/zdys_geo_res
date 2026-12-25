import * as T from 'three'
import {hash, mix, smooth} from '@/components/common/landform-lab/math'
import {weatherAt,type Experiment} from './model'
import {stormAt} from './storm'
import {clouds} from './weather-cloud'

// 周期纹理中的三个独立分量控制云缘、云内光影及雨幡厚度。
function makeWisps(){
  const size=256
  const data=new Uint8Array(size*size*4)
  for(let k=0;k<3;k++){
    const values=new Float32Array(size*size)
    for(let octave=0;octave<5;octave++){
      const n=8<<octave, step=size/n
      const weight=.49*Math.pow(.53,octave)
      const seed=k*4923+octave*3917
      const grid=Float32Array.from({length:n*n},(_,i)=>hash(seed+i))
      for(let j=0;j<n;j++)for(let i=0;i<n;i++){
        const l=i,r=(i+1)%n,b=j*n,t=(j+1)%n*n
        for(let y=0;y<step;y++){
          const v=y/step,f=v*v*(3-2*v)
          const a=mix(grid[b+l]!,grid[t+l]!,f),c=mix(grid[b+r]!,grid[t+r]!,f)
          const row=(j*step+y)*size+i*step
          for(let x=0;x<step;x++){
            const u=x/step
            values[row+x]!+=weight*mix(a,c,u*u*(3-2*u))
          }
        }
      }
    }
    for(let i=0;i<values.length;i++)data[4*i+k]=Math.min(255,values[i]!*249)
  }
  const tex=new T.DataTexture(data,size,size)
  tex.generateMipmaps=true;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.needsUpdate=true
  return tex
}

const width=121,depth=45
// 从同一时刻的地面天气插值雨强和水平风。观测点 x=±38、0 和 z=0 均是网格节点。
const rainField=/* glsl */`
  uniform sampler2D field;
  uniform float clock,section;
  vec3 sampleWeather(vec2 point){
    return texture2D(field, (point/vec2(242.,180.))+.5).xyz;
  }
`
function rainLayer(wisps:T.Texture,clock:{value:number}){
  const fieldBytes=new Uint8Array(width*depth*4)
  const field=new T.DataTexture(fieldBytes,width,depth)
  field.minFilter=field.magFilter=T.LinearFilter
  // 云影每隔一个雨场节点采样，与雨场共享同一次气象计算。
  const shadowWidth=(width+1)/2
  const shadowBytes=new Uint8Array(shadowWidth*depth)
  const shadowMap=new T.DataTexture(shadowBytes,shadowWidth,depth,T.RedFormat)
  shadowMap.minFilter=shadowMap.magFilter=T.LinearFilter
  const section={value:0}
  const uniforms={field:{value:field},clock,wisps:{value:wisps},section}
  // 不做覆盖全屏的雨雾。逐片计算下方的风雨，前后错开，雨幡侧缘随风偏转。
  const veils=new T.InstancedBufferGeometry()
  veils.setIndex([0,1,2,0,2,3])
  veils.setAttribute('position',new T.Float32BufferAttribute([-120,0,0,120,0,0,120,24,0,-120,24,0],3))
  const sheets=[-69,-48,-33,-19,-9,1,10,19,31,43,55]
  veils.instanceCount=sheets.length
  veils.setAttribute('distanceZ',new T.InstancedBufferAttribute(new Float32Array(sheets),1))
  const curtain=new T.Mesh(veils,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:/* glsl */`
      attribute float distanceZ;
      varying vec3 p;
      void main(){
        p=vec3(position.xy,distanceZ+position.x*.036*sin(distanceZ));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader:/* glsl */`
      ${rainField}
      uniform sampler2D wisps;
      varying vec3 p;
      void main(){

        // 以落地点取雨量，整片雨幡向来风方向倾斜，与近景雨丝共享同一风场。
        vec2 wind=(sampleWeather(p.xz).yz*2.-1.)*1.19;
        vec2 ground=p.xz+p.y*wind;
        float rain=sampleWeather(ground).x;
        if(rain<.004)discard;
        float d=distance(cameraPosition,p);
        float farHaze=smoothstep(26.,105.,d);
        float drift=ground.x+.056*ground.y;
        float salt=.793*p.z;
        vec2 uv=vec2(.017*drift+salt-clock*wind.x*.022,(p.y+clock*3.3)*.004);
        float band=texture2D(wisps,uv).x;
        vec2 fine=vec2(.123*drift+salt+.14*band-clock*wind.x*.046,(p.y+clock*8.)*.0081);
        vec2 fibers=texture2D(wisps,fine).yz;
        float streak=texture2D(wisps,fine*vec2(3.6,1.8)+fibers*.08).x;
        float striae=1.8*(band-.5)+1.12*(fibers.y-.5)+.78*(streak-.5);
        float foot=smoothstep(-2.,3.2,p.y);
        float weight=max(.12,1.+striae)*(.362*rain+.12*sqrt(rain));
        weight*=mix(.5,1.,foot)*(1.-smoothstep(14.,22.,p.y));
        weight*=smoothstep(7.,31.,d)*(1.-smoothstep(22.,62.,p.z));
        weight*=1.-smoothstep(95.,120.,abs(p.x));
        float shadow=smoothstep(.5,15.,p.y)*.72+.25*rain;
        vec3 color=mix(vec3(.58,.718,.819),vec3(.068,.157,.276),shadow);
        color=mix(color,vec3(.49,.631,.756),farHaze*.18);
        color+=.079*striae+.118*smoothstep(.56,.78,streak);
        gl_FragColor=vec4(color,weight*(1.-.68*section));
      }
    `
  }))
  curtain.name='weather-rain-curtain'
  curtain.renderOrder=3;curtain.frustumCulled=false

  const count=21800
  const geometry=new T.BufferGeometry()
  const drop=new Float32Array(count*6),random=new Float32Array(count*4)
  for(let i=0;i<count;i++){
    const x=(hash(i+692)-.5)*216,z=(hash(i+20432)-.5)*132
    for(let j=0;j<2;j++){
      drop[(i*2+j)*3]=x;drop[(i*2+j)*3+1]=j;drop[(i*2+j)*3+2]=z
      random[(i*2+j)*2]=hash(48244+i);random[(i*2+j)*2+1]=hash(81783+i)
    }
  }
  geometry.setAttribute('position',new T.BufferAttribute(drop,3))
  geometry.setAttribute('seed',new T.BufferAttribute(random,2))
  const drops=new T.LineSegments(geometry,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:/* glsl */`
      ${rainField}
      attribute vec2 seed;
      varying float opacity;
      void main(){

        float phase=seed.x-clock*(.68+.22*seed.y);
        vec2 ground=position.xz+fract(vec2(.748,.559)*floor(phase)+seed)*3.-1.5;
        vec3 rain=sampleWeather(ground);
        float y=fract(phase)*20.;
        vec2 wind=(rain.yz*2.-1.)*1.19;
        vec3 p=vec3(ground.x,y,ground.y);
        float d=distance(cameraPosition,p);
        // 远景单条雨线逐渐融入雨幡，近景按视距控制线长，避免雨线贴脸。
        float clear=smoothstep(5.,19.,d)*(1.-smoothstep(63.,156.,d));
        p.y+=position.y*(.52+1.19*seed.y)*mix(.37,1.,smoothstep(10.,71.,d));
        p.xz-=wind*p.y;
        float taper=(1.-smoothstep(13.,18.,y))*smoothstep(-1.,2.,y);
        opacity=taper*rain.x*clear*(1.-smoothstep(35.,65.,position.z));
        opacity*=mix(.438,.067,position.y)*(1.-section*.54);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader:/* glsl */`
      varying float opacity;
      void main(){gl_FragColor=vec4(.77,.938,1.,opacity);}
    `
  }))
  drops.name='weather-raindrops'
  drops.renderOrder=6;drops.frustumCulled=false
  function update(s:Experiment){
    section.value=Number(s.view==='section')
    let active=false
    const rainy=s.rain&&s.mode!=='high'&&s.humidity>.15
    if(!s.clouds)shadowBytes.fill(0)
    if(rainy||s.clouds)for(let j=0;j<depth;j++)for(let i=0;i<width;i+=rainy?1:2){
      const {rain,windX,windZ,cloud}=weatherAt(s,2*i-120,4*j-88)
      if(s.clouds&&i%2===0)shadowBytes[j*shadowWidth+i/2]=Math.round(cloud*255)
      if(!rainy)continue
      const pos=(j*width+i)*4
      fieldBytes[pos]=Math.round(255*rain)
      active ||= fieldBytes[pos]!>0
      // 压缩强风下的雨丝偏转，保持水平风向，避免单独截断两个分量。
      const factor=127.5/(16+Math.hypot(windX,windZ)*.75)
      fieldBytes[pos+1]=Math.round(127.5+windX*factor)
      fieldBytes[pos+2]=Math.round(127.5+windZ*factor)
    }
    shadowMap.needsUpdate=true
    drops.visible=curtain.visible=active
    if(active)field.needsUpdate=true
  }
  return {drops,curtain,update,shadowMap}
}

// 强湿冷锋中的局部雷电。通道和云内亮光共用放电位置，不改变全局曝光。
function lightning(flash:T.Vector4){
  const vertices:number[]=[],uv:number[]=[],indices:number[]=[]
  function fork(path:[number,number,number][],scale:number){
    const start=vertices.length/3
    // 主放电通道先确定分叉节点，各段再细分。每道闪电共用同一几何体。
    const points:[number,number,number][]=[path[0]!]
    for(let j=1;j<path.length;j++){
      const [x,y,z]=path[j-1]!,end=path[j]!
      const length=Math.ceil(Math.hypot(x-end[0],y-end[1],z-end[2])*3)
      for(let k=1;k<length;k++){
        const f=k/length
        points.push([mix(x,end[0],f),mix(y,end[1],f),mix(z,end[2],f)])
      }
      points.push(end)
    }
    points.forEach(([x,y,z],i)=>{
      const width=1.76*scale*(1-.5*i/points.length)
      for(const side of [-1,1]){
        vertices.push(x+width*side,y,z)
        uv.push(side,Math.min(1,(y-.3)*.68,(24-y)*.51))
      }
      if(i){
        const k=start+2*i
        indices.push(k-2,k-1,k,k-1,k+1,k)
      }
    })
  }
  fork([[1,24,0],[0,22,1],[-1,20,1],[.5,19,1],[-1.1,17.5,2],[-.3,17,2],
        [-1.7,15.6,2],[-1.2,14.9,2],[-2.6,13,1],[-2.2,12.7,1],[-3.6,10,0],[-3,9.6,1],[-4.4,7.6,1],[-4,7,1],[-5.3,5,0],[-4.8,4.4,0],[-6,2.8,0],[-5.65,2.5,0],[-6.7,.45,0]],1.14)
  fork([[-1.1,17.5,2],[.8,16.1,2],[.35,15.8,2],[2.1,14,1],[1.7,13.5,0],[3,11.8,1]],.53)
  fork([[0,22,1],[-2.5,20,0],[-2.4,19.6,0],[-4.4,18.3,1],[-5.1,16.7,1]],.5)
  fork([[-2.2,12.7,1],[-4.5,12,1],[-4.4,11.6,1],[-6.2,10.5,1]],.37)
  fork([[-4.4,7.6,1],[-6.2,6.8,1],[-6,6,1],[-8.3,4.6,2],[-8.12,4.1,1],[-9.3,3.5,1]],.39)
  fork([[-1.7,15.6,2],[-4,15.1,1],[-4.6,13.7,2],[-7.8,13.5,3],[-9.7,11.3,3]],.46)
  const geometry=new T.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  const power={value:0},shape={value:0}
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms:{power,shape},transparent:true,depthWrite:false,forceSinglePass:true,side:T.DoubleSide,
    vertexShader:`varying vec2 q;uniform float shape;
      void main(){
        vec3 p=position;
        q=uv;
        p.x+=.39*sin(p.y*1.44+shape)+.126*sin(p.y*8.+shape)+.09*cos(p.y*4.3-shape);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec2 q;uniform float power;
      void main(){
        float glow=exp(-3.1*abs(q.x));
        float core=1.-smoothstep(.038,.14+min(.24,fwidth(q.x)*.42),abs(q.x));
        gl_FragColor=vec4(mix(vec3(.53,.77,1.),vec3(.97,.99,1.),core),power*q.y*min(1.,glow*.63+core)*(1.-smoothstep(.7,1.,abs(q.x))));
      }`
  }))
  mesh.name='weather-lightning'
  mesh.renderOrder=7
  function update(s:Experiment,time:number){
    const event=stormAt(s,time)
    mesh.visible=!!event
    if(!event){flash.w=0;return}
    const {id,x,z,glow}=event
    power.value=event.power
    flash.set(x,18,z,glow)
    mesh.position.set(x,0,z)
    shape.value=hash(id+25)*6.28
    mesh.rotation.y=(hash(id+4)-.31)*.74
    mesh.scale.x=id%2?1:-1
  }
  return {mesh,update}
}

export function createAtmosphere(){
  const root=new T.Group()
  const clock={value:0},wisps=makeWisps()
  const flash=new T.Vector4(0,0,0,0)
  const bank=clouds(wisps,clock,flash),rain=rainLayer(wisps,clock),bolt=lightning(flash)
  root.add(bank.mesh,rain.curtain,rain.drops,bolt.mesh)
  let old=''
  function update(s:Experiment,time:number){
    clock.value=time
    bolt.update(s,time)
    const key=[s.mode,s.t,s.humidity,s.strength,s.south,s.view,s.rain,s.clouds].join('/')
    if(old===key)return
    old=key
    bank.update(s);rain.update(s)
  }
  return {root,update,shadowMap:rain.shadowMap}
}
