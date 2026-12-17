import * as THREE from 'three'
import { createCloudDome } from '@/components/common/landform-lab/sky-dome'

const sun = new THREE.Vector3(-55,72,34).normalize()

// One seamless lookup packs broad washes, narrower broken strokes and ripples.
// A deterministic texture keeps the water quiet at distance on software WebGL.
function waterGrain() {
  const size=256
  const values=new Uint8Array(size*size*4)
  let seed=72829
  const lattice=Float32Array.from({length:size*size},()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  })
  function field(x:number,y:number,n:number){
    const u=x*n/size,v=y*n/size,i=Math.floor(u),j=Math.floor(v)
    const dx=u-i,dy=v-j,fx=dx*dx*(3-2*dx),fy=dy*dy*(3-2*dy)
    const row=j*size,next=(j+1)%n*size,col=(i+1)%n
    return ((1-fx)*lattice[row+i]!+fx*lattice[row+col]!)*(1-fy)
      +((1-fx)*lattice[next+i]!+fx*lattice[next+col]!)*fy
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4
    const a=field(x,y,5),b=field(y,x,12),c=field(x,y,24)
    const d=field(y,x,48),e=field(x,y,94)
    values[i]=255*(.73*a+.18*b+.09*c)
    values[i+1]=255*(.63*b+.26*c+.11*d)
    values[i+2]=255*(.61*c+.31*d+.08*e)
    values[i+3]=255*(.70*d+.30*e)
  }
  const texture=new THREE.DataTexture(values,size,size)
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping
  texture.magFilter=THREE.LinearFilter
  texture.minFilter=THREE.LinearMipmapLinearFilter
  texture.generateMipmaps=true
  texture.needsUpdate=true
  return texture
}

export function seaPaint(): THREE.ShaderMaterial {
  const grain=waterGrain()
  const material=new THREE.ShaderMaterial({
    name:'Tidal shallows',
    uniforms:{
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      clock:{value:0},tide:{value:0},angle:{value:0},
      grain:{value:grain},sun:{value:sun},
    },
    fog:true,
    alphaToCoverage:true,
    vertexShader:/* glsl */`
      #include <fog_pars_vertex>
      attribute vec3 coastMask;
      attribute vec2 sediment;
      varying float accretion;
      uniform float tide;
      varying float depth;
      varying vec2 region;
      varying vec3 world;
      void main(){
        region=coastMask.xy;
        accretion=sediment.x;
        depth=tide-position.y;
        world=vec3(position.x,tide,position.z);
        vec4 mvPosition=modelViewMatrix*vec4(world,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:/* glsl */`
      #include <fog_pars_fragment>
      uniform sampler2D grain;
      uniform float clock,angle;
      uniform vec3 sun;
      varying float depth;
      varying float accretion;
      varying vec2 region;
      varying vec3 world;
      void main(){
        float edgeWidth=min(.16,.63*fwidth(depth));

        float exposure=1.-clamp(region.x,0.,1.);
        float silt=clamp(region.y,0.,1.);
        vec2 p=world.xz;
        vec3 eye=normalize(cameraPosition-world);
        float nearView=1.-smoothstep(55.,255.,distance(cameraPosition,world));

        // Constant-phase lines travel in the same direction as the incoming
        // wave arrows. Near the beach the wavefronts bend along bed contours.
        vec2 inland=normalize(vec2(angle*.5,-1.));
        vec2 uv=vec2(dot(p,vec2(-inland.y,inland.x)),dot(p,-inland));
        float time=clock;
        vec4 wash=texture2D(grain,p*vec2(.008,.011)+vec2(.0014,.0019)*clock);
        vec4 streak=texture2D(grain,uv*vec2(.016,.043)+vec2(-.004,.018)*time+.107*wash.rg);
        vec4 brush=texture2D(grain,uv*vec2(.041,.103)+vec2(.015,.051)*time+.084*streak.gb);
        float phase=.54*uv.y+2.38*min(2.75,depth)
          +.85*sin(uv.x*.14+wash.r*2.)+1.36*(wash.g-.5)+.33*(streak.r-.5)+clock*1.29;
        float swell=.5+.5*sin(phase);
        float chop=swell*swell*swell*exposure;
        float broad=wash.r-.5;
        float fleck=.54*streak.g+.46*brush.b;
        float farBlue=smoothstep(28.,104.,p.y);

        // Pale submerged sand, then turquoise and offshore ultramarine. Silt
        // is a separate field, so sheltered clear lagoons retain their blue.
        vec3 shoal=mix(vec3(.58,.836,.617),vec3(.093,.673,.566),smoothstep(.0,.83,depth));
        vec3 body=mix(shoal,vec3(.008,.421,.546),smoothstep(.54,3.7,depth+.3*broad));
        float blue=max(smoothstep(3.1,10.8,depth),farBlue);
        body=mix(body,vec3(.013,.121,.435),blue);
        vec3 turbid=mix(vec3(.627,.564,.304),vec3(.211,.41,.302),smoothstep(.02,1.53,depth));
        body=mix(body,turbid,silt*(1.-smoothstep(1.2,4.,depth)));
        // 新淤积处出现被波浪搅动的浅色沙纹。水下沙坝上方水浅，颜色随之变淡。
        float plume=smoothstep(.024,.34,accretion)*(1.-smoothstep(.18,2.65,depth));
        vec3 sandCloud=mix(vec3(.93,.762,.372),vec3(.59,.423,.218),silt);
        body=mix(body,sandCloud,plume*(.21+.48*smoothstep(.21,.79,fleck+.27*broad)));
        float shade=1.+broad*.28+(streak.r-.5)*.16+(fleck-.5)*.155
          +exposure*(.055*chop-.052*smoothstep(.22,.53,swell));
        body*=shade;

        // Soft light on the wave backs with short, bright reflected strokes.
        vec2 slope=vec2(streak.g-.5,brush.g-.5)*(.085+.21*exposure);
        slope+=inland*(swell*swell*cos(phase)*.23*exposure*nearView);
        vec3 n=normalize(vec3(slope.x,1.,slope.y));
        float fresnel=pow(1.-max(0.,dot(eye,n)),3.);
        float sunPath=pow(max(0.,dot(normalize(sun+eye),n)),96.);
        vec3 reflected=mix(vec3(.127,.512,.818),vec3(.548,.826,.884),wash.r);
        body=mix(body,reflected,.042+.49*fresnel);
        float sparkle=smoothstep(.651,.813,.55*brush.g+.28*brush.r+.17*streak.b);
        body+=vec3(1.,.96,.79)*(.14*sunPath+sparkle*(.134+.36*sunPath)*nearView);

        // The swash line follows the zero of the same depth drawn above.
        // Breaking crests fall away inside lagoons and in the lee of a spit.
        float runup=.051+.048*chop+.056*(brush.r-.5)+.034*(wash.g-.5);
        float rim=1.-smoothstep(runup,runup+.073+edgeWidth,depth);
        float frothNoise=texture2D(grain,p*.196+.11*brush.rg+vec2(.086,-.10)*clock).g;
        float lace=smoothstep(.28,.625,fleck+.23*(brush.r-.5)+.29*(frothNoise-.5));
        float breaker=smoothstep(.90,.994,swell+.13*(streak.g-.5)+.072*(frothNoise-.5));
        float band=1.-smoothstep(.27,2.48,depth);
        float roller=breaker*band*(.21+.72*lace);
        float inner=1.-smoothstep(.017,.071+edgeWidth,abs(depth-.245-.063*chop-.146*(streak.r-.5)-.097*(brush.g-.5)));
        float froth=max(rim*(.51+.44*lace),inner*lace*.71);
        float foam=max(froth,roller)*exposure*exposure*nearView;
        body=mix(body,vec3(.976,1.,.932),clamp(foam,0.,.96));
        // 纹理隐式求导结束后再丢弃陆地片元，沿岸用子像素覆盖平滑水陆交线。
        if(depth<=0.)discard;
        gl_FragColor=vec4(body,smoothstep(0.,max(.0001,edgeWidth),depth));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  material.addEventListener('dispose',()=>grain.dispose())
  return material
}

export function addSky(scene:THREE.Scene):THREE.Mesh {
  const dome=createCloudDome(sun,/* glsl */`
    void main(){
      vec3 d=normalize(skyDirection);
      float y=max(d.y,0.);
      float elevation=smoothstep(0.,.65,pow(y,.73));
      vec3 sky=mix(vec3(.381,.672,.823),vec3(.032,.241,.626),elevation);
      float facing=max(.0,dot(sunDirection,d));
      sky+=vec3(.39,.307,.164)*pow(facing,12.);
      vec2 uv=d.xz/(.245+y)*vec2(.31,.47)+vec2(.87,.24);
      float veil=texture2D(cloudMap,uv*.58).r;
      uv+=vec2(.24*veil,.196*texture2D(cloudMap,uv*.67+.431).r);
      float wide=texture2D(cloudMap,uv).r;
      float fringe=texture2D(cloudMap,uv*3.9+.7).r;
      float cloud=smoothstep(.449,.59,wide*.81+fringe*.19);
      float edge=texture2D(cloudMap,uv+.021*normalize(sunDirection.xz)).r;
      float sunlight=clamp(.55+3.1*(wide-edge)+.95*(fringe-.5),0.,1.);
      vec3 pigment=mix(vec3(.524,.717,.868),vec3(1.,.987,.885),sunlight);
      sky=mix(sky,pigment,smoothstep(.014,.102,y)*min(.97,.93*cloud+.078*veil));
      sky+=vec3(.93,.804,.565)*smoothstep(.99979,.99995,facing);
      gl_FragColor=vec4(sky,1.);
      #include <colorspace_fragment>
    }
  `,{toneMapped:false})
  dome.object.name='Coastal sky'
  dome.object.renderOrder=99
  const material=dome.object.material
  material.addEventListener('dispose',()=>material.uniforms.cloudMap!.value.dispose())
  scene.add(dome.object)
  return dome.object
}
