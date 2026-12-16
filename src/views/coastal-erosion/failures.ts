import * as THREE from 'three'
import {CLIFF_FAILURE, CLIFF_SETTLED, STACK_FAILURE, STACK_SETTLED, clamp, cliffFace, cliffTop, smooth, stumpTop} from './model'
import {platformHeight, seaBedHeight} from './tide'

// Extra sampling in the narrow intertidal band keeps the notch and its lip
// at their true elevation regardless of the local height of the cliff.
export const cliffLevels = [-25,-16,-12,-9,-5,-2,0,2,4,7,10,14,18,20,22,24,26,28,30,35,44,53,62,71,80,89,96,100]
export function cliffElevation(level:number,z:number){
  return level<=18?level:18+(cliffTop(z)-18)*(level-18)/82
}
export const scarRows=Array.from({length:41},(_,i)=>-310+i*2)

// Cut the overhang straight out of the before/after cliff profiles. Shared
// rows and heights give the fragments the same silhouette as the intact face.
function slab(first:number,last:number,bottom:number,top:number){
  const positions:number[]=[],ix:number[]=[],levels=cliffLevels.slice(cliffLevels.indexOf(bottom),cliffLevels.indexOf(top)+1),stride=levels.length*2
  function quad(a:number,b:number,c:number,d:number){ix.push(a,b,c,c,b,d)}
  for(let j=first;j<=last;j++){
    const z=scarRows[j]!
    for(let i=0;i<levels.length;i++){
      const y=cliffElevation(levels[i]!,z),k=positions.length/3
      positions.push(cliffFace(y,z,CLIFF_FAILURE-1e-8),y,z,cliffFace(y,z,CLIFF_FAILURE),y,z)
      if(j<last&&i<levels.length-1){
        quad(k,k+2,k+stride,k+stride+2)
        quad(k+1,k+stride+1,k+3,k+stride+3)
      }
      if(j<last&&i===levels.length-1)quad(k,k+1,k+stride,k+stride+1)
      if(j<last&&i===0)quad(k,k+stride,k+1,k+stride+1)
      if(i<levels.length-1&&j===first)quad(k,k+1,k+2,k+3)
      if(i<levels.length-1&&j===last)quad(k,k+2,k+1,k+3)
    }
  }
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  g.setIndex(ix);g.computeVertexNormals()
  return g
}

/** These local failures use prescribed rotation and gravity, resolved against
 * the current shore. No integrated state survives scrubbing or a replay. */
export function createFailures(material:THREE.Material,stackParts:THREE.BufferGeometry[]){
  const root=new THREE.Group(),cliffPoint=new THREE.Vector3(),stackPoint=new THREE.Vector3()
  const cuts=[0,10,17,27,34,40]
  // Fractures along bedding cut each upright slab at different heights.
  // Sections share the initial tilt, then separate as they hit the shelf.
  const beds=[[4,35,71,100],[4,26,53,80,100],[4,44,62,100],[4,26,62,89,100],[4,35,80,100]]
  const pieces=beds.flatMap((levels,row)=>levels.slice(1).map((level,k)=>({
    geometry:slab(cuts[row]!,cuts[row+1]!,levels[k]!,level),row,section:k,side:0,
  })))
  stackParts.forEach((geometry,i)=>pieces.push({geometry,row:0,section:0,side:i===0?-1:1}))
  const parts=pieces.map(({geometry,row,section,side})=>{
    geometry.computeBoundingBox()
    const center=geometry.boundingBox!.getCenter(new THREE.Vector3())
    geometry.translate(-center.x,-center.y,-center.z)
    const mesh=new THREE.Mesh(geometry,material)
    mesh.castShadow=mesh.receiveShadow=true
    root.add(mesh)
    return {mesh,center,side,row,section}
  })
  const v=new THREE.Vector3()
  function update(e:number){
    parts.forEach(({mesh,center,side,row,section},i)=>{
      const start=side?STACK_FAILURE:CLIFF_FAILURE,end=side?STACK_SETTLED:CLIFF_SETTLED
      mesh.visible=e>=start
      if(!mesh.visible)return
      const delay=side?(side>0?.075:0):[.07,.14,0,.045,.1][row]!
      const t=clamp(((e-start)/(end-start)-delay)/(1-delay))
      const angle=t*t*(2.2-1.2*t)*Math.PI*.5
      const shift=Math.sin(angle)*(center.y-(side?10:4)),slide=smooth(0,1,t)
      mesh.rotation.set(side*angle,0,side?0:-angle)
      mesh.position.copy(center)
      if(side){
        mesh.position.z+=side*(shift+16*slide)
        mesh.position.x+=slide*(side>0?23:18)
      }else{
        const breakUp=smooth(.58,1,t)
        mesh.rotation.set(.15*Math.sin(2.1*i)*breakUp,.16*Math.sin(i*5)*breakUp,-angle+.17*Math.sin(i*3.4)*breakUp)
        mesh.position.x+=shift+slide*(10+6*Math.sin(row*2.7)+section*4)
        // Abrasion slowly reduces stranded slabs as the cliff retreats again.
        mesh.scale.setScalar(1-.09*breakUp-(.39+.18*Math.sin(i*4))*smooth(CLIFF_SETTLED+.05,1.48,e))
      }
      // Free fall ends when the lowest transformed vertex meets the sloping
      // platform. While tipping, the still-attached stump also supports the rock.
      const p=mesh.geometry.getAttribute('position')
      let support=-Infinity,high=-Infinity,hx=0,hz=0
      for(let j=0;j<p.count;j++){
        v.fromBufferAttribute(p,j).multiplyScalar(mesh.scale.x).applyQuaternion(mesh.quaternion)
        const x=v.x+mesh.position.x,z=v.z+mesh.position.z
        let floor=side?seaBedHeight(x,z,e):platformHeight(x,z,e)
        if(side&&x>185&&x<224&&Math.abs(z-2)<19){
          const nearBase=(1-smooth(216,226,x))*(1-smooth(11,19,Math.abs(z-2)))
          floor+=(stumpTop(x,z)-floor)*nearBase
        }
        support=Math.max(support,floor-v.y)
        if(v.y>high){high=v.y;hx=x;hz=z}
      }
      mesh.position.y=Math.max(support,center.y-(center.y+22)*t*t*1.45)
      if(row===2&&section===2||side===1)(side?stackPoint:cliffPoint).set(hx,mesh.position.y+high+.5,hz)
    })
  }
  return {root,update,cliffPoint,stackPoint,dispose(){parts.forEach(p=>p.mesh.geometry.dispose())}}
}
