import * as THREE from 'three'

const clamp=(v:number)=>Math.max(0,Math.min(1,v))
const hash=(i:number)=>{const n=Math.sin(i*127.1+19)*43758.5453;return n-Math.floor(n)}
export function createRunoffDemo(terrain:THREE.BufferGeometry,axis:number[],surface:(x:number,z:number)=>number,onSurfaceChange:()=>void=()=>{}){
  const root=new THREE.Group();root.visible=false
  const position=terrain.getAttribute('position') as THREE.BufferAttribute,n=axis.length
  let path:THREE.Vector3[]=[],age=0,active=false,lastCut=-1
  const affected:{index:number;original:number;depth:number}[]=[]
  const waterGeometry=new THREE.BufferGeometry()
  const mapCanvas=document.createElement('canvas');mapCanvas.width=mapCanvas.height=128
  const ctx=mapCanvas.getContext('2d')!,pixels=ctx.createImageData(128,128)
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){const k=(y*128+x)*4,v=128+40*Math.sin(y*Math.PI/8+Math.sin(x*Math.PI/32)*2)+18*Math.sin((x+y)*Math.PI/8);pixels.data[k]=pixels.data[k+1]=pixels.data[k+2]=v;pixels.data[k+3]=255}
  ctx.putImageData(pixels,0,0)
  const ripple=new THREE.CanvasTexture(mapCanvas);ripple.wrapS=ripple.wrapT=THREE.RepeatWrapping;ripple.repeat.set(2,18)
  const reflectionCanvas=document.createElement('canvas');reflectionCanvas.width=512;reflectionCanvas.height=256
  const reflectionContext=reflectionCanvas.getContext('2d')!,skyGradient=reflectionContext.createLinearGradient(0,0,0,256)
  skyGradient.addColorStop(0,'#63788e');skyGradient.addColorStop(.45,'#bdc7ce');skyGradient.addColorStop(.52,'#b5aa8c');skyGradient.addColorStop(1,'#524a3b');reflectionContext.fillStyle=skyGradient;reflectionContext.fillRect(0,0,512,256)
  const reflection=new THREE.CanvasTexture(reflectionCanvas);reflection.mapping=THREE.EquirectangularReflectionMapping;reflection.colorSpace=THREE.SRGBColorSpace
  const flowTime={value:0}
  const waterMaterial=new THREE.MeshPhysicalMaterial({color:'#6e776e',roughness:.17,metalness:0,clearcoat:.9,clearcoatRoughness:.1,envMap:reflection,envMapIntensity:1.2,transparent:true,opacity:.76,depthWrite:false,side:THREE.DoubleSide,bumpMap:ripple,bumpScale:.075})
  waterMaterial.onBeforeCompile=shader=>{
    shader.uniforms.flowTime=flowTime;shader.vertexShader='attribute float flowAmount;varying float vFlowAmount;varying vec2 vFlowUv;\n'+shader.vertexShader
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n vFlowUv=uv;vFlowAmount=flowAmount;')
    shader.fragmentShader='uniform float flowTime;varying float vFlowAmount;varying vec2 vFlowUv;\n'+shader.fragmentShader
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float rippleBand=pow(.5+.5*sin(vFlowUv.y*220.0-flowTime*8.0+sin(vFlowUv.x*17.0+vFlowUv.y*35.0)*1.8),16.0);
      float brokenFlow=smoothstep(.64,.93,.5+.5*sin(vFlowUv.y*53.0+vFlowUv.x*21.0-flowTime*1.3));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.66,.69,.64),rippleBand*brokenFlow*.32);
      diffuseColor.a*=vFlowAmount*smoothstep(0.0,.12,vFlowUv.x)*(1.0-smoothstep(.88,1.0,vFlowUv.x));
    `)
  }
  const water=new THREE.Mesh(waterGeometry,waterMaterial);water.frustumCulled=false;root.add(water)
  const rainPositions=new Float32Array(700*6),rainGeometry=new THREE.BufferGeometry();rainGeometry.setAttribute('position',new THREE.BufferAttribute(rainPositions,3))
  const rainMaterial=new THREE.LineBasicMaterial({color:'#bdc9c9',transparent:true,opacity:.35,depthWrite:false})
  const rain=new THREE.LineSegments(rainGeometry,rainMaterial);rain.frustumCulled=false;root.add(rain)
  const sedimentPositions=new Float32Array(280*3),sedimentAlpha=new Float32Array(280),sedimentGeometry=new THREE.BufferGeometry();sedimentGeometry.setAttribute('position',new THREE.BufferAttribute(sedimentPositions,3));sedimentGeometry.setAttribute('aSedimentAlpha',new THREE.BufferAttribute(sedimentAlpha,1))
  const sedimentMaterial=new THREE.PointsMaterial({color:'#594c39',size:.15,transparent:true,opacity:.8,depthWrite:false})
  sedimentMaterial.onBeforeCompile=s=>{
    s.vertexShader='attribute float aSedimentAlpha;varying float vSedimentAlpha;\n'+s.vertexShader
    s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvSedimentAlpha=aSedimentAlpha;')
    s.fragmentShader='varying float vSedimentAlpha;\n'+s.fragmentShader
    s.fragmentShader=s.fragmentShader.replace('#include <map_particle_fragment>',`#include <map_particle_fragment>
    float r=length(gl_PointCoord-.5);if(r>.5)discard;diffuseColor.a*=smoothstep(.5,.1,r)*vSedimentAlpha;`)}
  const sediment=new THREE.Points(sedimentGeometry,sedimentMaterial);sediment.frustumCulled=false;root.add(sediment)
  function dirty(){position.needsUpdate=true;terrain.computeVertexNormals();onSurfaceChange()}
  function end(){if(!active)return false;for(const v of affected)position.setY(v.index,v.original);affected.length=0;active=false;root.visible=false;dirty();return true}
  function trace(x:number,z:number){
    let y=surface(x,z);const points=[new THREE.Vector3(x,y,z)]
    for(let step=0;step<65;step++){
      let nx=x,nz=z,ny=y,drop=.004
      for(let d=0;d<24;d++){const angle=d*Math.PI/12,px=x+Math.cos(angle)*1.6,pz=z+Math.sin(angle)*1.6,py=surface(px,pz)
        if(y-py>drop&&surface((x+px)/2,(z+pz)/2)<=y+.001){nx=px;nz=pz;ny=py;drop=y-py}}
      if(nx===x&&nz===z)break
      x=nx;z=nz;y=ny;points.push(new THREE.Vector3(x,y,z))
    }
    return points
  }
  function withRockFace(points:THREE.Vector3[]){
    const start=points[0]!,upstream=[start.clone()];let x=start.x,z=start.z,y=start.y,gentle=0
    for(let step=0;step<85;step++){
      let best:THREE.Vector3|null=null,rise=.006
      for(let d=0;d<32;d++){const a=d*Math.PI/16,nx=x+Math.cos(a)*1.1,nz=z+Math.sin(a)*1.1,ny=surface(nx,nz)
        if(ny-y>rise&&surface((x+nx)/2,(z+nz)/2)>=y-.001){rise=ny-y;best=new THREE.Vector3(nx,ny,nz)}}
      if(!best)break
      upstream.push(best);x=best.x;z=best.z;y=best.y
      gentle=rise<.18?gentle+1:0
      if(y-start.y>12&&gentle>=3)break
    }
    if(y-start.y<10)return null
    const connected=upstream.reverse().concat(points.slice(1)),dense:THREE.Vector3[]=[]
    for(let i=0;i<connected.length-1;i++){
      const a=connected[i]!,b=connected[i+1]!,steps=Math.max(1,Math.ceil(a.distanceTo(b)/1.1))
      for(let k=0;k<steps;k++){const t=k/steps,nx=a.x+(b.x-a.x)*t,nz=a.z+(b.z-a.z)*t;dense.push(new THREE.Vector3(nx,surface(nx,nz),nz))}
    }
    dense.push(connected[connected.length-1]!.clone());return dense
  }
  function begin(){
    end();let quality=-Infinity
    for(let i=0;i<220;i++){const candidate=trace((hash(i+3)-.5)*460,(hash(i+95)-.5)*500),drop=candidate[0]!.y-candidate[candidate.length-1]!.y
      if(candidate.length<35||drop<5)continue
      let steepest=0;for(let j=1;j<candidate.length;j++)steepest=Math.max(steepest,(candidate[j-1]!.y-candidate[j]!.y)/1.6)
      if(steepest>1.15)continue
      let lit=0,samples=0
      for(let j=3;j<candidate.length-3;j+=6){const p=candidate[j]!;let sunlit=true
        for(let ray=1;ray<=18;ray++){const d=ray*5;if(surface(p.x-d*.73,p.z-d*.31)>p.y+d*.56+.4){sunlit=false;break}}
        samples++;if(sunlit)lit++
      }
      if(lit<samples*.65)continue
      const q=Math.min(drop,16)*2+candidate.length*.3+lit/samples*12
      if(q>quality){const connected=withRockFace(candidate);if(connected){quality=q;path=connected}}}
    if(quality===-Infinity)return null
    const minX=Math.min(...path.map(p=>p.x))-7,maxX=Math.max(...path.map(p=>p.x))+7,minZ=Math.min(...path.map(p=>p.z))-7,maxZ=Math.max(...path.map(p=>p.z))+7
    for(let iz=0;iz<n;iz++){const z=axis[iz]!;if(z<minZ||z>maxZ)continue
      for(let ix=0;ix<n;ix++){const x=axis[ix]!;if(x<minX||x>maxX)continue
        let distance=Infinity,along=0
        for(let j=0;j<path.length-1;j++){const a=path[j]!,b=path[j+1]!,dx=b.x-a.x,dz=b.z-a.z,t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz)),dist=Math.hypot(x-a.x-t*dx,z-a.z-t*dz)
          if(dist<distance){distance=dist;along=(j+t)/(path.length-1)}}
        const width=2+along*3.8
        if(distance<width){const index=iz*n+ix,depth=(1-(distance/width)**2)**2*(.25+along*2.8);affected.push({index,original:position.getY(index),depth})}
      }
    }
    age=0;active=true;lastCut=-1;root.visible=true
    const middle=path[Math.floor(path.length*.48)]!,ahead=path[Math.min(path.length-1,Math.floor(path.length*.65))]!,across=new THREE.Vector3(ahead.z-middle.z,0,middle.x-ahead.x).normalize()
    const target=middle.clone();let viewPosition=target.clone(),bestVisible=-Infinity
    for(const side of[-1,1]){
      const candidate=target.clone().addScaledVector(across,side*62).add(new THREE.Vector3(0,46,0));candidate.y=Math.max(candidate.y,surface(candidate.x,candidate.z)+25)
      let visible=0
      for(let k=4;k<path.length-4;k+=4){const p=path[k]!,ray=new THREE.Vector3();let clear=true
        for(let r=1;r<12;r++){ray.lerpVectors(p,candidate,r/12);if(ray.y<surface(ray.x,ray.z)+.2){clear=false;break}}
        if(clear)visible++
      }
      if(visible>bestVisible){bestVisible=visible;viewPosition=candidate}
    }
    return{target,position:viewPosition}
  }
  function updateWater(strength:number){
    const vertices:number[]=[],uv:number[]=[],indices:number[]=[],amounts:number[]=[],columns=7
    let previousLevel=Infinity
    for(let i=0;i<path.length;i++){
      const p=path[i]!,next=path[Math.min(i+1,path.length-1)]!,prev=path[Math.max(0,i-1)]!,dx=next.x-prev.x,dz=next.z-prev.z,len=Math.hypot(dx,dz)||1,ux=dz/len,uz=-dx/len
      const along=i/(path.length-1),arrival=clamp((age-2-along*5)/2),taper=clamp(along/.07)*clamp((1-along)/.06)
      const localStrength=strength*arrival,bed=surface(p.x,p.z),level=Math.min(bed+.035+localStrength*.17,previousLevel-.001);previousLevel=level
      const slope=Math.abs(next.y-prev.y)/len,maximumWidth=(slope>1?.28+along*.8:.22+Math.sqrt(along)*2)*Math.max(.1,taper)*Math.max(.08,localStrength)
      let left=.12,right=.12
      for(let d=.15;d<maximumWidth;d+=.15){if(surface(p.x-ux*d,p.z-uz*d)<level)left=d;else break}
      for(let d=.15;d<maximumWidth;d+=.15){if(surface(p.x+ux*d,p.z+uz*d)<level)right=d;else break}
      for(let j=0;j<columns;j++){
        const across=-left+(left+right)*j/(columns-1),x=p.x+ux*across,z=p.z+uz*across,wave=Math.sin(i*.57-age*5+j*.3)*.012*Math.sin(Math.PI*j/(columns-1))
        vertices.push(x,Math.max(bed+.01,level)+wave,z);uv.push(j/(columns-1),along);amounts.push(arrival*taper)
        if(i<path.length-1&&j<columns-1){const a=i*columns+j,b=a+columns;indices.push(a,b,a+1,a+1,b,b+1)}
      }
    }
    const existing=waterGeometry.getAttribute('position') as THREE.BufferAttribute|undefined
    if(existing&&existing.array.length===vertices.length){existing.array.set(vertices);existing.needsUpdate=true;const flow=waterGeometry.getAttribute('flowAmount') as THREE.BufferAttribute;flow.array.set(amounts);flow.needsUpdate=true}
    else{waterGeometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));waterGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));waterGeometry.setAttribute('flowAmount',new THREE.Float32BufferAttribute(amounts,1));waterGeometry.setIndex(indices)}
    waterGeometry.computeVertexNormals()
  }
  function update(dt:number,playing:boolean){
    if(!active||!playing)return false
    age+=dt;const erosion=clamp((age-3)/22),waterAmount=clamp((age-2)/3)*(1-clamp((age-29)/9)),rainAmount=1-clamp((age-22)/4)
    rain.visible=rainAmount>0;rainMaterial.opacity=.35*rainAmount;water.visible=sediment.visible=waterAmount>.02
    let changed=false
    if(Math.abs(erosion-lastCut)>.012||erosion===1&&lastCut!==1){for(const v of affected)position.setY(v.index,v.original-v.depth*erosion);dirty();lastCut=erosion;changed=true}
    if(water.visible){updateWater(waterAmount);waterMaterial.opacity=.76*waterAmount;ripple.offset.y=-age*.12;flowTime.value=age
      for(let i=0;i<280;i++){const index=(age*3+i*path.length/280)%(path.length-1),k=Math.floor(index),t=index-k,a=path[k]!,b=path[k+1]!,x=a.x+(b.x-a.x)*t+(hash(i)-.5)*.45,z=a.z+(b.z-a.z)*t
        const along=index/(path.length-1)
        sedimentAlpha[i]=clamp((age-2-along*5)/2)*clamp(along/.07)*clamp((1-along)/.06)
        sedimentPositions.set([x,surface(x,z)+.1,z],i*3)}sedimentGeometry.getAttribute('position').needsUpdate=true;sedimentGeometry.getAttribute('aSedimentAlpha').needsUpdate=true;sedimentMaterial.opacity=.7*waterAmount}
    if(rain.visible){const center=path[Math.floor(path.length*.5)]!
      for(let i=0;i<700;i++){const x=center.x+(hash(i+7)-.5)*170,z=center.z+(hash(i+83)-.5)*170,y=surface(x,z)+((hash(i+99)*50-age*30)%50+50)%50;rainPositions.set([x,y,z,x+.1,y+1.5,z],i*6)}rainGeometry.getAttribute('position').needsUpdate=true}
    return changed
  }
  return{root,begin,end,update,get complete(){return active&&age>=48},get wetness(){return active?clamp((age-1)/4)*(1-clamp((age-30)/18)):0},get wetCenter(){return path[Math.floor(path.length*.35)]??new THREE.Vector3()},annotationPoints(){return active?{source:path[0]!,middle:path[Math.floor(path.length*.48)]!,outlet:path[path.length-1]!,route:path,raining:age<26,flowing:age>2&&age<38}:null},diagnostics(){return{source:path[0]?.clone(),outlet:path[path.length-1]?.clone(),points:path.length}},dispose(){end();waterGeometry.dispose();waterMaterial.dispose();ripple.dispose();reflection.dispose();rainGeometry.dispose();rainMaterial.dispose();sedimentGeometry.dispose();sedimentMaterial.dispose()}}
}
