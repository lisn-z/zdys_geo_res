import * as T from 'three'
import type {XYZ} from '@/components/common/landform-lab/water-types'

// 沿线里程仍使用原来的站号，时间轴和纵剖面共用它。只在空旷输水段增加
// 展示距离，保留渠首、泵房、桥墩、地下管道及城市街区各自的局部比例。
function layout(reaches: [number,number,number][]){
  let extra=0
  const parts=reaches.map(([a,b,added])=>{
    const start=a+extra
    extra+=added
    return {a,b,start,end:b+extra,scale:1+added/(b-a)}
  })
  const shift=extra/2
  const world=(z:number)=>{
    for(const p of parts){
      if(z<p.a)return z+(p.start-p.a)-shift
      if(z<=p.b)return p.start+(z-p.a)*p.scale-shift
    }
    return z+shift
  }
  const station=(z:number)=>{
    const u=z+shift
    for(const p of parts){
      if(u<p.start)return u-(p.start-p.a)
      if(u<=p.end)return p.a+(u-p.start)/p.scale
    }
    return z-shift
  }
  // 在静态场景建好后只做一次。实例只移动基点，保留建筑、树冠的长宽比。
  function place(root:T.Group){
    const baked=new Set<T.BufferGeometry>()
    const m=new T.Matrix4()
    root.traverse(obj=>{
      if(!(obj instanceof T.Mesh))return
      if(obj instanceof T.InstancedMesh){
        for(let i=0;i<obj.count;i++){
          obj.getMatrixAt(i,m)
          m.elements[14]=world(m.elements[14])
          obj.setMatrixAt(i,m)
        }
        obj.instanceMatrix.needsUpdate=true
        obj.boundingSphere=null
        return
      }
      // 独立闸门和剖面底板使用局部坐标，其余网格使用沿线坐标。
      if(obj.position.z!==0){
        obj.position.z=world(obj.position.z)
        return
      }
      const g:T.BufferGeometry=obj.geometry
      if(baked.has(g))return
      baked.add(g)
      const attr=g.getAttribute('position')
      for(let i=0;i<attr.count;i++)attr.setZ(i,world(attr.getZ(i)))
      attr.needsUpdate=true
      if(g.hasAttribute('normal'))g.computeVertexNormals()
      g.boundingSphere=null
      g.boundingBox=null
    })
  }
  function close(p:{target:XYZ,eye:XYZ}){
    const dz=world(p.target[2])-p.target[2]
    const moved=([x,y,z]:XYZ):XYZ=>[x,y,z+dz]
    return {target:moved(p.target),eye:moved(p.eye)}
  }
  return {place,world,station,close}
}

export const middleLayout=layout([
  [-76,-64,54],[-25,-18,27],[9,17,14],[25,46,46],[54,71,27],
])
export const eastLayout=layout([
  [-69,-66,15],[-27,-24,12],[-14,-10,12],[-2,8,35],[20,24,20],[33,34,5],[45,54,40],
])
