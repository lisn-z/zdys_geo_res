import * as THREE from 'three'
import {baseHeight,seeded,smooth} from './model'
import {FORM_WINDS,FORM_EXTENT,FORM_SEGMENTS,formHeight,formGrainPoint,type DuneKind} from './dune-forms'
import {createDuneVegetation} from './vegetation'
export function createDuneForms(material:THREE.Material){
  const root=new THREE.Group(),segments=FORM_SEGMENTS,extent=FORM_EXTENT,positions=new Float32Array((segments+1)*(segments+1)*3),indices:number[]=[]
  for(let j=0;j<=segments;j++)for(let i=0;i<=segments;i++){const n=j*(segments+1)+i;positions[n*3]=-extent+i/segments*extent*2;positions[n*3+2]=-extent+j/segments*extent*2;if(i<segments&&j<segments){const b=n+1,c=n+segments+1,d=c+1;indices.push(n,c,b,b,c,d)}}
  const heights=new Float32Array(positions.length/3),drawIndices=new Uint32Array(indices.length),geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('aHero',new THREE.Float32BufferAttribute(new Float32Array(positions.length/3),1));geometry.setAttribute('aParam',new THREE.Float32BufferAttribute(new Float32Array(positions.length/3*2),2));geometry.setIndex(new THREE.BufferAttribute(drawIndices,1))
  const mesh=new THREE.Mesh(geometry,material);mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;root.add(mesh)
  const count=360,grainPositions=new Float32Array(count*3),grainFade=new Float32Array(count),grainTone=Float32Array.from({length:count},(_,i)=>seeded(i+583)),grainGeometry=new THREE.BufferGeometry();grainGeometry.setAttribute('position',new THREE.BufferAttribute(grainPositions,3));grainGeometry.setAttribute('aFade',new THREE.BufferAttribute(grainFade,1));grainGeometry.setAttribute('aTone',new THREE.BufferAttribute(grainTone,1))
  // Small, soft grains with warm color variation; no dark rings or connected ribbons.
  const grainMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:'attribute float aFade;attribute float aTone;varying float fade;varying float tone;void main(){fade=aFade;tone=aTone;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=1.7+aTone*1.15;}',fragmentShader:'varying float fade;varying float tone;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;vec3 color=mix(vec3(.70,.43,.16),vec3(.98,.81,.48),tone);gl_FragColor=vec4(color,fade*(1.-smoothstep(.25,1.,r)));}'}),grains=new THREE.Points(grainGeometry,grainMaterial);grains.frustumCulled=false;root.add(grains)
  const vegetation=createDuneVegetation(),plants=vegetation.mesh;root.add(plants)
  let key='',lastKind:DuneKind|''='',lastVisible=root.visible
  const surfaceAt=(x:number,z:number)=>{
    if(Math.abs(x)>extent||Math.abs(z)>extent)return baseHeight(x,z)
    const step=extent*2/segments,gx=(x+extent)/step,gz=(z+extent)/step,ix=Math.min(segments-1,Math.floor(gx)),iz=Math.min(segments-1,Math.floor(gz)),u=gx-ix,v=gz-iz,n=(iz*(segments+1)+ix)*3+1
    const a=positions[n]!,b=positions[n+3]!,c=positions[n+(segments+1)*3]!,d=positions[n+(segments+2)*3]!
    return Math.max(baseHeight(x,z),u+v<=1?a*(1-u-v)+b*u+c*v:d*(u+v-1)+c*(1-u)+b*(1-v))
  }
  return {root,surfaceAt,update(kind:DuneKind,p:number,windIndex:number,time:number,showWind:boolean,showSand:boolean,applyGeometry=true){
    root.visible=kind!=='barchan';const visibilityChanged=root.visible!==lastVisible,kindChanged=kind!==lastKind;lastVisible=root.visible;lastKind=kind;if(kind==='barchan')return visibilityChanged
    const next=`${kind},${Math.round(p*1000)}`;let changed=visibilityChanged
    if(next!==key&&(applyGeometry||kindChanged)){key=next;changed=true;for(let i=0;i<positions.length;i+=3){const x=positions[i]!,z=positions[i+2]!,height=formHeight(kind,x,z,p);heights[i/3]=height;positions[i+1]=baseHeight(x,z)+height-.015}
      // Only draw the elevated sand body, avoiding a coplanar rectangular tile over the desert.
      let drawn=0;for(let i=0;i<indices.length;i+=3){const a=indices[i]!,b=indices[i+1]!,c=indices[i+2]!;if(Math.max(heights[a]!,heights[b]!,heights[c]!)<.06)continue;drawIndices[drawn++]=a;drawIndices[drawn++]=b;drawIndices[drawn++]=c}drawIndices.fill(0,drawn);geometry.index!.needsUpdate=true;geometry.setDrawRange(0,drawn);geometry.attributes.position!.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingSphere();if(kind==='parabolic')vegetation.updateSurface(surfaceAt)}
    plants.visible=kind==='parabolic'
    const winds=FORM_WINDS[kind],selected=windIndex%winds.length
    grains.visible=showSand
    if(showSand){
      for(let i=0;i<count;i++){const variation=seeded(i+391),phase=(seeded(i+23)+time*(.085+variation*.055))%1,lane=i%3,offset=(seeded(i+185)-.5)*76,point=formGrainPoint(kind,p,selected,lane,phase,offset,variation)
        grainPositions.set(point,i*3);grainFade[i]=(.67+grainTone[i]!*.25)*smooth(0,.025,phase)*(1-smooth(.91,1,phase))
      }grainGeometry.attributes.position!.needsUpdate=true;grainGeometry.attributes.aFade!.needsUpdate=true}
    return changed
  },dispose(){geometry.dispose();grainGeometry.dispose();grainMaterial.dispose();vegetation.dispose()}}
}
