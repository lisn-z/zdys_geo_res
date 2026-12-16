import * as THREE from 'three'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'
import { createRockDynamics } from './rigid-rocks'

export function createBreakaway(terrain:THREE.BufferGeometry,axis:number[],material:THREE.Material,surface:(x:number,z:number)=>number,onSurfaceChange:()=>void=()=>{}){
  const root=new THREE.Group();root.name='detached-rock-fragments'
  const position=terrain.getAttribute('position') as THREE.BufferAttribute,n=axis.length
  const original=new Map<number,number>(),cutHeights=new Map<number,number>(),meshes:THREE.Mesh[]=[]
  const dynamics=createRockDynamics(surface),origin=new THREE.Vector3(),direction=new THREE.Vector3()
  const fragmentStarts:THREE.Vector3[]=[]
  let age=0,active=false,cut=false,separated=false
  const random=(i:number)=>{const v=Math.sin(i*127.1+37)*43758.5453;return v-Math.floor(v)}
  function dirty(){position.needsUpdate=true;terrain.computeVertexNormals();onSurfaceChange()}
  function end(){
    dynamics.clear();if(!active)return false
    for(const [i,y]of original)position.setY(i,y)
    original.clear();cutHeights.clear();dirty()
    for(const mesh of meshes){root.remove(mesh);mesh.geometry.dispose()}
    meshes.length=0;fragmentStarts.length=0;active=false;cut=false;separated=false;return true
  }
  function clip(polygon:THREE.Vector2[],normal:THREE.Vector2,limit:number){
    const result:THREE.Vector2[]=[]
    for(let i=0;i<polygon.length;i++){
      const a=polygon[i]!,b=polygon[(i+1)%polygon.length]!,da=a.dot(normal)-limit,db=b.dot(normal)-limit
      if(da<=0)result.push(a.clone())
      if((da<=0)!==(db<=0))result.push(a.clone().lerp(b,da/(da-db)))
    }
    return result
  }
  function begin(){
    end();let score=-Infinity,chosen:THREE.Vector3|null=null
    for(let x=-180;x<=180;x+=5)for(let z=-220;z<=150;z+=5){
      const y=surface(x,z),gx=surface(x+3,z)-surface(x-3,z),gz=surface(x,z+3)-surface(x,z-3),slope=Math.hypot(gx,gz)/6
      if(slope<1.15||slope>2.7)continue
      const d=new THREE.Vector3(-gx,0,-gz).normalize(),drop=y-surface(x+d.x*19,z+d.z*19)
      if(drop<12)continue
      let highest=-Infinity,lowest=Infinity
      for(const along of[-3,0,3])for(const across of[-10,0,10]){const h=surface(x+d.x*along+d.z*across,z+d.z*along-d.x*across);highest=Math.max(highest,h);lowest=Math.min(lowest,h)}
      if(highest-lowest>18)continue
      const quality=drop-.035*Math.hypot(x,z)
      if(quality>score){score=quality;chosen=new THREE.Vector3(x,y,z);direction.copy(d)}
    }
    if(!chosen)return null
    origin.copy(chosen)
    const depthRadius=3,widthRadius=9.6
    const local=(x:number,z:number)=>new THREE.Vector2((x-origin.x)*direction.x+(z-origin.z)*direction.z,(x-origin.x)*direction.z-(z-origin.z)*direction.x)
    const world=(p:THREE.Vector2)=>new THREE.Vector3(origin.x+direction.x*p.x+direction.z*p.y,0,origin.z+direction.z*p.x-direction.x*p.y)
    const rim=Array.from({length:18},(_,i)=>new THREE.Vector2(Math.cos(i*Math.PI/9)*depthRadius,Math.sin(i*Math.PI/9)*widthRadius))
    const seeds=Array.from({length:7},(_,i)=>new THREE.Vector2((random(i+2)-.5)*depthRadius*1.5,(random(i+12)-.5)*widthRadius*1.75))
    // Clip exact Voronoi cells before making convex rocks. Grouping grid
    // triangles and then taking hulls creates overlapping bodies at release.
    for(let group=0;group<seeds.length;group++){
      let polygon=rim.map(p=>p.clone());const seed=seeds[group]!
      for(let j=0;j<seeds.length;j++)if(j!==group){const other=seeds[j]!,normal=other.clone().sub(seed);polygon=clip(polygon,normal,(other.lengthSq()-seed.lengthSq())/2)}
      if(polygon.length<3)continue
      const points:THREE.Vector3[]=[]
      for(const p of polygon){
        const v=world(p),r=Math.hypot(p.x/depthRadius,p.y/widthRadius),h=surface(v.x,v.z),thickness=.6+3.8*(1-Math.min(1,r)*.6)
        points.push(new THREE.Vector3(v.x,h,v.z),new THREE.Vector3(v.x,h-thickness,v.z))
      }
      const center=new THREE.Vector3();points.forEach(p=>center.add(p));center.multiplyScalar(1/points.length)
      points.forEach(p=>p.sub(center).multiplyScalar(.96))
      const geometry=new ConvexGeometry(points);geometry.computeBoundingBox()
      const size=geometry.boundingBox!.getSize(new THREE.Vector3())
      if(Math.max(size.x,size.y,size.z)>12||Math.min(size.x,size.z)<.6){geometry.dispose();continue}
      const mesh=new THREE.Mesh(geometry,material);mesh.position.copy(center);mesh.castShadow=true;mesh.receiveShadow=false;mesh.visible=false;root.add(mesh);meshes.push(mesh);fragmentStarts.push(center.clone())
    }
    if(!meshes.length)return null
    for(let iz=0;iz<n;iz++)for(let ix=0;ix<n;ix++){
      const x=axis[ix]!,z=axis[iz]!;if(Math.abs(x-origin.x)>22||Math.abs(z-origin.z)>22)continue
      const p=local(x,z),r=Math.hypot(p.x/depthRadius,p.y/widthRadius);if(r>1.8)continue
      const edge=1-THREE.MathUtils.smoothstep(r,1,1.8),depth=(.9+4.3*(1-Math.min(1,r)*.65))*edge
      const id=iz*n+ix,y=position.getY(id);original.set(id,y);cutHeights.set(id,y-depth)
    }
    // Clear the separating volume before enabling contacts. An intersecting
    // collider would otherwise be expelled by the solver as a false impulse.
    for(const mesh of meshes){
      const box=mesh.geometry.boundingBox!.clone().translate(mesh.position)
      for(let iz=0;iz<n;iz++){if(axis[iz]!<box.min.z-2.5||axis[iz]!>box.max.z+2.5)continue
        for(let ix=0;ix<n;ix++){if(axis[ix]!<box.min.x-2.5||axis[ix]!>box.max.x+2.5)continue
          const id=iz*n+ix,y=position.getY(id);if(!original.has(id))original.set(id,y)
          cutHeights.set(id,Math.min(cutHeights.get(id)??y,box.min.y-.4))
        }
      }
    }
    active=true;age=0;cut=false;separated=false
    const target=chosen.clone().addScaledVector(direction,9);target.y=(chosen.y+surface(target.x,target.z))/2-8
    const viewPosition=target.clone().addScaledVector(direction,72).add(new THREE.Vector3(direction.z*28,20,-direction.x*28));viewPosition.y=Math.max(viewPosition.y,surface(viewPosition.x,viewPosition.z)+10)
    return{target,position:viewPosition}
  }
  function update(dt:number,playing:boolean){
    if(!active||!playing||!dynamics.isReady)return false
    age+=dt
    if(age<.15)return false
    // Replace only the selected rock volume with supported fragments first.
    // Small opening/rocking makes weakening visible before gravity releases it.
    if(!separated){
      for(const [i,y]of cutHeights)position.setY(i,y-.3)
      dirty();separated=true;for(const mesh of meshes)mesh.visible=true
    }
    if(age<2.2){
      const amount=THREE.MathUtils.smoothstep(age,.15,2.2)
      meshes.forEach((mesh,i)=>{mesh.position.copy(fragmentStarts[i]!).addScaledVector(direction,amount*(.06+.09*i));mesh.rotation.z=Math.sin(age*7+i)*.006*amount})
      return true
    }
    if(!cut){
      cut=true
      dynamics.prepare(terrain,axis,meshes,origin,direction)
    }
    return dynamics.step(dt)
  }
  return{root,begin,end,update,ready:dynamics.ready,get isReady(){return dynamics.isReady},get failed(){return dynamics.failed},get complete(){return active&&cut&&dynamics.settled},annotationPoints(){if(!active)return null;const foot=origin.clone().addScaledVector(direction,18);foot.y=surface(foot.x,foot.z);const fragment=cut?meshes.find(mesh=>mesh.visible):undefined;if(fragment)foot.copy(fragment.position);return{origin,foot,falling:cut&&!dynamics.settled,settled:cut&&dynamics.settled}},diagnostics:dynamics.diagnostics,dispose:end}
}
