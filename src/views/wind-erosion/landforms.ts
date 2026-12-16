import { createFormGrid } from './form-grid'
import * as THREE from 'three'
import {windFormLabels,WIND_FORMS} from './wind-forms-model'
import {hash,smooth,type WindForm,type Conditions,type Feature} from './model'
import type {MushroomAnnotation,Point3} from './annotations'
export const FORM_LAYOUT:{id:WindForm;x:number;z:number;scale:number}[]=[
  {id:'castle',x:67,z:72,scale:.36},{id:'basin',x:-61,z:72,scale:.36},{id:'pillar',x:46,z:-38,scale:.18},{id:'remnant',x:-72,z:-43,scale:.28},
]
export type FormProgress=Record<WindForm,number>
export const COMPLETE_FORMS:FormProgress={castle:1,basin:1,pillar:1,remnant:1}
export const formAt=(x:number,z:number,margin=0)=>FORM_LAYOUT.find(f=>Math.abs(x-f.x)<150*f.scale+margin&&Math.abs(z-f.z)<165*f.scale+margin)
export function createLandforms(sandMaterial:THREE.MeshStandardMaterial,base:(x:number,z:number)=>number){
  const root=new THREE.Group(),material=sandMaterial.clone(),compile=sandMaterial.onBeforeCompile
  material.onBeforeCompile=(shader,renderer)=>{
    // Reuse the landscape's loaded rock photo. World-space triplanar mapping
    // preserves its scale on near-vertical cliffs as well as horizontal tops.
    compile(shader,renderer)
    shader.vertexShader='attribute float formRock;varying float vFormRock; varying vec3 vFormN;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFormRock=formRock; vFormN=normal;')
    shader.fragmentShader='varying float vFormRock; varying vec3 vFormN;\n'+shader.fragmentShader.replace('#include <alphamap_fragment>',`
      vec3 formWeights=pow(abs(normalize(vFormN)),vec3(4.));
      formWeights/=max(.001,formWeights.x+formWeights.y+formWeights.z);
      // Break up repeated highlights on broad, sunlit tops. Only carry
      // bedding across exposed faces, with changes in bed thickness and wear.
      vec2 strataUV=vec2(gWorld.x*.039+gWorld.z*.026,gWorld.y*.12);
      float weather=dot(texture2D(rockPhoto,strataUV).rgb,vec3(.333));
      vec3 formP=gWorld*.37+.17*weather;
      vec3 formPhoto=texture2D(rockPhoto,formP.yz).rgb*formWeights.x+texture2D(rockPhoto,formP.xz).rgb*formWeights.y+texture2D(rockPhoto,formP.xy).rgb*formWeights.z;
      float formGrain=dot(formPhoto,vec3(.299,.587,.114));
      vec2 rotated=vec2(.81*gWorld.x-.59*gWorld.z,.59*gWorld.x+.81*gWorld.z);
      float patina=texture2D(rockPhoto,rotated*.053+gWorld.y*.023).r;
      float bed=gWorld.y+.094*sin(.38*gWorld.x+.22*gWorld.z)+.06*sin(.53*gWorld.z)+.55*(weather-.42);
      float spacing=bed*2.72+1.37*sin(bed*.94)+1.1*patina;
      float harder=.5+.22*sin(spacing)+.16*sin(bed*5.21+.72)+.12*sin(bed*.94);
      float seam=pow(max(0.,cos(spacing+1.46)),12.)*(1.-smoothstep(.06,.31,fwidth(bed)));
      float faces=1.-.94*formWeights.y;
      float banding=(harder-.48-.27*seam)*faces*smoothstep(.16,.53,weather+.13);
      vec3 formStone=mix(vec3(.415,.24,.119),vec3(.64,.431,.235),.33+banding*.71+formWeights.y*.27);
      formStone*=.44+formGrain*.82+weather*.42+(patina-.4)*.32;
      formStone*=.8+.2*smoothstep(.1,2.4,gWorld.y);
      diffuseColor.rgb=mix(diffuseColor.rgb,formStone,vFormRock);
      float deflation=smoothstep(.18,5.8,-gWorld.y);
      vec3 gravelLag=mix(vec3(.445,.326,.218),vec3(.178,.123,.079),deflation);
      diffuseColor.rgb=mix(diffuseColor.rgb,gravelLag*(.65+.72*formGrain+.2*weather),deflation*.81);
      #include <alphamap_fragment>
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 formSlopeX=normalize(dFdx(-vViewPosition)),formSlopeY=normalize(dFdy(-vViewPosition));
      vec3 formR1=cross(formSlopeY,normal),formR2=cross(normal,formSlopeX);
      float formDet=dot(formSlopeX,formR1)*faceDirection;
      vec3 formGradient=sign(formDet)*(dFdx(formGrain)*formR1+dFdy(formGrain)*formR2)*.62*vFormRock;
      normal=normalize(max(.00001,abs(formDet))*normal-formGradient);
    `)
  };material.customProgramCacheKey=()=> 'wind-landforms-strata-v4'
  const forms=FORM_LAYOUT.map(layout=>{
    const grid=createFormGrid(layout,base,material)
    root.add(grid.mesh)
    return grid
  })
  const particleG=new THREE.BufferGeometry(),particlePositions=new Float32Array(4*220*3),particleColor=new Float32Array(4*220*3);particleG.setAttribute('position',new THREE.BufferAttribute(particlePositions,3));particleG.setAttribute('color',new THREE.BufferAttribute(particleColor,3));const particleM=new THREE.PointsMaterial({size:.22,vertexColors:true,transparent:true,opacity:.9,depthWrite:false}),particles=new THREE.Points(particleG,particleM);particles.frustumCulled=false;root.add(particles)
  particleM.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nfloat r=length(gl_PointCoord-vec2(.5));if(r>.5)discard;diffuseColor.a*=1.-smoothstep(.18,.5,r);')}
  const gravelG=new THREE.IcosahedronGeometry(.27,0),gravelM=new THREE.MeshStandardMaterial({color:'#a58b6a',roughness:1}),gravel=new THREE.InstancedMesh(gravelG,gravelM,540),dummy=new THREE.Object3D();root.add(gravel)
  const color=new THREE.Color();let progress={...COMPLETE_FORMS},windStrength=2,sandAmount=1,windVisible=true,sandVisible=true
  function surface(x:number,z:number){const f=forms.find(f=>Math.abs(x-f.x)<150*f.scale&&Math.abs(z-f.z)<165*f.scale);return f?f.sample(x,z):base(x,z)}
  function update(next:FormProgress,time:number,c:Conditions,showWind:boolean,showSand:boolean){progress={...next};windStrength=c.wind;sandAmount=c.sand;windVisible=showWind;sandVisible=showSand;let changed=false,basinChanged=false
    for (const f of forms) if(f.morph(Math.round(next[f.id]*400)/400)) {
      changed=true
      if(f.id==='basin')basinChanged=true
      boundsCache.delete(f.id)
    }
    const moving=c.wind>0,speed=[0,.65,1,1.4][c.wind]!
    particles.visible=showSand&&moving
    if(particles.visible){
    for(let fi=0;fi<forms.length;fi++){const f=forms[fi]!,labels=windFormLabels(f.id,progress[f.id]),site=labels.find(l=>l.id==='wall'||l.id==='slope'||l.id==='foot')||labels[0]!,sx=f.x+site.x*f.scale,sz=f.z+site.z*f.scale
      for(let i=0;i<220;i++){const q=(time*speed*.19+hash(i+fi*301))%1,local=(hash(i+fi*91)-.5)*95,wasDebris=i>140;let x=f.x+local*f.scale,z=f.z+(-120+q*240)*f.scale,y:number
        if(wasDebris && f.id==='basin'){
          x=f.x+local*f.scale*.76
          z=f.z+(-28+hash(i+201)*33+q*122)*f.scale
          y=surface(x,z)+.13+Math.sin(Math.PI*q)*(1.6+hash(i)*3)
          if(hash(i+78)<.65*progress.basin)y=-1000
        }else if(wasDebris){x=sx+(hash(i+42)-.5)*3+q*3;z=sz+q*15;y=Math.max(surface(x,z)+.09,surface(sx,sz)+.12+q*.4-q*q*6)}else y=surface(x,z)+.10+Math.abs(Math.sin(q*Math.PI*12))*(f.id==='basin'?.8:.45)
        if(c.sand===0&&f.id!=='basin')y=-1000;particlePositions.set([x,y,z],(fi*220+i)*3);color.set(wasDebris?'#785033':'#bc813e');color.toArray(particleColor,(fi*220+i)*3)
      }
    }
    particleG.attributes.position!.needsUpdate=particleG.attributes.color!.needsUpdate=true
    }
    if(basinChanged){
      const f=forms.find(form=>form.id==='basin')!
      for(let i=0;i<gravel.count;i++){
        const a=hash(i+8)*Math.PI*2, clustered=i<270
        const r=Math.sqrt(hash(i+73))*(clustered?6.5:17)
        const x=f.x+Math.cos(a)*r-(clustered?6.84:0),z=f.z+Math.sin(a)*r*1.21-(clustered?7.2:2.8)
        const s=(.24+hash(i+201)**2*1.1)*smooth(.09,.59,progress.basin)
        dummy.position.set(x,surface(x,z)+s*.052,z)
        dummy.rotation.set(hash(i)*.52,hash(i+5)*6,hash(i+6)*.45)
        dummy.scale.set(s,s*.55,s*.79);dummy.updateMatrix()
        gravel.setMatrixAt(i,dummy.matrix)
        gravel.setColorAt(i,color.setScalar(.27+hash(i+289)*.94))
      }
      gravel.instanceMatrix.needsUpdate=true
      if(gravel.instanceColor)gravel.instanceColor.needsUpdate=true
      gravel.computeBoundingSphere()
    }
    return changed
  }
  function anchor(id:Feature):Point3{const [name,part]=id.split(':'),f=forms.find(f=>f.id===name)!;const labels=windFormLabels(f.id,progress[f.id]),label=labels.find(l=>l.id===part)||labels[0]!,x=f.x+label.x*f.scale,z=f.z+label.z*f.scale;return [x,surface(x,z)+.15,z]}
  function annotations(focus:WindForm|null):MushroomAnnotation[]{
    if(!focus)return forms.map(f=>({id:f.id,target:f.id,title:WIND_FORMS.find(n=>n.id===f.id)!.name,detail:'同一岩原中的侵蚀形态，点击飞近观察形成因素',point:anchor(f.id),surface:false}))
    const f=forms.find(f=>f.id===focus)!,wx=f.x+(focus==='pillar'?-32:-52)*f.scale,wz=f.z-(focus==='pillar'?52:81)*f.scale,hasGrains=focus==='basin'||sandAmount>0,visibleTransport=windStrength>0&&hasGrains&&sandVisible
    const title=windStrength===0?'静风':!hasGrains?'有风无沙':!sandVisible?'主导风向':focus==='basin'?'风吹走细颗粒':'含沙气流'
    const detail=windStrength===0?'当前风力为零，吹蚀与风沙磨蚀停止。':!hasGrains?'当前缺少磨蚀沙粒，岩体保持已有形态。':!sandVisible?'北风吹向南；沙粒显示已关闭。':windVisible?'北风吹向南；浅色风带与颗粒的运动方向一致。':'颗粒随北风向南搬运；风带显示已关闭。'
    const windLabel:MushroomAnnotation={id:focus+':wind',target:focus,title,detail,point:[wx,surface(wx,wz)+.7,wz],surface:false}
    const restingNotes:Record<string,string>={joint:'岩体原有的窄裂隙，是较薄弱的部位。',hollow:'已有洼底低于周围地面。',wall:'陡壁与平顶相接，反映不同部位的抗蚀差异。',slot:'沟壑分割岩体；自然中风与流水都可能参与其形成。',slope:'残丘外侧的坡面与周围低地相接。',lowland:'残丘周围已形成的低地。'}
    const parts=windFormLabels(focus,progress[focus]).filter(l=>l.id!=='removal'||visibleTransport).map(l=>({id:`${focus}:${l.id}`,target:`${focus}:${l.id}` as Feature,title:!visibleTransport&&l.id==='wall'?'陡壁':!visibleTransport&&l.id==='slope'?'坡面':l.title,detail:!visibleTransport&&restingNotes[l.id]||l.note,point:anchor(`${focus}:${l.id}`),surface:true}))
    return [...parts,...(windStrength===0||windVisible||visibleTransport?[windLabel]:[])]
  }
  // Ignore the flat apron when framing the outcrop. A camera fit based on
  // the parent slab alone makes the surviving pillars almost disappear.
  const boundsCache=new Map<WindForm,Point3[]>()
  function bounds(id:WindForm):Point3[]{
    const cached=boundsCache.get(id)
    if(cached)return cached
    const f=forms.find(f=>f.id===id)!, box=new THREE.Box3()
    const local = new THREE.Vector3()
    for(let i=0;i<f.positions.count;i+=3){
      const x=f.x+f.positions.getX(i)*f.scale,z=f.z+f.positions.getZ(i)*f.scale,y=f.positions.getY(i)*f.scale
      if(id==='basin'?Math.abs(y-base(x,z))>.15:y>f.scale*(id==='pillar'?10:5))
        box.expandByPoint(local.set(x,y,z))
    }
    if(box.isEmpty())return []
    box.min.y=Math.min(box.min.y,0)
    box.max.y=Math.max(box.max.y,0)
    const corners=[box.min.x,box.max.x].flatMap(x=>[box.min.y,box.max.y].flatMap(y=>[box.min.z,box.max.z].map(z=>[x,y,z] as Point3)))
    boundsCache.set(id,corners)
    return corners
  }
  return {root,meshes:forms.map(f=>f.mesh),update,surface,anchor,annotations,bounds,dispose(){forms.forEach(f=>f.geometry.dispose());material.dispose();particleG.dispose();particleM.dispose();gravelG.dispose();gravelM.dispose()}}
}
