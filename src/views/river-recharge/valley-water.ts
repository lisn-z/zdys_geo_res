import * as T from 'three'
import {reachSupply,type FlowTravel,type VisualState} from './visual'
import {xs,zs,levels,riverStart,riverBed,riverX,width,waterY,lakeY,lakeGap,lakeDist,smooth,mix} from './terrain'

// One indexed surface across the confluence. The east edge of the lake and
// the main channel use identical vertices. No overlapping water planes.
export function makeWater(root:T.Group,noise:T.DataTexture){
  const pts:number[]=[],flow:number[]=[],indices:number[]=[]
  const cols=xs.length,ids=new Int32Array(levels.length).fill(-1)
  function vertex(k:number){
    if(ids[k]!==-1)return ids[k]!
    const x=xs[k%cols]!,z=zs[Math.floor(k/cols)]!
    const u=(x+33)/29
    const reach=(1-smooth(16,22,Math.abs(z-12)))*(1-smooth(-10,-5,x))
    const link=1-smooth(.59,.95,u)
    const weight=link*(1-smooth(15,22,Math.abs(z-12)))
    const base=mix(riverBed(z),riverBed(12),reach)
    ids[k]=pts.length/3
    pts.push(x,levels[k]!,z)
    flow.push(x-riverX(z),base,weight,reach)
    return ids[k]!
  }
  for(let j=1;j<zs.length;j++)for(let i=1;i<cols;i++){
    const x=xs[i]!,z=zs[j]!,k=j*cols+i
    if(zs[j-1]!<riverStart)continue
    const near=Math.abs(x-riverX(z))<width(z)*1.17+Math.max(.65,x-xs[i-1]!)
    const basin=lakeDist(x,z)<1.49||lakeGap(x,z)<5
    if(!(near||basin))continue
    indices.push(vertex(k-cols-1),vertex(k-1),vertex(k),vertex(k-cols-1),vertex(k),vertex(k-cols))
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pts,3))
  geo.setAttribute('channel',new T.Float32BufferAttribute(flow,4))
  geo.setIndex(indices)
  const material=new T.ShaderMaterial({
    fog:true,uniforms:{
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      grain:{value:noise},riverTravel:{value:0},flow:{value:0},lakeTravel:{value:0},mud:{value:0},
      lakeSurface:{value:5},stage:{value:1},supply:{value:new T.Vector3()},
    },
    vertexShader:`
      attribute vec4 channel;
      uniform float stage,lakeSurface;
      uniform vec3 supply;
      varying vec4 field;
      varying vec2 site;
      #include <fog_pars_vertex>
      void main(){
        vec3 p=position;
        float head=.16+.84*smoothstep(-39.,-30.,p.z);
        float wet=mix(supply.x,supply.y,smoothstep(-19.,-17.,p.z));
        wet=mix(wet,supply.z,smoothstep(-7.,-5.,p.z));
        wet=mix(wet,1.,smoothstep(9.,12.,p.z));
        // Preserve the lake and its side channel when only stored water is released.
        wet=max(wet,channel.w);
        // 干湿遮罩只收窄可见水域。用它缩放水位会在支流口形成逆坡。
        p.y=mix(channel.y+stage*head,lakeSurface,channel.z);
        field=vec4(channel.x,p.y-position.y,channel.z,wet);
        site=p.xz;
        vec4 mvPosition=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      uniform float riverTravel,flow,lakeTravel,mud;
      uniform sampler2D grain;
      varying vec4 field;
      varying vec2 site;
      #include <fog_pars_fragment>
      vec4 ripples(vec2 sampleAt){
        float swell=texture2D(grain,sampleAt/vec2(720.,1440.)).g;
        sampleAt+=vec2(swell*.54,swell*.18);
        float eddy=texture2D(grain,sampleAt/vec2(122.,460.)).r;
        float detail=texture2D(grain,sampleAt/vec2(170.,64.)).r;
        float line=texture2D(grain,sampleAt/vec2(93.,36.)).g;
        return vec4(swell,eddy,detail,line);
      }
      void main(){
        if(field.w<=.000001||(field.z<.001 && abs(field.x)>12.*sqrt(field.w))||(flow<=.000001 && (field.z<.98||site.x>-17.)))discard;
        float sourceDistance=site.y+38.97;
        if(sourceDistance<1.4&&sourceDistance<.31*field.x*field.x)discard;
        float depth=max(0.,field.y);
        float lake=smoothstep(.05,.89,field.z);
        float gate=(1.-smoothstep(1.,4.,abs(site.y-(12.+1.72*sin((site.x+33.)*.21666)))))
           *smoothstep(-25.,-20.,site.x)*(1.-smoothstep(-8.,-4.,site.x));
        float alpine=(1.-smoothstep(-39.,0.,site.y))*(1.-lake);
        // 分开采样再混合，避免在交界处插值累计位移，拉扯水纹。
        vec4 waves=ripples(vec2(field.x,site.y-riverTravel));
        if(lake>0.)waves=mix(waves,ripples(site),lake);
        if(gate>0.)waves=mix(waves,ripples(site-vec2(lakeTravel,0.)),gate);
        float swell=waves.x,eddy=waves.y,detail=waves.z,line=waves.w;
        vec3 river=mix(vec3(.014,.267,.335),vec3(.079,.419,.485),alpine);
        river=mix(river,vec3(.202,.293,.229),.72*mud*(1.-alpine));
        vec3 color=mix(river,vec3(.022,.239,.319),lake);
        color=mix(vec3(.211,.561,.465),color,smoothstep(.0,1.22,depth));
        color*=.71+.31*swell+.27*eddy+.13*detail;
        float reflected=(1.-smoothstep(.13,1.41,depth+line*.3))*.44;
        color=mix(color,vec3(.065,.201,.146),reflected);
        color+=vec3(.065,.091,.104)*smoothstep(1.05,1.59,line+detail);
        color+=vec3(.53,.65,.71)*smoothstep(1.52,1.95,line+detail)*(.55+.6*alpine);
        float froth=(1.-smoothstep(.0,.19,depth))*(.24+.52*line);
        froth+=smoothstep(1.24,1.78,detail+eddy)*alpine*.51;
        color=mix(color,vec3(.76,.941,.898),froth);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  const surface=new T.Mesh(geo,material)
  surface.name='高山干流与河湖交换水道'
  root.add(surface)
  const u=material.uniforms
  const wet=(s:VisualState,z:number)=>Math.min(1,40*reachSupply(s,z))
  return (s:VisualState,travel:FlowTravel)=>{
    u.supply!.value.set(wet(s,-39),wet(s,-17),wet(s,-5))
    u.stage!.value=waterY(12,s.discharge)-riverBed(12)
    u.lakeSurface!.value=lakeY(s.storage,s.discharge,s.lake)
    u.lakeTravel!.value=travel.lake
    u.flow!.value=s.discharge
    u.mud!.value=s.rain
    u.riverTravel!.value=travel.river
  }
}
