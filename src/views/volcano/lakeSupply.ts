import * as THREE from 'three'
import { hash, smooth } from '@/components/common/landform-lab/math'
import { createRain } from './water'

type Site=[number,number]
type Bed=(x:number,z:number)=>number
// 起点均选在内坡上真实的地形顶点，第一处与径流标注共用。
const sources:Site[]=[[-6.5,-7.5],[-2,-9],[1,-9],[6.5,-7.5],[9,-5],[10,.5],[9,4],[4,8.5],[-3,9],[-8,6],[-10,3],[-10,-3]]
export const runoffOrigin=(i:number)=>sources[i]!

// 沿地形网格的实际对角线分片插值，避免在陡坡处把落点放进岩壁。
function sampleBed(height:Bed,cx:number,cz:number):Bed {
  const n=57
  const grid=Float32Array.from({length:n*n},(_,i)=>height(cx+(i%n-28)*.5,cz+(Math.floor(i/n)-28)*.5))
  return (x,z)=>{
    const a=x*2+28,b=z*2+28
    const i=Math.floor(a),j=Math.floor(b),u=a-i,v=b-j,k=i+n*j
    return u+v<=1
      ? grid[k]!*(1-u-v)+grid[k+1]!*u+grid[k+n]!*v
      : grid[k+n+1]!*(u+v-1)+grid[k+n]!*(1-u)+grid[k+1]!*(1-v)
  }
}

function trace(i:number,bed:Bed) {
  const [x,z]=runoffOrigin(i)
  const r=Math.hypot(x,z)
  const points:Site[]=[[x,z]]
  let h=bed(x,z)
  // 在顺坡方向内选择有轻微曲折的流线。逐小段检查地面高程。
  for(let j=1;j<=300;j++){
    const t=j/300
    const wave=Math.sin(Math.PI*t)*(.64*Math.sin(t*9+i*4)+.17*Math.sin(t*28+i))
    const [px,pz]=points[j-1]!
    const tx=x*(1-t)+wave*z/r,tz=z*(1-t)-wave*x/r
    const angle=Math.atan2(tz-pz,tx-px)
    const step=Math.min(.049,Math.hypot(tx-px,tz-pz))
    let moved=false
    for(const offset of [0,.37,-.37,.79,-.79,1.23,-1.23]){
      const nx=px+step*Math.cos(angle+offset),nz=pz+step*Math.sin(angle+offset)
      const low=bed(nx,nz),mid=bed(.5*(nx+px),.5*(nz+pz))
      if(low>mid||mid>h)continue
      points.push([nx,nz])
      h=low
      moved=true
      break
    }
    if(!moved)break
  }
  return points
}

// 地表查询其所在的汇流沟和沿程位置。整条沟由山体本身着色，无悬空水片。
function runoffTexture(bed:Bed){
  const size=384, scale=size/26
  const data=new Uint8Array(size*size*4)
  for(let i=0;i<sources.length;i++){
    const path=trace(i,bed)
    for(let j=0;j<path.length;j++){
      const [x,z]=path[j]!
      const u=(13+x)*scale-.5,v=(13+z)*scale-.5
      const t=j/300
      const width=scale*(.22+.1*hash(614+i)+.045*Math.sin(24*t+i)+.03*Math.sin(55*t-i))
      for(let b=Math.ceil(v-width);b<=v+width;b++)for(let a=Math.ceil(u-width);a<=u+width;a++){
        const d=Math.sqrt((u-a)**2+(v-b)**2)/width
        const strength=255*(1-smooth(0,1,d))
        const k=(b*size+a)*4
        if(strength<=data[k]!)continue
        data[k]=strength
        data[k+1]=255*t
        data[k+2]=255*hash(i+44)
        data[k+3]=255
      }
    }
  }
  const map=new THREE.DataTexture(data,size,size)
  map.magFilter=map.minFilter=THREE.LinearFilter
  map.needsUpdate=true
  return map
}

export const runoffShader=/* glsl */ `
  if(supplyProgress>.49 && supplyProgress<1.) {
    vec2 basin=ground-lakeCenter;
    float radius=length(basin*vec2(1.,1.12));
    if(radius<15.) {
      float rain=smoothstep(.49,.535,supplyProgress)*(1.-smoothstep(.94,1.,supplyProgress));
      float wet=rain*(1.-smoothstep(10.,15.,radius));
      outgoingLight*=1.-wet*(.23+.15*fleck.g);
      vec3 line=texture2D(runoffMap,basin/26.+.5).rgb;
      float head=(supplyProgress-.512-.012*line.b)/.116;
      float arrival=smoothstep(line.g-.04,line.g+.03,head);
      float exposure=smoothstep(waterY-.025,waterY+.12,vPoint.y);
      float phase=6.283185*(line.g*5.4-38.*supplyProgress+line.b);
      float streak=.5+.32*sin(phase)+.18*sin(phase*1.67+grain.g*3.);
      float film=smoothstep(.08,.55,line.r+.13*(grain.g-.5));
      float sparkle=smoothstep(.53,.86,streak)*smoothstep(.45,.92,line.r);
      vec3 stream=mix(vec3(.055,.32,.4),vec3(.22,.72,.89),streak);
      stream+=vec3(.83,.71,.54)*sparkle;
      outgoingLight=mix(outgoingLight,stream,exposure*arrival*film*wet*(.72+.22*streak));
    }
  }
`

export function createLakeSupply(root:THREE.Group,height:Bed,cx:number,cz:number){
  const bed=sampleBed(height,cx,cz)
  const rain=createRain(root,bed,cx,cz)
  const uniforms={
    runoffMap:{value:runoffTexture(bed)},lakeCenter:{value:new THREE.Vector2(cx,cz)},
    supplyProgress:{value:0},waterY:{value:0},
  }
  return {
    uniforms,
    update(p:number,level:number){
      uniforms.supplyProgress.value=p
      uniforms.waterY.value=level
      rain(p,level)
    },
    dispose(){uniforms.runoffMap.value.dispose()},
  }
}
