import * as THREE from 'three'

/** Original code-drawn brush textures for a warm illustrated salt coast. */
export function saltMaterials(renderer: THREE.WebGLRenderer, _disposed: () => boolean) {
  const textures=new Set<THREE.Texture>(),materials=new Set<THREE.Material>()
  function solid(params:THREE.MeshStandardMaterialParameters){const m=new THREE.MeshStandardMaterial(params);materials.add(m);return m}
  function paint(kind:'stone'|'earth'|'wood',base:string,scale:number){
    const c=document.createElement('canvas');c.width=c.height=512
    const ctx=c.getContext('2d')!;ctx.fillStyle=base;ctx.fillRect(0,0,512,512)
    let seed=kind==='stone'?749:kind==='earth'?275:139
    const random=()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646}
    for(let i=0;i<170;i++){
      const x=random()*512,y=random()*512,w=12+random()*85,h=2+random()*18
      ctx.strokeStyle=random()>.48?'rgba(255,247,218,.085)':'rgba(92,89,66,.065)'
      ctx.lineWidth=kind==='wood'?.6+random()*2:h;ctx.lineCap='round'
      // Wrapping strokes avoids seams when the painted surface repeats.
      for(const dx of [-512,0,512])for(const dy of [-512,0,512]){
        ctx.beginPath();ctx.moveTo(x+dx,y+dy)
        if(kind==='wood')ctx.bezierCurveTo(x+dx+8,y+dy+60,x+dx-8,y+dy+110,x+dx+3,y+dy+200)
        else ctx.bezierCurveTo(x+dx+w*.3,y+dy-h*.4,x+dx+w*.7,y+dy+h*.3,x+dx+w,y+dy)
        ctx.stroke()
      }
    }
    if(kind==='stone'){
      ctx.lineWidth=1.1;ctx.strokeStyle='rgba(102,99,82,.13)'
      for(let i=0;i<25;i++){const x=random()*512,y=random()*512;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+9,y-6);ctx.lineTo(x+21,y-4);ctx.stroke()}
    }
    for(let i=0;i<2400;i++){
      ctx.fillStyle=random()>.5?'rgba(255,249,225,.055)':'rgba(94,87,61,.035)'
      ctx.fillRect(random()*512,random()*512,.6+random(),.6+random())
    }
    const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.repeat.setScalar(scale)
    map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());textures.add(map);return map
  }
  const stoneMap=paint('stone','#b6b29b',.55),earthMap=paint('earth','#d5c398',.2),woodMap=paint('wood','#ad8a5e',1.25)
  const groundMap=paint('earth','#eee9d7',.085)
  const basalt=solid({map:stoneMap,roughness:1,color:0xffffff,metalness:0})
  const earth=solid({map:groundMap,roughness:1,color:0xffffff,vertexColors:true})
  const mud=solid({map:earthMap,roughness:1,color:0xad9572})
  const wood=solid({map:woodMap,roughness:1,color:0xffffff})
  const salt=solid({color:0xf4efd7,roughness:.87,metalness:0})
  const metal=solid({color:0x82908a,roughness:.82,metalness:.12})
  const rope=solid({map:woodMap,color:0xd3bd8a,roughness:1})
  const grass=solid({color:0xc8d7a4,roughness:1,side:THREE.DoubleSide})
  const water=solid({color:0x8cb8a4,transparent:true,opacity:.68,roughness:.94,metalness:0,depthWrite:false})
  return{basalt,earth,mud,wood,salt,metal,rope,grass,water,
    dispose(){textures.forEach(t=>t.dispose());materials.forEach(m=>m.dispose())}}
}
