import type * as THREE from 'three'

// Vary the scale of strata independently of the rock photo. Local vertical
// streaks cross beds, and discontinuous seams follow a gently dipping surface.
export const sandstone=`
 vec2 site=labWorld.xz;
 float strataY=labWorld.y+.036*site.x-.019*site.y+5.*sin(dot(site,vec2(.003,.005)))+2.8*(macro-.5);
 float bedding=texture2D(labNoise,vec2(strataY*.000125,.71)).r;
 float seam=texture2D(labNoise,vec2(strataY*.00045,.26)).r;
 float streak=texture2D(labNoise,(site+labWorld.y*vec2(.055,.037))*.00026).r;
 float weather=texture2D(labNoise,site*.000035+vec2(.29,.47)).r;
 float mottling=texture2D(labNoise,(site+vec2(.16,.86)*labWorld.y)*.000115).r;
 vec3 sediment=vec3(.31,.225,.14)*(.72+grain);
 vec3 redRock=mix(vec3(.294,.050,.033),vec3(.68,.211,.081),smoothstep(.26,.78,bedding*.43+weather*.57));
 float belt=texture2D(labNoise,vec2(strataY*.00075+streak*.001,.125)).r;
 redRock*=1.-.23*smoothstep(.72,.84,belt)*smoothstep(.3,.65,weather);
 redRock*=.75+.58*grain+.25*smoothstep(.32,.63,mottling);
 redRock*=1.-.36*smoothstep(.72,.82,seam)*smoothstep(.28,.75,mottling);
 redRock*=1.-.29*smoothstep(.58,.74,streak)*smoothstep(.23,.60,weather);
 diffuseColor.rgb=mix(sediment,redRock,smoothstep(.12,.25,labGeology));
 grain+=.11*seam+.12*streak;
`

export const woodland=`
 float slope=clamp(norm.y,0.,1.);
 vec2 rotateSite=mat2(.8,-.6,.6,.8)*site;
 vec2 shift=vec2(weather,mottling)*.18;
 vec3 first=texture2D(labCanopy,rotateSite*.0029+shift).rgb;
 vec3 second=texture2D(labCanopy,site*.0091+vec2(.61,.28)).rgb;
 float leaves=dot(mix(first,second,.38),vec3(.29,.61,.1));
 float shrub=texture2D(labNoise,rotateSite*.00016).r;
 float stand=texture2D(labNoise,site*.000025+.12).r;
 float ledge=slope+(shrub-.5)*.32+(mottling-.5)*.12;
 float age=smoothstep(.34,.66,labGeology);
 float cover=smoothstep(.51,.67,ledge)*age;
 vec3 green=mix(vec3(.025,.115,.049),vec3(.255,.372,.055),smoothstep(.29,.74,stand*.59+shrub*.41));
 green*=(.78+.33*smoothstep(.09,.23,leaves)+.23*(weather-.4));
 float strand=1.-smoothstep(1.,7.+19.*weather,labBank+4.*shrub);
 vec3 beach=mix(vec3(.25,.154,.081),vec3(.64,.48,.275),shrub*.45+mottling*.55);
 diffuseColor.rgb=mix(mix(diffuseColor.rgb,green,cover),beach,age*strand);
 grain=mix(grain,leaves+shrub*.18,cover);
 // labCliffSurface
`

/** Project the widening joint onto the actual rock triangles. The volume
 * guard excludes the opposite face and other scarps at the same altitude. */
export function attachCliffWeathering(terrain:THREE.Material,origin:THREE.Vector3,map:THREE.Texture,contacts:THREE.Vector3[]){
 const compile=terrain.onBeforeCompile,key=terrain.customProgramCacheKey()
 const strength={value:0},opening={value:0}
 terrain.customProgramCacheKey=()=>key+'-scarp-v2-'+contacts.length
 terrain.onBeforeCompile=(shader,renderer)=>{
  compile.call(terrain,shader,renderer)
  shader.uniforms.labScarp={value:origin}
  shader.uniforms.labContacts={value:contacts}
  shader.uniforms.labStrength=strength
  shader.uniforms.labOpening=opening
  shader.uniforms.labJoints={value:map}
  shader.fragmentShader=`
   uniform vec3 labContacts[${contacts.length}];
   uniform vec3 labScarp;
   uniform float labStrength,labOpening;
   uniform sampler2D labJoints;
  `+shader.fragmentShader.replace('// labCliffSurface',`
   vec3 wallOffset=labWorld-labScarp;
   // The valley shadow map covers kilometres. Local contact shading ties
   // the loose blocks to the scarp and later to the debris on the ground.
   if(labStrength>0. && dot(wallOffset,wallOffset)<250.*250.){
    vec3 localRock=vec3(dot(wallOffset.xz,vec2(.8660254,.5)),wallOffset.y,dot(wallOffset.xz,vec2(-.5,.8660254)));
    float proximity=0.;
    for(int i=0;i<${contacts.length};i++){
     vec3 delta=localRock-labContacts[i];
     proximity+=1.-smoothstep(60.,640.,dot(delta,delta));
    }
    diffuseColor.rgb*=1.-.73*min(proximity,1.);
   }
   if(labStrength>0. && dot(wallOffset,wallOffset)<128.*128.){
    vec2 localWall=vec2(dot(wallOffset.xz,vec2(.8660254,.5)),wallOffset.y);
    vec3 trace=texture2D(labJoints,.5+localWall/192.).rgb;
    float flecks=texture2D(labNoise,localWall*.003).r;
    float scrape=trace.b*labOpening;
    float edge=smoothstep(.74-.42*labStrength,1.-.21*labStrength,trace.r);
    float crack=mix(trace.r,edge,.48)*(.3+.7*labStrength);
    vec3 dry=vec3(.86,.34,.133)*(.64+.46*grain+.25*flecks);
    diffuseColor.rgb=mix(diffuseColor.rgb,dry,.72*scrape);
    diffuseColor.rgb*=1.+trace.g*.46*labStrength;
    diffuseColor.rgb*=1.-crack*.94*(1.-scrape*.54);
    grain+=trace.g*.25-crack*1.35+scrape*.23;
   }`)
 }
 terrain.needsUpdate=true
 return {strength,opening}
}

/** The loose rock keeps its own bedding while rotating away from the cliff. */
export function makeSlabMaterial(stone:THREE.Material,origin:THREE.Vector3){
 const slab=stone.clone(),key=stone.customProgramCacheKey()
 slab.customProgramCacheKey=()=>key+'-slab-v1'
 slab.onBeforeCompile=(shader,renderer)=>{
  stone.onBeforeCompile.call(stone,shader,renderer)
  shader.uniforms.labSeat={value:origin}
  shader.vertexShader='uniform vec3 labSeat;varying float labFresh;\n'+shader.vertexShader.replace('#include <project_vertex>',`
   vec3 seat=position+vec3(0.,0.,3.);
   labWorld=labSeat+vec3(.8660254*seat.x-.5*seat.z,seat.y,.5*seat.x+.8660254*seat.z);
   labFresh=1.-smoothstep(.14,.82,normal.z);
   #include <project_vertex>`)
  shader.fragmentShader='varying float labFresh;\n'+shader.fragmentShader.replace('#include <alphamap_fragment>',`
   float chips=texture2D(labNoise,(labWorld.xy+labWorld.z*.27)*.0021).r;
   float iron=texture2D(labNoise,(labWorld.xy+vec2(.19,.46)*labWorld.z)*.00074).r;
   float veins=smoothstep(.51,.74,texture2D(labNoise,vec2(.0008*labWorld.x,.002*labWorld.y+.001*iron)).r);
   vec3 splitFace=vec3(.54,.138,.054)*(.32+grain*.48+chips*.31+iron*.42);
   diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.82,.68,.67),splitFace,labFresh*.86)*(1.-.34*veins);
   grain+=.17*chips;
   #include <alphamap_fragment>`)
 }
 return slab
}
