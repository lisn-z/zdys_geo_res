import * as THREE from 'three'
import {barZ, clamp, linkX, offshoreZ, ramp, shore, spit, substrate, type CoastState} from './coast'

export function lighthouse(scene:THREE.Scene){
  const tower=new THREE.Group()
  tower.position.set(45,substrate(45,24)-.25,24)
  tower.name='岛上灯塔'
  function piece(y:number,bottom:number,top:number,h:number,color:number) {
    const part=new THREE.Mesh(new THREE.CylinderGeometry(top,bottom,h,16),new THREE.MeshStandardMaterial({color,roughness:.88}))
    part.position.y=y+h/2
    tower.add(part)
  }
  piece(-.45,1.22,1.14,1,0x71665a)
  piece(.55,.88,.76,1.5,0xffefcf)
  piece(2.05,.76,.66,1.2,0xd43c20)
  piece(3.25,.66,.55,1.34,0xfff2d7)
  piece(4.59,.82,.82,.16,0x344051)
  piece(4.75,.46,.46,.78,0x396b7b)
  piece(5.53,.65,.1,.52,0xc7341a)
  piece(6.05,.05,.045,.37,0x374755)
  scene.add(tower)
}

// 各组独立循环。沙嘴、沙坝生长时只改变各自的路径和供沙量，粒子不会跨湾跳转。
export function drift(scene:THREE.Scene,surface:(x:number,z:number)=>number) {
  const gravel=58,beach=gravel+96,outer=beach+32,hook=outer+86,bar=hook+78,n=bar+72
  const xyz=new Float32Array(n*3),visual=new Float32Array(n*2)
  let seed=71267
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const grains=Array.from({length:n},(_,i)=>({
    a:random(),b:random(),c:random(),phase:random(),
    size:i<gravel&&i%4!==0 ? .67+.33*random() : .07+.38*random(),
  }))
  const shapes=new Float32Array(n*3)
  grains.forEach(({size},i)=>shapes.set([size,random(),random()*Math.PI],i*3))
  const g=new THREE.BufferGeometry(),position=new THREE.BufferAttribute(xyz,3).setUsage(THREE.DynamicDrawUsage)
  const appearance=new THREE.BufferAttribute(visual,2).setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('position',position)
  g.setAttribute('grainShape',new THREE.BufferAttribute(shapes,3))
  g.setAttribute('appearance',appearance)
  const dots=new THREE.Points(g,new THREE.ShaderMaterial({
    vertexShader:`
      attribute vec3 grainShape;
      attribute vec2 appearance;
      varying vec3 grain;
      varying vec2 visibility;
      void main(){
        vec4 eye=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*eye;
        grain=grainShape;
        visibility=appearance;
        gl_PointSize=clamp((167.+190.*grain.x)/max(1.,-eye.z),2.1+grain.x,16.);
      }`,
    fragmentShader:`
      varying vec3 grain;
      varying vec2 visibility;
      void main(){
        vec2 uv=gl_PointCoord*2.-1.;
        vec2 axis=vec2(cos(grain.z),sin(grain.z));
        float r=length(vec2(dot(uv,axis),dot(uv,vec2(-axis.y,axis.x))*(1.05+.32*grain.y)));
        float edge=clamp(.62*fwidth(r),.12,.46);
        float alpha=visibility.x*(1.-smoothstep(.86-edge,.86+edge,r));
        vec3 sand=mix(vec3(.88,.53,.15),vec3(1.,.86,.51),grain.y);
        vec3 pebble=mix(vec3(.39,.26,.19),vec3(.82,.72,.56),grain.y);
        vec3 pigment=mix(sand,pebble,smoothstep(.46,.68,grain.x));
        float light=.72+.31*sqrt(max(0.,1.-r*r))-.26*uv.y-.14*uv.x;
        vec3 color=pigment*light+.15*(1.-smoothstep(.0,.68,length(uv+.27)));
        gl_FragColor=vec4(mix(color,vec3(.20,.66,.65),visibility.y),alpha);
      }`,transparent:true,depthWrite:false
  }))
  dots.name='波浪搬运与分选沉积'
  dots.frustumCulled=false
  dots.renderOrder=4
  scene.add(dots)
  const arrows=new THREE.Group()
  const face=new THREE.Shape()
  face.moveTo(-.16,0);face.lineTo(-.16,2.9);face.lineTo(-.72,2.55);face.lineTo(0,4.35)
  face.lineTo(.72,2.55);face.lineTo(.16,2.9);face.lineTo(.16,0);face.closePath()
  const arrow=new THREE.ShapeGeometry(face).rotateX(-Math.PI/2)
  const white=new THREE.MeshBasicMaterial({color:0xfffce6,side:THREE.DoubleSide,transparent:true,opacity:.9,depthWrite:false})
  for(let i=0;i<8;i++)arrows.add(new THREE.Mesh(arrow,white))
  scene.add(arrows)

  // 按实际三角网格测定水线。累加横断面上的出露宽度，对局部小槽、半淹的沙脊平滑过渡。
  // 只在潮位或地貌变化时重采样，平时每颗砂粒仅需查询一次网格高程。
  type Path=(u:number)=>[number,number]
  function edge(path:Path,count:number,side=0){
    return Array.from({length:count+1},(_,i)=>{
      const u=i/count,[x,z]=path(u)
      if(side)return {x,z,nx:side,nz:0,r:0}
      // 按一段水线取平均朝向，沙嘴末端弯折处的输沙方向也连续转弯。
      const [x0,z0]=path(u-.04),[x1,z1]=path(u+.04)
      const len=Math.hypot(x1-x0,z1-z0)
      return {x,z,nx:(z0-z1)/len,nz:(x1-x0)/len,r:0}
    })
  }
  const beachLine=edge(u=>[-78+25*u,shore(-78+25*u)],64)
  // 沙滩按岸线横坐标查水边；向海弯曲的沙嘴则沿局部法线查找。
  for(const point of beachLine){point.nx=0;point.nz=1}
  const spitLine=edge(spit,100)
  const barLine=edge(u=>[-6+34*u,barZ(-6+34*u)],84)
  const island:Path=u=>[linkX(1+16*u),1+16*u]
  const left=edge(island,36,-1),right=edge(island,36,1)
  type Edge=typeof spitLine
  function measure(line:Edge,start:number,tide:number){
    for(const point of line){
      let width=start
      const limit=line===beachLine?8.25:6.75
      for(let r=start+.1875;r<limit;r+=.375){
        const y=surface(point.x+point.nx*r,point.z+point.nz*r)
        width+=.375*ramp(-.11,.11,y-tide)
      }
      point.r=width
    }
  }
  function place(i:number,line:Edge,u:number,offset:number){
    const f=clamp(u)*(line.length-1),j=Math.min(Math.floor(f),line.length-2)
    const a=line[j]!,b=line[j+1]!,m=f-j
    xyz[3*i]=(a.x+a.nx*(a.r+offset))*(1-m)+(b.x+b.nx*(b.r+offset))*m
    xyz[3*i+2]=(a.z+a.nz*(a.r+offset))*(1-m)+(b.z+b.nz*(b.r+offset))*m
  }
  let last:CoastState|undefined
  function tick(s:CoastState,t:number,enabled:boolean) {
    dots.visible=arrows.visible=enabled
    if(!enabled)return
    arrows.children.forEach((a,i)=>{
      const x=-63+15*i
      a.position.set(x+Math.sin(t*1.6)*s.drift*.46,s.tide+.12,(i===7?42:i===0?16:i===4||i===5?24:31)-.86*Math.sin(t*1.6))
      a.rotation.y=-Math.atan(.5*s.drift)
    })
    if(last!==s){
      measure(beachLine,-5.25,s.tide)
      measure(spitLine,0,s.tide)
      measure(barLine,0,s.tide)
      measure(left,0,s.tide)
      measure(right,0,s.tide)
      last=s
    }
    const tau=2*Math.PI,wave=t*1.29/tau,angle=.5*s.drift,scale=1/Math.hypot(angle,1)
    for(let i=0;i<n;i++){
      const {a,b,c,phase,size}=grains[i]!
      let life=(wave+phase*2)%2
      let strength=.54+.45*ramp(.10,.84,i<gravel?s.gravel:s.beach)
      if(i<beach){
        // 同一波面斜向上冲，回流顺坡。粗砾滚动短、早停在上滩，细砂更易随回流下移。
        const base=i<gravel?-77+7.3*a:-67.8+10.6*a
        const point=beachLine[Math.round((base+78)*64/25)]!
        const z=point.z+point.r
        const front=.54*(z-angle*base)*scale+.85*Math.sin((base+angle*z)*scale*.14+1)
        life=(wave+front/tau+.025+.12*phase+(i%2)+8)%2
        const p=life%1,up=ramp(0,.44,p),down=ramp(.48,.98-.18*size,p)
        const reach=(3.7+.95*b)*(1-.61*size)
        const x=base+s.drift*reach*.48*(Math.floor(life)+up)
        const back=life<1?1:(.1+.49*c)*(1-size)
        const shoreU=(x+78)/25
        const idx=clamp(shoreU)*64,j=Math.min(63,Math.floor(idx))
        const edgeWidth=beachLine[j]!.r*(1-idx+j)+beachLine[j+1]!.r*(idx-j)
        const uprush=i<gravel?Math.max(.45,edgeWidth+.28)*(.54+.45*c):.42+.51*c
        // 首浪后回流，次浪在上滩短暂停留并沉积。低潮时上冲难以到达高滩。
        const carry=uprush*(i<gravel?(.86+.14*s.tide):1)
        const offset=reach*(1-up+down*back)-carry*up*(1-down*back)
        place(i,beachLine,shoreU,offset)
      }else if(i<outer){
        // 离岸沙坝上方，较细颗粒在往复水流中逐渐沉降。
        const x=-68+11*a+1.4*ramp(0,1.6,life)*s.drift
        xyz[3*i]=x
        xyz[3*i+2]=offshoreZ(x)+1.5*(b-.5)+Math.cos(life*tau)*(1.8-life*.86)
        strength*=.41+.44*s.offshore
      }else if(i<bar){
        // 砂粒沿临海外缘曲折前进，越靠近生长前端速度越小，短暂停积后隐入沙脊。
        const isSpit=i<hook,length=isSpit?s.tongue:s.mouth
        const tip=clamp(Math.min(1,length-.045)-.13*a*a),start=Math.max(.015,tip-.23-.36*b)
        const up=ramp(0,.51,life%1)
        const along=.58*ramp(0,1.62,life)+.42*(Math.floor(life)+up)*.5
        const swing=1-up+ramp(.52,.98,life%1)
        const settle=ramp(.99,1.59,life)
        place(i,isSpit?spitLine:barLine,start+(tip-start)*along,
          (.23+1.7*swing+.89*c)*(1-settle)+(.65*c-.2)*settle)
        strength*=ramp(.07,.31,length)
      }else{
        // 两侧绕射入射，岛后低能区内减速汇聚。
        const approach=1-ramp(0,1.63,life)
        place(i,i%2?left:right,.86*a+.14*approach,
          (3.6+2.5*b+.42*Math.cos(life*tau))*approach+.83*c-.19)
        strength*=.39+.61*ramp(0,.36,s.link)
      }
      const y=surface(xyz[i*3]!,xyz[i*3+2]!)
      const end=ramp(1.67,1.98,life)
      // 海水是实色，水下颗粒投影到水面并按深度衰减。上滩后贴合实际地表。
      xyz[i*3+1]=Math.max(s.tide,y)+.015+.026*size
      const high=i<gravel?1.36:.34
      visual[2*i]=strength*ramp(.025,.18,life)*(1-end)*(1-ramp(high,high+.38,y-s.tide))
      visual[2*i+1]=.42*ramp(0,1.85,s.tide-y)
    }
    appearance.needsUpdate=position.needsUpdate=true
  }
  return tick
}
