import * as T from 'three'

type P=[number,number,number]
const {sin,cos,PI,hypot,min,max}=Math
const low=4.28, high=15.16
// 先完成转运，再由低到高拆除便道，60% 开始蓄水时只保留高架环路和原来的低路。
export const roadOpen=.218,moveEnd=.55,rampClear=.594
// 低路、施工便道、新镇环路共用中线。每个过弯点均参与路缘和车辆姿态的计算。
function alignment(){
  const points:P[]=[]
  const start=(x:number,z:number)=>points.push([x,low,z])
  const line=(x:number,z:number)=>{
    const [a,,b]=points[points.length-1]!
    const n=Math.ceil(hypot(x-a,z-b)/.32)
    for(let i=1;i<=n;i++)start(a+(x-a)*i/n,b+(z-b)*i/n)
  }
  const arc=(cx:number,z:number,r:number,from:number,to:number)=>{
    const n=Math.ceil(Math.abs(to-from)*16)
    for(let i=1;i<=n;i++){
      const angle=from+(to-from)*i/n
      start(cx+r*cos(angle),z+r*sin(angle))
    }
  }
  start(19.1,-26);line(19.1,19)
  const foot=points.length-1
  arc(20.59,19,1.49,PI,0)
  line(22.08,-19);arc(23.57,-19,1.49,-PI,0)
  line(25.06,19);arc(26.55,19,1.49,PI,0)
  line(28.04,-19)
  // 弯道末端沿桥的切线合流，不留短桩或横在车道上的栏杆。
  arc(29.27,-19,1.23,-PI,0)
  const junction=points.length-1
  line(30.5,25.2);arc(33.8,25.2,3.3,PI,0)
  line(37.1,-25.2);arc(33.8,-25.2,3.3,0,-PI)
  line(30.5,-19)
  const distance=[0]
  for(let i=1;i<points.length;i++){
    const [x,,z]=points[i]!,[a,,b]=points[i-1]!
    distance.push(distance[i-1]!+hypot(x-a,z-b))
  }
  const run=distance[junction]!-distance[foot]!
  // 上下坡端各留 5 米模型长度作竖曲线，车辆不会在桥头折跳。
  for(let i=0;i<points.length;i++){
    const t=min(run,max(0,distance[i]!-distance[foot]!))
    const rise=t<5?t*t/10:t>run-5?run-5-(run-t)**2/10:t-2.5
    points[i]![1]=low+(high-low)*rise/(run-5)
  }
  return {points,distance,foot,junction}
}

export function relocationRoad(root:T.Group,ground:(x:number,z:number)=>number){
  const {points,distance,foot,junction}=alignment()
  const build=new T.Group()
  build.name='新镇交通'
  root.add(build)
  const axes=points.map((p,i)=>{
    const a=points[max(0,i-1)]!,b=points[min(points.length-1,i+1)]!
    const dx=b[0]-a[0],dz=b[2]-a[2],r=hypot(dx,dz)
    const nx=i===junction?1:dz/r,nz=i===junction?0:-dx/r
    return (w:number,dy:number):P=>[p[0]+nx*w,p[1]+dy,p[2]+nz*w]
  })
  const cuts:number[]=[]
  function deck(parent:T.Group,first:number,last:number,name:string,closeGap=false){
    const xyz:number[]=[],rgb:number[]=[],idx:number[]=[]
    const c=new T.Color()
    function face(i:number,a:number,ay:number,b:number,by:number,col:number){
      const n=xyz.length/3
      xyz.push(...axes[i]!(a,ay),...axes[i]!(b,by),...axes[i+1]!(a,ay),...axes[i+1]!(b,by))
      idx.push(n,n+2,n+1,n+1,n+2,n+3)
      c.setHex(col)
      for(let j=0;j<4;j++)rgb.push(c.r,c.g,c.b)
    }
    for(let i=first;i<last;i++){
      const [x,,z]=points[i]!
      if(first===foot)cuts.push(idx.length)
      if(!closeGap){
        face(i,-.76,0,.76,0,0x566467)
        face(i,.76,-.28,-.76,-.28,0x797d77)
        if((distance[i]!%2)<1.08)face(i,-.037,.017,.037,.017,0xffdc80)
      }
      for(const side of [-1,1]){
        const a=side*.76,b=side*.67
        if(!closeGap)face(i,a,-.28,a,0,0xbab59f)
        // 末弯斜接环路。用下一断面的实际路缘判断交界，避免弯道护栏横过直行车道。
        const joinX=points[junction]![0]-.76
        if(i<junction&&axes[i+1]!(side===1?a:b,0)[0]>=joinX)continue
        const gap=i>=junction&&side===-1&&x<31&&Math.abs(z+19)<2.8
        if(gap!==closeGap)continue
        face(i,b*.9,.012,b*.82,.012,0xecebd6)
        // 环路汇入处与镇内街道留出横向通行空间。
        if(i<foot||x>36.4||(i>=junction&&side===1&&Math.abs(z)<25))continue
        face(i,b,0,b,.19,0xd5d2bc)
        face(i,b,.19,a,.19,0xefe9cf)
        face(i,a,.19,a,0,0xa8a694)
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    g.setIndex(idx);g.computeVertexNormals()
    const mesh=new T.Mesh(g,new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true}))
    mesh.name=name
    parent.add(mesh)
    return mesh
  }
  deck(root,0,foot,'沿江旧路')
  const ramp=deck(build,foot,junction,'临时搬迁便道')
  deck(build,junction,points.length-1,'新镇沿江高架环路')
  const rail=deck(build,junction,points.length-1,'便道拆除后复原的护栏和边线',true)
  const pillars:T.Matrix4[]=[]
  const supports:number[]=[]
  let next=distance[foot]!+3
  for(let i=foot;i<points.length;i++){
    if(distance[i]!<next)continue
    const [x,y,z]=points[i]!,base=ground(x,z)-.65
    next=distance[i]!+4.25
    if(y-base<.95)continue
    const size=y-.43-base
    if(i<junction)supports.push(i)
    const center=axes[i]!(1,0)
    const cap=new T.Matrix4().makeRotationY(Math.atan2(z-center[2],center[0]-x))
    pillars.push(new T.Matrix4().makeScale(.47,size,.47).setPosition(x,base+size/2,z))
    pillars.push(cap.scale(new T.Vector3(1.42,.21,.55)).setPosition(x,y-.36,z))
  }
  // 永久桥墩排在前，便道桥墩从高到低排列。倒拖进度时按相同的断面还原。
  const ordered=pillars.slice(2*supports.length)
  for(let i=supports.length-1;i>=0;i--)ordered.push(pillars[2*i]!,pillars[2*i+1]!)
  const piers=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial({color:0xb6b7ac}),ordered.length)
  ordered.forEach((m,i)=>piers.setMatrixAt(i,m))
  piers.computeBoundingSphere()
  piers.name='落地桥墩与盖梁'
  build.add(piers)
  const eye=new T.Vector3(),up=new T.Vector3(0,1,0),front=new T.Vector3()
  function frame(progress:number,van:T.Object3D){
    build.visible=progress>=roadOpen
    van.visible=progress>=.4&&progress<moveEnd
    const cleared=T.MathUtils.smoothstep(progress,moveEnd,rampClear)
    const d0=T.MathUtils.lerp(distance[foot]!,distance[junction]!,cleared)
    let first=foot,removed=0
    while(first<junction&&distance[first]!<d0)first++
    while(removed<supports.length&&supports[removed]!<first)removed++
    ramp.visible=first<junction
    ramp.geometry.setDrawRange(cuts[first-foot]??0,Infinity)
    piers.count=ordered.length-2*removed
    rail.visible=!ramp.visible
    if(!van.visible)return
    // 沿弧长匀速行驶，到新镇街道后靠站。局部 +Z 指向车头。
    // 到靠近安置房的第一段直街卸车，不为绕完环路而在清库前突然加速。
    const d=T.MathUtils.lerp(7,distance[junction]!+40,(progress-.4)/(moveEnd-.4))
    let i=1
    while(i<distance.length-1&&distance[i]!<d)i++
    const f=(d-distance[i-1]!)/(distance[i]!-distance[i-1]!)
    const a=points[i-1]!,b=points[i]!
    eye.fromArray(a).lerp(front.fromArray(b),f)
    van.position.copy(eye)
    van.position.y+=.028
    front.fromArray(b).sub(eye)
    if(front.lengthSq()<1e-8)front.fromArray(b).sub(eye.fromArray(a))
    const heading=Math.atan2(front.x,front.z)
    van.quaternion.setFromAxisAngle(up,heading)
    van.rotateX(-Math.atan2(front.y,hypot(front.x,front.z)))
  }
  return frame
}
