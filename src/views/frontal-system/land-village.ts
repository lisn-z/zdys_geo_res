import * as T from 'three'
import { hash,smooth,fbm,mix } from '@/components/common/landform-lab/math'
import { branchGeometry,broadleafMaterial } from '@/components/common/landform-lab/broadleaf'
import { ground,axis,span,route,stations } from './land-valley'
const {sin,cos,hypot,max,min,abs,PI}=Math
export type Shadow=(x:number,z:number,rx:number,rz:number,darkness:number)=>void

function batch(root:T.Group,geometry:T.BufferGeometry,material:T.Material){
  const matrices:T.Matrix4[]=[],colors:T.Color[]=[]
  const dummy=new T.Object3D()
  function put(x:number,y:number,z:number,w:number,h:number,d:number,color:number|string,yaw=0,pitch=0,roll=0){
    dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.set(pitch,yaw,roll,'YXZ')
    dummy.updateMatrix()
    matrices.push(dummy.matrix.clone());colors.push(new T.Color(color))
  }
  function pack(){
    const mesh=new T.InstancedMesh(geometry,material,matrices.length)
    for(let i=0;i<matrices.length;i++){
      mesh.setMatrixAt(i,matrices[i]!)
      mesh.setColorAt(i,colors[i]!)
    }
    mesh.computeBoundingSphere()
    root.add(mesh)
  }
  return {put,pack}
}

function gable(){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute([-.5,-.5,-.5,.5,-.5,-.5,.5,-.5,.5,-.5,-.5,.5,-.5,.5,0,.5,.5,0],3))
  geo.setIndex([0,1,2,0,2,3,0,4,5,0,5,1,2,5,4,2,4,3,0,3,4,1,5,2])
  const flat=geo.toNonIndexed();flat.computeVertexNormals()
  geo.dispose()
  return flat
}

export function village(root:T.Group,shade:Shadow,path:(x:number,z:number,radius:number,strength?:number)=>void){
  const mat=new T.MeshLambertMaterial()
  const cubes=batch(root,new T.BoxGeometry(),mat)
  const tiles=new T.MeshLambertMaterial()
  tiles.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 tile;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntile=position.xy*vec2(21.,9.);')
    shader.fragmentShader='varying vec2 tile;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float row=fract(tile.y);
      float groove=sin(6.28*tile.x);
      float strength=1.-smoothstep(.23,1.2,length(fwidth(tile)));
      float value=.17*groove-.2*smoothstep(.83,.999,row)+.045*sin(tile.x+.3*tile.y);
      diffuseColor.rgb*=1.+strength*value;
    `)
  }
  const roofs=batch(root,gable(),tiles)
  const panes=new T.MeshLambertMaterial()
  panes.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 frame;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nframe=position.xy;')
    shader.fragmentShader='varying vec2 frame;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 a=abs(frame);
      float edge=max(a.x,a.y);
      vec3 wood=vec3(.17,.072,.03);
      vec3 glass=vec3(.023,.081,.11)*(1.+frame.y*.96);
      glass+=.24*vec3(.15,.34,.43)*smoothstep(.06,.12,abs(frame.x+frame.y*.54));
      float slats=min(a.x,abs(frame.y-.07));
      vec3 c=mix(glass,vec3(.69,.56,.41),1.-smoothstep(.017,.038,slats));
      c=mix(c,wood,smoothstep(.376,.407,edge));
      diffuseColor.rgb=mix(c,diffuseColor.rgb,smoothstep(.10,.35,length(fwidth(frame))));
    `)
  }
  const windows=batch(root,new T.BoxGeometry(),panes)
  const poles=batch(root,new T.CylinderGeometry(.43,.5,1,7),mat)
  const trees=batch(root,new T.CylinderGeometry(.25,.5,1,5),mat)
  const boulders=batch(root,new T.DodecahedronGeometry(1),mat)
  const spires=batch(root,new T.ConeGeometry(.74,1,4).rotateY(PI*.25),mat)
  const leaf=broadleafMaterial()
  const canopies=[0,1,2].map(n=>batch(root,branchGeometry(n),leaf))
  const box=cubes.put,post=poles.put
  let seed=69487
  const r=()=>hash(++seed)
  const town:{x:number;z:number;r:number}[]=[]
  function house(x:number,z:number,turn:number,w:number,h:number,d:number,tower=false){
    const y=ground(x,z),tint=tower?0xf2dbad:r()<.45?0xffefcd:0xe8e6cd
    const wood=0x735044,roof=tower?0x385c69:[0xb3482d,0xd86d38,0x546878,0x913c2c,0xb14823][Math.floor(r()*5)]!
    const base=y-.44
    const cx=cos(turn),sx=sin(turn)
    function part(a:number,b:number,c:number,u:number,v:number,f:number,ink:number){
      box(x+cx*a+sx*c,y+b,z-sx*a+cx*c,u,v,f,ink,turn)
    }
    box(x,base+.26,z,w+.11,.52,d+.12,0x7a7461,turn)
    part(0,h*.5-.02,0,w,h+.04,d,tint)
    part(0,h-.036,0,w+.16,.15,d+.21,wood)
    if(tower){
      part(0,h+.13,0,w+.32,.15,d+.33,0xc69354)
      spires.put(x,y+h+1.93,z,w+.47,3.66,d+.47,roof,turn)
      post(x,y+h+3.9,z,.057,.91,.057,0xcb9347)
    }else{
      const rise=d*.38
      roofs.put(x,y+h+rise*.5,z,w+.3,rise,d+.34,roof,turn)
      part(0,h+rise,0,w+.36,.089,.095,wood)
      if(r()<.62)part(-w*.29,h+.55,-d*.2,.24,1.18,.23,0xa16444)
    }
    for(const side of [-1,1]){
      const f=d*.5*side
      for(let i=0;i<(tower?3:h>2.35?2:1);i++){
        for(const a of [-w*.29,w*.29]){
          const b=(tower?h-1.1-1.5*i:.87+1.05*i)
          windows.put(x+cx*a+sx*f,y+b,z-sx*a+cx*f,.455,tower?.75:.55,.062,0x34474b,turn)
          if(!tower&&side===1&&z>-12){
            for(const dir of [-1,1])part(a+dir*.277,b,f,.094,.53,.075,roof)
          }
          part(a,b-.253,f,.47,.063,.096,wood)
        }
      }
      part(0,.52,f,.46,1.03,.066,wood)
      if(!tower&&side===1&&z>-12){
        part(0,1.13,f+.098,.65,.066,.31,wood)
        part(0,.08,f+.14,.66,.11,.32,0xbda17e)
        part(.17,.55,f+.044,.044,.044,.05,0xf3b969)
        for(const dir of [-1,1])part(dir*(w*.5-.065),h*.5,f,.082,h,.049,wood)
        if(h>2.35)part(0,h*.52,f,w,.085,.049,wood)
      }
      part(w*.5*side,1,0,.055,.51,.42,0x42565c)
    }
    shade(x+.3*h,z-.21*h,w*1.04,d*1.22,.71)
    shade(x,z,w*.8,d*.96,.58)
    if(!tower){
      const street=route(x,0)+Math.min(0,Math.round((z-route(x,0))/4.72+.49)*4.72)
      for(let b=0;b<=20;b++)path(x,mix(z,street,b/20),.33,.8)
    }
    town.push({x,z,r:hypot(w,d)*.5+.33})
  }

  // Two routes across the basin. Side rails, stream piers and deck stations all
  // use the same samples so the bridges remain continuous around the bends.
  for(const road of [0,1]){
    const f=(x:number)=>route(x,road)
    let center=axis(f(-18))
    for(let k=0;k<5;k++)center=axis(f(center))
    const width=road?1.52:2.1
    const y=(x:number)=>mix(ground(x,f(x))+.124,1.12+.2*cos(.17*(x-center)),smooth(14,9,abs(x-center)))
    for(let j=-1150;j<=1150;j++){
      const x=j*.11
      if(abs(x-center)>10)path(x,f(x),width*.565,smooth(120,94,abs(x)))
    }
    const n=432
    const strip=new T.PlaneGeometry(1,1,n,1)
    const pos=strip.getAttribute('position')
    for(let k=0;k<=n;k++){
      const x=(k-n/2)*.46,z=f(x),a=y(x)
      for(const side of [0,1]){
        const row=k+(n+1)*side
        const t=z+(side-.5)*width
        const bank=ground(x,t)+.086
        const deck=mix(bank,a,smooth(15,9,abs(x-center)))
        pos.setXYZ(row,x,deck,t)
      }
      if(k===n)continue
      const d=.46,b=x+d*.5,y2=y(x+d),z2=f(x+d),yaw=-Math.atan2(z2-z,d)
      const dist=hypot(d,z2-z),h=(a+y2)*.5,mz=(z+z2)*.5
      const slope=Math.atan2(y2-a,dist)
      if(abs(x-center)>14)continue
      box(b,h-.166,mz,dist+.023,.306,width-.013,0x8a8574,yaw,0,slope)
      for(const side of [-1,1]){
        const edge=side*(width*.5-.08)
        box(b,h+.04,mz+edge,dist+.029,.12,.125,0xdfcdb3,yaw,0,slope)
        box(b,h+.51,mz+edge,dist+.029,.065,.074,0x75513b,yaw,0,slope)
        if(!(k%2))post(x,a+.26,z+edge,.09,.59,.09,0x654838)
      }
      if(!(k%8)){
        box(x,a*.5-1.5,z,.44,3+a,width*.78,0x847667,yaw)
        box(x,a-.46,z,.68,.34,width*.96,0xb29773,yaw)
      }
    }
    // Clip the deck to the crossing. Beyond both abutments the road is painted onto the sampled surface.
    const first=Math.floor((center-13.6)/.46)+n/2
    strip.setDrawRange(first*6,60*6)
    strip.computeVertexNormals()
    const band=new T.Mesh(strip,new T.MeshLambertMaterial({color:road?0xd2b581:0xc2ac8d,side:T.DoubleSide}))
    band.name='cross-valley-road-'+road
    root.add(band)
  }
  for(const mid of stations){
    for(let j=1;j<=4;j++){
      for(let tick=-150;tick<=150;tick++){
        const x=mid+.1*tick,z=route(x,0)-4.72*j-1.21
        if(abs(x-axis(z))>span(z)+3)path(x,z,.62,.78)
      }
    }
    const lane=mid+2.19
    for(let j=-287;j<=290;j++)path(lane,j*.10,.57,.83)
    for(let j=0;j<=82;j++)path(mid-2.35+.064*j,-1.91,.22,.82)
    const off=mid===0?7:mid===38?-9:-8
    house(mid+off,-16.7,0,1.59,mid===0?6.7:4.9,1.55,true)
    for(let iz=0;iz<5;iz++)for(let ix=-3;ix<=3;ix++){
      const x=mid+ix*4.5+1.2*(r()-.5)
      const side=iz===0?1:-1
      const z=route(x,0)+side*(3.46+max(0,iz-1)*4.85)+.84*(r()-.5)
      if(iz===0&&abs(x-mid)<4||r()<.21||abs(x-axis(z))<span(z)+4)continue
      if(town.some(q=>hypot(q.x-x,q.z-z)<q.r+1.94))continue
      house(x,z,.17*(r()-.5)-Math.atan2(route(x+.5,0)-route(x-.5,0),1),2.3+1.4*r(),r()<.42?2.64:1.65,1.9+.72*r())
    }
  }
  const tones=[0xa6ba4d,0x6c9d43,0x679043,0xd0c037,0x77aa49,0x457c54,0x428465,0x518940]
  function tree(x:number,z:number,height:number){
    const y=ground(x,z)
    const rad=height*(.29+.13*r())
    const turn=PI*2*r(),color=tones[Math.floor(r()*tones.length)]!
    trees.put(x,y+.19*height,z,.053*height,height*.74,.051*height,0x644837,turn)
    canopies[Math.floor(r()*3)]!.put(x,y+.26*height,z,rad,height*.77,rad,color,turn)
    if(height>2.1&&abs(x)<65&&abs(z)<41){
      for(let j=0;j<4;j++){
        const a=turn+1.57*j
        const ox=rad*.43*cos(a),oz=rad*.43*sin(a)
        canopies[j%3]!.put(x+ox,y+(.39+.054*sin(a))*height,z+oz,rad*.68,.5*height,rad*.68,color,a+.94)
      }
    }
    shade(x+.21*height,z-.12*height,rad*1.4,rad,.49)
  }
  for(const site of stations){
    for(let i=0;i<50;i++){
      const x=site+(r()-.5)*32,z=-32+r()*29
      if(abs(x-axis(z))<span(z)+3||abs(x-site-2.19)<1||abs(x-site)<4||abs(z-route(x,0))<1.83||town.some(q=>hypot(q.x-x,q.z-z)<q.r+.29))continue
      tree(x,z,2.36+2.71*r())
    }
    for(const side of [-1,1]){
      const a=side===-1?-2.5:1.53
      for(let j=0;j<7;j++){
        const x=site+a,z=-3+j*.76,y=ground(x,z)
        post(x,y+.21,z,.082,.53,.082,0x865537)
        if(j===6)continue
        const h=ground(x,z+.76),dy=h-y
        for(const level of [.195,.396])box(x,(y+h)*.5+level,z+.38,.051,.065,hypot(.78,dy),0xb67a43,0,-Math.atan2(dy,.76))
      }
    }
  }
  for(let i=0;i<6000;i++){
    const x=(r()-.5)*295,z=(r()-.61)*241,u=abs(x-axis(z))-span(z)
    if(u<2.5||stations.some(v=>abs(v-x)<5&&abs(z)<6))continue
    const dense=fbm(x*.06,z*.077)
    const nearRoad=min(abs(z-route(x,0)),abs(z-route(x,1)))
    if(nearRoad<1.82)continue
    const verge=nearRoad<2.7||u<4.75
    if(!verge&&dense<.42+.18*smooth(98,46,hypot(x,z))||town.some(q=>hypot(x-q.x,z-q.z)<q.r+.75))continue
    if(!verge&&abs(z)<34&&abs(x)<60&&r()<.67)continue
    if(stations.some(q=>abs(q+2.19-x)<.92&&abs(z)<30))continue
    const y=ground(x,z)
    if(abs(ground(x+.65,z)-y)>.82)continue
    tree(x,z,1.65+r()*(nearRoad<4?1.38:2.38))
  }
  for(let i=0;i<690;i++){
    const z=r()*144-80,x=axis(z)+(r()<.5?-1:1)*(span(z)+.66+1.37*r())
    const s=.06+.43*r()**2
    if(abs(z-route(x,0))<1.3||abs(z-route(x,1))<1.1)continue
    boulders.put(x,ground(x,z)-s*.29,z,s,s*.82,s*.74,r()<.5?0x867866:0xae996e,r()*PI)
  }
  for(const mesh of [cubes,roofs,windows,poles,trees,boulders,spires,...canopies])mesh.pack()
}
