import * as T from 'three'
import type {VisualState} from './visual'
import {xs,zs,groundY,riverX,width,lakeGap,lakeDist,tribDist,rand,noise,smooth,iceX,glacier,snowLine} from './terrain'

const {floor,abs,sin,cos,min,max,hypot}=Math
type Patch=[number,number,number,number]
const plots:Patch[]=[[15,23,5,15],[23.5,34,5,15],[15.2,22.2,15.5,23.4],
  [15,22.2,23.9,34.9],[15,24.8,37.3,43],[25.1,34,37.3,43],[-26,-18,37.5,44]]
const developed=(x:number,z:number)=>x>14&&x<35&&z>4&&z<43.8||
  x> -27&&x< -16&&z>36&&z<44.7||abs(z-36)<1.5&&x>-27&&x<35

function farm(root:T.Group){
  const positions:number[]=[],colors:number[]=[],ix:number[]=[]
  const c=new T.Color()
  function patch(x0:number,x1:number,z0:number,z1:number,offset:number,tone:number){
    const nx=Math.ceil(x1-x0),nz=Math.ceil((z1-z0)*1.7),w=nx+1
    c.setHex(tone)
    for(let i=0;i<=nz;i++){
      for(let j=0;j<=nx;j++){
        const x=x0+(x1-x0)*j/nx,z=z0+(z1-z0)*i/nz,k=positions.length/3
        positions.push(x,groundY(x,z)+offset,z)
        colors.push(c.r,c.g,c.b)
        if(i&&j)ix.push(k-w-1,k-1,k,k-w-1,k,k-w)
      }
    }
  }
  const palette=[0xc5c657,0x83ac43,0xe1b757,0x9cc24c,0x78a55c,0xb8c865]
  for(const [index,[x0,x1,z0,z1]] of plots.entries()){
    const count=index%2?3:2
    for(let j=0;j<count;j++){
      const a=x0+(x1-x0)*j/count,b=x0+(x1-x0)*(j+1)/count
      const color=palette[(index*5+j)%palette.length]!
      patch(a,b-.16,z0,z1,.079,color)
      const shadow=new T.Color(color).multiplyScalar(.77).getHex()
      for(let x=a+.17;x<b-.31;x+=.41)patch(x,x+.087,z0+.09,z1-.13,.096,shadow)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(ix);geo.computeVertexNormals()
  const mat=new T.MeshLambertMaterial({vertexColors:true})
  const mesh=new T.Mesh(geo,mat)
  mesh.name='河谷田地与垄沟'
  root.add(mesh)
  const winter=new T.Color(0xd1b897),fall=new T.Color(0xffcf8a)
  return (s:VisualState,autumn:number)=>mat.color.setHex(0xffffff).lerp(fall,autumn).lerp(winter,s.snow)
}

function detail(root:T.Group,shade:Float32Array){
  let seed=114
  const random=()=>rand(++seed,131)
  const p=new T.Vector3(),q=new T.Quaternion(),s=new T.Vector3(),m=new T.Matrix4()
  const color=new T.Color(),Y=new T.Vector3(0,1,0)
  function batch(name:string,geo:T.BufferGeometry,count:number){
    const mesh=new T.InstancedMesh(geo,new T.MeshLambertMaterial(),count)
    mesh.name=name;mesh.count=0
    mesh.receiveShadow=true
    root.add(mesh)
    return (x:number,y:number,z:number,w:number,h:number,d:number,tone:number,a=0)=>{
      if(mesh.count>=count)return
      m.compose(p.set(x,y,z),q.setFromAxisAngle(Y,a),s.set(w,h,d))
      mesh.setMatrixAt(mesh.count,m)
      mesh.setColorAt(mesh.count++,color.setHex(tone))
    }
  }
  const box=batch('桥梁、乡道与山麓小镇',new T.BoxGeometry(),1600)
  const tri=new T.Shape()
  tri.moveTo(-.5,0);tri.lineTo(0,1);tri.lineTo(.5,0);tri.closePath()
  const ridge=batch('民居坡屋顶',new T.ExtrudeGeometry(tri,{depth:1,bevelEnabled:false}).translate(0,0,-.5).rotateY(Math.PI/2),28)
  for(const x of [24.3,30.4])for(let k=0;k<6;k++){
    if(k===4&&x<26)continue
    const z=17.35+3.09*k,y=groundY(x,z),w=2.2+random()*.74,h=1.62+.74*(random()>.46?1:0)
    const tile=random()>.55?0xad4933:0x455665
    box(x,y+.44*h-.08,z,w,h*1.17,2.1,k%3===0?0xffd5a0:0xfff6e9)
    box(x,y+h-.04,z,w+.25,.14,2.4,tile)
    ridge(x,y+h+.027,z,w+.23,.68,2.4,tile)
    box(x,y+h+.71,z,w+.24,.08,.09,0x6c5140)
    box(x,y+.53,z+1.06,.47,1.07,.056,0x774632)
    for(const dir of [-1,1]){
      box(x+dir*w*.32,y+.94,z+1.063,.55,.55,.066,0x355672)
      box(x+dir*w*.5,y+.88,z-.32,.08,.57,.85,0x3d5c6b)
      if(h>2)box(x+dir*w*.28,y+1.83,z+1.061,.84,.51,.046,0x406079)
    }
  }
  for(let k=15;k<=36;k++)box(27.55,groundY(27.55,k),k,1.64,.23,1.01,0xb4a383)
  for(let x=-27;x<=35;x++){
    if(x>=-12&&x<=13)continue
    const h=groundY(x,36)
    const approach=1-smooth(13,16,abs(x-.5))
    const rise=(6.46-h-.155)*approach
    box(x,h-.11+rise*.5,36,1.016,.53+rise,1.68,0xa99876)
  }
  box(.5,6.22,36,26.15,.39,1.94,0xb3ab92)
  box(.5,6.437,36,26.12,.077,1.72,0x736f68)
  for(const sign of [-1,1]){
    box(.5,6.73,36+.91*sign,26.16,.09,.08,0xf4e6c3)
    for(let i=-12;i<=13;i++)box(i,6.55,36+.91*sign,.076,.39,.079,0x894e36)
  }
  for(const x of [-8,-3,2,7,12]) {
    box(x,3.27,36,.45,5.76,1.05,0xabaa96)
    box(x,5.91,36,.69,.35,1.81,0xbebba8)
  }
  const boulder=batch('河滩卵石',new T.IcosahedronGeometry(1,0),2100)
  for(let i=0;i<2550;i++){
    const z=random()*107-37,x=riverX(z)+width(z)*(random()*2.58-1.29)
    if(tribDist(x,z)<1.8||lakeGap(x,z)<2.9)continue
    const r=.068+random()**4*.43
    const tint=[0x7d7764,0xc0a47f,0xbead90,0xa79c8b][i%4]!
    boulder(x,groundY(x,z)+r*.07,z,r*1.16,r*.62,r,tint,random()*6)
  }
  const ice=batch('冰川裂隙和冰塔',new T.DodecahedronGeometry(1),420)
  for(let j=0;j<390;j++){
    const z=-55-29*random(),x=iceX(z)+(random()-.5)*(9+(-53-z)*.42)
    if(glacier(x,z)<.55)continue
    const r=.36+random()*.84
    ice(x,groundY(x,z)+.14,z,r*.87,r*(.53+random()*.96),r*.66,j%3?0x99d3e9:0xe7f6fc,random()*.28)
  }
  const cols=xs.length
  for(let j=1;j<zs.length-1;j++)for(let i=1;i<cols-1;i++){
    const x=xs[i]!,z=zs[j]!
    if(abs(z-35.28)<1.11&&abs(x)<13.6)shade[j*cols+i]=.65
    if(abs(z-24.18)<9.6&&(abs(x-24.99)<1.6||abs(x-31.1)<1.62))shade[j*cols+i]=.43
  }
}


// Relief texture for leaf clusters. Luminance across the rounded branches
// changes with the view direction. The silhouette is cut out without blending.
function leaves(){
  const n=96,w=n*2,bits=new Uint8Array(4*w*w),surface=new Float32Array(w*w)
  let seed=18
  const random=()=>rand(++seed,442)
  for(let species=0;species<4;species++){
    const ox=n*(species%2),oy=n*floor(species/2)
    function lobe(cx:number,cy:number,cz:number,r:number){
      for(let y=max(0,floor(cy-r));y<min(n,cy+r);y++)for(let x=max(0,floor(cx-r));x<min(n,cx+r);x++){
        const dx=(x-cx)/r,dy=(y-cy)/r,d=1-dx*dx-dy*dy
        if(d<0)continue
        const h=Math.sqrt(d),z=cz+r*h
        const k=(oy+y)*w+ox+x
        if(z<surface[k]!)continue
        surface[k]=z
        bits[4*k]=min(255,max(0,128+52*dx+1.29*(x-48)))
        bits[4*k+1]=min(255,max(0,128+66*dy+1.04*(y-48)))
        bits[4*k+2]=min(255,43+77*h+2.14*z+random()*24)
        bits[4*k+3]=255
      }
    }
    lobe(48,45,4,29)
    for(let j=0;j<44;j++){
      const a=j*2.391+random()*.39
      const reach=Math.sqrt(j/44)
      const x=48+32*sin(a)*reach,y=48+33*cos(a)*reach
      const z=7+16*Math.sqrt(1-reach*reach)+random()*6
      const r=6.1+random()*6.6
      lobe(x,y,z,r)
      for(let k=0;k<66;k++){
        const b=random()*6.28,d=Math.sqrt(random())
        lobe(x+r*d*sin(b),y+r*d*cos(b),z+r*Math.sqrt(1-d*d)-.9,.71+random()*2.3)
      }
    }
  }
  const map=new T.DataTexture(bits,w,w)
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

function woods(root:T.Group,shade:Float32Array){
  const origins:number[]=[],form:number[]=[],colors:number[]=[]
  const tone=new T.Color(),bright=new T.Color(0x9eae4b),dark=new T.Color(0x124b39)
  let seed=754
  const random=()=>rand(++seed,51)
  const cols=xs.length
  for(let j=1;j<zs.length-1;j++)for(let i=1;i<cols-1;i++){
    if(abs(xs[i]!)>123||abs(zs[j]!)>108)continue
    if(random()>.57)continue
    const x=xs[i]!+random()*.52-.26,z=zs[j]!+random()*.52-.26
    const elevation=groundY(x,z)
    if(elevation>32||developed(x,z)||abs(x-riverX(z))<width(z)*1.26)continue
    if(z< -51&&glacier(x+Math.sign(iceX(z)-x),z)>0)continue
    if(tribDist(x,z)<2.45||lakeGap(x,z)<3.44||lakeDist(x,z)<1.19)continue
    const density=noise(x*.151,z*.12)*.57+noise(x*.071,z*.061)*.43
    if(random()>smooth(.31,.66,density)*(1-smooth(23,33,elevation)))continue
    const slope=hypot(groundY(x+.45,z)-groundY(x-.45,z),groundY(x,z+.45)-groundY(x,z-.45))
    if(slope>1.63)continue
    const span=min(1.98,(xs[i+1]!-xs[i-1]!+zs[j+1]!-zs[j-1]!)*.25)
    const r=(.34+random()*.55)*(.72+.52*span),h=r*(1.1+random()*.73)
    const fir=smooth(7,26,elevation)*.91
    origins.push(x,elevation+h*.71,z)
    form.push(r*(1.14-fir*.19),h*(.91+fir*.12),floor(random()*4),fir)
    tone.copy(dark).lerp(bright,(.17+random()*.82)*(1-fir*.72))
    tone.multiplyScalar(.69+.53*random())
    colors.push(tone.r,tone.g,tone.b)
    const col=j*cols+i
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
      const k=col+a+b*cols
      shade[k]=max(shade[k]!,.92-.44*hypot(a-.46,b+.51))
    }
  }
  const geo=new T.InstancedBufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  geo.setIndex([0,1,2,0,2,3])
  geo.setAttribute('basePoint',new T.InstancedBufferAttribute(new Float32Array(origins),3))
  geo.setAttribute('form',new T.InstancedBufferAttribute(new Float32Array(form),4))
  geo.setAttribute('leaves',new T.InstancedBufferAttribute(new Float32Array(colors),3))
  geo.instanceCount=origins.length/3
  const atlas=leaves()
  const mat=new T.ShaderMaterial({
    fog:true,alphaToCoverage:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),atlas:{value:atlas},season:{value:0},frost:{value:0},snowline:{value:41}},
    vertexShader:`
      attribute vec3 basePoint,leaves;
      attribute vec4 form;
      varying vec2 lookup;
      varying vec3 sun;
      varying vec3 hue;
      varying float snow;
      uniform float season,frost,snowline;
      #include <fog_pars_vertex>
      void main(){
        vec4 mvPosition=modelViewMatrix*vec4(basePoint,1.);
        mvPosition.xy+=position.xy*form.xy;
        lookup=(vec2(mod(form.z,2.),floor(form.z*.5))+.5+position.xy*.489)*.5;
        sun=mat3(viewMatrix)*normalize(vec3(-55.,95.,65.));
        vec3 fall=mix(vec3(.42,.075,.019),vec3(.86,.53,.048),.095+form.z*.28);
        hue=mix(leaves,fall,season*(.84-.69*form.w));
        hue=mix(hue,vec3(.141,.119,.069),frost*(1.-form.w)*.74);
        snow=smoothstep(-3.,6.,basePoint.y-snowline);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      uniform sampler2D atlas;
      varying vec2 lookup;
      varying vec3 sun;
      varying vec3 hue;
      varying float snow;
      #include <fog_pars_fragment>
      void main(){
        vec4 l=texture2D(atlas,lookup);
        if(l.a<.36)discard;
        l.rgb/=l.a;
        vec2 n=l.rg*2.-1.;
        vec3 N=vec3(n,sqrt(max(.0,1.-dot(n,n))));
        float direct=max(dot(N,sun),0.);
        vec3 color=mix(hue,vec3(.71,.866,.936),snow*smoothstep(.37,.79,l.b+.31*n.y));
        color*= (.34+direct*.99)*(.23+l.b);
        color+=vec3(.027,.021,.006)*direct;
        gl_FragColor=vec4(color,smoothstep(.36,.87,l.a));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  mat.addEventListener('dispose',()=>atlas.dispose())
  const mesh=new T.Mesh(geo,mat)
  mesh.frustumCulled=false;mesh.name='山地针阔混交林'
  root.add(mesh)
  return (s:VisualState,autumn:number)=>{
    mat.uniforms.season!.value=autumn
    mat.uniforms.frost!.value=s.snow
    mat.uniforms.snowline!.value=snowLine(s.snow)
  }
}
export function makeLife(root:T.Group,shade:Float32Array){
  const plots=farm(root),tree=woods(root,shade)
  detail(root,shade)
  return (state:VisualState,autumn:number,_spring:number)=>{
    tree(state,autumn)
    plots(state,autumn)
  }
}

