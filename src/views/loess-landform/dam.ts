import * as THREE from 'three'
import {clamp,processes,ramp,type Model,type Surface} from './contract'
import {branches} from './drainage'
import {elevation,sampleColumn,scaling} from './relief'

const {min,max,sin,cos}=Math
const stream=branches[1]!
const start=-66, dx=.25
const path=Array.from({length:Math.ceil((stream.end-start)/dx)+1},(_,i)=>{
  const x=min(stream.end,start+i*dx),z=stream.line(x)
  return {x,z,bed:sampleColumn(x)(z),left:0,right:0,y:0,alpha:0,slow:0}
})

// 降雨过程压缩为一次建坝前洪水和三次涨落。水面随未修坝的沟底下降，
// 遇坝后根据当期淤积面控制回水，低于坝顶。用实测地表逐段裁出水岸。
export function damFlood(scene:THREE.Scene,ground:Surface){
  const count=path.length
  const meshData=new THREE.PlaneGeometry(1,1,1,count-1)
  const position=meshData.getAttribute('position') as THREE.BufferAttribute
  const flow=new THREE.BufferAttribute(new Float32Array(count*2*4),4)
  meshData.setAttribute('flow',flow)
  const time={value:0}
  const water=new THREE.Mesh(meshData,new THREE.ShaderMaterial({
    uniforms:{time},transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec4 flow;
      varying vec4 v;
      varying float x;
      void main(){
        v=flow;
        x=position.x;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float time;
      varying vec4 v;
      varying float x;
      float fleck(vec2 p){
        vec2 i=floor(p),f=fract(p)-.5;
        vec3 h=fract(i.xyx*vec3(.113,.163,.127));
        h+=dot(h,h.zxy+8.19);
        float n=fract((h.x+h.y)*h.z);
        return (1.-smoothstep(.02,.33,abs(f.x+.16*sin(i.y))+2.2*abs(f.y)))*n;
      }
      void main(){
        float u=v.x, calm=v.z;
        float drift=x-6.6*time;
        float w=u+.046*sin(1.73*x+3.*u-2.2*time)+.024*cos(1.9*x-5.1*u);
        float a=sin(3.8*drift+6.*w)*sin(1.77*drift-8.4*w)+sin(.91*drift+4.7*w);
        float b=sin(x*5.-2.7*time+13.*w+sin(2.*x+11.*w))*cos(x*2.8+16.*w-time);
        float ripple=mix(a,b,calm);
        vec3 base=mix(vec3(.23,.545,.603),vec3(.69,.403,.139),v.w);
        vec3 light=mix(vec3(.764,.896,.851),vec3(1.,.765,.393),v.w);
        vec3 tint=mix(base,light,.26+.17*ripple+.24*abs(u));
        float glint=mix(fleck(vec2(.52*drift,8.*w)),fleck(vec2(x+.31*b-1.2*time,17.*w+.2*a)),calm);
        float foam=smoothstep(.8,.99,abs(u))*(.39+.21*ripple);
        tint=mix(tint,vec3(1.,.963,.786),clamp(foam+glint+.35*smoothstep(.71,1.38,ripple),0.,1.));
        gl_FragColor=vec4(tint,v.y*(.97-.21*calm));
      }`,
  }))
  water.name='沟道洪水与坝前回水'
  water.frustumCulled=false
  water.renderOrder=4

  // 教学放大的泥沙沿水流行进，进入滞水区逐渐减速、下沉。
  const grains=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),new THREE.MeshBasicMaterial(),360)
  grains.name='下泄与沉降的泥沙'
  grains.frustumCulled=false
  grains.renderOrder=5
  grains.material.transparent=true
  const matrix=new THREE.Matrix4()
  const seeds=Array.from({length:grains.count},(_,i)=>{
    const s=(i*.61803399)%1
    grains.setColorAt(i,new THREE.Color(i%3===0?0xffde7c:i%3===1?0x87401c:0xb25c16))
    return {s,offset:.85*sin(i*77),size:.064+.066*(i*.73%1),speed:.83+.24*cos(i*7)}
  })
  scene.add(water,grains)
  let key=''
  return (m:Model,dt:number)=>{
    if(!m.effects||m.p<.84||m.p>=.975){
      grains.visible=water.visible=false
      key=''
      return
    }
    const code=[m.p,m.human,m.dam,m.rain,m.cover,m.resistance].join('/')
    const refresh=code!==key
    key=code
    const p=m.p,k=scaling(m)
    const {runoff}=processes(m)
    const natural={...k,silt:0,dam:0}
    const blocked=k.dam>.99
    const wave=.5-.5*cos(6*Math.PI*clamp((p-.897)/.078))
    const stage=1-ramp(.863,.872,p)+ramp(.897,.904,p)*(.26+.74*wave)*ramp(.975,.968,p)
    const volume=stage*(.54+.58*runoff)
    water.visible=grains.visible=volume>.005
    if(!water.visible)return
    // 进度控制洪水水位，水纹与来沙始终顺沟前进。
    time.value+=dt
    const pool=min(11.94,10.65-k.fillGap+.48+2.96*volume)
    if(refresh)for(let i=0;i<count;i++){
      const row=path[i]!,{x,z}=row
      const bed=elevation(row.bed,natural)
      const upstream=blocked&&x< -22
      const depth=volume*(blocked&&!upstream?.31:1.05)
      // 水面只顺沟降低或在回水区趋平，滤除沟底采样带来的微小逆坡。
      const h=min(i?path[i-1]!.y:Infinity,upstream?max(bed+depth,pool):bed+depth)
      const pond=upstream?ramp(0,1.3,pool-bed-depth):0
      row.y=h
      row.slow=pond
      const reach=ground(x,z)
      row.alpha=ramp(.012,.23,h-reach)*ramp(-66,-60,x)*ramp(.0,1.4,stream.end-x)*ramp(0,.23,volume)
      // 沟岸不对称，横向只淹没与本沟连通的地面。
      const bank=(side:number)=>{
        let d=.13
        while(d<8.5&&ground(x,z+side*d)<h)d+=.18
        return z+side*d
      }
      row.left=bank(-1)
      row.right=bank(1)
      const mud=blocked&&!upstream?.17:1-.4*pond
      for(let j=0;j<2;j++){
        position.setXYZ(2*i+j,x,h,j?row.right:row.left)
        flow.setXYZW(2*i+j,j?1:-1,row.alpha,pond,mud)
      }
    }
    if(refresh)position.needsUpdate=flow.needsUpdate=true
    let n=0
    for(const seed of seeds){
      const life=(seed.s+time.value*.139*seed.speed)%1
      const t=blocked?life*(1.48-.48*life):life
      const stop=blocked?-29-9*Math.abs(seed.offset):stream.end
      const x=start+t*(stop-start)
      const row=path[Math.floor((x-start)/dx)]!
      if(row.alpha<.18)continue
      const settle=blocked?ramp(.77,1,life):0
      const lateral=seed.offset+.055*sin(x*3.5+seed.s)
      const z=row.z+lateral*(lateral<0?row.z-row.left:row.right-row.z)
      const y=row.y+.084-.7*settle
      if(y<ground(x,z))continue
      const size=seed.size*(1+row.slow*.37)*row.alpha*(1-settle)
      matrix.makeScale(size,size,size).setPosition(x,y,z)
      grains.setMatrixAt(n++,matrix)
    }
    grains.count=n
    grains.instanceMatrix.needsUpdate=true
  }
}
