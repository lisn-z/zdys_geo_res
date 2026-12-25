import * as T from 'three'
import {branchEndX,branchEndZ,gateLeft,gateZ} from './gates'
import {hash,smooth} from '@/components/common/landform-lab/math'

// 鱼嘴前端略偏向外江。堤身从低缓圆头逐渐展宽，到桥台处与金刚堤相接。
export const tipZ=-51
export const bridgeZ=tipZ+19
export const shoalZ=tipZ-14

// 同一条堤岸供河床、砌石护坡、堤顶道路与植被定位。
export function leveeBank(side:number,z:number){
  const t=Math.min(1,Math.max(0,(z-bridgeZ)/(-9-bridgeZ)))
  return side>0?1+3.1*t+.028*Math.max(0,z+9):-5-t
}
export const leveePath=(z:number)=>-2+.96*smooth(bridgeZ+1,-7.8,z)
// 外江右岸引水。两孔进水闸与外江闸斜接，闸下两支之间的堤岸逐渐展宽。
export const canalHalfWidth=(z:number)=>(gateLeft-branchEndX)*.5-.48*smooth(branchEndZ,26,z)
export const canalX=(z:number)=>(gateLeft+branchEndX)*.5
  +8*smooth(gateZ,tipZ-4,z)-7.8*smooth(gateZ,-12,z)
  +5.9*smooth(-10,64,z)-3.1*smooth(64,120,z)
export const riverEdge=(z:number)=>gateLeft-.71*smooth(gateZ,-5,z)+4.2*smooth(0,72,z)-3.5*smooth(72,120,z)

export function nose(z:number){
  const t=Math.max(0,Math.min(1,(z-tipZ)/19))
  const x=-4.8+2.8*t*(.53+.47*t)
  const width=1.58*Math.sqrt(1-(1-t)**12)+1.42*t
  return {x,width}
}

export function fishMouth(root:T.Group){
  const pos:number[]=[],colors:number[]=[],ix:number[]=[]
  const tint=new T.Color()
  // 从迎水坡脚到压顶依次布置护脚石、缓坡、台阶、平台和步道。首排收拢成圆弧。
  const profile=[
    [1.44,-1.45,0x586363],[1.16,.13,0x7d827b],[.93,.98,0x93948a],
    [.83,1.31,0x979483],[.81,1.36,0xd8cbb1],[.68,1.36,0xb5ab98],
    [.66,1.56,0x807a70],[.55,1.56,0xd6cdbb],[.54,1.77,0xb2a48f],
    [.47,1.77,0xe4d6b8],[.45,1.76,0x867d6e],[.42,1.76,0xd2c5ae],[0,1.76,0xd7cdb5]
  ] as const
  const n=profile.length
  const rocks=new T.InstancedMesh(new T.DodecahedronGeometry(1),new T.MeshLambertMaterial(),700)
  const dummy=new T.Object3D()
  rocks.count=0
  const rows=128
  for(const side of [-1,1]){
    for(let i=0;i<=rows;i++){
      const f=i/rows,z=tipZ+19*f,{x,width}=nose(z)
      const base=pos.length/3
      for(const [fraction,height,color] of profile){
        const lip=(1-Math.min(1,fraction))**2
        const front=smooth(tipZ+7,tipZ,z)
        const zz=z+front*((height+1.45)*.65+lip*.45)
        const y=height-.52*front+.08*smooth(bridgeZ-7,bridgeZ,z)
        pos.push(x+width*fraction*side,y,zz)
        tint.setHex(color).multiplyScalar(.92+.13*hash(Math.floor(i/5)))
        colors.push(tint.r,tint.g,tint.b)
      }
      if(i)for(let j=1;j<n;j++){
        const k=base+j
        ix.push(k-1-n,k-n,k,k-1-n,k,k-1)
      }
      // 分水堤迎水护脚随水位淹没，避免把石块散布到主槽深水区。
      if(i<3||i>rows-4)continue
      for(let a=0;a<2;a++){
        const seed=side*323+i*11+a*3.7
        const r=.085+.18*hash(seed)
        const h=a?.2+.55*hash(seed+1):-.29+.45*hash(seed+1)
        dummy.position.set(x+side*(width*(1.18-.231*h)+.04),h-.47*smooth(tipZ+7,tipZ,z),z+smooth(tipZ+7,tipZ,z)*(h+1.4)*.65)
        dummy.rotation.set(hash(seed+2),hash(seed+3)*6.28,hash(seed+4))
        dummy.scale.set(r,r*.72,r*1.18)
        dummy.updateMatrix()
        rocks.setMatrixAt(rocks.count,dummy.matrix)
        rocks.setColorAt(rocks.count++,tint.setHex(0x9c9583).multiplyScalar(.42+hash(seed+2)))
      }
    }
  }
  const geom=new T.BufferGeometry()
  geom.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geom.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geom.setIndex(ix)
  geom.computeVertexNormals()
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  mat.onBeforeCompile=s=>{
    s.vertexShader='varying vec3 rock;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nrock=position;')
    s.fragmentShader='varying vec3 rock;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 block=vec2(rock.z*.91,rock.y*1.8+rock.x*.78);
      block.x+=.47*floor(block.y);
      float seed=fract(sin(dot(floor(block),vec2(17.2,84.5)))*21456.);
      vec2 seam=smoothstep(vec2(.44),vec2(.5),abs(fract(block)-.5));
      float contrast=1.-smoothstep(.05,.41,fwidth(block.x)+fwidth(block.y));
      diffuseColor.rgb*=1.+contrast*(.27*(seed-.46)-.31*max(seam.x,seam.y));
    `)
  }
  const mound=new T.Mesh(geom,mat)
  mound.name='鱼嘴分水堤与阶梯护坡'
  rocks.name='鱼嘴迎水护脚石'
  root.add(mound,rocks)
}
