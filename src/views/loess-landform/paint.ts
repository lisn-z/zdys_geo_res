import * as THREE from 'three'
import { createCloudDome } from '@/components/common/landform-lab/sky-dome'

const sun=new THREE.Vector3(-60,85,35).normalize()

export function skyLight(scene:THREE.Scene){
  const dome=createCloudDome(sun, /* glsl */`
    void main(){
      vec3 d=normalize(skyDirection);
      float y=max(d.y,0.);
      vec3 blue=mix(vec3(.99,.86,.63),vec3(.30,.64,.85),smoothstep(-.05,.17,y));
      blue=mix(blue,vec3(.036,.27,.62),smoothstep(.12,.76,y));
      float glint=max(0.,dot(d,sunDirection));
      blue+=vec3(1.,.77,.46)*pow(glint,10.)*.38;
      vec2 q=d.xz/(.28+y)*vec2(.22,.33);
      float p=texture2D(cloudMap,q*.75).r;
      q+=vec2(.163*p,.1*texture2D(cloudMap,q*1.75).r);
      float veil=texture2D(cloudMap,q).r;
      float tufts=.72*veil+.28*texture2D(cloudMap,q*3.2).r;
      float back=texture2D(cloudMap,q+.02*sunDirection.xz).r;
      vec3 white=mix(vec3(.63,.76,.87),vec3(1.,.968,.86),smoothstep(-.22,.13,veil-back));
      float cloud=smoothstep(.45,.61,tufts)*smoothstep(.02,.12,y);
      gl_FragColor=vec4(mix(blue,white,cloud*.93),1.);
      #include <colorspace_fragment>
    }
  `,{toneMapped:false})
  dome.object.renderOrder=98
  scene.add(dome.object)
  scene.fog=new THREE.FogExp2(0xcedccd,.00255)
  const key=new THREE.DirectionalLight(0xffedca,2.1)
  key.position.copy(sun)
  scene.add(key,new THREE.HemisphereLight(0xfff8ee,0xe0af77,1.8))
  return dome
}

// 把多尺度颗粒、色斑预绘进同一张可平铺纹理，远景由 mipmap 滤掉亚像素细纹。
function groundNoise(){
  const side=512,buf=new Uint8Array(side*side*4)
  let seed=302
  const field=Float32Array.from({length:side*side},()=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return seed/4294967296
  })
  function n(x:number,y:number,s:number){
    const px=x*s/side,py=y*s/side,a=Math.floor(px),b=Math.floor(py)
    const u=px-a,v=py-b,q=u*u*(3-2*u),r=v*v*(3-2*v)
    const i=(a+1)%s,j=(b+1)%s
    return (1-r)*((1-q)*field[a+b*side]!+q*field[i+b*side]!)+r*((1-q)*field[a+j*side]!+q*field[i+j*side]!)
  }
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    const k=4*(j*side+i)
    const a=n(i,j,6),b=n(j,i,15),c=n(i,j,32),d=n(j,i,71),e=n(i,j,155)
    buf[k]=255*(a*.7+.2*b+.1*c)
    buf[k+1]=255*(.58*b+.26*c+.16*d)
    buf[k+2]=255*(.54*c+.3*d+.16*e)
    buf[k+3]=255*(.4*d+.35*e+.25*field[j*side+i]!)
  }
  const tex=new THREE.DataTexture(buf,side,side)
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping
  tex.minFilter=THREE.LinearMipmapLinearFilter
  tex.magFilter=THREE.LinearFilter
  tex.generateMipmaps=tex.needsUpdate=true
  return tex
}
export function soilPaint(){
  const pigment=groundNoise()
  const mat=new THREE.ShaderMaterial({
    name:'黄土 · 风积层与坡面林田',
    uniforms:{changes:{value:new THREE.Vector4()},management:{value:new THREE.Vector4()},
      tints:{value:pigment},sun:{value:sun}},
    vertexShader:/* glsl */`
      attribute vec4 region;
      attribute float hollow;
      varying vec4 areas;
      varying vec3 pos;
      varying vec3 slope;
      varying float shade;
      void main(){
        pos=position;
        slope=normal;
        shade=hollow;
        areas=region;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
      }
    `,
    fragmentShader:/* glsl */`
      uniform sampler2D tints;
      uniform vec4 changes;
      uniform vec3 sun;
      uniform vec4 management;
      varying vec4 areas;
      varying vec3 pos;
      varying vec3 slope;
      varying float shade;
      float random(vec2 p){
        vec3 q=fract(p.xyx*vec3(.113,.166,.123));
        q+=dot(q,q.zxy+14.1);
        return fract((q.x+q.y)*q.z);
      }
      void main(){
        vec3 n=normalize(slope);
        vec2 q=pos.xz;
        float h=pos.y;
        float t=changes.x, cut=changes.y,work=changes.z,cover=changes.w;
        vec4 wide=texture2D(tints,q*.0073);
        vec2 wallUv=vec2(q.x+.68*q.y+.13*wide.g,h*.52);
        vec4 stroke=texture2D(tints,(q+vec2(h*.24,h*.76))*.038+.066*wide.gr);
        vec4 veins=texture2D(tints,wallUv*vec2(.064,.025)+.055*stroke.rg);
        veins=mix(veins,stroke,smoothstep(.45,.97,n.y));
        float flick=texture2D(tints,q*.212+h*.031).a;
        float mottle=.53*wide.r+.34*stroke.r+.13*stroke.b;
        float light=dot(n,sun);
        float grain=.35*veins.g+.32*veins.a+.22*stroke.b+.11*flick;
        float rill=smoothstep(.36,.74,veins.r*.7+veins.b*.3);
        vec3 earth=mix(vec3(.605,.345,.18),vec3(1.,.852,.553),.46*mottle+.33*rill+.36*grain);
        earth*=1.+.22*(veins.b-.5)+.12*(flick-.5);
        vec3 grass=mix(vec3(.243,.397,.19),vec3(.803,.793,.315),smoothstep(.20,.78,mottle+.22*(stroke.g-.5)));
        float green=smoothstep(.49,.81,n.y+.22*(cover-1.)+.52*(wide.r-.5)+.48*(stroke.g-.5));
        float sparse=1.-min(1.,cover);
        green*=smoothstep(2.,12.,h)*mix(.26,.94,cut)*(1.-.59*sparse);
        vec3 col=mix(earth,grass,green);
        col=mix(mix(vec3(.51,.42,.32),vec3(.77,.706,.508),mottle),col,t);
        // 平缓塬面上形成顺应地形的不规则小田块。
        vec2 uv=mat2(.91,-.42,.42,.91)*q*vec2(.14,.27)+.33*wide.rg;
        float row=floor(uv.y);
        uv.x+=random(vec2(row,3.))*.75;
        float dye=random(floor(uv));
        vec2 edge=abs(fract(uv)-.5);
        float path=smoothstep(.44,.5,max(edge.x,edge.y));
        vec3 crop=mix(vec3(.39,.593,.21),vec3(.949,.777,.315),dye);
        float farms=areas.y*work*smoothstep(.89,.993,n.y)*smoothstep(24.,31.,h);
        farms*=1.-.8*sparse*(1.-smoothstep(.22,.49,dye));
        col=mix(col,mix(crop,vec3(.87,.749,.445),path*.89),farms*.93);
        // 梯田田坎露出土色，田面交替种植草本与谷物。
        float steps=areas.x*management.x;
        float stripe=.48+.24*sin(2.18*h)+.15*cos(1.2*h)+.21*stroke.g;
        vec3 crops=mix(vec3(.343,.556,.178),vec3(.997,.819,.278),stripe);
        crops=mix(crops,vec3(.85,.648,.351),.34*sparse);
        col=mix(col,mix(earth*.89,crops,smoothstep(.61,.89,n.y)),steps);
        // 坝前先露出湿泥，退水后才出现可利用的田块。
        vec2 beds=vec2(q.x*.31+.024*q.y,(q.y-.19*q.x)*.204)+.032*stroke.rg;
        float furrow=abs(fract(beds.x*9.)-.5);
        float ridge=1.-smoothstep(.46,.499,max(abs(fract(beds.x)-.5),abs(fract(beds.y)-.5)));
        vec3 field=mix(vec3(.425,.59,.168),vec3(.93,.755,.314),random(floor(beds)));
        field=mix(vec3(.89,.702,.379),field*(.87+.33*furrow),ridge);
        vec3 sediment=mix(vec3(.592,.32,.143),vec3(.934,.654,.319),grain);
        col=mix(col,mix(sediment,field,management.w),
          areas.w*smoothstep(.0,.22,management.z)*smoothstep(.73,.99,n.y)
          *(1.-smoothstep(.0,.16,h-10.65-.038*(-22.-q.x))));
        vec3 levee=mix(vec3(.695,.453,.245),vec3(.967,.795,.518),smoothstep(.89,.98,n.y));
        col=mix(col,levee,areas.z*management.y);
        col*=1.+.22*(stroke.a-.5)+.07*(flick-.5);
        float band=smoothstep(-.09,.22,light);
        float sunlit=smoothstep(.52,.77,light);
        col=col*mix(vec3(.547,.536,.592),vec3(.995,.943,.857),band)+vec3(.056,.056,.076)*(1.-band);
        col+=vec3(.093,.092,.065)*sunlit;
        col*=1.-shade*cut*.51;
        float dist=length(cameraPosition-pos);
        float haze=smoothstep(126.,420.,dist)*.72+smoothstep(310.,730.,dist)*.28;
        col=mix(col,vec3(.717,.816,.867),min(1.,haze));
        gl_FragColor=vec4(col,1.);
      }
    `,
  })
  mat.addEventListener('dispose',()=>pigment.dispose())
  return mat
}
