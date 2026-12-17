import * as THREE from 'three'
import {bedPair,bedHeight,iceSurface,center,cirques,smooth,TARN,hash,mix,noise,retreatSnow,SECTION_Z,type State} from './model'
import {medialMoraine} from './moraine'
import {createCrevasseTexture,crevasseFunctions} from './ice-detail'

import {createPines,type BedSample} from './pines'
import {createAlpinePaint} from './alpine-paint'

export const iceFunctions = `
float sm(float a,float b,float v){float t=clamp((v-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
float axis(float z){return 145.*sin((z+180.)/830.)+60.*sin(z/470.);}
float valley(float z){return 160.+(1800.-clamp(z,-6500.,3300.))*.175;}
float sourceMeltFactor(float z){return .42+1.42*sm(-3750.,-3200.,z);}
float sourceTop(int i,float q,float erosion){float base=i==0?1005.:(i==1?1160.:1300.);float melt=i==0?230.*(1.-sqrt(q))*(sourceMeltFactor(-3300.)-1.)*sm(.78,1.,erosion):0.;return base+190.*(1.-erosion)+230.*sqrt(q)*(i==0?1.:sm(.025,.16,q))-melt;}
float trunk(float z,float q,float erosion){float a=315.*pow(q,.36),head=valley(-3300.)-65.+a;return valley(z)-65.+a+(sourceTop(0,q,erosion)-head)*(1.-sm(-3300.,-2100.,z));}
float snowLayer(vec2 p,float q,float erosion,float bed){
 if(q<=.00001)return bed-2.;float top=bed-2.;
 ${cirques.slice(0,3).map((c,i)=>`{vec2 origin=vec2(${c.x.toFixed(3)},${c.z.toFixed(3)}),d=(p-origin)/vec2(${c.rx.toFixed(1)},${c.rz.toFixed(1)});float r2=dot(d,d),amount=${i===0?'1.':'sm(.025,.16,q)'};if(r2<1.4&&amount>0.){float along=sourceTop(${i},q,erosion);${i===0?'if(p.y>origin.y)along=trunk(p.y,q,erosion);else along+=230.*(1.-sqrt(q))*(sourceMeltFactor(origin.y)-sourceMeltFactor(p.y))*sm(.78,1.,erosion);':`float bz=${i===1?'-2090.':'-1360.'};vec2 ab=vec2(axis(bz),bz)-origin;along=mix(along,trunk(bz,q,erosion),max(0.,dot(p-origin,ab)/dot(ab,ab)));`}top=max(top,bed-2.+max(0.,along-95.*r2-bed+2.)*(1.-sm(1.02,1.4,r2)));}}`).join('\n')}
 return top;
}
float iceSheet(vec2 p,float q,float erosion,float bed){
 if(q<=.00001)return bed-2.;
 float end=-3300.+(-3500.+5090.*pow(clamp(q,0.,1.32),.48)+3300.)*sm(.06,.30,q);
 float d=abs(p.x-axis(p.y)),w=470.+50.*sin(p.y/900.),a=315.*pow(q,.36);
 float h=bed-2.,snout=end-120.*pow(d/w,2.)+26.*sin(p.x*.016+q*3.)+12.*sin(p.x*.041);
 if(d<w&&p.y<snout&&p.y>=-3300.){float envelope=trunk(p.y,q,erosion)-a*pow(d/w,2.);float contact=(1.-sm(snout-650.,snout,p.y))*(1.-sm(w-95.,w,d));h=bed-2.+max(0.,envelope-bed+2.)*contact;
  float bridge=sm(1000.,1210.,p.y)*sm(1430.,1485.,snout)*(1.-sm(snout-99.,snout,p.y))*(1.-sm(175.,305.,d));
  float sill=35.+145.*(1.-erosion);
  h+=max(0.,envelope-(a-sill)*(1.-contact)-h)*bridge;
 }
 for(int i=0;i<2;i++){
  vec2 start=i==0?vec2(-1160.,-2380.):vec2(1130.,-3320.);
  float bz=i==0?-1360.:-2090.;vec2 endPoint=vec2(axis(bz),bz),ab=endPoint-start;
  float t=dot(p-start,ab)/dot(ab,ab),dist=length(p-mix(start,endPoint,clamp(t,0.,1.)));
  float advance=1.26*sm(.12,.62,q),width=260.*(1.-.58*sm(.65,1.,t));
  if(t<0.||t>1.||t>=advance||dist>=width)continue;
  float envelope=mix(sourceTop(i==0?2:1,q,erosion),trunk(bz,q,erosion),t)-230.*sqrt(q)*pow(dist/width,2.);
  float contact=(1.-sm(advance-.22,advance,t))*(1.-sm(width*.68,width,dist));h=max(h,bed-2.+max(0.,envelope-bed+2.)*contact);
 }
 return h;
}
float surface(vec2 p,float q,float erosion,float bed){float relief=(3.+1.4*sin(p.x*.032+p.y*.009)+.9*sin(p.x*.014-p.y*.026))*(1.-sm(.12,.4,q))*sm(.8,1.,erosion);return max(iceSheet(p,q,erosion,bed),snowLayer(p,q,erosion,bed))-relief;}
`

export function createGlacialTerrain(renderer:THREE.WebGLRenderer) {
  const root=new THREE.Group(),geometries:THREE.BufferGeometry[]=[],materials:THREE.Material[]=[],textures:THREE.Texture[]=[]
  const erosion={value:0},deposit={value:0},iceAmount={value:0},cut={value:0},time={value:0},remnantSnow={value:0}
  const medialBand={value:new THREE.Vector3(0,0,0)}
  const crevasses=createCrevasseTexture();textures.push(crevasses)
  // One continuous world-space snow field, with broad connected patches and
  // irregular smaller edges. No periodic sine stripes or per-triangle masks.
  const snowPixels=new Uint8Array(256*256*4)
  for(let z=0;z<256;z++)for(let x=0;x<256;x++){
    const broad=noise(x/40+3.7,z/40+9.1),medium=noise(x/19+17.3,z/19+5.8),fine=noise(x/8+41.2,z/8+27.6)
    const v=Math.round(255*(broad*.58+medium*.28+fine*.14));snowPixels.set([v,medium*255,fine*255,255],(z*256+x)*4)
  }
  const snowPatches=new THREE.DataTexture(snowPixels,256,256);snowPatches.wrapS=snowPatches.wrapT=THREE.MirroredRepeatWrapping;snowPatches.magFilter=THREE.LinearFilter;snowPatches.minFilter=THREE.LinearMipmapLinearFilter;snowPatches.generateMipmaps=true;snowPatches.needsUpdate=true;textures.push(snowPatches)
  let disposed=false,lastState:State={erosion:-1,deposit:-1,ice:-1},sectionOn=false
  // The local paint field doubles as the offline stipple if the study is absent.
  const rockTexture={value:snowPatches as THREE.Texture}
  new THREE.TextureLoader().load('/geo-resources-folder/images/alpine-rock-albedo.png',t=>{
    if(disposed){t.dispose();return}
    t.wrapS=t.wrapT=THREE.RepeatWrapping
    t.anisotropy=Math.min(2,renderer.capabilities.getMaxAnisotropy())
    textures.push(t);rockTexture.value=t
  },undefined,()=>{})

  // One triangulation along the entire ice/bed contact line, including the cut.
  // Ice draws only the indices of the trunk and the three accumulation basins.
  function coords(min:number,max:number,nearMin:number,nearMax:number,step:number) {
    const a:number[]=[]
    for(let p=min;p<max;){
      a.push(p)
      const d=Math.max(nearMin-p,p-nearMax)
      p+=d<=0?step:d<1500?64:d<3900?105:d<7000?200:480
    }
    a.push(max)
    return a
  }
  const landXs=coords(-17100,17100,-1730,1730,20)
  const landZs=Array.from(new Set([...coords(-17100,17100,-4190,2060,22),SECTION_Z])).sort((a,b)=>a-b)
  const nx=landXs.length,nz=landZs.length
  const pos=new THREE.BufferAttribute(new Float32Array(nx*nz*3),3)
  const bed=new THREE.BufferAttribute(new Float32Array(nx*nz*3),3)
  const light=new THREE.BufferAttribute(new Float32Array(nx*nz*4),4)
  const landIndex=new Uint32Array((nx-1)*(nz-1)*6),iceIndex:number[]=[]
  for(let j=0;j<nz;j++){
    const z=landZs[j]!,cx=center(z)
    for(let i=0;i<nx;i++){
      const x=landXs[i]!,a=j*nx+i
      const [start,end,till]=bedPair(x,z)
      pos.setXYZ(a,x,start,z)
      bed.setXYZ(a,start,end,till)
      if(i===nx-1||j===nz-1)continue
      const b=a+1,c=a+nx,d=c+1,k=(a-j)*6
      landIndex[k]=a;landIndex[k+1]=c;landIndex[k+2]=b
      landIndex[k+3]=b;landIndex[k+4]=c;landIndex[k+5]=d
      const branch=z< -1260&&(x<0?z> -3000&&x> -1690:x<1870)
      if(z>=-4160&&z<2360&&(Math.abs(x-cx)<(z< -2800?810:575)||branch))
        iceIndex.push(a,c,b,b,c,d)
    }
  }
  // Sample the sunward horizon once on both profiles. The channels interpolate
  // with erosion, so there are no per-frame shadow-map renders or uncut shadows.
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const a=j*nx+i,x=landXs[i]!,z=landZs[j]!
    const y0=bed.getX(a),y1=bed.getY(a)
    let s0=0,s1=0,k=j
    for(let n=2;n<i;n=Math.ceil(n*1.65)){
      const dx=x-landXs[i-n]!
      if(dx>2550)break
      while(k+1<nz&&landZs[k+1]!<z+dx*.43)k++
      const b=k*nx+i-n
      s0=Math.max(s0,(bed.getX(b)-y0)/(dx+16))
      s1=Math.max(s1,(bed.getY(b)-y1)/(dx+16))
    }
    // Local concavity holds an extra wash of blue in streambeds and couloirs.
    let c0=0,c1=0
    if(i>4&&j>4&&i<nx-4&&j<nz-4){
      const reach=landXs[i+4]!-landXs[i-4]!+landZs[j+4]!-landZs[j-4]!
      c0=(bed.getX(a+4)+bed.getX(a-4)+bed.getX(a+4*nx)+bed.getX(a-4*nx)-4*y0)/reach
      c1=(bed.getY(a+4)+bed.getY(a-4)+bed.getY(a+4*nx)+bed.getY(a-4*nx)-4*y1)/reach
    }
    light.setXYZW(a,1-smooth(.92,1.25,s0),1-smooth(.92,1.25,s1),smooth(.04,.48,c0),smooth(.04,.48,c1))
  }
  const landGeometry=new THREE.BufferGeometry(),iceGeometry=new THREE.BufferGeometry()
  landGeometry.setIndex(new THREE.BufferAttribute(landIndex,1));iceGeometry.setIndex(iceIndex)
  for(const g of [landGeometry,iceGeometry]){
    g.setAttribute('position',pos);g.setAttribute('aBed',bed);g.setAttribute('aLight',light);geometries.push(g)
  }
  landGeometry.computeVertexNormals()
  landGeometry.setAttribute('aOldNormal',landGeometry.getAttribute('normal').clone())
  for(let a=0;a<pos.count;a++)pos.setY(a,bed.getY(a)+bed.getZ(a))
  landGeometry.computeVertexNormals()
  for(let a=0;a<pos.count;a++)pos.setY(a,bed.getX(a))
  landGeometry.computeBoundingSphere()

  // Sample the two triangles of a cell directly to keep stones and roots in
  // contact, even along a steep face between analytic profile samples.
  function cell(axis:number[],v:number){
    let i=0,k=axis.length-1
    while(k-i>1){const mid=(i+k)>>1;if(axis[mid]!<=v)i=mid;else k=mid}
    return i
  }
  const sample:BedSample=(x,z)=>{
    const i=cell(landXs,x),j=cell(landZs,z)
    const u=(x-landXs[i]!)/(landXs[i+1]!-landXs[i]!),v=(z-landZs[j]!)/(landZs[j+1]!-landZs[j]!)
    const second=u+v>1,dx=second?1-u:u,dz=second?1-v:v
    const a=j*nx+i+(second?nx+1:0),b=a+(second?-1:1),c=a+(second?-nx:nx)
    return [
      bed.getX(a)*(1-dx-dz)+bed.getX(b)*dx+bed.getX(c)*dz,
      bed.getY(a)*(1-dx-dz)+bed.getY(b)*dx+bed.getY(c)*dz,
      bed.getZ(a)*(1-dx-dz)+bed.getZ(b)*dx+bed.getZ(c)*dz,
    ]
  }
  const pines=createPines(sample,erosion,cut)
  root.add(pines.object);textures.push(pines.wash);materials.push(pines.object.material);geometries.push(pines.object.geometry)
  const uniforms={gWood:{value:pines.wash},gErosion:erosion,gDeposit:deposit,gIce:iceAmount,gCut:cut,gTime:time,gRetreat:remnantSnow,
    gCrevasses:{value:crevasses},gRock:rockTexture,gSnowPatches:{value:snowPatches},gMedial:medialBand}
  const {rock,ice}=createAlpinePaint(uniforms,iceFunctions,crevasseFunctions)
  materials.push(rock,ice)
  const land=new THREE.Mesh(landGeometry,rock),glacier=new THREE.Mesh(iceGeometry,ice)
  glacier.frustumCulled=false
  root.add(land,glacier)

  // A solid transverse cut face sampled from the same bed and ice surface.
  const cross=new THREE.Group();cross.visible=false;root.add(cross)
  const capXs=landXs,capN=capXs.length-1,capRockG=new THREE.BufferGeometry(),capIceG=new THREE.BufferGeometry()
  for(const g of [capRockG,capIceG]){g.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(capN*18),3));geometries.push(g)}
  const capRockM=new THREE.MeshStandardMaterial({color:'#b89c84',roughness:1,side:THREE.DoubleSide})
  capRockM.onBeforeCompile=s=>{s.vertexShader='varying vec3 cp;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncp=position;');s.fragmentShader='varying vec3 cp;\n'+s.fragmentShader.replace('#include <map_fragment>','float stratum=cp.y*.023+sin(cp.x*.004)*1.3+sin(cp.x*.011)*.37;diffuseColor.rgb*=.72+.21*smoothstep(.17,.27,fract(stratum*.19))+.10*sin(stratum)+.04*sin(stratum*6.);')}
  const capIceM=new THREE.MeshStandardMaterial({color:'#57d2ec',roughness:.65,side:THREE.DoubleSide})
  capIceM.onBeforeCompile=s=>{s.vertexShader='varying float heightIce;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nheightIce=position.y;');s.fragmentShader='varying float heightIce;\n'+s.fragmentShader.replace('#include <map_fragment>','diffuseColor.rgb=mix(vec3(.027,.275,.539),vec3(.316,.854,.971),smoothstep(565.,961.,heightIce));')}
  materials.push(capRockM,capIceM);cross.add(new THREE.Mesh(capRockG,capRockM),new THREE.Mesh(capIceG,capIceM))
  const capPairs=capXs.map(x=>bedPair(x,SECTION_Z))
  function capUpdate(s:State){
    const rp=capRockG.getAttribute('position') as THREE.BufferAttribute,ip=capIceG.getAttribute('position') as THREE.BufferAttribute
    for(let i=0;i<capN;i++){
      const x=capXs[i]!,x2=capXs[i+1]!,a=capPairs[i]!,b=capPairs[i+1]!
      const y=mix(a[0],a[1],s.erosion)+a[2]*s.deposit,y2=mix(b[0],b[1],s.erosion)+b[2]*s.deposit
      const top=Math.max(y,iceSurface(x,SECTION_Z,s,y)),top2=Math.max(y2,iceSurface(x2,SECTION_Z,s,y2))
      const points=[[x,-950],[x2,-950],[x,y],[x,y],[x2,-950],[x2,y2]]
      const frozen=[[x,y],[x2,y2],[x,top],[x,top],[x2,y2],[x2,top2]]
      for(let k=0;k<6;k++){rp.setXYZ(i*6+k,points[k]![0]!,points[k]![1]!,SECTION_Z-.04);ip.setXYZ(i*6+k,frozen[k]![0]!,frozen[k]![1]!,SECTION_Z-.03)}
    }
    rp.needsUpdate=ip.needsUpdate=true;capRockG.computeVertexNormals();capIceG.computeVertexNormals();capRockG.computeBoundingSphere();capIceG.computeBoundingSphere()
  }

  const stoneG=new THREE.IcosahedronGeometry(1,0),stoneM=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.95});geometries.push(stoneG);materials.push(stoneM)
  const stoneCount=2620,stones=new THREE.InstancedMesh(stoneG,stoneM,stoneCount);stones.instanceMatrix.setUsage(THREE.DynamicDrawUsage);stones.frustumCulled=false;stones.receiveShadow=true;root.add(stones)
  const placements=Array.from({length:stoneCount},(_,i)=>{
    if(i>=2300){
      const angle=hash(i,22)*Math.PI*2,r=.68+hash(i,45)*.22
      const x=TARN.x+Math.cos(angle)*TARN.rx*r,z=TARN.z+Math.sin(angle)*TARN.rz*r
      const pair=sample(x,z)
      const slope=Math.hypot(sample(x+10,z)[1]-pair[1],sample(x,z+10)[1]-pair[1])
      const size=(2+hash(i,3)**3*13)*(1-smooth(7,14,slope))
      return {x,z,size,pair,seed:hash(i,2)}
    }
    const terminal=i<900,xOffset=(hash(i,9)-.5)*720
    const z=terminal?1590-.0026*xOffset*xOffset+(hash(i,13)-.5)*130:-1150+hash(i,13)*2500
    const x=terminal?center(1590)+xOffset:center(z)+(i%2===0?1:-1)*(345+(hash(i,9)-.5)*100)
    const size=1.9+hash(i,3)**3*14
    return {x,z,size,pair:sample(x,z),seed:hash(i,2)}
  })
  const dummy=new THREE.Object3D(),color=new THREE.Color()
  for(let i=0;i<stoneCount;i++)stones.setColorAt(i,color.setHSL(.075+hash(i,7)*.05,.105,.23+hash(i,8)*.24))
  function stonesUpdate(s:State){
    stones.visible=s.deposit>.001
    if(!stones.visible)return
    for(let i=0;i<stoneCount;i++){
      const a=placements[i]!,y=mix(a.pair[0],a.pair[1],s.erosion)+a.pair[2]*s.deposit,show=s.deposit>.001&&(!sectionOn||a.z<=SECTION_Z)
      dummy.position.set(a.x,y+a.size*.12*s.deposit,a.z);dummy.rotation.set(a.seed*2,a.seed*9,a.seed);dummy.scale.set(a.size*1.2,a.size*.7,a.size*.9).multiplyScalar(show?s.deposit:0);dummy.updateMatrix();stones.setMatrixAt(i,dummy.matrix)
    }stones.instanceMatrix.needsUpdate=true
  }

  // Sparse moving surface tracers illustrate direction, not a reverse-moving front.
  const flowCount=120,flowG=new THREE.BufferGeometry(),flowArray=new Float32Array(flowCount*6);flowG.setAttribute('position',new THREE.BufferAttribute(flowArray,3));geometries.push(flowG)
  const flowM=new THREE.LineBasicMaterial({color:'#f5ffff',transparent:true,opacity:.95,depthWrite:false});materials.push(flowM)
  const flows=new THREE.LineSegments(flowG,flowM);flows.frustumCulled=false;root.add(flows)
  const routeData=Array.from({length:flowCount},(_,i)=>({phase:hash(i,81),side:i<80?0:i<100?-1:1,across:(hash(i,19)-.5)*(i<80?490:90)}))
  let lastFlow=-1
  function flowUpdate(clock:number,s:State,on:boolean,changed:boolean){
    flows.visible=on&&s.ice>.14
    if(!flows.visible||clock-lastFlow<.04&&!changed)return
    lastFlow=clock
    for(let i=0;i<flowCount;i++){
      const r=routeData[i]!,phase=(r.phase+clock*.012)%1
      let z=-3300+phase*4800,z2=z+49,x=center(z)+r.across,x2=center(z2)+r.across
      if(r.side){const ax=r.side<0?-1160:1130,az=r.side<0?-2380:-3320,bz=r.side<0?-1360:-2090,bx=center(bz),dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz),t=.02+phase*.95,t2=Math.min(.995,t+32/length);x=mix(ax,bx,t)+r.across*dz/length;z=mix(az,bz,t)-r.across*dx/length;x2=mix(ax,bx,t2)+r.across*dz/length;z2=mix(az,bz,t2)-r.across*dx/length}
      const bed0=bedHeight(x,z,s),bed1=bedHeight(x2,z2,s)
      const h=iceSurface(x,z,s,bed0),h2=iceSurface(x2,z2,s,bed1)
      const visible=phase>.025&&phase<.96&&h>bed0+5&&h2>bed1+5&&h2<=h+.1&&(!sectionOn||z2<SECTION_Z)
      flowArray.set(visible?[x,h+2,z,x2,h2+2,z2]:[0,-200,0,0,-200,0],i*6)
    }(flowG.getAttribute('position') as THREE.BufferAttribute).needsUpdate=true
  }

  function update(s:State,section:boolean,clock:number,flow:boolean,physical=s){
    erosion.value=s.erosion;deposit.value=s.deposit;iceAmount.value=s.ice;cut.value=section?1:0;time.value=clock
    remnantSnow.value=retreatSnow(physical)
    const changed=s.erosion!==lastState.erosion||s.deposit!==lastState.deposit||s.ice!==lastState.ice||section!==sectionOn
    const cutChanged=sectionOn!==section
    sectionOn=section;cross.visible=section;glacier.visible=s.ice>.00001
    if(changed){const medial=medialMoraine(s);medialBand.value.set(medial.strength,medial.startZ,medial.endZ);if(section)capUpdate(s);if(s.erosion!==lastState.erosion||s.deposit!==lastState.deposit||cutChanged)stonesUpdate(s);lastState={...s}}
    flowUpdate(clock,s,flow,changed)
  }
  return {root,update,dispose(){disposed=true;geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());root.clear()}}
}

