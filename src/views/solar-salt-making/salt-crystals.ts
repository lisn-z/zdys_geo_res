import * as THREE from 'three'

export interface SaltDeposit {
  /** Local to the pan; the illustrated stone floor is at y=.17. */
  group: THREE.Group
  /** Remaining deposit, including collection: clamp(crystals / 2) * (1-collected). */
  update(fraction: number): void
  /** Owns its materials and particle geometry, but never the supplied pan floor. */
  dispose(): void
}

const hash = (n: number) => {
  const v = Math.sin(n * 127.1 + 71.9) * 43758.5453
  return v - Math.floor(v)
}

/** Fine, broken salt crust with small cubic, plate and hopper-shaped highlights. */
export function createSaltDeposit(floorGeometry: THREE.BufferGeometry, rx: number, rz: number): SaltDeposit {
  const group = new THREE.Group(); group.position.y = .176; group.visible = false
  const amount = { value: 0 }
  // Cool neutral grains retain their colour under the workshop's warm sun.
  // There is no emissive term, additive blending, or continuous opaque white slab.
  const crustMaterial = new THREE.MeshStandardMaterial({
    color: 0xdce8e5, roughness: .94, metalness: 0, transparent: true,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  })
  crustMaterial.onBeforeCompile = shader => {
    shader.uniforms.saltAmount = amount
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSaltXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSaltXZ = position.xz;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec2 vSaltXZ;
      uniform float saltAmount;
      float saltHash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float saltNoise(vec2 p) {
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(saltHash(i),saltHash(i+vec2(1.,0.)),f.x),
          mix(saltHash(i+vec2(0.,1.)),saltHash(i+vec2(1.,1.)),f.x),f.y);
      }
    `).replace('#include <map_fragment>', `
      #include <map_fragment>
      vec2 p=vSaltXZ;
      float broad=saltNoise(p*3.2), detail=saltNoise(p*13.7);
      float coverageThreshold=clamp(.1+broad*.61+detail*.24,0.,.96);
      float covered=smoothstep(coverageThreshold-.055,coverageThreshold+.055,saltAmount);
      // Scattered sharp grains resolve close up and gently average at distance.
      vec2 cell=p*185., f=fract(cell)-.5;
      float grainHash=saltHash(floor(cell));
      float aa=max(fwidth(cell.x),fwidth(cell.y));
      float crystal=1.-smoothstep(.15,.37,max(abs(f.x),abs(f.y)));
      crystal=mix(crystal,.43,smoothstep(.12,.75,aa));
      float grain=grainHash*.36+crystal*.64;
      float seam=abs(sin(p.x*8.7+saltNoise(p*2.4)*7.3))*abs(sin(p.y*10.1+broad*6.2));
      float cracks=mix(.18,1.,smoothstep(.012,.055,seam));
      float sparse=1.-smoothstep(.78,.93,detail)*.45;
      diffuseColor.rgb*=.87+grain*.16+broad*.025;
      diffuseColor.a*=covered*cracks*sparse*(.68+grain*.25);
      if(diffuseColor.a<.015) discard;
    `)
  }
  crustMaterial.customProgramCacheKey = () => 'salt-deposit-fine-crust-v1'
  const crust = new THREE.Mesh(floorGeometry, crustMaterial)
  crust.castShadow = false; crust.receiveShadow = true; crust.renderOrder = 2; group.add(crust)

  const grainMaterial = new THREE.MeshStandardMaterial({
    color: 0xe5efed, roughness: .69, metalness: 0, transparent: true, opacity: .87, depthWrite: false,
  })
  const cubeGeometry = new THREE.BoxGeometry(1, 1, 1)
  const plateGeometry = new THREE.BoxGeometry(1, 1, 1)
  // A thin square rim descends into a small central funnel. Unlike a solid cube,
  // a few of these catch the light as hollow, stepped crystal faces.
  const hopperGeometry = new THREE.BufferGeometry(), vertices: number[] = [], indices: number[] = []
  for (const [half, y] of [[.5,.5],[.34,.47],[.075,-.32],[.5,-.5]] as const) {
    for (const [x,z] of [[-1,-1],[1,-1],[1,1],[-1,1]] as const) vertices.push(x*half,y,z*half)
  }
  for (let i=0;i<4;i++) {
    const j=(i+1)%4
    // Top rim, inward sloping funnel, and exterior side walls.
    indices.push(i,4+j,j,i,4+i,4+j,4+i,8+j,4+j,4+i,8+i,8+j,i,j,12+j,i,12+j,12+i)
  }
  indices.push(8,10,9,8,11,10)
  hopperGeometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));hopperGeometry.setIndex(indices);hopperGeometry.computeVertexNormals()

  const dummy = new THREE.Object3D(), tint = new THREE.Color()
  type GrainLayer = { mesh: THREE.InstancedMesh; count: number }
  const layers: GrainLayer[] = []
  function addGrains(geometry: THREE.BufferGeometry, count: number, kind: 'cube'|'plate'|'hopper', seed: number) {
    const particles = new THREE.InstancedMesh(geometry,grainMaterial,count)
    particles.castShadow = false; particles.receiveShadow = true; particles.renderOrder = 3
    for(let i=0;i<count;i++) {
      // Keep the complete crystal footprint inside even the narrowest rim.
      const a=hash(i*7+seed)*Math.PI*2,r=Math.sqrt(hash(i*11+seed+1))*.715
      const size=kind==='plate'?.012+hash(i+seed+2)*.012:.0055+hash(i+seed+2)*(kind==='hopper'?.0105:.0085)
      const height=kind==='plate'?.0018+hash(i+seed+3)*.0025:size*(.7+hash(i+seed+3)*.3)
      dummy.position.set(Math.cos(a)*rx*r,.0025+height*.53,Math.sin(a)*rz*r)
      dummy.scale.set(size,height,size*(.8+hash(i+seed+4)*.2))
      dummy.rotation.set((hash(i+seed+5)-.5)*.1,hash(i+seed+6)*Math.PI,(hash(i+seed+7)-.5)*.1)
      dummy.updateMatrix();particles.setMatrixAt(i,dummy.matrix)
      tint.setScalar(.84+hash(i+seed+8)*.16);particles.setColorAt(i,tint)
    }
    particles.instanceMatrix.needsUpdate=true;if(particles.instanceColor)particles.instanceColor.needsUpdate=true
    particles.computeBoundingSphere();particles.count=0;group.add(particles);layers.push({mesh:particles,count})
  }
  addGrains(cubeGeometry,760,'cube',93)
  addGrains(plateGeometry,260,'plate',1729)
  addGrains(hopperGeometry,72,'hopper',4137)
  let disposed=false,last=-1
  return {
    group,
    update(fraction) {
      if(disposed)return
      const value=Number.isFinite(fraction)?THREE.MathUtils.clamp(fraction,0,1):0
      if(value===last)return
      last=value;amount.value=value;group.visible=value>.0001
      for(const layer of layers)layer.mesh.count=Math.floor(layer.count*value)
    },
    dispose() {
      if(disposed)return
      disposed=true;group.removeFromParent()
      for(const layer of layers)layer.mesh.dispose()
      cubeGeometry.dispose();plateGeometry.dispose();hopperGeometry.dispose()
      crustMaterial.dispose();grainMaterial.dispose()
    },
  }
}
