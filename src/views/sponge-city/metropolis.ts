import * as T from 'three'
import { districtObstacles } from './district'

type Point = [number,number]
type Obstacle = { x:number; z:number; halfX:number; halfZ:number; top:number; margin?:number }

const {abs,cos,sin,min,max,round,hypot,PI}=Math

// 以八层、八开间为一个循环。窗框、窗扇和玻璃反光共用一张有多级采样的立面贴图，
// 避免远景每扇窗都是独立面片，横向转动时也不会出现密集闪线。
function elevationMap(glass:boolean){
  const size=256
  const pixels=new Uint8Array(size*size*4)
  const wall=new T.Color(glass?'#d5f5ee':'#fffef5')
  const pane=new T.Color(),shine=new T.Color('#e8ffff')
  const blue=new T.Color(glass?'#5293a6':'#456b7e')
  const pale=new T.Color(glass?'#a9e2ea':'#9dcdd9')
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=4*(x+y*size),u=x%32,v=y%32
    const ax=x>>5,ay=y>>5
    const open=glass?u>1&&v>2:u>=5&&u<27&&v>=8&&v<26
    const tint=.36+.15*cos(ax*3+ay*7)+.14*sin(ax*7+ay*12)+.23*sin(2*PI*(y+2*x)/size)
    if(open){
      pane.copy(blue).lerp(pale,max(.02,tint+.19*v/32))
      if(!glass&&u===16)pane.lerp(wall,.65)
      if(v===(glass?3:8))pane.lerp(shine,.53)
      if(v>(glass?28:22))pane.multiplyScalar(.74)
    }else pane.copy(wall).multiplyScalar(v<3?.7:1)
    pane.convertLinearToSRGB()
    pixels[i]=round(255*pane.r)
    pixels[i+1]=round(255*pane.g)
    pixels[i+2]=round(255*pane.b)
    pixels[i+3]=255
  }
  const map=new T.DataTexture(pixels,size,size)
  map.colorSpace=T.SRGBColorSpace
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

class Facades {
  positions:number[]=[]
  uv:number[]=[]
  colors:number[]=[]
  indices:number[]=[]
  constructor(readonly glass:boolean){}

  // 轮廓沿俯视顺时针方向排列。上下轮廓可错开形成收分。
  tier(x:number,z:number,y:number,h:number,outline:Point[],color:number,taper=1){
    const tint=new T.Color(color)
    const floors=max(1,round(h/.98))
    for(let j=0;j<outline.length;j++){
      const [a,b]=outline[j]!,[c,d]=outline[(j+1)%outline.length]!
      const base=this.positions.length/3
      this.positions.push(x+a,y,z+b,x+c,y,z+d,x+c*taper,y+h,z+d*taper,x+a*taper,y+h,z+b*taper)
      // 沿立面退晕，街谷处更冷、顶端更明亮。
      for(const f of [0,0,1,1]){
        const l=.70+.28*min(1,(y+h*f)*.14)+.08*f
        this.colors.push(tint.r*l,tint.g*l,tint.b*min(1.1,l+.06))
      }
      const cols=max(1,round(hypot(c-a,d-b)/(this.glass?.95:1.24)))
      this.uv.push(0,0,cols/8,0,cols/8,floors/8,0,floors/8)
      this.indices.push(base,base+2,base+1,base,base+3,base+2)
    }
  }

  mount(root:T.Group){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    const walls=new T.Mesh(g,new T.MeshLambertMaterial({map:elevationMap(this.glass),vertexColors:true}))
    walls.name=this.glass?'天际线 · 玻璃幕墙':'街区 · 住宅与公共建筑'
    walls.castShadow=walls.receiveShadow=true
    root.add(walls)
  }
}

// 分批绘制，不给每幢楼、每棵树分配独立材质。
function instances(root:T.Group,name:string,shape:T.BufferGeometry,shadow=true){
  const matrices:number[]=[],colors:number[]=[]
  const obj=new T.Object3D(),tint=new T.Color()
  return {
    put(x:number,y:number,z:number,w:number,h:number,d:number,c:number,turn=0){
      obj.position.set(x,y+h*.5,z)
      obj.scale.set(w,h,d)
      obj.rotation.y=turn
      obj.updateMatrix()
      obj.matrix.toArray(matrices,matrices.length)
      tint.setHex(c).toArray(colors,colors.length)
    },
    mount(){
      const m=new T.MeshLambertMaterial({vertexColors:!!shape.getAttribute('color')})
      if(shape instanceof T.PlaneGeometry){
        m.polygonOffset=true
        m.polygonOffsetFactor=-1
        m.polygonOffsetUnits=-1
      }
      const batch=new T.InstancedMesh(shape,m,matrices.length/16)
      batch.name=name
      batch.castShadow=shadow
      batch.receiveShadow=true
      batch.instanceMatrix.array.set(matrices)
      batch.instanceColor=new T.InstancedBufferAttribute(new Float32Array(colors),3)
      root.add(batch)
    },
  }
}

function foliage(){
  const g=new T.IcosahedronGeometry(.5)
  const pos=g.getAttribute('position')
  const colors:number[]=[]
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
    const light=.77+y*.92+.12*sin(x*12+z*19)
    colors.push(light*(1+.36*y),light,light*(1-.35*y))
    pos.setXYZ(i,x*(1-.21*y),y,z*(1-.18*y))
  }
  return g
}

function pitchedRoof(){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([
    -.5,-.5,-.5,  .5,-.5,-.5,  .5,-.5,.5,  -.5,-.5,.5,  -.25,.5,0,  .25,.5,0,
  ],3))
  g.setIndex([0,4,5, 0,5,1, 1,5,2, 2,5,4, 2,4,3, 3,4,0])
  const flat=g.toNonIndexed()
  flat.computeVertexNormals()
  g.dispose()
  return flat
}

function distantHills(root:T.Group){
  const h=(x:number,z:number)=>{
    const t=max(0,min(1,(hypot(x,z)-153)/105))
    const bank=min(1,max(0,(z<30?30-z:z-51)/54))
    const hills=21+7*cos(x*.048+sin(z*.039)*1.8)+9*sin(z*.086)+5*cos(.13*x+.09*z)
      +5*abs(sin(.18*z+cos(.17*x)))+4*abs(sin(.32*x+.17*z))
    return bank*t*t*(3-2*t)*hills
  }
  for(const side of [-1,1]){
    const g=new T.PlaneGeometry(820,410,84,42)
    g.rotateX(-PI/2)
    g.translate(0,0,side<0?-175:256)
    const p=g.getAttribute('position'),colors:number[]=[]
    const pine=new T.Color('#60968c'),fern=new T.Color('#becd75'),paint=new T.Color()
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i),y=h(x,z)
      p.setY(i,y-.28)
      paint.copy(pine).lerp(fern,.22+.11*sin(.17*x)*cos(.12*z)+.35*min(1,y/44))
      colors.push(paint.r,paint.g,paint.b)
    }
    // 核心街区下不留远山底片，给下凹绿地、调蓄池和管廊让出可见空间。
    const outside:number[]=[]
    const ix=g.index!.array
    for(let i=0;i<ix.length;i+=3){
      const a=ix[i]!,b=ix[i+1]!,c=ix[i+2]!
      if(hypot(p.getX(a),p.getZ(a))>120)outside.push(a,b,c)
    }
    g.setIndex(outside)
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.computeVertexNormals()
    const ridge=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true}))
    ridge.name='远郊 · 河谷山岭'
    root.add(ridge)
  }
  return h
}

// 城区中间的六个汇水地块和跨河桥由主场景建模。背景道路沿相同轴线穿过边界。
export function buildMetropolis(root:T.Group){
  let seed=23089
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const pick=(a:number[])=>a[Math.floor(random()*a.length)]!
  const hills=distantHills(root)
  const glass=new Facades(true),stone=new Facades(false)
  const blocks=instances(root,'城区 · 台基与屋顶',new T.BoxGeometry())
  const surface=instances(root,'城区 · 路网与树池',new T.BoxGeometry(),false)
  const paint=instances(root,'道路 · 车道线与人行横道',new T.PlaneGeometry().rotateX(-PI/2),false)
  const roofs=instances(root,'街区 · 陶瓦坡顶',pitchedRoof())
  const shrubs=instances(root,'滨江公园与行道树',foliage())
  const discs=instances(root,'地标 · 弧形檐口',new T.CylinderGeometry(.5,.5,1,16))
  const box=blocks.put,slab=surface.put
  const towers:Obstacle[]=[...districtObstacles]
  const asphalt=0x61717a,ivory=0xfff4d8,paving=0xd8ceb3,cream=0xfff9e6
  const greens=[0x77b76a,0x548f58,0x8fbf55,0xb6ce53,0x539d69]
  const plains=[0xa3c863,0xb9cd77,0x9ac063,0x96bf68]
  const homes=[0xf6efdf,0xffe0b7,0xffefc8,0xf5f6ec,0xf2d7c0]
  const ocean=[0x96dbeb,0xade2e2,0xa5cce5,0xc2e9e6,0xfffcde]
  const facade=(x:number,z:number,w:number,d:number,h:number,y:number,tint:number,blue=false)=>{
    const faces=blue?glass:stone
    const a=w*.5,b=d*.5
    faces.tier(x,z,y,h,[[-a,-b],[a,-b],[a,b],[-a,b]],tint)
  }
  function tree(x:number,z:number,h:number,y=.12){
    const l=h*.40,r=h*.72
    const tint=pick(greens)
    box(x,y,z,h*.064,l+.15,h*.064,0x786c50)
    shrubs.put(x,y+l*.76,z,r,h*.67,r*.91,tint,random()*PI)
    if(hypot(x,z)<105){
      const theta=random()*PI
      const a=cos(theta)*r*.28,b=sin(theta)*r*.28
      shrubs.put(x+a,y+l*.89,z+b,r*.71,h*.51,r*.74,tint,theta)
      shrubs.put(x-a,y+l*.65,z-b,r*.71,h*.49,r*.67,tint,theta+1.2)
    }
  }
  function car(x:number,z:number,across:boolean){
    const c=pick([0xf0bb58,0xfdedd9,0x44859a,0xd4674f,0x56758b,0xf6f0da])
    const t=across?PI/2:0
    box(x,.041,z,.58,.24,1.26,c,t)
    box(x,.278,z,.52,.17,.75,0x344e5f,t)
    box(x,.44,z,.5,.043,.66,c,t)
  }

  const xs=[-246,-188,-143,-104,-71,-42,-14,14,42,74,113,152,197,250]
  const north=[-254,-201,-158,-122,-88,-56,-30,0,27]
  const south=[54,79,105,139,178,226,274]
  // 沥青平面止于河岸，靠近桥台时只铺桥宽范围，桥侧保留步道。
  slab(0,-.52,-146.5,504,.55,227,asphalt)
  // 四个近景街区分别封底。这里仅保留街区外沿及交叉口，不能用一整张
  // 沥青面盖住下穿坡道、地铁楼梯和下凹绿地。
  for(const side of [-1,1]){
    const outer=side<0?68.4:71.4
    slab(side*(252+outer)/2,-.52,-1.5,252-outer,.55,63,asphalt)
    for(const [a,b] of [[-33,-27.4],[-2.6,2.6],[24.4,30]] as const)
      slab(side*(45+outer)/2,-.52,(a+b)/2,outer-45,.55,b-a,asphalt)
  }
  slab(0,-.52,164,504,.55,226,asphalt)
  for(const [x,w] of [[-149,208],[0,78],[149,208]] as const){
    slab(x,0,51.22,w,.1,.44,paving)
  }
  for(const side of [-1,1])slab(side*148.5,0,29.8,207,.1,.4,paving)
  function lane(start:number,end:number,cross:number,across:boolean){
    if(end<=start)return
    const stripe=(along:number,offset:number,long:number,wide:number,c:number)=>{
      if(across)paint.put(along,.041,cross+offset,long,.001,wide,c)
      else paint.put(cross+offset,.041,along,wide,.001,long,c)
    }
    const length=end-start,middle=(start+end)*.5
    const near=hypot(middle,cross)<116
    stripe(middle,0,length,.07,0xffde8c)
    if(!near)return
    for(const dir of [-1,1]){
      stripe(middle,dir*2.37,length,.056,ivory)
      for(let t=start+1.7;t<end-1.45;t+=2.55)stripe(t,dir*1.18,1.04,.06,ivory)
      if(length>7){
        const a=middle+dir*(length/2-.70)
        for(let j=-5;j<=5;j++)stripe(a,j*.425,.82,.23,ivory)
        if(random()>.24){
          const pos=start+2.4+(length-4.8)*random()
          const off=cross+dir*(random()>.4?.62:1.78)
          if(across)car(pos,off,true)
          else car(off,pos,false)
        }
      }
    }
  }
  for(const rows of [north,south]){
    for(const x of xs)for(let r=1;r<rows.length;r++){
      const a=rows[r-1]!,b=rows[r]!
      if(abs(x)<45&&a>=-30&&b<=27||abs(x)>158||abs(a)>176)continue
      if(x===-71&&a===-30){
        lane(a+2.66,-17,x,false)
        lane(-13,b-2.66,x,false)
        continue
      }
      lane(a+2.66,b===-30&&abs(x)<45?-33:b-2.66,x,false)
    }
    for(const z of rows)for(let i=1;i<xs.length;i++){
      const a=xs[i-1]!,b=xs[i]!
      if(z>=-30&&z<=27&&a>=-42&&b<=42||abs(a)>164||abs(z)>174)continue
      if(a===-71&&(z===-30||z===0)){
        lane(a+2.66,-59.3,z,true)
        lane(-54.1,-45,z,true)
        continue
      }
      lane(z>=-30&&z<=27&&a===42?45:a+2.66,z>=-30&&z<=27&&b===-42?-45:b-2.66,z,true)
    }
  }

  function building(x:number,z:number,w:number,d:number,h:number){
    const blue=h>15||random()<.28
    const tone=blue?pick(ocean):pick(homes)
    const top=h+.12
    const nearby=hypot(x,z)<118
    const cap=blue?0xe3ebe0:pick([0xdd8764,0xe6dfc5,0x97c6bd,0xd7dace,0xffedc2])
    facade(x,z,w,d,h,.12,tone,blue)
    box(x,top,z,w+.23,.18,d+.23,cap)
    const vents=nearby&&random()<.86
    const gabled=!blue&&(cap===0xdd8764||cap===0x97c6bd)
    if(gabled)roofs.put(x,top+.175,z,w+.22,min(1.5,d*.115),d+.21,cap===0xdd8764?0xe88157:0x50a7a0)
    else if(vents){
      box(x+w*.12,top+.18,z,w*.39,.57,d*.52,0xefe8cf)
      box(x+w*.12,top+.75,z,w*.41,.09,d*.54,cap)
      box(x-w*.28,top+.18,z-d*.17,w*.24,.16,d*.21,0x506e75)
    }
    // 低层门厅、檐篷与沿街入口。
    if(nearby){
      const frontage=z+d*.5
      const wide=min(w*.54,3.42)
      const towerBase=blue&&h>13
      const gate=frontage+(towerBase?.49:.07)
      const entry=towerBase?1.54:1.04
      box(x,.12,gate,wide*.58,entry,.23,0x264c61)
      box(x,.12,gate+.121,.08,entry,.06,0xdce9d9)
      box(x,entry+.12,gate+.22,wide,.105,.98,blue?cream:0xd8984f)
      for(const u of [-1,1])box(x+u*wide*.36,.12,gate+.43,.14,entry,.14,ivory)
      for(const u of [-1,1])box(x+u*w*.32,.12,gate+.27,w*.18,.32,.54,0x628e40)
      slab(x,.12,gate+.66,wide*.89,.023,1.44,0xede2c7)
    }
    if(nearby&&h>7){
      const interval=blue?5.5:3.6
      const story=h/max(1,round(h/.98))
      for(let j=round(interval);j<h/story;j+=round(interval))box(x,story*j+.12,z,w+.2,.14,d+.2,cream)
      if(blue){
        for(const u of [-1,1])for(const v of [-1,1])
          box(x+u*(w-.06)/2,.12,z+v*(d-.06)/2,.23,h,.23,ivory)
        if(h>13){
          const band=max(1.2,h*.12)
          box(x,.14,z,w+1.02,band,d+.78,0xebecdf)
          box(x,.46,z,w+1.1,band-.59,d+.82,0x518199)
          box(x,band+.13,z,w+1.33,.19,d+1.21,cream)
          if(w>6)for(let j=-1;j<=1;j++){
            const dx=w*.28*j
            box(x+dx,.14,z+d*.5,.19,h+.39,.66,0xd9f3ed)
          }
        }
      }else if(w>6){
        const shade=pick([0x418f86,0xce704d,0xe7ac53])
        for(let j=2;j<h/story;j+=2)for(const u of [-1,1]){
          box(x+u*.29*w,.12+j*story,z+d*.5+.19,w*.23,.09,.52,shade)
          box(x+u*.29*w,.19+j*story,z+d*.5+.4,w*.23,.26,.09,cream)
        }
      }
    }
    towers.push({x,z,halfX:w/2,halfZ:d/2,top:top+(gabled?1.68:vents?.84:.18)})
  }

  // 柔和的收分与错落露台让双岸的天际线各有轮廓。
  function beacon(x:number,z:number,h:number,r:number){
    const circle:Point[]=Array.from({length:16},(_,i)=>[r*cos(PI*i/8),r*sin(PI*i/8)])
    const foot=2.8
    building(x,z,r*2.65,r*2.5,foot)
    glass.tier(x,z,foot,h-foot,circle,0x90dce3,.68)
    const radius=(y:number)=>2*r*(1-.32*(y-foot)/(h-foot))
    for(let y=foot+.6;y<h;y+=3.8){
      const d=radius(y)+.21
      discs.put(x,y,z,d,.18,d,cream)
    }
    for(let i=0;i<3;i++){
      const d=radius(h)*(1-i*.18)
      discs.put(x,h+i*.75,z,d+.2,.8,d+.2,i===1?0x4698a2:ivory)
    }
    discs.put(x,h+2,z,1.2,2,1.2,0x637483)
    discs.put(x,h+4,z,.18,2.2,.18,ivory)
    towers.push({x,z,halfX:r,halfZ:r,top:h+6.2})
  }

  function block(a:number,b:number,c:number,d:number){
    if(a>=-71&&b<=74&&c>=-30&&d<=27)return
    const left=(a===42&&c>=-30&&d<=27)?45:a+2.6
    const right=(b===-42&&c>=-30&&d<=27)?-45:b-2.6
    const front=(d===-30&&a>=-42&&b<=42)?-33:d-2.6
    const back=c+2.6
    const x=(left+right)*.5,z=(back+front)*.5
    const w=right-left,l=front-back
    const distance=hypot(x,z)
    if(distance>182)return
    slab(x,0,z,w,.08,l,paving)
    slab(x,.08,z,w-1.65,.04,l-1.65,pick(plains))

    // 跨河两桥之间设置滨河绿廊，不用高楼挡住桥面或远处的海绵街区。
    const riverPark=c===54&&abs(x)<80
    const park=riverPark||distance>156||(random()<.17&&distance>96)
    if(park){
      if(distance<144){
        slab(x,.12,z,w-1.59,.018,1.17,0xeee0ba)
        slab(x,.12,z,1.01,.026,l-1.59,0xe3d0a6)
        discs.put(x,.12,z,4.85,.044,4.85,0xf8e5bb)
        discs.put(x,.164,z,3.12,.21,3.12,0xcda570)
        discs.put(x,.37,z,2.89,.09,2.89,0x9fbd57)
        tree(x,z,2.16,.46)
        for(const side of [-1,1]){
          const u=x+side*w*.29,v=z+side*l*.23
          slab(u,.12,v,w*.245,.13,1.47,0xe9bd8e)
          slab(u,.25,v,w*.236,.08,1.33,0x7eac48)
          for(let i=0;i<7;i++){
            const a=u+w*(i-3)*.031
            shrubs.put(a,.29,v,1.18,.59,1.32,greens[(i+1)%4]!)
            for(const s of [-1,1]){
              const flower=side>0?0xffbb5b:0xf18a7c
              shrubs.put(a,.59+.15*cos(i),v+.31*s,.65,.37,.6,i%3?flower:0xfff3c4)
            }
          }
          // 两侧长椅朝向林荫步道。
          const bx=x-side*w*.24,bz=z+side*1.06
          for(const j of [-1,1])box(bx+.63*j,.12,bz,.11,.24,.37,0x435058)
          box(bx,.32,bz,1.59,.11,.44,0xba8052)
          box(bx,.42,bz+side*.17,1.59,.29,.09,0xcf955f)
        }
      }
      for(let j=0;j<(distance>156?4:10);j++){
        const a=x+(w-5)*(random()-.5),b=z+(l-5)*(random()-.5)
        if(abs(b-z)<1.48||abs(a-x)<1.48)continue
        if(abs(abs(a-x)-w*.29)<w*.155&&abs(abs(b-z)-l*.23)<1.61)continue
        tree(a,b,(riverPark?1.65:2.4)+random()*.98)
      }
    }else{
      const landmark=c===-88&&a===-71
      const twin=c===-88&&a===14
      const civic=c===-122&&a===-42
      if(landmark||civic){
        if(landmark)beacon(x-1,z,29,4.66)
        else{
          // 阶梯塔楼顶端的观景平台和针塔。
          const baseX=x-1
          for(let i=0;i<4;i++){
            const y=.12+8*i,a=10-1.72*i
            facade(baseX,z,a,a,8,y,0x91cde5,true)
            box(baseX,y+7.86,z,a+.19,.3,a+.19,cream)
            for(const s of [-1,1])box(baseX+s*(a-.18)*.5,y,z,.31,8,a+.09,cream)
          }
          discs.put(baseX,32.15,z,2.36,1.32,2.36,0xee8565)
          discs.put(baseX,33.4,z,1.45,.44,1.45,ivory)
          discs.put(baseX,33.7,z,.21,3.1,.21,ivory)
          towers.push({x:baseX,z,halfX:5,halfZ:5,top:36.8})
        }
        building(x+7.79,z+6.5,4.65,5.9,8.1)
      }else if(twin){
        building(x-3.5,z-3.9,8.5,8,32)
        building(x+4.2,z+4.8,7.6,8,23)
        building(x+5.35,z-4.6,4.05,5.8,12.5)
      }else{
        const tall=z<-56&&abs(x)<82
        const nearBank=z>27&&z<105&&abs(x)<85
        const west=abs(x)>76
        const rows=l>21&&random()<.79?2:1
        const cols=w>24||random()<.68?2:1
        const dx=(w-4.6)/cols,dz=(l-4.6)/rows
        const cluster=(tall?10:3)+random()*(tall?10:west?9:6)
        for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
          if(cols*rows>2&&random()<.19)continue
          const ww=min(13,dx*(.61+random()*.22)),dd=min(12,dz*(.62+random()*.2))
          const u=x+dx*(i+.5-cols*.5)+.45*(random()-.5)
          const v=z+dz*(j+.5-rows*.5)+.45*(random()-.5)
          const low=nearBank&&abs(u)<60&&v-dd*.5<95
          const height=low?1.32:min(tall?27:west?17:11,cluster*(.64+random()*.77))
          // 预留从江面看向阶梯塔楼的通廊。
          const limit=c===-88&&a===-42?13:Infinity
          building(u,v,ww,dd,min(limit,height))
        }
      }
    }
    if(distance<126){
      // 入口铺面与绿篱连接各街区楼群。
      if(!park){
        slab(x,.121,back+1.85,w*.38,.019,1.64,0xefe5d2)
        for(const u of [left+1.34,right-1.34]){
          slab(u,.12,z,.97,.22,l-5,0x7ea447)
          for(let k=-1;k<=1;k++)tree(u,z+k*l*.246,1.25+abs(sin(u+k*2))*.8)
        }
      }
      for(let u=left+1.9;u<right-1;u+=3.5+random()){
        if(random()>.2)tree(u,back+1.48,1.9+random()*.76)
        if(random()>.2)tree(u,front-1.48,1.6+random()*1.05)
      }
    }
  }

  for(const rows of [north,south])for(let r=1;r<rows.length;r++){
    for(let i=1;i<xs.length;i++)block(xs[i-1]!,xs[i]!,rows[r-1]!,rows[r]!)
  }

  for(const g of [stone,glass,blocks,discs,surface,shrubs,paint,roofs])g.mount(root)

  // 以街区索引查询摄影机的视线净空。越过楼边时逐渐抬高，以免转动视角时跳变。
  const buckets=new Map<number,Obstacle[]>()
  const cell=(n:number)=>Math.floor(n/24)
  for(const o of towers){
    const w=o.halfX+12,d=o.halfZ+12
    for(let i=cell(o.x-w);i<=cell(o.x+w);i++)for(let j=cell(o.z-d);j<=cell(o.z+d);j++){
      const key=i*64+j
      if(!buckets.has(key))buckets.set(key,[])
      buckets.get(key)!.push(o)
    }
  }
  return (x:number,z:number)=>{
    let height=hills(x,z)
    const items=buckets.get(cell(x)*64+cell(z))
    if(items)for(const o of items){
      const dist=max(0,abs(x-o.x)-o.halfX,abs(z-o.z)-o.halfZ)
      const t=min(1,dist/(o.margin??12))
      height=max(height,o.top*(1-t*t*(3-2*t)))
    }
    return height
  }
}
