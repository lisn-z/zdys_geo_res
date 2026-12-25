import * as T from 'three'
import {currentSurface} from '@/components/common/landform-lab/ocean-flow'

// 使用地图里的同一段水纹。箭头在流带中心按弧长排布，流光、涡旋与箭头都沿起点指向终点。
export const currentFragment=/* glsl */`
  varying vec2 coord;
  uniform float clock,speed,fade,strength,arrows,ink,marks,channel;
  ${currentSurface}
  void main(){
    if(fade<=.0001 || strength<=.0001)discard;
    vec2 st=coord;
    float time=clock*speed, warm=step(.5,ink);
    vec4 band=currentSurface(st,time,warm,1.,0.);
    // 斜视或远景下单像素可能跨过多道反光。保留流带边界、低频明暗和运动方向。
    float distant=smoothstep(.22,1.45,max(fwidth(st.x)*100.,fwidth(st.y)*34.));
    float swell=.5+.5*sin(32.*(st.x-.075*time)+5.*st.y);
    vec3 base=mix(vec3(.046,.44,.85),vec3(.97,.37,.044),warm);
    vec3 rgb=mix(band.rgb,base*(.91+.18*swell),distant*.77);
    band.a=mix(band.a,smoothstep(0.,.93,band.a)*.94,distant*.28);
    vec3 tint=mix(vec3(.396,.725,1.),vec3(1.,.698,.439),warm);
    if(abs(ink)<.5){
      // 航运和漂移只表达速度，使用靛蓝底、青色反光，不给海水赋予冷暖性质。
      float brightness=smoothstep(.31,.93,rgb.g);
      rgb=mix(vec3(.055,.146,.52),vec3(.07,.48,1.),brightness);
      rgb=mix(rgb,vec3(.45,1.,.92),smoothstep(.06,.49,band.r));
      tint=vec3(.6,.94,1.);
      band.a=min(.96,band.a*1.43);
    }
    float segment=fract(st.x*marks);
    float across=abs(st.y-.5);
    if(channel>.5)across=abs(across-.126)*2.3;
    float aa=clamp(.65*fwidth(st.y),.002,.04);
    float tip=1.-smoothstep(-aa,aa,max(.69-segment,across-(.945-segment)*.66));
    float body=(1.-smoothstep(.048-aa,.048+aa,across))*smoothstep(.02,.67,segment)*step(segment,.694);
    float trace=fract((st.x-.075*time)*marks*3.35);
    float dash=(1.-smoothstep(.008,.018+aa,across))*smoothstep(.0,.09,trace)*(1.-smoothstep(.29,.38,trace))*step(segment,.69);
    float alpha=arrows*max(max(.88*tip,.79*body),dash*.86);
    vec3 stroke=mix(tint,vec3(1.,.99,.91),dash*.82);
    float cover=alpha+band.a*(1.-alpha);
    rgb=mix(rgb,stroke,alpha/max(cover,.0001));
    float show=smoothstep(0.,.24,fade)*smoothstep(st.x-.06,st.x+.06,fade*1.07);
    gl_FragColor=vec4(rgb,cover*show*min(1.,strength*1.26));
  }
`
export function currentMaterial(clock:{value:number},speed:{value:number},ink:number,marks:number,channel=false){
  const uniforms={clock,speed,ink:{value:ink},marks:{value:marks},channel:{value:+channel},arrows:{value:1},strength:{value:1},fade:{value:1}}
  const mat=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`varying vec2 coord;
      void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:currentFragment
  })
  mat.forceSinglePass=true
  return {mat,uniforms}
}
export function surfaceCurrent(path:T.Vector3[],width:number,clock:{value:number},speed:{value:number},ink:number,marks:number,channel=false){
  const curve=new T.CatmullRomCurve3(path)
  const grid=new T.PlaneGeometry(1,1,120,1)
  const p=grid.getAttribute('position'),uv=grid.getAttribute('uv')
  const up=new T.Vector3(0,1,0)
  for(let i=0;i<p.count;i++){
    const t=uv.getX(i),a=curve.getPointAt(t),side=curve.getTangentAt(t).cross(up).normalize()
    const taper=channel?.31+.69*T.MathUtils.smoothstep(Math.min(t,1-t),0,.2):1
    a.addScaledVector(side,(uv.getY(i)-.5)*width*taper)
    p.setXYZ(i,a.x,a.y,a.z)
  }
  const {mat,uniforms}=currentMaterial(clock,speed,ink,marks,channel)
  const mesh=new T.Mesh(grid,mat)
  mesh.renderOrder=3
  return {mesh,curve,...uniforms}
}
