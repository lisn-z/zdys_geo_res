import * as THREE from 'three'
import { clamp, hash, mix, noise, smooth } from '@/components/common/landform-lab/math'
import { baseline, groinTip, leeWidth, offshoreZ, power, type Coast, type Options } from './model'
import { seaSurface } from './sea'

// 沙滩与海底属于同一张连续网格，测点以同一条等高线为准。内陆在 z=-26 接合。
export function height(z:number,edge:number){
  if(z>edge)return -.22*(z-edge)
  return 3.4*Math.pow(clamp((edge-z)/(edge+26)),.84)
}
export function beach(root:THREE.Group){
  const n=601,m=41
  const geometry=new THREE.BufferGeometry()
  const pos=new THREE.BufferAttribute(new Float32Array(n*m*3),3)
  const color=new THREE.BufferAttribute(new Float32Array(n*m*3),3)
  const faces:number[]=[]
  const xs=Array.from({length:n},(_,i)=>{
    const a=i-300,d=Math.abs(a)
    return Math.sign(a)*(d<=240?d*.25:60+(d-240)*4)
  })
  const tone=new Float32Array(n*m)
  for(let i=0;i<n;i++)for(let j=0;j<m;j++){
    const k=i*m+j
    tone[k]=.92+.095*noise(xs[i]!*.5,j*.4)+.045*hash(k)
    if(i&&j)faces.push(k-m-1,k-m,k,k-m-1,k,k-1)
  }
  geometry.setAttribute('position',pos)
  geometry.setAttribute('color',color)
  geometry.setIndex(faces)
  const mat=new THREE.MeshLambertMaterial({vertexColors:true})
  const mesh=new THREE.Mesh(geometry,mat)
  mesh.frustumCulled=false
  root.add(mesh)
  const dry=new THREE.Color('#dfc380'),pale=new THREE.Color('#f0cd8e'),wet=new THREE.Color('#b48053')
  const ochre=new THREE.Color('#925b42'),fresh=new THREE.Color('#ffdf99'),c=new THREE.Color()
  return (model:Coast)=>{
    for(let i=0;i<n;i++){
      const x=xs[i]!,shore=model.shore(x),delta=shore-baseline(x)
      for(let j=0;j<m;j++){
        const z=j<=30?mix(-26,shore,j/30):shore+(j-30)*1.3
        const d=shore-z,k=i*m+j
        const y=height(z,shore)
        pos.setXYZ(k,x,y,z)
        c.copy(dry).lerp(pale,smooth(-26,-12,z))
        c.lerp(fresh,smooth(0,3,z-baseline(x))*smooth(.2,5,delta))
        c.lerp(ochre,smooth(0,9,-delta)*(1-smooth(1,6,d))*.68)
        c.lerp(wet,1-smooth(-.7,2.7,d))
        c.multiplyScalar(mix(1,tone[k]!,smooth(-26,-23,z)))
        color.setXYZ(k,c.r,c.g,c.b)
      }
    }
    geometry.computeVertexNormals()
    pos.needsUpdate=color.needsUpdate=true
  }
}

// 砌石核心、两侧抛石与示位标。堤体固定在海床上，潮滩冲淤时根部仍嵌入陆地。
export function structures(root:THREE.Group){
  const temp=new THREE.Object3D(),c=new THREE.Color()
  const rubble=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1),new THREE.MeshLambertMaterial({flatShading:true}),1500)
  const blocks=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial(),120)
  for(const mesh of [rubble,blocks]){mesh.frustumCulled=false;root.add(mesh)}
  const markers=new THREE.Group()
  const mast=new THREE.Group()
  for(const [y,w,h,tint] of [[.5,.26,1,'#374651'],[1.22,.21,.6,'#fff3ca'],[1.74,.21,.44,'#ef623c'],[2.12,.16,.36,'#fff3ca'],[2.4,.27,.2,'#ae3829']] as const){
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(w,w,h,10),new THREE.MeshLambertMaterial({color:tint}))
    mesh.position.y=y;mast.add(mesh)
  }
  markers.add(mast,mast.clone());root.add(markers)
  function stone(mesh:THREE.InstancedMesh,x:number,y:number,z:number,a:number,b:number,d:number,tint:string,i:number){
    temp.position.set(x,y,z)
    temp.scale.set(a,b,d)
    if(mesh===rubble)temp.rotation.set(hash(i)*3,hash(i+4)*5,hash(i+11)*3)
    else temp.rotation.set(0,0,0)
    temp.updateMatrix()
    mesh.setMatrixAt(mesh.count,temp.matrix)
    mesh.setColorAt(mesh.count++,c.set(tint).multiplyScalar(.69+.53*hash(i+312)))
  }
  return (s:Options,m:Coast)=>{
    const wall=s.scheme==='offshore'
    const visible=(wall||s.scheme==='groin')&&m.build>0
    markers.visible=blocks.visible=rubble.visible=visible
    if(!visible)return
    blocks.count=rubble.count=0
    const start=wall?-m.reach:-14, end=wall?m.reach:groinTip(m)
    const length=end-start
    const count=Math.max(1,Math.ceil(length/1.35))
    const top=wall?1.35:1.82
    for(let i=0;i<count;i++){
      const d=start+(i+.5)*length/count
      const w=length/count
      const y=wall?top:top+.36*(1-smooth(-14,0,d))
      stone(blocks,wall?d:0,y-4,wall?offshoreZ:d,wall?w:1.64,7.95,wall?1.64:w,'#596672',i)
      stone(blocks,wall?d:0,y,wall?offshoreZ:d,wall?w*.98:1.45,.21,wall?1.45:w*.98,'#b9ad97',i+91)
      for(let j=0;j<30;j++){
        const k=i*30+j,level=(j%5)/4
        const r=.49+.49*hash(k+123)
        const side=(j%2?1:-1)*(.89+.94*level+.54*hash(k+658))
        const q=d+w*(hash(k+24)-.5)
        stone(rubble,wall?q:side,y-.39-level*2.1+.23*hash(k),wall?offshoreZ+side:q,r,.83*r,r,
          j%4===0?'#947f6e':j%3===0?'#77838a':'#5d6871',k)
      }
    }
    markers.children.forEach((item,i)=>{
      item.visible=(i===0||wall)&&m.build>.94
      item.position.set(wall?(i===0?end-.45:start+.45):0,top+.1,wall?offshoreZ:end-.45)
    })
    for(const mesh of [blocks,rubble]){
      mesh.instanceMatrix.needsUpdate=true
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
    }
  }
}

export function sandDrift(root:THREE.Group){
  const count=430,temp=new THREE.Object3D()
  const uniforms={seconds:{value:0},direction:{value:0},energy:{value:1},shelter:{value:0}}
  const geo=new THREE.SphereGeometry(1,5,4)
  const shores=new THREE.InstancedBufferAttribute(new Float32Array(count),1).setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute('shoreZ',shores)
  const material=new THREE.ShaderMaterial({
    uniforms,toneMapped:false,
    vertexShader:/* glsl */ `
      ${seaSurface}
      attribute float shoreZ;
      varying vec3 tint;
      void main(){
        vec4 swell,coast;
        vec2 slope,curl;
        vec3 center=instanceMatrix[3].xyz;
        float level=waveHeight(center.xz,shoreZ,swell,coast,slope,curl);
        // 粒子半浸在浪面，退水时留在沙面上。
        center.y=max(center.y,level)+.32*instanceMatrix[1].y;
        tint=instanceColor;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(center+mat3(instanceMatrix)*position,1.);
      }
    `,
    fragmentShader:/* glsl */ `
      varying vec3 tint;
      void main(){
        gl_FragColor=vec4(tint,1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const sand=new THREE.InstancedMesh(geo,material,count)
  sand.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  sand.frustumCulled=false
  const c=new THREE.Color(),gold=new THREE.Color('#ffcf66')
  for(let i=0;i<count;i++)sand.setColorAt(i,c.set(i%4?'#ffdb83':'#ee9844').multiply(gold))
  root.add(sand)
  let travel=0,redistribution=0,previous=0
  return (s:Options,m:Coast,t:number,show:boolean)=>{
    const direction=s.direction,scale=power(s)
    // 正入射时无统一的沿岸漂移，堤后汇沙与补沙摊开仍可造成方向相反的局地搬运。
    const dt=Math.max(0,t-previous)
    travel+=dt*scale*direction
    const towardLee=s.scheme==='offshore'
    const local=!direction&&(towardLee||s.scheme==='feed')
    const strength=towardLee?m.build:smooth(0,.08,m.amount)
    const range=towardLee?1.92*leeWidth(s):21
    if(local)redistribution+=dt*scale*.071*strength
    previous=t
    sand.visible=show
    if(!show)return
    sand.count=0
    const barrier=s.scheme==='groin'?smooth(-1,5,groinTip(m)):0
    uniforms.seconds.value=t
    uniforms.energy.value=scale
    uniforms.direction.value=direction
    uniforms.shelter.value=s.scheme==='offshore'?m.reach:0
    const n=Math.round(count*(.43+.28*s.supply))
    for(let i=0;i<n;i++){
      const phase=hash(i+17)*Math.PI*2+t*3.15
      let dist=1.6+hash(i+378)*6.5+2*Math.cos(phase)
      const u=hash(i+76)+travel*(.027+.009*hash(i+311))
      let x=(u-Math.floor(u)-.5)*110
      let opacity=clamp((55-Math.abs(x))/2.5)
      if(local&&i<Math.floor(n/4)*2){
        // 两侧等量成对示踪，边界淡入淡出。局部搬运不会改变整段海岸的净输沙方向。
        if(strength<.5)opacity*=1-smooth(0,.5,strength)
        else{
          const a=hash(Math.floor(i/2)+83)+redistribution,along=a-Math.floor(a)
          x=(i%2===0?-1:1)*range*(towardLee?1-along:along)
          opacity=smooth(.5,1,strength)*smooth(0,.08,along)*(1-smooth(.88,1,along))
        }
      }
      if(barrier>0){
        // 丁坝施工时逐渐遮住截沙区，避免把已到坝前的粒子整体推回。
        const along=x*direction
        opacity*=1-barrier*(1-smooth(2.4,4,Math.abs(x)))
        if(along>0)opacity*=1-.89*barrier*(1-smooth(5,34,along))
        if(along<0)dist*=1-.76*barrier*(1-smooth(0,12,-along))
      }
      if(s.scheme==='offshore')dist*=1-.65*m.build*(1-smooth(m.reach-4,m.reach+4,Math.abs(x)))
      const edge=m.shore(x),z=edge+dist
      const size=(.07+.11*hash(i+198))*opacity
      shores.setX(sand.count,edge)
      temp.position.set(x,height(z,edge),z)
      temp.scale.set(size*1.24,size,size)
      temp.updateMatrix()
      sand.setMatrixAt(sand.count++,temp.matrix)
    }
    shores.needsUpdate=sand.instanceMatrix.needsUpdate=true
  }
}
