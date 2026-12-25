import * as T from 'three'
import {xs,zs,heights,riverZ,riverWidth,waterY,shoreX} from './terrain'
import {life} from './valley-life'

const cols=xs.length
// 噪声在地形和水体之间复用，采用多级纹理抑制推拉镜头时的细纹闪动。
function grainMap(){
  const texels=new Uint8Array(256*256*4)
  let seed=1741
  for(let i=0;i<texels.length;i++)texels[i]=((seed=seed*16807%2147483647)>>>8)&255
  const grain=new T.DataTexture(texels,256,256)
  grain.wrapS=grain.wrapT=T.RepeatWrapping
  grain.minFilter=T.LinearMipmapLinearFilter
  grain.magFilter=T.LinearFilter
  grain.generateMipmaps=true
  grain.needsUpdate=true
  return grain
}

function land(root:T.Group,grain:T.DataTexture,clock:{value:number}){
  const pts=new Float32Array(3*heights.length),attributes=new Float32Array(2*heights.length)
  const triangles:number[]=[]
  for(let j=0;j<zs.length;j++){
    const z=zs[j]!,shore=shoreX(z)
    for(let i=0;i<cols;i++){
      const k=j*cols+i,x=xs[i]!
      pts[3*k]=x;pts[3*k+1]=heights[k]!;pts[3*k+2]=z
      attributes[2*k]=shore-x
      attributes[2*k+1]=x< -64||x>25?20:Math.abs(z-riverZ(x))-riverWidth(x)
      if(i&&j&&x<67)triangles.push(k-cols-1,k-1,k,k-cols-1,k,k-cols)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(pts,3))
  g.setAttribute('bank',new T.BufferAttribute(attributes,2))
  g.setIndex(triangles);g.computeVertexNormals()
  const m=new T.MeshLambertMaterial()
  m.onBeforeCompile=s=>{
    s.uniforms.wcGrain={value:grain};s.uniforms.wcTime=clock
    const vary='varying vec3 wcAt; varying vec2 wcBank; varying float wcSlope;\n'
    s.vertexShader='attribute vec2 bank;\n'+vary+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nwcAt=position;wcBank=bank;wcSlope=normal.y;')
    s.fragmentShader='uniform sampler2D wcGrain;uniform float wcTime;\n'+vary+s.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 p=wcAt.xz+vec2(.54,-.22)*wcAt.y;
        vec3 broad=texture2D(wcGrain,p/2960.).rgb;
        vec3 warm=texture2D(wcGrain,p/690.).rgb;
        vec3 brush=texture2D(wcGrain,p/138.).rgb;
        float grit=texture2D(wcGrain,p/31.).r;
        float wild=.53*broad.g+.32*warm.r+.15*brush.r;
        vec3 meadow=mix(vec3(.035,.218,.077),vec3(.49,.63,.12),smoothstep(.12,.86,wild));
        meadow=mix(meadow,vec3(.04,.24,.12),.80*smoothstep(3.,19.,wcAt.y));
        float cliff=1.-smoothstep(.44,.8,wcSlope+.12*(brush.b-.5));
        vec2 wall=vec2(wcAt.x*.61+wcAt.z*.64,wcAt.y+.31*broad.r+.24*warm.r);
        float cleft=texture2D(wcGrain,wall/vec2(271.,1370.)).g;
        float layers=texture2D(wcGrain,wall/vec2(1921.,143.)).r;
        vec3 rock=mix(vec3(.086,.134,.176),vec3(.58,.527,.394),.49*cleft+.28*layers+.23*broad.r);
        rock*=.84+.26*brush.r+.14*warm.g;
        vec3 earth=mix(meadow,rock,max(cliff,smoothstep(15.,23.,wcAt.y+3.*warm.r)));
        float crest=wcAt.y+3.2*(warm.r-.5)+4.3*(broad.r-.5)+1.74*(brush.g-.5);
        float cap=smoothstep(21.,25.,crest+2.9*wcSlope)*smoothstep(.29,.71,wcSlope+.17*warm.r);
        vec3 snow=mix(vec3(.33,.598,.764),vec3(1.08,1.10,1.04),wcSlope*.75+.36*warm.r);
        earth=mix(earth,snow,cap);
        float bank=min(wcBank.x*.43,wcBank.y*1.74);
        float sand=1.-smoothstep(.49,1.49,bank+.39*warm.r+.26*brush.b);
        vec3 beach=mix(vec3(.524,.351,.208),vec3(.965,.812,.468),.56*warm.r+.28*brush.g+.16*grit);
        earth=mix(earth,beach,sand*(1.-.69*cliff));
        float cloud=texture2D(wcGrain,(wcAt.xz+vec2(wcTime*.91,wcTime*.19))/4530.).r;
        earth*=mix(vec3(.76,.86,.92),vec3(1.13,1.08,1.00),smoothstep(.19,.72,cloud));
        diffuseColor.rgb=earth*(.88+.15*brush.g+.11*grit);
      `)
  }
  m.addEventListener('dispose',()=>grain.dispose())
  const mesh=new T.Mesh(g,m)
  mesh.name='分水岭、雪峰和滨海台地'
  mesh.castShadow=mesh.receiveShadow=true
  root.add(mesh)
}

function estuary(root:T.Group,grain:T.DataTexture,clock:{value:number}){
  const pts:number[]=[],attr:number[]=[],idx:number[]=[],lookup=new Int32Array(heights.length).fill(-1)
  const link=(n:number)=>{
    if(lookup[n]!==-1)return lookup[n]!
    const x=xs[n%cols]!,z=zs[Math.floor(n/cols)]!,k=pts.length/3
    const stage=waterY(Math.max(-65,x))
    pts.push(x,stage,z)
    attr.push(stage-heights[n]!,z-riverZ(x),x-shoreX(z),riverWidth(x))
    lookup[n]=k
    return k
  }
  // 河口只使用一层水面。水下河床的逐点深度控制浅滩、急滩与岸边泡沫。
  for(let j=1;j<zs.length;j++)for(let i=1;i<cols;i++){
    const x=xs[i]!,z=zs[j]!,k=j*cols+i
    const stream=x> -64&&x<24&&Math.abs(z-riverZ(x))<riverWidth(x)+1.4
    if(!stream&&x<Math.min(shoreX(z),shoreX(zs[j-1]!))-2)continue
    idx.push(link(k-cols-1),link(k-1),link(k),link(k-cols-1),link(k),link(k-cols))
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pts,3))
  g.setAttribute('hydro',new T.Float32BufferAttribute(attr,4))
  g.setIndex(idx)
  const m=new T.ShaderMaterial({
    clipping:true,
    fog:true,uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),grain:{value:grain},clock},
    vertexShader:`
      attribute vec4 hydro;
      varying vec4 flow;
      varying vec2 site;
      #include <fog_pars_vertex>
      #include <clipping_planes_pars_vertex>
      void main(){
        flow=hydro;site=position.xz;
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <clipping_planes_vertex>
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      varying vec4 flow;
      varying vec2 site;
      uniform sampler2D grain;
      uniform float clock;
      #include <fog_pars_fragment>
      #include <clipping_planes_pars_fragment>
      vec3 ripple(vec2 p){
        float swell=texture2D(grain,p/vec2(826.,254.)).r;
        vec2 q=p+vec2(.46,.28)*swell;
        float wave=texture2D(grain,q/vec2(362.,99.)).g;
        float fleck=texture2D(grain,q/vec2(174.,42.)+.0017*wave).b;
        return vec3(swell,wave,fleck);
      }
      void main(){
        #include <clipping_planes_fragment>
        float mouth=smoothstep(19.,29.,site.x);
        float deep=max(0.,flow.x);
        vec3 r=ripple(vec2(site.x-2.72*clock,flow.y));
        vec3 s=ripple(site+vec2(.76,-.26)*clock);
        vec3 q=mix(r,s,mouth);
        vec3 blue=mix(vec3(.026,.644,.635),vec3(.008,.196,.478),smoothstep(.13,8.3,deep));
        vec3 lake=mix(vec3(.125,.681,.535),vec3(.022,.392,.493),smoothstep(.02,.94,deep));
        vec3 water=mix(lake,blue,smoothstep(-1.,7.,flow.z));
        water*=.79+.27*q.x+.19*q.y;
        float glint=smoothstep(1.42,1.87,q.y+q.z);
        float coast=flow.z+.48*s.x+.16*s.z;
        float surf=sin(coast*1.65+1.61*clock+site.y*.16+1.7*s.y);
        float foam=(1.-smoothstep(.062,.36,deep))*(.35+.65*q.z);
        foam+=smoothstep(.66,1.,surf)*smoothstep(.15,.53,deep)*(1.-smoothstep(.64,1.93,deep))*
          (.22+.65*s.z)*smoothstep(.14,2.,abs(flow.y)-flow.w);
        foam+=smoothstep(1.36,1.88,r.x+r.y)*(1.-smoothstep(-55.,-14.,site.x))*.73;
        water=mix(water,vec3(.88,1.,.99),clamp(foam+.82*glint,0.,1.));
        gl_FragColor=vec4(water,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  const mesh=new T.Mesh(g,m)
  mesh.name='山溪、下游河道与海湾'
  root.add(mesh)
}

export function landscape(root:T.Group){
  const clock={value:0},grain=grainMap()
  land(root,grain,clock)
  estuary(root,grain,clock)
  const settle=life(root)
  function update(urban:boolean,time:number,rural=false){
    clock.value=time
    settle(urban,rural)
  }
  // 该纹理保存在 shader uniform 中，场景通用释放逻辑不会遍历 uniform。
  update.dispose=()=>grain.dispose()
  return update
}
