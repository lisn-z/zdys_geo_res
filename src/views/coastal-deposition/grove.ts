import * as THREE from 'three'

type Height = (x: number, z: number) => number
type Plant = { x: number; y: number; z: number; w: number; h: number; d: number; spin: number; tint: number }
const smooth = THREE.MathUtils.smoothstep
const tau = Math.PI * 2

// Broad strokes of cool shadow and a yellow-green edge facing the sun.
// The overlapping lobes are solid even from directly above the coast.
function crown(scrub: boolean, distant: boolean) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const shade = new THREE.Color('#164c3d'), leaf = new THREE.Color('#58933d')
  const tips = new THREE.Color('#b6d755'), bark = new THREE.Color('#684e37')
  const tint = new THREE.Color()
  function point(x: number, y: number, z: number, color: THREE.Color) {
    positions.push(x,y,z)
    colors.push(color.r,color.g,color.b)
  }
  if (!scrub) {
    // Bury the lower end of the trunk to allow for a sloping root plate.
    for (let j=0; j<4; j++) {
      const u=Math.cos(j*tau/4), v=Math.sin(j*tau/4)
      point(.076*u,-.25,.076*v,bark)
      point(.034*u+.05,.64,.034*v,bark)
      const a=j*2, b=(a+2)%8
      indices.push(a,a+1,b, b,a+1,b+1)
    }
  }
  function lobe(x: number, y: number, z: number, r: number, h: number, offset: number, top: number) {
    const n = distant ? 4 : 5, base = positions.length/3
    point(x,y-h,z,shade)
    for (let ring=0; ring<2; ring++) {
      for (let j=0; j<n; j++) {
        const a=tau*(j+ring*.48)/n+offset
        const u=Math.cos(a), v=Math.sin(a), k=.98+.11*Math.sin(3*a+offset)
        const lift=(ring ? .44 : -.35)+.14*Math.sin(2*a+offset)
        const exposure=smooth(.4*lift-.29*u+.2*v+.33+.13*top,0,1)
        if (exposure<.54) tint.lerpColors(shade,leaf,exposure/.54)
        else tint.lerpColors(leaf,tips,(exposure-.54)/.46)
        point(x+r*(u*k+.17*lift), y+h*lift, z+r*(v*k-.09*lift), tint)
      }
    }
    const apex=base+2*n+1
    point(x+.14*r,y+h,z-.12*r,tint.lerpColors(leaf,tips,.36+.55*top))
    for (let j=0; j<n; j++) {
      const a=base+1+j,b=base+1+(j+1)%n
      indices.push(base,a,b, a,a+n,b, b,a+n,b+n, apex,b+n,a+n)
    }
  }
  if (scrub) {
    lobe(.14,.35,.05,.72,.62,.84,.84)
    lobe(-.43,.27,-.21,.53,.45,.21,.36)
  } else {
    lobe(.09,.65,-.08,.78,.38,.04,1)
    lobe(-.34,.53,.21,.58,.29,.76,.64)
    if (!distant) lobe(.53,.51,.22,.49,.24,1.28,.35)
  }
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geometry.setIndex(indices)
  return geometry
}

function boulder() {
  const geometry=new THREE.IcosahedronGeometry(1,0)
  const p=geometry.getAttribute('position'), n=geometry.getAttribute('normal')
  const colors:number[]=[], tint=new THREE.Color()
  const shadow=new THREE.Color('#4d595a'), sun=new THREE.Color('#d3c8a5')
  for (let i=0; i<p.count; i++) {
    const y=p.getY(i)
    const light=.28+.21*y+.33*n.getY(i)-.21*n.getX(i)+.12*n.getZ(i)
    tint.lerpColors(shadow,sun,smooth(light,0,1))
    colors.push(tint.r,tint.g,tint.b)
    p.setXYZ(i,p.getX(i)+.23*y,Math.min(.66,y)+.15*p.getZ(i),p.getZ(i))
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  return geometry
}

export function addGrove(scene: THREE.Scene, height: Height): void {
  let seed=746139
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const forest: Plant[]=[], hills: Plant[]=[], scrub: Plant[]=[], rocks: Plant[]=[]

  function patch(x:number,z:number,island:boolean) {
    const distance=Math.hypot(x-45,z-24)
    if (island && (distance<2.35 || distance>6.7)) return
    const y=height(x,z)
    if (!Number.isFinite(y) || y<(island ? .34 : 1.4)) return
    const step=island ? .14 : .42
    const dx=height(x+step,z)-height(x-step,z), dz=height(x,z+step)-height(x,z-step)
    const slope=Math.hypot(dx,dz)/(2*step)
    if (!Number.isFinite(slope)) return

    // Irregular stands separated by open, grassy saddles. The same long
    // wavelengths govern crown colour and size within a stand.
    const stand=.5+.25*Math.sin(x*.23+z*.31)+.22*Math.cos(x*.15-z*.34)+.13*Math.sin(x*.78+z*.53)
    const vigor=smooth(y,1.8,2.55)*(1-smooth(slope,.58,1.32))*(1-smooth(y,23,34))
    const density=(island ? .83 : .14+.79*smooth(stand,.16,.69))*(.29+.71*vigor)
    if (y>1.8 && slope<1.34 && random()<density) {
      const low=y<2.4 || vigor<.23 || random()<.13
      const h=(island ? .49 : 1.46)*(.71+.54*random()+.36*vigor)*(low ? .48 : 1)
      const w=h*(low ? 1.28 : .63+.17*random()), d=w*(.72+.31*random())
      // Keep the whole crown out of the lighthouse clearing, not just its stem.
      if (island && distance<2.2+1.24*Math.max(w,d)) return
      const target=low ? scrub : z< -55 ? hills : forest
      target.push({x,y:y-(low ? .035 : .01)*h,z,w,h,d,spin:(random()-.5)*1.15,tint:.39*random()+.61*stand})
    } else if (slope<1.85 && random()<(island ? .36 : .014+.135*smooth(slope,.56,1.36))) {
      const w=(island ? .14 : .32)*(.76+1.72*random()**2)
      if (island && distance<2.2+1.25*w) return
      rocks.push({x,y:y-.18*w,z,w,h:w*(.64+.72*random()),d:w*(.62+.3*random()),spin:random()-.5,tint:random()})
    }
  }

  // Static uplands only. No samples on the evolving foreshore or sand bars.
  for (let z=-99; z<6; ) {
    const pitch=z< -55 ? 2.58 : 1.17
    for (let x=-149; x<147; x+=pitch) patch(x+random()*pitch,z+random()*pitch,false)
    z+=pitch
  }
  for (let z=17.3; z<30.7; z+=.52) {
    for (let x=38.3; x<51.7; x+=.52) patch(x+.52*random(),z+.52*random(),true)
  }

  const matrix=new THREE.Matrix4(), tint=new THREE.Color()
  function plant(name:string, plants:Plant[], makeGeometry:()=>THREE.BufferGeometry, from:string, to:string) {
    if (!plants.length) return
    const mesh=new THREE.InstancedMesh(makeGeometry(),new THREE.MeshBasicMaterial({vertexColors:true}),plants.length)
    const dark=new THREE.Color(from), bright=new THREE.Color(to)
    mesh.name=name
    mesh.castShadow=true
    plants.forEach(({x,y,z,w,h,d,spin,tint:t},i)=>{
      const c=Math.cos(spin),s=Math.sin(spin)
      matrix.set(c*w,0,s*d,x, 0,h,0,y, -s*w,0,c*d,z, 0,0,0,1)
      mesh.setMatrixAt(i,matrix)
      mesh.setColorAt(i,tint.lerpColors(dark,bright,t))
    })
    mesh.computeBoundingSphere()
    scene.add(mesh)
  }
  plant('海岸常绿林',forest,()=>crown(false,false),'#80bcac','#fff9c1')
  plant('远山林带',hills,()=>crown(false,true),'#7ab3bb','#e2f2c7')
  plant('迎海灌丛',scrub,()=>crown(true,false),'#9fd0a8','#fff1b2')
  plant('岩坡散石',rocks,boulder,'#bcbfc3','#fff2da')
}
