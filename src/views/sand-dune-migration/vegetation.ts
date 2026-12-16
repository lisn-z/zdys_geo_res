import * as THREE from 'three'
import {seeded} from './model'

type Point=[number,number,number]
type Root={x:number;z:number;start:number;end:number}

/** Sparse, rooted dune grasses and spreading scrub; deliberately no solid cone canopies. */
export function createDuneVegetation(){
  const positions:number[]=[],colors:number[]=[],indices:number[]=[],roots:Root[]=[]
  const palette=['#78815b','#90976b','#677a58','#a2a272','#aaa17a'].map(color=>new THREE.Color(color))
  const wood=new THREE.Color('#8c7e61')
  const vertex=(point:Point,color:THREE.Color,shade=1)=>{
    const index=positions.length/3
    positions.push(...point);colors.push(color.r*shade,color.g*shade,color.b*shade)
    return index
  }
  const triangle=(a:number,b:number,c:number)=>indices.push(a,b,c)
  const rooted=(x:number,z:number,build:()=>void)=>{
    const start=positions.length/3
    build();roots.push({x,z,start,end:positions.length/3})
  }
  // Two bent sections taper to a narrow tip, with an open silhouette at every angle.
  const blade=(x:number,z:number,height:number,angle:number,lean:number,width:number,color:THREE.Color)=>{
    const dx=Math.cos(angle),dz=Math.sin(angle),sx=-dz*width,sz=dx*width
    const a=vertex([x-sx,-.07,z-sz],color,.67),b=vertex([x+sx,-.07,z+sz],color,.75)
    const c=vertex([x+dx*lean*.32-sx*.56,height*.59,z+dz*lean*.32-sz*.56],color,.9)
    const d=vertex([x+dx*lean*.32+sx*.56,height*.59,z+dz*lean*.32+sz*.56],color)
    const tip=vertex([x+dx*lean,height,z+dz*lean],color,1.08)
    triangle(a,b,c);triangle(b,d,c);triangle(c,d,tip)
  }
  // Thin triangular twigs have volume but keep the low shrubs visibly permeable.
  const twig=(from:Point,to:Point,radius:number)=>{
    const axis=new THREE.Vector3(to[0]-from[0],to[1]-from[1],to[2]-from[2]).normalize()
    const side=new THREE.Vector3(-axis.z,0,axis.x).normalize()
    if(side.lengthSq()<.1)side.set(1,0,0)
    const other=new THREE.Vector3().crossVectors(axis,side)
    const start=positions.length/3
    for(let end=0;end<2;end++)for(let i=0;i<3;i++){
      const angle=i/3*Math.PI*2,r=radius*(end?.38:1),p=end?to:from
      vertex([p[0]+r*(side.x*Math.cos(angle)+other.x*Math.sin(angle)),p[1]+r*(side.y*Math.cos(angle)+other.y*Math.sin(angle)),p[2]+r*(side.z*Math.cos(angle)+other.z*Math.sin(angle))],wood,.85+i*.1)
    }
    for(let i=0;i<3;i++){const j=(i+1)%3;triangle(start+i,start+j,start+3+i);triangle(start+j,start+3+j,start+3+i)}
  }
  const leaf=(base:Point,angle:number,length:number,color:THREE.Color)=>{
    const dx=Math.cos(angle),dz=Math.sin(angle),width=length*.22
    const a=vertex(base,color,.85)
    const b=vertex([base[0]+dx*length*.47-dz*width,base[1]+length*.16,base[2]+dz*length*.47+dx*width],color)
    const c=vertex([base[0]+dx*length,base[1]+length*.25,base[2]+dz*length],color,1.08)
    const d=vertex([base[0]+dx*length*.47+dz*width,base[1]+length*.08,base[2]+dz*length*.47-dx*width],color,.91)
    triangle(a,b,c);triangle(a,c,d)
  }
  for(let i=0;i<96;i++){
    const side=i%2?1:-1,seed=1700+i*83
    // Fixed horizontal roots explain the anchored arms. Uneven gaps and lateral offsets
    // avoid tree rows, while leaving most of the sand exposed between small patches.
    const along=seeded(seed),z=-248+along*216,x=side*(311+Math.sin(along*8+side)*13+(seeded(seed+1)-.5)*48)
    const scale=.72+seeded(seed+2)*.66,tone=palette[Math.floor(seeded(seed+3)*palette.length)]!
    if(Math.floor(i/2)%4!==0){
      const blades=12+Math.floor(seeded(seed+4)*8)
      for(let j=0;j<blades;j++){
        const s=seed+j*11,angle=seeded(s+5)*Math.PI*2,radius=seeded(s+6)*.64*scale
        const rx=x+Math.cos(angle)*radius,rz=z+Math.sin(angle)*radius
        rooted(rx,rz,()=>blade(rx,rz,(.7+seeded(s+7)*1.35)*scale,angle,(.45+seeded(s+8)*1.05)*scale,(.055+seeded(s+9)*.075)*scale,tone))
      }
    }else{
      rooted(x,z,()=>{
        const limbs=6+Math.floor(seeded(seed+4)*3)
        for(let j=0;j<limbs;j++){
          const s=seed+j*13,angle=j/limbs*Math.PI*2+(seeded(s+5)-.5)*.7
          const reach=(.85+seeded(s+6)*1.05)*scale,height=(.55+seeded(s+7)*.88)*scale
          const bend:Point=[x+Math.cos(angle)*reach*.45,height*.55,z+Math.sin(angle)*reach*.45]
          const tip:Point=[x+Math.cos(angle)*reach,height,z+Math.sin(angle)*reach]
          twig([x,-.07,z],bend,.065*scale);twig(bend,tip,.037*scale)
          for(let k=0;k<3;k++){
            const q=.38+k*.23,branchAngle=angle+(k%2?-.9:.9)
            const branchY=q<.45?-.07+(bend[1]+.07)*q/.45:bend[1]+(height-bend[1])*(q-.45)/.55
            const origin:Point=[x+(tip[0]-x)*q,branchY,z+(tip[2]-z)*q]
            const end:Point=[origin[0]+Math.cos(branchAngle)*.56*scale,origin[1]+(.12+seeded(s+k+8)*.22)*scale,origin[2]+Math.sin(branchAngle)*.56*scale]
            twig(origin,end,.025*scale)
            for(let l=0;l<4;l++){
              const t=.24+l*.24,base:Point=[origin[0]+(end[0]-origin[0])*t,origin[1]+(end[1]-origin[1])*t,origin[2]+(end[2]-origin[2])*t]
              leaf(base,branchAngle+(l%2?-1:1)*.8,(.33+seeded(s+k*7+l+11)*.28)*scale,palette[(i+j+k)%palette.length]!)
            }
          }
        }
      })
    }
  }
  const localHeights=Float32Array.from(positions.filter((_,i)=>i%3===1)),buffer=new Float32Array(positions)
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.BufferAttribute(buffer,3).setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setIndex(indices);geometry.computeVertexNormals()
  const material=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:1})
  const mesh=new THREE.Mesh(geometry,material)
  mesh.name='低矮固沙草灌丛';mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false
  return {mesh,updateSurface(surfaceAt:(x:number,z:number)=>number){
    // Sample the committed mesh for each rooted shoot and its contact edges, in the same update as the dune.
    // No formula/mesh lag or interpolated plant motion when the timeline is scrubbed.
    for(const root of roots){
      const y=surfaceAt(root.x,root.z)
      for(let i=root.start;i<root.end;i++){
        const localY=localHeights[i]!
        // A broad blade base can straddle a steep triangle: anchor both edge vertices,
        // while the upper leaves and branches keep the shape of their rooted shoot.
        buffer[i*3+1]=(localY<.015?surfaceAt(buffer[i*3]!,buffer[i*3+2]!):y)+localY
      }
    }
    geometry.attributes.position!.needsUpdate=true
  },dispose(){geometry.dispose();material.dispose()}}
}
