import * as THREE from 'three'
import { branchGeometry, broadleafMaterial } from '@/components/common/landform-lab/broadleaf'
import { fbm, hash, mix, smooth } from '@/components/common/landform-lab/math'
import { materials } from './surfaces'
import { foldAmplitude, foldEvidence, offsets, stripping, type State } from './lesson'

const {sin,cos,abs,hypot} = Math
function samples(){
  const half:number[]=[]
  for(let i=.5;i<=48;i+=.5) half.push(i)
  for(let i=50;i<=110;i+=2) half.push(i)
  for(let i=115;i<=240;i+=5) half.push(i)
  return [...half.slice().reverse().map(x=>-x),0,...half]
}
const axis=samples(), mid=(axis.length-1)/2
const slipFactor=axis.map(z=>1-smooth(22,64,Math.abs(z)))
const road=(x:number)=>-6+2.6*sin(x*.18)+3.2*sin(x*.075)
const winding=(z:number)=>3.2*sin(z*.155)+1.3*sin(z*.32)
export const stretch=(s:State)=>s.mode==='fold'?1+.17*(1-s.c):1
// Selective stripping cuts through an unchanged succession of beds. The
// anticline loses more of its roof than the syncline in this example.
function sample(x:number,z:number) {
  const u=x-winding(z)
  const r=hypot(x,z)
  const local=fbm(x*.077,z*.077), far=fbm(x*.021+36,z*.022)
  const detail=fbm(x*.244,z*.22)
  const w=smooth(0,18,abs(z))
  const hills=(local-.48)*4.2+(detail-.48)*1.15
  const farHills=smooth(48,123,r)*(7*local+2*detail+35*far-12)
  const bed=-foldAmplitude*sin(u*Math.PI/24)*(1-.44*smooth(38,79,r))
  const base=8+w*hills+farHills
  const river=u+12
  const fold=mix(8-.035*z,base+w*.68*sin(x*.57+z*.14),Math.max(smooth(1,6,abs(river)),smooth(43,62,abs(z))))
  const removed=stripping(bed,river)
  return {x,z,bed,base,fold,removed,river,wood:local*.68+far*.32}
}
const field=axis.map(z=>axis.map(x=>sample(x,z)))
export function surfaceY(x:number,s:State,original=false) {
  const point=sample(x,0)
  return point.fold+s.c*(point.bed-(original?0:s.e)*point.removed)
}
export function foldY(x:number,s:State){
  return sample(x,0).bed*s.c
}

function sheet(cols:number,rows:number,material:THREE.Material) {
  const position=new THREE.BufferAttribute(new Float32Array(cols*rows*3),3)
  const uv=new THREE.BufferAttribute(new Float32Array(cols*rows*2),2)
  position.setUsage(THREE.DynamicDrawUsage)
  uv.setUsage(THREE.DynamicDrawUsage)
  const index=new Uint32Array(6*(cols-1)*(rows-1))
  let k=0
  for(let j=1;j<rows;j++)for(let i=1;i<cols;i++) {
    const d=j*cols+i,a=d-cols-1
    index[k++]=a;index[k++]=a+1;index[k++]=d
    index[k++]=a;index[k++]=d;index[k++]=d-1
  }
  const geo=new THREE.BufferGeometry()
  geo.setAttribute('position',position);geo.setAttribute('uv',uv)
  geo.setIndex(new THREE.BufferAttribute(index,1))
  const mesh=new THREE.Mesh(geo,material)
  mesh.frustumCulled=false
  return {mesh,position,uv,refresh(){
    position.needsUpdate=true
    uv.needsUpdate=true
    geo.boundingSphere=null
  }}
}

export function createRelief(root:THREE.Group){
  const skin=materials()
  const leaves=broadleafMaterial(undefined,'')
  const stems=new THREE.MeshLambertMaterial({color:0x70523b})
  const trees=new THREE.InstancedMesh(branchGeometry(2),leaves,7200)
  const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.035,.074,1,5),stems,7200)
  const dummy=new THREE.Object3D(),tone=new THREE.Color()
  trees.frustumCulled=trunks.frustumCulled=false
  const oldLine=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineDashedMaterial({
    color:0xfff3b5, dashSize:.6, gapSize:.35, depthTest:false, transparent:true,opacity:.86,
  }))
  const linePos=new THREE.BufferAttribute(new Float32Array(161*3),3)
  const lineDistance=new THREE.BufferAttribute(new Float32Array(161),1)
  oldLine.geometry.setAttribute('position',linePos)
  oldLine.geometry.setAttribute('lineDistance',lineDistance)
  oldLine.frustumCulled=false
  oldLine.renderOrder=2
  root.add(trees,trunks,oldLine)
  const panels:THREE.Mesh[]=[]
  const blocks:{roof:ReturnType<typeof sheet>;front:ReturnType<typeof sheet>;start:number;end:number}[]=[]
  const scarps:ReturnType<typeof sheet>[]=[]
  const seams:number[]=[]
  let key='',family='',backCount=0,allCount=0
  function allocate(shape:string) {
    for(const mesh of panels){root.remove(mesh);mesh.geometry.dispose()}
    panels.length=blocks.length=scarps.length=seams.length=0
    if(shape==='pair')seams.push(-12,12)
    if(shape==='single')seams.push(0)
    const cuts=[0,...seams.map(x=>axis.indexOf(x)),axis.length-1]
    for(let i=1;i<cuts.length;i++) {
      const start=cuts[i-1]!,end=cuts[i]!,n=end-start+1
      const roof=sheet(n,axis.length,skin.roof)
      const front=sheet(n,3,skin.face)
      blocks.push({roof,front,start,end})
      panels.push(roof.mesh,front.mesh)
      if(i>1){
        const edge=sheet(2,axis.length,skin.face)
        scarps.push(edge);panels.push(edge.mesh)
      }
    }
    root.add(...panels)
    family=shape
  }

  function deform(s:State,cut:boolean) {
    const moves=offsets(s)
    const shape=moves.length===1?'fold':moves.length===2?'single':'pair'
    if(shape!==family)allocate(shape)
    const fold=shape==='fold',strike=s.mode==='strike',graben=s.mode==='graben'
    const scale=stretch(s)
    const cot=strike?0:1/Math.tan(s.dip*Math.PI/180)
    // The inward-dipping planes meet beneath a graben. Stop both planes at
    // their intersection to avoid crossed triangles or duplicate strata.
    const junction=graben?8-12/cot:-65
    const direction=(k:number)=>shape==='single'?1:(k===0?1:-1)*(graben?1:-1)
    const edgeX=(k:number,y:number)=>seams[k]!+direction(k)*(8-Math.max(y,junction))*cot
    for(let b=0;b<blocks.length;b++){
      const {start,end,roof,front}=blocks[b]!,n=end-start+1
      const {dx,dy,dz}=moves[b]!
      const left=axis[start]!,right=axis[end]!
      for(let j=0;j<axis.length;j++){
        const row=field[j]!
        // 平移两侧始终使用同一条水平剖切线。断层迹线附近留出平缓地带，
        // 保证纵向错动后两侧仍贴合，切换剖面只移除前景，不将地形移回原位。
        const shifted=axis[j]!+dz
        const z=cut&&j<=mid?Math.min(0,shifted):shifted
        for(let i=start;i<=end;i++){
          const a=row[i]!, k=j*n+i-start
          const side=Math.min(b>0?a.x-left:999,b<blocks.length-1?right-a.x:999)
          const y=fold?a.fold+s.c*(a.bed-s.e*a.removed)
            :strike?mix(8,a.base,smooth(0,8,side)*smooth(12,26,abs(a.z)))
            :a.base+dy*slipFactor[j]!
          const x=a.x*scale+dx*slipFactor[j]!
          roof.position.setXYZ(k,x,y,z)
          roof.uv.setXY(k,strike?z-road(a.x)-dz:a.river,side)
          if(j!==mid)continue
          for(let r=0;r<3;r++){
            const level=r===0?-145:r===1?junction:y
            const index=r*n+i-start
            const lo=b===0?left*scale+dx:edgeX(b-1,level)
            const hi=b===blocks.length-1?right*scale+dx:edgeX(b,level)
            const u=r===2?x:mix(lo,hi,(a.x-left)/(right-left))
            const gap=Math.min(b>0?u-lo:999,b<blocks.length-1?hi-u:999)
            front.position.setXYZ(index,u,level,0)
            front.uv.setXY(index,level-dy-(fold?s.c*a.bed:0),gap)
          }
        }
      }
      front.refresh();roof.refresh()
    }
    for(let b=0;b<scarps.length;b++){
      const scarp=scarps[b]!
      for(let j=0;j<axis.length;j++) for(let i=0;i<2;i++){
        const side=moves[b+i]!,fade=slipFactor[j]!
        const y=field[j]![blocks[b]!.end]!.base+side.dy*fade
        scarp.position.setXYZ(2*j+i,seams[b]!+side.dx*fade,y,axis[j]!)
        scarp.uv.setXY(2*j+i,y-Math.max(moves[b]!.dy,moves[b+1]!.dy)*fade,3)
      }
      scarp.refresh()
    }
    // Trees are rooted exactly at surface vertices. They move with the
    // ground; the foreground group is clipped at the same row as the roof.
    let count=0
    for(let j=0;j<axis.length;j++){
      if(j===mid)backCount=count
      const z=axis[j]!
      if(abs(z)>58||abs(z)<.55)continue
      for(let b=0;b<blocks.length;b++){
        const block=blocks[b]!,n=block.end-block.start+1
        for(let i=block.start+1;i<block.end;i++){
          const point=field[j]![i]!,seed=(j*axis.length+i)*11
          const k=j*n+i-block.start
          if(count>=7200||abs(point.x)>48||abs(z)>48||point.wood<.41||hash(seed)>.135*(point.wood+.5))continue
          if(block.roof.uv.getY(k)<.8)continue
          if((fold||strike)&&abs(block.roof.uv.getX(k))<1.62)continue
          const size=.44+.91*hash(seed+1)
          const pos=block.roof.position
          const x=pos.getX(k),y=pos.getY(k),localZ=pos.getZ(k)
          if(cut&&j<mid&&localZ>-.55)continue
          dummy.position.set(x,y+.18*size,localZ)
          dummy.rotation.y=hash(seed+3)*6.28
          dummy.scale.set(.62*size,1.12*size,.62*size);dummy.updateMatrix()
          trees.setMatrixAt(count,dummy.matrix)
          tone.setHSL(.205+.14*hash(seed+2),.52,.23+hash(seed+4)*.21)
          trees.setColorAt(count,tone)
          dummy.position.y=y+.08*size;dummy.scale.setScalar(size);dummy.updateMatrix()
          trunks.setMatrixAt(count++,dummy.matrix)
        }
      }
    }
    allCount=count
    trees.instanceMatrix.needsUpdate=trunks.instanceMatrix.needsUpdate=true
    if(trees.instanceColor)trees.instanceColor.needsUpdate=true
    if(fold){
      let d=0
      for(let i=0;i<161;i++){
        const x=i*.5-40
        linePos.setXYZ(i,x*scale,surfaceY(x,s,true)+.06,.09)
        if(i)d+=hypot(.5*scale,linePos.getY(i)-linePos.getY(i-1))
        lineDistance.setX(i,d)
      }
      lineDistance.needsUpdate=linePos.needsUpdate=true
    }
  }
  return {
    update(s:State,cut:boolean){
      skin.update(s)
      const current=[s.mode,s.c,s.e,s.dip,s.slip,cut].join(',')
      if(key!==current){deform(s,cut);key=current}
      for(const block of blocks){
        block.front.mesh.visible=cut
        block.roof.mesh.geometry.setDrawRange(0,block.roof.mesh.geometry.index!.count/(cut?2:1))
      }
      for(const edge of scarps)edge.mesh.geometry.setDrawRange(0,edge.mesh.geometry.index!.count/(cut?2:1))
      oldLine.visible=cut&&foldEvidence(s).trace
      trunks.count=trees.count=cut?backCount:allCount
    },
    pick(ray:THREE.Raycaster){
      const hit=ray.intersectObjects(panels.filter(m=>m.visible),false)[0]
      return hit?.uv&&hit.object instanceof THREE.Mesh&&hit.object.material===skin.face?hit.uv.x:undefined
    },
  }
}
