import * as T from 'three'

// A single low-resolution ground projection feeds every material, including
// instanced foliage. Bilinear filtering keeps the moving shadow continuous.
export function cloudShadows(root:T.Group,terrain:T.Material,map:T.DataTexture){
  const nx=map.image.width,nz=map.image.height,spacing=4
  terrain.addEventListener('dispose',()=>map.dispose())
  const set=new Set<T.Material>()
  root.traverse(obj=>{
    if(obj instanceof T.Mesh)for(const m of Array.isArray(obj.material)?obj.material:[obj.material])set.add(m)
  })
  for(const m of set){
    const key=m.customProgramCacheKey(),previous=m.onBeforeCompile.bind(m)
    m.customProgramCacheKey=()=>key+'-front-shadow-v1'
    m.onBeforeCompile=(shader,renderer)=>{
      previous(shader,renderer)
      shader.uniforms.skyCover={value:map}
      shader.vertexShader='varying vec2 landPoint;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        vec4 land=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          land=instanceMatrix*land;
        #endif
        landPoint=(modelMatrix*land).xz;`)
      shader.fragmentShader='varying vec2 landPoint;uniform sampler2D skyCover;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec2 weatherUv=landPoint/vec2(${nx*spacing}.,${nz*spacing}.);
        float cover=texture2D(skyCover,.5+weatherUv).r;
        cover*=1.-smoothstep(.47,.72,max(abs(weatherUv.x),abs(weatherUv.y)));
        outgoingLight*=mix(vec3(1.07,1.025,.93),vec3(.154,.248,.42),smoothstep(.025,1.04,cover));
        #include <opaque_fragment>`)
    }
  }
}
