import * as T from 'three'
import {center,width,ground} from './terrain'
import {instance,randomizer} from './land-trees'

const bank=(z:number)=>center(z)+width(z)
export function settlement(root:T.Group){
  const random=randomizer(533)
  const box=instance(root,new T.BoxGeometry(),2850).at
  const roofs=instance(root,new T.BoxGeometry(),144)
  const paint=new T.Color()
  const cottages=instance(root,new T.BoxGeometry(),50)
  const pos:number[]=[],rgb:number[]=[],ix:number[]=[]
  // The lane, furrows and headlands are surveyed along the actual bend.
  function strip(a:number,b:number,left:number,right:number,h:number,tone:number){
    paint.setHex(tone)
    const rows=Math.ceil(4*(b-a)),cols=Math.ceil((right-left)*4)
    for(let j=0;j<=rows;j++){
      const z=a+(b-a)*j/rows,shore=bank(z)
      for(let i=0;i<=cols;i++){
        const x=shore+left+(right-left)*i/cols,k=pos.length/3,c=.86+.26*random(),s=cols+1
        pos.push(x,ground(x,z)+h,z);rgb.push(c*paint.r,c*paint.g,c*paint.b)
        if(i&&j)ix.push(k-s-1,k-1,k,k-s-1,k,k-s)
      }
    }
  }
  strip(20,48,10.5,12.52,.061,0xab9983)
  for(const dx of [10.86,11.96])strip(20,48,dx,dx+.18,.084,0x8c755d)
  for(let i=0;i<4;i++){
    const z=21+i*6.1
    const tone=[0xbb9356,0xac935b,0xb1956e,0xbf995a][i]!
    if(i===1){
      strip(z,z+3.94,2.9,10.02,.068,tone)
      strip(z+3.94,z+5.8,2.9,5.11,.068,tone)
      strip(z+3.94,z+5.8,6.84,10.02,.068,tone)
    }else strip(z,z+5.8,2.9,10.02,.068,tone)
    for(let n=0;n<16;n++){
      const a=3.03+n*.43
      strip(z+.08,z+(i===1&&a>5&&a<6.84?3.94:5.64),a,a+.151,.091,0x77613a)
    }
    strip(z+5.82,z+6.08,2.78,10.5,.11,0x948569)
    strip(z+5.79,z+6.32,12.52,22.89,.074,0xb6a18b)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.setIndex(ix);g.computeVertexNormals()
  const soil=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));soil.receiveShadow=true
  root.add(soil)
  function cottage(x:number,z:number,big:boolean){
    const w=big?3.42:2.7,d=big?3.65:2.95,h=big?2.75:2.31
    // Extend each plinth into its own downslope corner; a uniform depth
    // would leave the second row suspended above the sloping terrace.
    const corners=[-1,1].flatMap(a=>[-1,1].map(b=>ground(x+a*(w*.5+.23),z+b*(d*.5+.18))))
    const bottom=Math.min(...corners)-.21
    const y=ground(x,z)+(big?.62:.09)
    const tile=random()>.52?0x8c4836:0x344852
    box(x,(bottom+y+.46)*.5,z,w+.46,y+.46-bottom,d+.36,0x777067)
    box(x,y+.44,z,w+.52,.1,d+.41,0xab9c84)
    cottages.at(x,y+h*.5+.2,z,w,h,d,random()>.51?0xab7448:0x9b623f)
    for(let n=0;n<8;n++)box(x,y+.43+n*.257,z,w+.039,.041,d+.047,0x66462f)
    for(const dir of [-1,1]){
      const eave=y+h+.18,span=w*.5+.34
      box(x+dir*span*.5,eave+.43,z,span*1.175,.15,d+.61,tile,0,-dir*.45)
      roofs.at(x+dir*span*.5,eave+.51,z,span*1.195,.12,d+.66,0xf8f9ff,0,-dir*.45)
      box(x+dir*(w*.5-.065),y+h*.5+.28,z,.17,h+.09,d+.08,0x5e422d)
      for(const face of [-1,1]){
        const u=x+dir*w*.29,v=z+face*d*.5
        box(u,y+1.57,v,.73,.97,.11,0xe8cf9b)
        box(u,y+1.57,v+face*.061,.57,.78,.051,random()>.54?0xffc25b:0x33475a)
        box(u,y+1.57,v+face*.091,.041,.77,.05,0x523b27)
        box(u,y+1.57,v+face*.09,.63,.05,.05,0x523b27)
        box(x+dir*w*.5,y+1.52,z+face*d*.25,.21,.8,.64,0xe7af6a)
        box(x+dir*(w*.5+.118),y+1.52,z+face*d*.25,.037,.84,.046,0x694428)
        box(x+dir*(w*.5+.119),y+1.55,z+face*d*.25,.041,.049,.67,0x694428)
      }
    }
    for(let i=0;i<8;i++)box(x,y+h+.27+i*.097,z,(w-.09)*(1-i/8),.1,d,0x764f36)
    box(x,y+1.09,z+d*.5,.64,1.66,.18,0x492f21)
    box(x+.67,y+h+.79,z-.78,.43,1.94,.48,0x865e48)
    box(x+.67,y+h+1.77,z-.78,.58,.15,.6,0x514237)
    box(x,y+.29,z+d*.5+.33,.93,.32,.62,0x8d8378)
  }
  for(let i=0;i<4;i++){
    const z=23.2+i*6.1
    cottage(bank(z)+15.54,z,false)
    if(i!==3)cottage(bank(z)+20.16,z-.55,true)
    for(let k=0;k<10;k++){
      const a=z-2.65+k*.45,x=bank(a)+13.16
      box(x,ground(x,a)+.42,a,.096,.94,.12,0x745540)
      if(k<9)box(x,ground(x,a)+.58,a+.21,.081,.13,.58,0x896447)
    }
  }
  const pole=instance(root,new T.CylinderGeometry(.062,.088,1,7),10).at
  const wires:T.Vector3[]=[]
  for(let z=21;z<=46;z+=8){
    const x=bank(z)+12.7,y=ground(x,z)
    pole(x,y+2.34,z,1,4.87,1,0x6c5142)
    box(x,y+4.6,z,1.16,.11,.16,0x685748)
    if(z===21)continue
    const a=bank(z-8)+12.7,b=ground(a,z-8)
    for(let i=0;i<15;i++)for(const dx of [-.38,.38])for(const j of [i,i+1]){
      const t=j/15
      wires.push(new T.Vector3(a+dx+(x-a)*t,b+4.66+(y-b)*t-1.36*t*(1-t),z-8+8*t))
    }
  }
  root.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(wires),new T.LineBasicMaterial({color:0x4d4238})))
  return (snow:number)=>{
    roofs.mesh.visible=snow>.035
    roofs.mesh.material.color.setHex(0x635454).lerp(paint.setHex(0xf4f9ff),Math.min(1,snow*1.23))
    soil.material.color.setHex(0xffffff).lerp(paint.setHex(0xdfe7ed),snow*.53)
  }
}

