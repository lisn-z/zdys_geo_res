import * as T from 'three'
import type { FlowTravel, VisualState } from './visual'
import {xs,zs,levels,rand,smooth,glacier,iceX,riverX,width,tribDist,lakeDist,lakeGap,snowLine} from './terrain'
import {makeWater} from './valley-water'
import {makeLife} from './valley-life'

// The valley, the stream and the seasonal snowline use the same periodic
// grain. Mip levels keep the distant scree from shimmering during orbit.
function grainMap(){
  const n=256,arr=new Uint8Array(n*n*4)
  for(let j=0;j<n*n;j++){
    arr[4*j]=rand(j,151)*255
    arr[4*j+1]=rand(j,103)*255
    arr[4*j+2]=rand(j,731)*255
    arr[4*j+3]=255
  }
  const tex=new T.DataTexture(arr,n,n)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.generateMipmaps=true
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}

function landSurface(root:T.Group,texture:T.DataTexture,shade:Float32Array){
  const positions=new Float32Array(3*levels.length)
  const zones=new Float32Array(4*levels.length),indices:number[]=[]
  const cols=xs.length
  for(let j=0;j<zs.length;j++){
    const z=zs[j]!,axis=riverX(z),radius=width(z)
    for(let i=0;i<cols;i++){
      const k=j*cols+i,x=xs[i]!,y=levels[k]!
      positions.set([x,y,z],3*k)
      const beach=1-smooth(.79,1.43,lakeDist(x,z))
      const thalweg=1-smooth(1.06,1.42,Math.abs(x-axis)/radius)
      const bar=Math.max(z>=-39?thalweg:0,beach,1-smooth(1.67,2.68,lakeGap(x,z)))
      const creek=1-smooth(1.15,3.01,tribDist(x,z))
      zones.set([Math.max(bar,creek*.85),glacier(x,z),x-iceX(z),shade[k]!],4*k)
      if(i&&j)indices.push(k-cols-1,k-1,k,k-cols-1,k,k-cols)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(positions,3))
  geo.setAttribute('siteData',new T.BufferAttribute(zones,4))
  geo.setIndex(indices);geo.computeVertexNormals()
  const uniforms={
    fieldGrain:{value:texture},
    winter:{value:0},snowline:{value:41},senescence:{value:0},greenup:{value:0},wetness:{value:0},
  }
  const material=new T.MeshLambertMaterial()
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    const shared='varying vec3 worldSite; varying vec4 zone; varying float vertical;\n'
    shader.vertexShader='attribute vec4 siteData;\n'+shared+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nworldSite=position;zone=siteData;vertical=normal.y;')
    shader.fragmentShader=shared+'uniform sampler2D fieldGrain; uniform float winter,snowline,senescence,greenup,wetness;\n'
      +shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 site=worldSite.xz;
        float height=worldSite.y;
        vec2 warped=site+height*vec2(.61,-.46);
        vec3 broad=texture2D(fieldGrain,warped/1540.).rgb;
        vec3 clumpPattern=texture2D(fieldGrain,warped/425.).rgb;
        vec3 grain=texture2D(fieldGrain,warped/80.).rgb;
        float speck=texture2D(fieldGrain,warped/19.).r;
        float meadow=.48*broad.r+.36*clumpPattern.g+.16*grain.r;
        vec3 grass=mix(vec3(.063,.181,.084),vec3(.456,.577,.151),meadow);
        grass=mix(grass,vec3(.147,.328,.084),greenup*.6);
        grass=mix(grass,vec3(.497,.351,.116),senescence*.6);
        grass=mix(grass,vec3(.384,.323,.176),winter*.58);
        grass*=1.-wetness*.14;
        float alpine=smoothstep(18.,37.,height);
        float steep=1.-smoothstep(.41,.84,vertical+.23*(clumpPattern.r-.5));
        float stratum=height+worldSite.z*.18-worldSite.x*.065+.63*clumpPattern.g+.16*grain.r;
        float line=texture2D(fieldGrain,vec2(warped.x*.11+site.y*.13,stratum)/88.).g;
        float cleft=texture2D(fieldGrain,vec2(warped.x+site.y*.65,stratum*.21)/80.).r;
        vec3 rock=mix(vec3(.087,.108,.128),vec3(.364,.313,.225),broad.b*.74+.21*grain.r);
        rock*=.58+.53*line+.28*cleft+.05*speck;
        vec3 base=mix(grass,rock,max(alpine,steep));
        vec3 gravel=mix(vec3(.233,.211,.148),vec3(.728,.557,.344),clumpPattern.r*.7+.29*grain.b);
        base=mix(base,gravel,zone.x*(.91-.27*steep));
        float mass=height+6.*(broad.b-.5)+3.*(clumpPattern.g-.5)+1.3*(grain.b-.5);
        float snow=smoothstep(snowline-2.7,snowline+2.9,mass)*smoothstep(.26,.66,vertical+.21*grain.r);
        vec3 drifts=mix(vec3(.528,.749,.92),vec3(.973,.994,.998),vertical*.76+.21*grain.g);
        base=mix(base,drifts,snow);
        // Across-glacier crevasses and long lateral streaks trace the ice flow.
        float across=zone.z+.42*(broad.r-.5)+.17*grain.g;
        float down=site.y+.12*abs(across)+.41*clumpPattern.r+.06*grain.r;
        float striation=texture2D(fieldGrain,vec2(across,down*.09)/92.).g;
        float fissure=texture2D(fieldGrain,vec2(across*.12,down)/91.).r;
        float crack=smoothstep(.645,.94,fissure+.09*(grain.b-.5));
        vec3 ice=mix(vec3(.118,.486,.706),vec3(.823,.963,.999),.68*striation+.32*clumpPattern.g);
        ice=mix(ice,vec3(.038,.221,.358),.71*crack);
        base=mix(base,ice,smoothstep(.07,.99,zone.y));
        base*=.83+.16*grain.r+.12*speck+.057*clumpPattern.g;
        base*=1.-zone.w*.63;
        diffuseColor.rgb=base;
      `)
  }
  material.addEventListener('dispose',()=>texture.dispose())
  const mesh=new T.Mesh(geo,material)
  mesh.name='河谷、冰舌和积雪山坡'
  mesh.receiveShadow=true
  root.add(mesh)
  return (state:VisualState,autumn:number,spring:number)=>{
    uniforms.winter.value=state.snow
    uniforms.snowline.value=snowLine(state.snow)
    uniforms.greenup.value=spring
    uniforms.senescence.value=autumn
    uniforms.wetness.value=state.precipitation
  }
}

export function landscape(root:T.Group){
  const tex=grainMap(),shadows=new Float32Array(levels.length)
  const plants=makeLife(root,shadows)
  const ground=landSurface(root,tex,shadows)
  const water=makeWater(root,tex)
  return (state:VisualState,travel:FlowTravel)=>{
    const autumn=smooth(8,10.25,state.month)*(1-smooth(10.5,12,state.month))
    const spring=smooth(2,5,state.month)*(1-smooth(7,10,state.month))
    ground(state,autumn,spring);plants(state,autumn,spring);water(state,travel)
  }
}
