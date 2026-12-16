import { prepareBasin } from './basin'
import * as THREE from 'three'
import { smooth, type WindForm } from './model'
import { windFormHeight } from './wind-forms-model'
import { prepareCastle } from './castle'
import { preparePillar } from './pillars'

type Layout = { id: WindForm; x: number; z: number; scale: number }
type Surface = (x: number,z: number) => number

// Keep the high resolution around the rock itself. The flat perimeter meets
// the surrounding ground at exactly the same locations for every time step.
function axis(extent: number, core: number, step: number) {
  const points = [0]
  for (let d=step; d<=core; d+=step) points.push(d)
  for (let d=core+3; d<extent; d+=3) points.push(d)
  const half = points.length
  points.push(extent)
  const values = [...points.slice(1).reverse().map(v=>-v),...points]
  const cells = values.length-1
  const at = (x: number) => {
    const d = Math.abs(x)
    const u = d<=core ? d/step : Math.min(half-1,core/step+Math.floor((d-core)/3))
    const i = Math.floor(u)
    const t = i+(d-values[half+i]!)/(values[half+i+1]!-values[half+i]!)
    return half+(x<0?-t:t)
  }
  return {values,cells,at}
}

export function createFormGrid(layout: Layout, base: Surface, material: THREE.Material) {
  const {id,scale} = layout
  const castle = id==='castle', pillar = id==='pillar'
  const step = pillar ? .5 : castle ? 1 : 1.5
  const X = axis(150,pillar ? 48 : castle ? 114 : 75,step)
  const Z = axis(165,pillar ? 45 : castle ? 102 : 90,step)
  const cols = X.cells+1
  const geometry = new THREE.PlaneGeometry(300,330,X.cells,Z.cells)
  const positions = geometry.getAttribute('position') as THREE.BufferAttribute
  const rock = new THREE.BufferAttribute(new Float32Array(positions.count),1)
  geometry.setAttribute('formRock',rock)
  const mesh = new THREE.Mesh(geometry,material)
  mesh.position.set(layout.x,0,layout.z)
  mesh.scale.setScalar(scale)
  mesh.userData.windForm = id
  mesh.castShadow = mesh.receiveShadow = true

  // Cache profiles, not per-frame noise, joint distances or closures.
  const steps = castle || pillar ? 12 : id==='basin' ? 6 : 1
  const profiles = Array.from({length:steps+1},()=>new Float32Array(positions.count))
  const ground = new Float32Array(positions.count)
  for (let row=0;row<=Z.cells;row++) for (let col=0;col<=X.cells;col++) {
    const i = row*cols+col, x = X.values[col]!, z = Z.values[row]!
    const height = castle ? prepareCastle(x,z) : pillar ? preparePillar(x,z) : id==='basin' ? prepareBasin(x,z) : null
    ground[i] = base(layout.x+x*scale,layout.z+z*scale)/scale
    positions.setXYZ(i,x,ground[i]!,z)
    for (let k=0;k<=steps;k++) profiles[k]![i] = height ? height(k/steps) : windFormHeight(id,x,z,k)
  }
  let p = -1
  function morph(next: number) {
    if (p===next) return false
    p=next
    const r = smooth(0,1,p)*steps, k = Math.min(steps-1,Math.floor(r))
    const from = profiles[k]!, to = profiles[k+1]!
    for (let i=0;i<positions.count;i++) {
      const h = from[i]!+(to[i]!-from[i]!)*(r-k)
      positions.setY(i,ground[i]!+h)
      rock.setX(i,id==='basin' ? 0 : smooth(.8,6.5,h))
    }
    positions.needsUpdate = rock.needsUpdate = true
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    return true
  }
  function sample(x: number,z: number) {
    const lx = (x-layout.x)/scale, lz = (z-layout.z)/scale
    if (Math.abs(lx)>=150 || Math.abs(lz)>=165) return base(x,z)
    const fx = X.at(lx), fz = Z.at(lz), ix = Math.floor(fx), iz = Math.floor(fz)
    const u=fx-ix,v=fz-iz,i=iz*cols+ix
    const a=positions.getY(i),b=positions.getY(i+cols),d=positions.getY(i+1),c=positions.getY(i+cols+1)
    return (u+v<=1 ? a+u*(d-a)+v*(b-a) : c+(1-u)*(b-c)+(1-v)*(d-c))*scale
  }
  return {...layout, geometry,positions,mesh,sample,morph}
}
