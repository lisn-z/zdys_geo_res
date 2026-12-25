import * as T from 'three'
import {canalHalfWidth,canalX,riverEdge as outerBank} from './headworks'
import {fbm, noise, smooth} from '@/components/common/landform-lab/math'

// 渠首保留半单位网格。四边外侧逐行增加间距，把岷江上游接入峡谷，下游接入平原。
export const rows=58
export const outside=(i:number)=>i*(1+.19*i)
export function bend(x:number,z:number){
  const d=Math.max(0,Math.abs(z)-120)
  if(!d)return 0
  if(z<0)return smooth(0,64,d)*(Math.sin(d*.027)*32+Math.sin(d*.055)*11)
  // 出山后各河道逐渐展开，水面和岸线共用偏移，避免远景三条河弯成同一条线。
  return smooth(0,100,d)*(.62*(x+15)+Math.sin(.025*d+.075*x)*7+Math.sin(.04*d)*4)
}

export function valleyRim(root:T.Group,grid:T.PlaneGeometry,old:T.PlaneGeometry){
  const pos=grid.getAttribute('position'),original=old.getAttribute('position')
  const pig=grid.getAttribute('color'),oldPig=old.getAttribute('color')
  const vertices:number[]=[],colors:number[]=[],indices:number[]=[],natural:number[]=[],naturalColors:number[]=[]
  const foam=new T.Color('#d8c59e'),meadow=new T.Color('#b9cd68'),wood=new T.Color('#307f5e')
  const cliff=new T.Color('#688781'),far=new T.Color('#507f99'),temp=new T.Color(),c=new T.Color()
  const {abs,max}=Math
  const farCanal=canalX(120),canalRadius=canalHalfWidth(120),edgeX=outerBank(120)
  const nx=grid.parameters.widthSegments,nz=grid.parameters.heightSegments
  for(let edge=0;edge<4;edge++){
    const side=edge%2===1
    const count=side?nz:nx
    for(let row=0;row<=rows;row++){
      const d=outside(row)
      for(let i=0;i<=count;i++){
        const col=edge===0?i:edge===1?nx:edge===2?nx-i:0
        const line=edge===0?0:edge===1?i:edge===2?nz:nz-i
        const k=line*(nx+1)+col
        const u=pos.getX(k),v=pos.getZ(k)
        const z=v+Math.sign(v)*d*smooth(50,120,abs(v))
        const x=u+Math.sign(u)*d*smooth(41,122,abs(u))+bend(u,z)*(1-smooth(40,101,abs(u)))
        const grain=fbm(x*.035+13,z*.041)
        const foothill=fbm(x*.014-4,z*.011)
        const narrow=1-abs(2*noise(x*.027+grain*.56,z*.013)-1)
        const west=1-smooth(-100,30,x)
        const gorge=max(1-smooth(-155,-24,z),west*.90)
        const floodplain=1-gorge
        const strength=smooth(0,65,d)*gorge
        const step=smooth(0,24,d)
        const ridges=(8+68*foothill*foothill+33*narrow*grain+55*smooth(175,370,d)*foothill)*strength
        // 新旧两套地形分别接续。去掉工程后，下游不应凭空多出一条内江。
        const y=pos.getY(k),y0=original.getY(k)
        const riverEdge=z<0?abs(u+15.5)-19.5:Math.min(abs(u-farCanal)-canalRadius,Math.max(edgeX-u,u+6),abs(u-16.5)-5.5)
        const relief=step*(floodplain*(2.6*grain+foothill)+ridges)*smooth(1,15+20*grain,riverEdge)
        // 沿接缝保留原始高度，避免边缘细小起伏被拉成贯穿整个远山的条带。
        const blend=step*smooth(2,16,riverEdge)
        const idx=vertices.length/3
        vertices.push(x,T.MathUtils.lerp(y,1.6,blend)+relief,z)
        natural.push(x,T.MathUtils.lerp(y0,1.6,blend)+relief,z)
        c.fromBufferAttribute(pig,k)
        const field=noise(Math.floor((x+.18*z)/11),Math.floor((z-.16*x)/6))
        temp.copy(meadow).lerp(wood,.29*field+.25*grain+.45*gorge)
          .lerp(cliff,smooth(12,58,relief)*.7).lerp(far,smooth(78,340,d)*gorge*.85)
          .lerp(foam,1-smooth(.1,1.58,y)).multiplyScalar(.7+.27*grain+.18*field)
        c.lerp(temp,step)
        colors.push(c.r,c.g,c.b)
        // 无工程切换时也还原远景岸线颜色，避免退去的渠道留下两道白色河滩。
        if(z>0){
          const naturalEdge=Math.max(-25-u,u+6)
          c.fromBufferAttribute(oldPig,k)
          temp.copy(meadow).lerp(wood,.29*field+.25*grain+.45*gorge)
            .lerp(cliff,smooth(12,58,relief)*.7).lerp(far,smooth(78,340,d)*gorge*.85)
            .lerp(foam,1-smooth(.1,1.58,y0)).multiplyScalar(.7+.27*grain+.18*field)
          c.lerp(temp,step)
          if(naturalEdge>5)c.lerp(meadow,step*.14)
        }
        naturalColors.push(c.r,c.g,c.b)
        if(row&&i){
          const a=idx-count-2
          indices.push(a,a+1,idx-1,idx-1,a+1,idx)
        }
      }
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  const builtTint=new Float32Array(colors),oldTint=new Float32Array(naturalColors)
  const tint=new T.BufferAttribute(builtTint.slice(),3)
  geo.setAttribute('color',tint)
  geo.morphAttributes.position=[new T.Float32BufferAttribute(natural,3)]
  geo.setIndex(indices)
  geo.computeVertexNormals()
  // 峡谷远景用同一张网格表现疏密变化的林冠，避免堆叠数万棵远景树。
  const material=new T.MeshLambertMaterial({vertexColors:true})
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 hillside;\n'+shader.vertexShader.replace('#include <project_vertex>',
      'hillside=transformed;\n#include <project_vertex>')
    shader.fragmentShader=`
      varying vec3 hillside;
      float seedAt(vec2 p){
        vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
        a+=dot(a,a.yzx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      float grove(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(seedAt(i),seedAt(i+vec2(1,0)),f.x),
                   mix(seedAt(i+vec2(0,1)),seedAt(i+vec2(1)),f.x),f.y);
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p=hillside.xz+hillside.y*vec2(.25,.68);
      float fade=smoothstep(3.,14.,hillside.y)*(1.-smoothstep(.85,3.,length(fwidth(p))));
      float cover=.48*grove(p*.13)+.33*grove(p*.54)+.19*grove(p*1.18);
      diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.47,.66,.70),vec3(1.04,1.13,.94),smoothstep(.28,.78,cover)),fade);
    `)
  }
  const mesh=new T.Mesh(geo,material)
  mesh.name='岷江峡谷与成都平原'
  root.add(mesh)
  // 仅在有无工程切换时更新缓冲，避开 Three 不同版本的 RGB/RGBA 形变差异。
  let previous=true
  return (built:boolean)=>{
    if(previous===built)return
    previous=built
    mesh.morphTargetInfluences![0]=built?0:1
    tint.copyArray(built?builtTint:oldTint)
    tint.needsUpdate=true
  }
}
