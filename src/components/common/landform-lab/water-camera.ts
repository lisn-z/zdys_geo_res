import { PerspectiveCamera, Spherical, Vector3, MathUtils } from 'three'
import type { WaterCameraBounds } from './water-types'

// 轨道相机保留用户选择的距离、方位和俯仰。越过山脊时只临时抬高渲染视点，
// 这样沿山绕一圈后仍能回到原来的观察角，地形修正也不会干扰视角间的插值。
export function waterCamera(camera:PerspectiveCamera){
  const output=new PerspectiveCamera(),offset=new Vector3(),orbit=new Spherical()
  const clamp=MathUtils.clamp
  return (target:Vector3,eye:Vector3,aim:Vector3,bounds:WaterCameraBounds|undefined,flying:boolean)=>{
    if(!bounds)return camera
    offset.subVectors(camera.position,target)
    if(!flying){
      orbit.setFromVector3(offset)
      // 保留小屏为容纳剖面和示踪路径专门拉远的初始机位。
      const home=eye.distanceTo(aim)
      const radius=clamp(orbit.radius,Math.min(bounds.minDistance??2,home),Math.max(bounds.maxDistance??340,home))
      const phi=clamp(orbit.phi,Math.PI/2-(bounds.maxElevation??Math.PI/2),Math.PI/2-(bounds.minElevation??0))
      let theta=orbit.theta
      if(bounds.maxAzimuth!==undefined){
        const direction=Math.atan2(eye.x-aim.x,eye.z-aim.z)
        const delta=theta-direction
        const turn=Math.atan2(Math.sin(delta),Math.cos(delta))
        if(Math.abs(turn)>bounds.maxAzimuth)theta=direction+Math.sign(turn)*bounds.maxAzimuth
      }
      if(phi!==orbit.phi||theta!==orbit.theta||radius!==orbit.radius){
        offset.setFromSpherical(orbit.set(radius,phi,theta))
        camera.position.copy(target).add(offset)
        camera.lookAt(target)
      }
    }
    if(!bounds.floor)return camera
    // 检查整段近景视线，不能只检查相机所在点。视点与山脊之间保留林冠余量。
    const margin=Math.max(2,offset.length()*.035)
    // 观察宽阔的枢纽时兼顾两侧，避免从侧面绕过山头时只剩中心点可见。
    const horizontal=Math.hypot(offset.x,offset.z)
    const span=Math.min(bounds.focusWidth??0,horizontal*.2)
    const rays=span>0?2:0
    let rise=offset.y
    for(let i=12;i<=40;i++){
      const t=i/40
      const x=target.x+offset.x*t,z=target.z+offset.z*t
      const step=span*(1-t)*.5/(horizontal||1)
      for(let j=-rays;j<=rays;j++){
        const y=bounds.floor(x+j*step*offset.z,z-j*step*offset.x)
        if(Number.isFinite(y))rise=Math.max(rise,(y-target.y)/t+margin)
      }
    }
    if(rise<=offset.y)return camera
    output.copy(camera,false)
    output.position.y=target.y+rise
    output.lookAt(target)
    return output
  }
}
