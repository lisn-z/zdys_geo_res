import * as T from 'three'

export function sequence(seed:number){
  return ()=>((seed=seed*16807%2147483647)/2147483647)
}
export function randomMap(seed:number){
  const rand=sequence(seed)
  const pixels=Uint8Array.from({length:128*128},()=>Math.floor(rand()*256))
  const map=new T.DataTexture(pixels,128,128,T.RedFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

type Point=[number,number,number]
// A longitudinal ribbon follows the actual centreline in 3D. In the section
// the transverse direction is perpendicular to the tangent in the XY plane.
export function streamGeometry(paths:Point[][],crossSection:boolean){
  const points:number[]=[],uv:number[]=[],edge:number[]=[],index:number[]=[]
  for(const line of paths){
    const start=points.length/3
    let length=0
    for(let j=0;j<line.length;j++){
      const [x,y,z]=line[j]!,a=line[Math.max(0,j-1)]!,b=line[Math.min(line.length-1,j+1)]!
      const tx=b[0]-a[0], td=crossSection?b[1]-a[1]:b[2]-a[2]
      const norm=Math.max(.00001,Math.hypot(tx,td))
      length+=Math.hypot(x-a[0],y-a[1],z-a[2])
      for(const sign of [-1,1]){
        points.push(x,y,z)
        edge.push(-sign*td/norm,crossSection?sign*tx/norm:0,crossSection?0:sign*tx/norm)
        uv.push(j/(line.length-1),sign,length)
      }
      const k=start+2*j
      if(j)index.push(k-2,k-1,k,k-1,k+1,k)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geometry.setAttribute('sideDir',new T.Float32BufferAttribute(edge,3))
  geometry.setAttribute('along',new T.Float32BufferAttribute(uv,3))
  geometry.setIndex(index)
  return geometry
}

// Wind-tilted rain streaks and drifting snow crystals. Each sample has its
// own ground contact, random starting height and fall speed, all seeded once.
export function precipitation(root:T.Group,at:Point,radiusX:number,radiusZ:number,count:number,
  surface:(x:number,z:number)=>number,snow=false){
  const [cx,cy,cz]=at
  const rand=sequence(snow?56871:2718)
  const pos:number[]=[],seed:number[]=[],quad:number[]=[],ix:number[]=[]
  for(let i=0;i<count;i++){
    const angle=rand()*Math.PI*2,d=Math.sqrt(rand())
    const x=cx+Math.cos(angle)*radiusX*d,z=cz+Math.sin(angle)*radiusZ*d
    const y=surface(x,z)+.07
    const height=Math.max(2.3,cy-y-1.8*d*d+rand()*1.36)
    const start=rand(),speed=.72+rand()*.53,gate=rand()
    for(const [u,v] of [[-1,0],[1,0],[-1,1],[1,1]] as const){
      pos.push(x,y,z)
      seed.push(height,start,speed,gate)
      quad.push(u,v)
    }
    ix.push(4*i,4*i+1,4*i+2,4*i+1,4*i+3,4*i+2)
  }
  const g=new T.BufferGeometry()
  g.setIndex(ix)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('seed',new T.Float32BufferAttribute(seed,4))
  g.setAttribute('corner',new T.Float32BufferAttribute(quad,2))
  const uniforms={clock:{value:0},amount:{value:0}}
  const material=new T.ShaderMaterial({
    uniforms,depthWrite:false,transparent:true,side:T.DoubleSide,
    vertexShader:`
      attribute vec4 seed;
      attribute vec2 corner;
      uniform float clock,amount;
      varying vec2 coord;
      varying float alpha;
      void main(){
        float h=seed.x;
        float t=fract(seed.y+clock*seed.z*${snow?'2.14':'15.2'}/h);
        vec3 p=position;
        coord=corner;
        float fall=h*(1.-t);
        float show=smoothstep(seed.w-.09,seed.w+.07,pow(amount,.57));
        alpha=show*smoothstep(0.,.001,amount)*smoothstep(0.,.10,t)*(1.-smoothstep(.92,1.,t));
        ${snow?`
          p.y+=fall;
          p.x+=sin(2.1*clock*seed.z+seed.y*6.28)*.53-.081*fall;
          p.z+=cos(1.37*clock+seed.w*15.)*.42;
          vec4 mv=modelViewMatrix*vec4(p,1.);
          mv.xy+=vec2(corner.x,2.*corner.y-1.)*(.072+.055*seed.z);
        `:`
          float lengthM=(.64+.68*amount)*seed.z;
          float y=fall+lengthM*corner.y;
          p.y+=y;
          p.x-=(.12+.048*seed.y)*y;
          p.z-=.052*y;
          vec4 mv=modelViewMatrix*vec4(p,1.);
          mv.x+=corner.x*(.027+.011*seed.z)*clamp(-mv.z/68.,.68,1.7);
        `}
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec2 coord;
      varying float alpha;
      void main(){
        ${snow?`
          vec2 q=vec2(coord.x,2.*coord.y-1.);
          float a=1.-smoothstep(.24,1.,dot(q,q));
          gl_FragColor=vec4(.93,.98,1.,alpha*a*.94);
        `:`
          float a=(1.-abs(coord.x))*(1.-.84*coord.y);
          gl_FragColor=vec4(.51,.86,1.,alpha*a*.93);
        `}
        #include <colorspace_fragment>
      }`
  })
  material.forceSinglePass=true
  const mesh=new T.Mesh(g,material)
  mesh.name=snow?'高处降雪':'降水雨幕'
  mesh.frustumCulled=false
  mesh.renderOrder=8
  root.add(mesh)
  return (amount:number,time:number)=>{
    uniforms.clock.value=time
    uniforms.amount.value=amount
    // 弱降水用着色器减少粒子，标注仍有降水时不能整片消失。
    mesh.visible=amount>0
  }
}
