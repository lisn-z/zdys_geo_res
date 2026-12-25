import * as T from 'three'

type Point = [number,number,number]
type Height = (x:number,z:number)=>number
const {abs,min,max,sin,floor}=Math
const {lerp}=T.MathUtils
const warm=0xe6dfca, white=0xf8f5e9, steel=0x506574, dark=0x35484d, cream=0xe4d3a6
const glass=0x235574, roof=0x387a91, gold=0xf4aa23, orange=0xdd5727, stone=0x92968b

// Fixed installations use a single coordinate system with the two lock walls.
// The bank mesh has a 1-unit grid close to the dam and a 2-unit grid past x=56.
export function works(root:T.Group,grade:Height){
  let seed=7919
  function rand(){seed=seed*16807%2147483647;return seed/2147483647}
  const terrain=(x:number,z:number)=>{
    const x0=x<56?floor(x):2*floor(x/2)
    const dx=x<56?1:2
    const f=(x-x0)/dx
    const z0=floor(z),g=z-z0
    const a=grade(x0,z0),b=grade(x0+dx,z0+1)
    return f>g ? (1-f)*a+g*b+(f-g)*grade(x0+dx,z0)
      : (1-g)*a+f*b+(g-f)*grade(x0,z0+1)
  }

  const vector=new T.Vector3(), midpoint=new T.Vector3(), dimensions=new T.Vector3()
  const yAxis=new T.Vector3(0,1,0), rotation=new T.Quaternion(), matrix=new T.Matrix4(), tint=new T.Color()
  function batch(geometry:T.BufferGeometry,n:number,name:string){
    const inst=new T.InstancedMesh(geometry,new T.MeshLambertMaterial({vertexColors:geometry.hasAttribute('color')}),n)
    inst.name=name
    inst.count=0
    inst.receiveShadow=true
    root.add(inst)
    return (x:number,y:number,z:number,w:number,h:number,d:number,c:number,q?:T.Quaternion)=>{
      if(inst.count>=n)throw Error(name+' 容量不足')
      matrix.compose(midpoint.set(x,y,z),q??rotation.identity(),dimensions.set(w,h,d))
      inst.setMatrixAt(inst.count,matrix)
      inst.setColorAt(inst.count++,tint.set(c))
    }
  }
  const box=batch(new T.BoxGeometry(),2200,'检修道路、排水支护和调度站')
  const beam=(a:Point,b:Point,s:number,c:number,d=s)=>{
    vector.set(b[0]-a[0],b[1]-a[1],b[2]-a[2])
    const len=vector.length()
    if(len<.0001)return
    rotation.setFromUnitVectors(yAxis,vector.normalize())
    box((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,s,len,d,c,rotation)
  }
  const crown=new T.IcosahedronGeometry(1,0)
  const p=crown.getAttribute('position')
  const leafColors:number[]=[]
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const r=1+.12*sin(9*x+5*z+4*y)
    p.setXYZ(i,x*r,y*r,z*r)
    const v=.86+.44*y
    leafColors.push(v,v,v)
  }
  crown.setAttribute('color',new T.Float32BufferAttribute(leafColors,3))
  crown.computeVertexNormals()
  const leaves=batch(crown,2300,'台地林带、灌木和护坡植物')
  const foliage=[0x3b7241,0x6e9743,0x407a52,0x558947,0x7d9d4e,0x467451,0x8ba64e]
  function tree(x:number,y:number,z:number,r:number,slender=false) {
    const c=foliage[floor(rand()*foliage.length)]!
    const w=slender?.51*r:r
    box(x,y+r*.21,z,.146*r,r*.81,.146*r,0x5c533b)
    leaves(x,y+r*(slender?1.24:.97),z,w,r*(slender?1.25:1.01),w*.94,c,rotation.setFromAxisAngle(yAxis,rand()*6))
    if(!slender){
      leaves(x+w*.45,y+r*.96,z-.14*r,.74*w,r*.76,.74*w,foliage[floor(rand()*6)]!)
      leaves(x-w*.36,y+r*1.15,z+.27*r,.81*w,r*.8,.81*w,c)
    }
  }
  function shrub(x:number,y:number,z:number,r:number){
    leaves(x,y+.21*r,z,r,.83*r,r*1.19,foliage[floor(rand()*foliage.length)]!,rotation.setFromAxisAngle(yAxis,rand()*5))
  }

  const vertices:number[]=[],colors:number[]=[]
  function face(a:Point,b:Point,c:Point,d:Point,hex:number,glow=1) {
    tint.set(hex).multiplyScalar(glow)
    const vertical=abs(d[1]-a[1])>.41&&abs(d[0]-a[0])<.5
    for(const point of [a,b,c,a,c,d]){
      // A soft dark edge where rainwater and soil collect below each bench.
      const tone=vertical&&(point===a||point===b)?.64:1
      vertices.push(...point);colors.push(tint.r*tone,tint.g*tone,tint.b*tone)
    }
  }
  type Profile=(z:number)=>number
  const berm=(near:number,far:number,z:number,top:Profile,c:number,bias=0,shade=1)=>{
    const a=top(z)+bias,b=top(z+1)+bias
    const l=min(near,far),r=max(near,far)
    face([l,a,z],[l,b,z+1],[r,b,z+1],[r,a,z],c,shade)
  }
  const wall=(x1:number,x2:number,z:number,base:Profile,crest:Profile,c:number,shade=1)=>{
    face([x1,base(z),z],[x1,base(z+1),z+1],[x2,crest(z+1),z+1],[x2,crest(z),z],c,shade)
  }
  const offset=(f:Profile,b:number):Profile=>z=>f(z)+b
  function bench(near:number,far:number,from:number,to:number,crest:Profile,foot:Profile,road=false,margin=false){
    const sign=Math.sign(far-near)
    const lip=near+sign*(margin?.021:road?.18:.34)
    const grass=margin?0x788d50:0x6e954e
    const a=offset(crest,.055),b=offset(crest,.107)
    const center=(lip+far)*.5
    for(let z=from;z<to;z++){
      const c=margin?0x7e8c85:road?0xaeb2ab:0x8a9b70
      wall(near,lip,z,foot,crest,c,.83+.15*rand())
      berm(lip,far,z,crest,road?0x696f70:grass,0,road?.95+.06*rand():.81+.31*rand())
      wall(lip-sign*.024,lip-sign*.024,z,offset(crest,-.125),a,0xdad6c4)
      berm(lip-sign*.024,lip+sign*.135,z,a,warm)
      if(!margin){
        wall(far,far,z,offset(crest,-2.5),crest,stone)
        if((z-from)%3===0){
          beam([near-sign*.04,foot(z),z],[lip-sign*.04,crest(z),z],.132,0xc5c4ae)
          if(!road&&z+3<=to) {
            const m=z+1.5
            const cy=lerp(crest(z+1),crest(z+2),.5)
            beam([near-sign*.045,foot(z),z],[lip-sign*.045,cy,m],.091,0xd3cfb5)
            beam([lip-sign*.045,cy,m],[near-sign*.045,foot(z+3),z+3],.091,0xd3cfb5)
          }
        }
      }
      if(road){
        for(const side of [1,-1]){
          const u=center+(abs(far-lip)*.5-.175)*side
          berm(u-.033,u+.033,z,crest,0xe2dec7,.029)
        }
        if(z%2===0)berm(center-.035,center+.035,z,crest,0xecc355,.029)
        if(z%3===0&&z+3<=to){
          const x=lip+sign*.065
          beam([x,b(z)+.19,z],[x,b(z+3)+.19,z+3],.045,steel)
          box(x,a(z)+.13,z,.065,.29,.065,warm)
        }
      }
    }
    for(const z of [from,to]){
      const y=crest(z),low=foot(z)
      face([near,low,z],[lip,y,z],[far,y,z],[far,low,z],stone)
      if(road){
        const inward=z<0?1:-1
        const end=z+inward*.48
        const width=abs(far-lip)
        box(center,y+.061,end,width,.134,.32,stone)
        box(center,y+.183,end,width,.142,.24,warm)
        for(const s of [-1,1]){
          const x=center+s*width*.416
          box(x,y+.357,end,.115,.568,.115,steel)
          box(x,y+.657,end,.148,.111,.154,gold)
        }
        for(let j=0;j<8;j++){
          const u=center+(j-3.5)*width*.104
          box(u,y+.455,end,.104*width,.161,.121,j%2?white:orange)
        }
        for(let j=0;j<4;j++){
          box(center,y+.048,z+inward*(1.29+.201*j),width*.715,.024,.096,cream)
        }
      }
    }
  }
  const right:Profile=z=>grade(55,z)+.14
  const left:Profile=z=>grade(41,z)+.14
  bench(54.035,55.21,-40,40,right,()=>-4.3,false,true)
  bench(41.965,40.9,-40,40,left,()=>-4.3,false,true)
  const east:Profile=z=>terrain(57,z)+.17
  const west:Profile=z=>max(grade(39,z),grade(40,z),grade(41,z))+.17
  bench(55.21,57,-40,40,east,right,true)
  bench(40.9,39,-40,40,west,left,true)
  const ridge:Profile=z=>terrain(66,z)+.18
  bench(64,66,-40,40,ridge,z=>terrain(64,z)-.05,true)

  // The benches support separate trees and shrubs. Uneven groups keep clear
  // working gaps in front of the ladders and below the inspection route.
  for (let i=0;i<3;i++){
    const edge=57+i*2
    const crest:Profile=z=>terrain(edge+2,z)+.18
    const base:Profile=z=>terrain(edge,z)+.14
    bench(edge,edge+2,-40,40,crest,base)
    for(let z=-39.5;z<39.7;z+=.6+rand()*.61){
      const x=edge+.82+.66*rand(),y=crest(z)
      if(sin(.47*z+i*.93)+rand()>.63)tree(x,y,z,.36+.29*rand(),i===1&&rand()<.6)
      else if(rand()>.19)shrub(x,y,z,.35+rand()*.22)
      if(rand()<.33)shrub(edge+.52,y,z+.34,.26+rand()*.23)
    }
  }
  for(let z=-39;z<39;z+=.62+rand()*.39){
    if(rand()<.84)shrub(54.69,right(z),z,.32+rand()*.19)
    if(rand()<.79)shrub(41.41,left(z),z,.32+rand()*.17)
    if(rand()<.4)tree(54.66,right(z),z,.42+rand()*.19,true)
    if(rand()<.32)tree(41.48,left(z),z,.44+rand()*.16,true)
    if(rand()<.83)shrub(63.51,terrain(63.51,z),z,.37+rand()*.24)
  }
  for(const [start,end] of [[-39,4],[18,36]] as const){
    const crest:Profile=z=>max(grade(37,z),grade(38,z))+.18
    bench(38.985,37,start,end,crest,west)
    for(let z=start+.66;z<end-.3;z+=.57+.82*rand()){
      const x=37.36+.68*rand()
      tree(x,crest(z),z,.47+.28*rand())
      if(rand()<.62)shrub(38.27,crest(z),z+.25,.32+rand()*.26)
    }
  }
  for(let i=0;i<570;i++){
    const x=66.62+rand()*6.57,z=-41+rand()*82,y=terrain(x,z)
    if((z>25&&z<39&&x<70.55)||(z<-28&&x<69.6))continue
    if(sin(z*.27+x*.36)<-.45&&rand()<.6)continue
    if(abs(terrain(x+.6,z)-y)>1.21)continue
    tree(x,y-.17,z,.43+rand()*.56,rand()<.22)
  }
  for(let i=0;i<167;i++){
    const x=35.26+rand()*1.42,z=-40.6+rand()*78.4
    if(z>-2.4&&z<18.73)continue
    const y=terrain(x,z)
    if(y<(z<0?13.9:4.2))continue
    tree(x,y-.11,z,.46+rand()*.57,rand()<.31)
  }
  function station(x:number,y:number,z:number,w:number,d:number,floors:number){
    const h=floors*.89+.31
    box(x,y+h/2,z,w,h,d,warm)
    box(x,y+.15,z,w+.09,.29,d+.09,0x7f8987)
    for(let i=0;i<floors;i++){
      const p=y+.67+.89*i
      for(const s of [-1,1]){
        box(x+s*w/2,p,z,.038,.435,d-.29,glass)
        box(x,p,z+s*d/2,w-.33,.435,.042,glass)
        for(let k=-2;k<=2;k++)box(x+s*w/2,p,z+k*d*.165,.08,.49,.072,white)
        for(let k=-1;k<=1;k++)box(x+k*w*.25,p,z+s*d/2,.071,.48,.074,white)
      }
      box(x,p+.337,z,w+.15,.109,d+.15,white)
    }
    box(x,y+h+.114,z,w+.34,.21,d+.31,roof)
    box(x,y+h+.247,z,w+.19,.069,d+.16,0x6796a2)
    for(const s of [-1,1]){
      box(x+s*w*.18,y+h+.412,z-.22*d,w*.26,.26,d*.2,white)
      for(let j=-2;j<=2;j++)box(x+s*w*.18,y+h+.55,z-.22*d+j*d*.032,w*.23,.027,d*.017,steel)
      box(x+s*.41,y+.51,z+.5*d+.31,.08,1.05,.08,white)
    }
    box(x,y+.441,z+d*.5,.72,.89,.118,steel)
    box(x,y+.99,z+d*.5+.22,1.19,.115,.72,roof)
    box(x,y+.072,z+d*.5+.22,1.04,.14,.65,stone)
    const a=x+w*.328
    box(a,y+h+1.025,z+.235*d,.084,1.55,.084,steel)
    for(let j=0;j<3;j++)box(a,y+h+1.16+.275*j,z+.235*d,.52-.114*j,.057,.047,white)
    box(a,y+h+1.862,z+.235*d,.112,.113,.112,orange)
  }
  function vehicle(x:number,y:number,z:number,c:number,direction:number){
    box(x,y+.154,z,.425,.133,.836,dark)
    box(x,y+.224,z,.453,.16,.884,c)
    box(x,y+.383,z+.243*direction,.433,.201,.31,glass)
    box(x,y+.498,z+.243*direction,.46,.058,.34,c)
    box(x,y+.363,z-.155*direction,.437,.164,.538,c)
    box(x,y+.461,z-.155*direction,.418,.047,.521,warm)
    for(const side of [-1,1]){
      for(const a of [-1,1])box(x+side*.211,y+.098,z+.253*a,.079,.17,.176,0x1f2f32)
      box(x+side*.139,y+.216,z+.445*direction,.101,.068,.046,cream)
    }
  }
  // The low service compound sits on the existing shelf above the power-house.
  box(37.02,6.938,10.04,3.94,1.065,8.03,stone)
  box(37.02,7.486,10.04,3.974,.094,8.044,0xb8b9ab)
  station(36.92,7.533,8.38,2.74,3.34,3)
  for(let k=0;k<4;k++){
    const x=35.616+k*.715
    box(x,7.555,12.8,.033,.037,1.67,white)
    if(k<3)vehicle(x+.345,7.533,12.69,k===1?gold:white,-1)
  }
  for(let k=0;k<10;k++)shrub(38.681,7.57,6.65+.46*k,.28)
  for(const z of [6.62,10.94,13.41])tree(35.36,7.54,z,.494,true)
  // At the upper road the operations offices occupy two widened landings.
  for(const z of [-34,32]){
    const h=max(...Array.from({length:9},(_,i)=>terrain(69.33,z+i-4)))+.27
    box(68.06,h-2.49,z,2.44,4.97,8.14,0x979f95)
    box(68.06,h+.055,z,2.54,.178,8.3,0xd3d4c5)
    station(68.06,h+.144,z-.77,1.94,4.78,z<0?2:3)
    for(let i=0;i<3;i++)shrub(67.26+i*.74,h+.159,z+3.58,.36)
    const base=ridge(z+2.95)
    const rise=h+.144-base
    for(let i=0;i<21;i++){
      const dy=rise*(i+1)/21
      box(66.42,base+dy/2,z+3.67-i*.266,.81,dy,.266,warm)
    }
    for(const s of [-1,1])beam([66.42+s*.366,base+.56,z+3.72],[66.42+s*.366,h+.51,z-1.73],.048,gold)
  }
  for(const [x,path] of [[56.21,east],[39.875,west],[65.11,ridge]] as const){
    for(let i=-36;i<=36;i+=8){
      const sign=x>44?1:-1, b=x+sign*.655
      const y=path(i)
      box(b,y+.838,i,.054,1.78,.054,steel)
      box(b,y+.19,i,.17,.38,.16,0x9a9c92)
      beam([b,y+1.64,i],[b-sign*.28,y+1.89,i],.055,steel)
      box(b-sign*.367,y+1.92,i,.309,.078,.137,white)
      if(rand()<.51&&abs(i)>4)vehicle(x-sign*.33,path(i-2)+.038,i-2,rand()<.54?white:gold,sign)
    }
  }

  // The strips share cross sections at integral rows of the terrain.
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.computeVertexNormals()
  const surface=new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
  surface.name='双线船闸两岸边坡与检修通道'
  surface.receiveShadow=true
  root.add(surface)
}

