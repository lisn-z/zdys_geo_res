import * as THREE from 'three'
import { dx,dz,survey, height, substrate, type CoastState, type Sample } from './coast'
import { seaPaint } from './paint'
import { makeShingle } from './shingle'

function landPaint() {
  return new THREE.ShaderMaterial({
    uniforms: { tide: {value:0},clock:{value:0},angle:{value:0},contact:{value:null} },
    vertexShader: `
      attribute vec3 coastMask;
      attribute vec2 sediment;
      varying vec2 deposit;
      attribute float occlusion;
      varying float shade;
      varying vec3 site;
      varying vec3 slope;
      varying float marsh;
      varying float exposure;
      void main(){
        shade=occlusion; slope=normal; site=position; marsh=coastMask.y;
        deposit=sediment;
        exposure=(1.-coastMask.x)*coastMask.z;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec3 site;
      varying vec3 slope;
      varying float marsh;
      varying float exposure;
      varying vec2 deposit;
      uniform float tide,clock,angle;
      uniform sampler2D contact;
      varying float shade;
      float hash(vec2 a){
        vec3 p=fract(a.xyx*vec3(.1031,.11369,.13787));
        p+=dot(p,p.yzx+19.19);
        return fract((p.x+p.y)*p.z);
      }
      float noiseValue(vec2 q){
        vec2 a=floor(q),b=fract(q);
        b=b*b*(3.-2.*b);
        return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),mix(hash(a+vec2(0,1)),hash(a+1.),b.x),b.y);
      }
      // 单个像素覆盖多个纹理单元时回归平均颜色，避免远处沙纹在转动时闪烁。
      float paint(vec2 q){
        vec2 span=fwidth(q);
        return mix(noiseValue(q),.5,smoothstep(.38,1.55,max(span.x,span.y)));
      }
      void main(){
        vec2 p=site.xz;
        vec3 n=normalize(slope);
        float speck=paint(p*4.25+site.y), strand=paint(p*vec2(.8,2.4)+site.y*.6);
        float grain=paint(p*12.+site.y*3.);
        float fleck=paint(p*.3)+.42*strand+.2*speck;
        float h=site.y+.45*(fleck-.8);
        float light=dot(n,normalize(vec3(-55.,72.,34.)));
        vec3 meadow=mix(vec3(.12,.35,.28),vec3(.69,.79,.33),smoothstep(.14,1.51,fleck));
        meadow=mix(meadow,vec3(.20,.41,.34),smoothstep(6.,29.,h)*.51);
        float ledges=paint(vec2(p.x*.65+p.y*.37,site.y*1.33))+.24*speck+.06*strand;
        vec3 rock=mix(vec3(.51,.40,.37), vec3(.92,.80,.64),.32*fleck+.48*ledges);
        vec3 upper=mix(rock,meadow,smoothstep(.50,.80,n.y+.22*(fleck-.9)));
        vec3 sand=mix(vec3(.85,.66,.43),vec3(1.,.924,.683),.24+.62*fleck);
        float dry=smoothstep(tide-.08,tide+.42,site.y+.054*strand);
        sand=mix(vec3(.771,.592,.399)+strand*.07,sand,dry);
        sand=mix(sand,vec3(.59,.45,.35)+.16*fleck,marsh*.96);
        float pulse=smoothstep(.014,.26,deposit.x)*(.55+.38*strand);
        sand=mix(sand,mix(vec3(1.,.801,.45),vec3(.65,.51,.35),marsh),pulse);
        float shingle=deposit.y*smoothstep(-.25,.45,site.y+.19*speck)*(1.-smoothstep(1.49,1.83,site.y));
        sand=mix(sand,mix(vec3(.45,.386,.331),vec3(.859,.736,.61),.65*grain+.35*speck),shingle);
        float vegetation=max(smoothstep(1.15,2.47,h),1.-smoothstep(.63,.85,n.y));
        float contactShadow=texture2D(contact,(p+vec2(80.,8.))/vec2(18.,20.)).r;
        vec3 col=mix(sand,upper,vegetation*(1.-deposit.y*(1.-smoothstep(1.58,2.15,h))));
        col*=1.-.46*contactShadow*deposit.y;
        col*=.66+.21*smoothstep(-.12,.11,light)+.095*smoothstep(.4,.51,light)+.06*light;
        col+=vec3(-.052,.012,.125)*(1.-smoothstep(-.1,.56,light));
        col*=1.+.075*(grain-.5)+.07*(speck-.5);
        col=mix(col,col*vec3(.50,.67,.79)+vec3(.013,.007,.035),shade);
        // 只在开放岸段薄薄漫上滩面。陡砾滩的上冲高程大于缓沙滩，回落后留下湿痕。
        if(site.y<tide+1.8 && exposure>.01){
          float a=.5*angle,k=inversesqrt(1.+a*a);
          float phase=.54*(p.y-a*p.x)*k+.85*sin((p.x+a*p.y)*k*.14+1.);
          float cycle=fract((clock*1.29+phase)/6.2831853+.084);
          float up=smoothstep(0.,.44,cycle)*(1.-smoothstep(.48,1.,cycle));
          float reach=(.25+.98*deposit.y)*exposure;
          float margin=site.y-tide-(.045+up*reach*(.87+.24*fleck));
          float wet=1.-smoothstep(.0,.15,site.y-tide-reach);
          float wash=1.-smoothstep(-.06,.025,margin);
          float foam=1.-smoothstep(.0,.045+reach*.079,abs(margin));
          col*=1.-.11*wet*exposure;
          col=mix(col,vec3(.61,.846,.773),wash*exposure*(.38+.15*strand));
          col=mix(col,vec3(1.,1.,.957),exposure*foam*(.31+.51*strand));
        }
        float air=length(cameraPosition-site)*.0029;
        gl_FragColor=vec4(mix(col,vec3(.65,.84,.92),1.-exp(-air*air)),1.);
      }
    `
  })
}

// 细网格覆盖滩面与岛岸，远处逐步放宽。海底和水面共用顶点，岸线始终是两者的真实交线。
function axis(lo:number,hi:number,step:number) {
  const points:number[]=[]
  for(let v=lo;v<=hi;v+=step)points.push(v)
  for(let j=1;j<=55;j++){
    const extra=step*j+.12*j*j
    points.unshift(lo-extra)
    points.push(hi+extra)
  }
  return points
}
export function makeTerrain(scene:THREE.Scene) {
  const xs=axis(-80,80,dx),zs=axis(-24,36,dz)
  const nx=xs.length,nz=zs.length,count=nx*nz
  const coords=new Float32Array(count*3),masks=new Float32Array(count*3)
  const sediment=new THREE.BufferAttribute(new Float32Array(count*2),2).setUsage(THREE.DynamicDrawUsage)
  const normals=new Float32Array(count*3),ix=new Uint32Array((nx-1)*(nz-1)*6)
  const dynamic:{i:number;sample:Sample}[]=[]
  for(let r=0;r<nz;r++)for(let j=0;j<nx;j++){
    const i=r*nx+j, k=i*3,x=xs[j]!,z=zs[r]!
    coords[k]=x;coords[k+2]=z
    if(x>-89&&x<71&&z>=-26&&z<33){
      const sample=survey(x,z)
      masks[k]=sample.shelter;masks[k+1]=sample.mud;masks[k+2]=sample.swash
      dynamic.push({i,sample})
      coords[k+1]=sample.base
    }else coords[k+1]=substrate(x,z)
    if(r<nz-1&&j<nx-1)ix.set([i,i+nx,i+1,i+1,i+nx,i+nx+1],(r*(nx-1)+j)*6)
  }
  // 树木和灯塔固定不动，预先烘焙地面阴影，不随时间轴反复绘制阴影贴图。
  const shadows=new Float32Array(count)
  const matrix=new THREE.Matrix4()
  function imprint(x:number,z:number,r:number,darkness:number) {
    const iy=Math.round((z+24)/.375)+55,ix=Math.round((x+80)/.5)+55
    const extent=Math.ceil(r/.375)
    for(let row=iy-extent;row<=iy+extent;row++)for(let col=ix-extent;col<=ix+extent;col++){
      const d=((xs[col]!-x)**2+(zs[row]!-z)**2)/(r*r)
      if(d<1)shadows[row*nx+col]=Math.max(shadows[row*nx+col]!,darkness*(1-d*d))
    }
  }
  scene.traverse(obj=>{
    if(!(obj instanceof THREE.InstancedMesh))return
    for(let j=0;j<obj.count;j++){
      obj.getMatrixAt(j,matrix)
      const e=matrix.elements,x=e[12],z=e[14],h=e[5]
      if(x< -80||x>80||z< -24||z>36)continue
      imprint(x+.38*h,z-.24*h,.69*h+.14,.77)
    }
  })
  for(let i=0;i<14;i++)imprint(45+i*.31,24-i*.18,1.24-i*.026,.84)
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('occlusion',new THREE.BufferAttribute(shadows,1))
  const position=new THREE.BufferAttribute(coords,3).setUsage(THREE.DynamicDrawUsage)
  const normal=new THREE.BufferAttribute(normals,3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position',position)
  geometry.setAttribute('normal',normal)
  geometry.setAttribute('coastMask',new THREE.BufferAttribute(masks,3))
  geometry.setAttribute('sediment',sediment)
  geometry.setIndex(new THREE.BufferAttribute(ix,1))
  function updateNormal(i:number) {
    const k=i*3
    if(i<nx||i>=count-nx||i%nx===0||i%nx===nx-1){normals[k+1]=1;return}
    const dx=(coords[k-2]!-coords[k+4]!)/(coords[k+3]!-coords[k-3]!)
    const dz=(coords[k+1-3*nx]!-coords[k+1+3*nx]!)/(coords[k+2+3*nx]!-coords[k+2-3*nx]!)
    const inv=1/Math.sqrt(1+dx*dx+dz*dz)
    normals[k]=dx*inv;normals[k+1]=inv;normals[k+2]=dz*inv
  }
  for(let i=0;i<count;i++)updateNormal(i)
  const earth=landPaint(),sea=seaPaint()
  const land=new THREE.Mesh(geometry,earth),water=new THREE.Mesh(geometry,sea)
  land.name='基岩岸坡与沉积层';water.name='沿岸波浪与潮位'
  water.renderOrder=1
  scene.add(land,water)
  let last=''
  // 同一网格中的两个三角面分别插值，砂砾与标注都贴合正在生长的滩面。
  function surface(x:number,z:number){
    if(x< -80||x>80||z< -24||z>36)return substrate(x,z)
    const u=(x+80)/dx,v=(z+24)/dz
    const j=Math.floor(u),r=Math.floor(v),fx=u-j,fz=v-r
    const k=((r+55)*nx+j+55)*3+1
    const a=coords[k]!,b=coords[k+3]!,c=coords[k+nx*3]!,d=coords[k+nx*3+3]!
    return fx+fz<=1?a+(b-a)*fx+(c-a)*fz:d+(c-d)*(1-fx)+(b-d)*(1-fz)
  }
  const shingle=makeShingle(scene,surface)
  earth.uniforms.contact!.value=shingle.contact
  earth.addEventListener('dispose',()=>shingle.contact.dispose())
  return {
    surface,
    update(s:CoastState) {
      sea.uniforms.tide!.value=earth.uniforms.tide!.value=s.tide
      sea.uniforms.angle!.value=earth.uniforms.angle!.value=s.drift
      const key=[s.progress,s.beach,s.gravel,s.tongue,s.mouth,s.link,s.mud,s.offshore].join('/')
      if(key===last)return
      last=key
      for(const {i,sample} of dynamic){
        const y=height(sample,s)
        coords[i*3+1]=y
        sediment.setXY(i,Math.max(0,y-height(sample,s.earlier)),sample.gravelMask*s.gravel)
      }
      for(const p of dynamic)updateNormal(p.i)
      shingle.update(s.gravel,s.beach)
      sediment.needsUpdate=normal.needsUpdate=position.needsUpdate=true
    },
    tick(t:number) {sea.uniforms.clock!.value=earth.uniforms.clock!.value=t},
  }
}
