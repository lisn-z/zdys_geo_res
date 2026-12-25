import * as T from 'three'

// 天空着色器用同一地球半径。将 100 km 折算为 1 个局部单位，适配近景相机的裁剪范围。
const R=63.71
export const relayAltitude=1200
const vertical=new T.Vector3(0,1,0)

// 近景从探测器看，远景从轨道面的法线方向看。镜头移位时地球、轨道、卫星共用同一眼点。
export function createOrbitView(){
  const eyeKm=new T.Vector3(),turn=new T.Quaternion(),target=new T.Quaternion()
  const axis=new T.Vector3(),tangent=new T.Vector3(),normal=new T.Vector3()
  const view={eyeKm,turn,axis,tangent,overview:0,update}
  function update(km:number,width:number,aspect:number){
    const bearing=width<=620?.009:.475*Math.min(1,aspect/1.45)
    axis.set(Math.sin(.86)*Math.sin(bearing),Math.cos(.86),-Math.sin(.86)*Math.cos(bearing))
    tangent.set(Math.cos(bearing),0,Math.sin(bearing)).applyAxisAngle(axis,-.48)
    normal.crossVectors(tangent,axis).normalize()
    view.overview=T.MathUtils.smoothstep(km,relayAltitude,2200)
    turn.identity().slerp(target.setFromUnitVectors(vertical,normal),view.overview)
    // 先拉远再正对轨道，使视线越过地球边缘。额外距离仅用于外部镜头。
    const pull=T.MathUtils.smoothstep(km,relayAltitude,3000)
    eyeKm.copy(vertical).applyQuaternion(turn).multiplyScalar(6371+km+14000*pull)
  }
  return view
}

export type OrbitView=ReturnType<typeof createOrbitView>

// 保留两侧面板和底部仪表的位置，手机竖屏把全轨道放在浮卡下方。
export function overviewFrame(w:number,h:number){
  if(w<=620&&h>550){
    const top=.48*h-(w<=540?23:5),bottom=h-206
    return {x:(w-107)/2,y:(top+bottom)/2,diameter:Math.max(80,Math.min(w-128,bottom-top-28))}
  }
  const left=w*.021+(w<=1110?285:T.MathUtils.clamp(w*.21,312,375))
  const right=h<=550?203:w<=769?107:w<=870?145:148+Math.max(13,w*.02)
  return {x:(w+left-right)/2,y:h*.46,diameter:Math.max(96,Math.min(h*.77,h-148,w-left-right-40))}
}

export function createOrbit(root:T.Group,satellite:T.Mesh<T.BufferGeometry,T.ShaderMaterial>,altitude:400|1200,color:number,view:OrbitView){
  const radius=R+altitude/100
  const low=altitude===400
  const axis=new T.Vector3(),tangent=new T.Vector3(),up=new T.Vector3(),across=new T.Vector3()
  const forward=new T.Vector3(),basis=new T.Matrix4()
  const group=new T.Group()
  group.name=altitude+' km 圆轨道'
  root.add(group)
  // 用圆周切线在屏幕法线方向拓宽线条，在窄屏和远景下也保留细亮边。
  const uniforms={
    axis:{value:axis},tangent:{value:tangent},radius:{value:radius},eye:{value:new T.Vector3()},
    tint:{value:new T.Color(color)},time:{value:0},opacity:{value:1},aspect:{value:1},
  }
  const ribbon=new T.Mesh(new T.PlaneGeometry(1,1,480,1),new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      varying vec3 relativePos;
      varying vec2 arc;
      uniform vec3 axis,tangent,eye;
      uniform float radius,aspect;
      void main(){
        float a=position.x*6.28318531;
        vec3 p=radius*(axis*cos(a)+tangent*sin(a))-eye;
        vec3 slope=tangent*cos(a)-axis*sin(a);
        relativePos=p;
        arc=vec2(a,position.y*2.);
        vec4 clip=projectionMatrix*modelViewMatrix*vec4(p,1.);
        vec4 delta=projectionMatrix*modelViewMatrix*vec4(slope,0.);
        vec2 dir=(delta.xy*clip.w-clip.xy*delta.w)*vec2(aspect,1.);
        vec2 perp=vec2(-dir.y,dir.x)/max(length(dir),1e-5);
        clip.xy+=perp*vec2(1./aspect,1.)*arc.y*.009*clip.w;
        gl_Position=clip;
      }`,
    fragmentShader:`
      varying vec3 relativePos;
      varying vec2 arc;
      uniform vec3 tint,eye;
      uniform float opacity,time;
      void main(){
        // 地球绘在天空中，不写入深度。检查眼点到当前轨道点之间是否先碰到地表。
        float t=clamp(-dot(eye,relativePos)/dot(relativePos,relativePos),0.,1.);
        float altitude=length(eye+t*relativePos)-63.71;
        if(altitude<0.)discard;
        float wave=fract(arc.x*3.819719-time*.54);
        float glint=smoothstep(.6,.98,wave)*(1.-smoothstep(.98,1.,wave));
        float edge=abs(arc.y);
        float core=1.-smoothstep(.14,.44,edge);
        float fade=smoothstep(0.,.16,altitude)*smoothstep(.3,4.,length(relativePos));
        float glow=(.25+.18*glint)*(1.-smoothstep(.25,1.,edge));
        vec3 col=mix(tint,vec3(1.),glint*.94);
        gl_FragColor=vec4(col,opacity*fade*min(1.,core*(.62+.38*glint)+glow));
        #include <colorspace_fragment>
      }`,
  }))
  ribbon.name=group.name+' · 运行方向'
  ribbon.frustumCulled=false
  ribbon.renderOrder=8
  group.add(ribbon,satellite)

  let entered:number|undefined
  return (time:number,fade:number,size:number,aspect:number,narrow:boolean)=>{
    group.visible=fade>.001
    if(!group.visible){entered=undefined;return}
    entered??=time
    // 抵消飞行器组的俯仰，环视时轨道和地球保持相对位置。
    group.rotation.x=-root.rotation.x
    const eye=uniforms.eye.value.copy(view.eyeKm).multiplyScalar(.01)
    if(low){
      const bearing=narrow?.009:.307*Math.min(1,aspect/1.45)
      axis.set(Math.sin(.39)*Math.sin(bearing),Math.cos(.39),-Math.sin(.39)*Math.cos(bearing))
      tangent.set(Math.cos(bearing),0,Math.sin(bearing)).applyAxisAngle(axis,.39)
    }else{
      axis.copy(view.axis)
      tangent.copy(view.tangent)
    }
    uniforms.time.value=time
    uniforms.aspect.value=aspect
    uniforms.opacity.value=fade
    // 演示一段顺行圆弧，逐渐跟上卫星，使停留观察时仍看得到目标。
    const arc=low?.062:.092
    const phase=arc*Math.tanh((time-entered)*(low?.00113:.00096)/arc)*(narrow?.34:1)
    up.copy(axis).multiplyScalar(Math.cos(phase)).addScaledVector(tangent,Math.sin(phase))
    across.copy(tangent).multiplyScalar(Math.cos(phase)).addScaledVector(axis,-Math.sin(phase))
    satellite.position.copy(up).multiplyScalar(radius).sub(eye)
    satellite.material.uniforms.fade!.value=fade
    satellite.scale.setScalar(size*satellite.position.length()*(.6+.4*fade))
    forward.crossVectors(across,up)
    satellite.quaternion.setFromRotationMatrix(basis.makeBasis(across,up,forward))
    satellite.rotateX(-.32)
  }
}
