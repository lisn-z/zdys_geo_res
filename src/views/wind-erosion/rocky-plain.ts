import * as THREE from 'three'
import {groundHeight,smooth} from './model'

// The foreground, scattered erosional remnants and horizon are connected
// parts of one surface. Widen the sampling interval only beyond the walk area.
function relief(x:number,z:number){
  const radius = Math.hypot(x,z)
  if(radius<155)return groundHeight(x,z)
  const u=x+21*Math.sin(.017*z)+7*Math.cos(.041*x+.023*z)
  const v=z+32*Math.sin(.011*x+.007*z)+12*Math.sin(.03*x-.019*z)
  const bedding=.48*Math.sin(.009*u+.004*v)+.33*Math.cos(.014*v)+.21*Math.sin(.022*u-.008*v)
  const grooves=.42*Math.cos(.052*u+.021*v)+.33*Math.sin(.043*v)+.25*Math.sin(.103*u-.038*v)
  const crest=bedding+.29*grooves
  const distant=smooth(450,2400,radius)
  const apron=(6+26*distant)*smooth(-.32,.62,crest)
  const bench=(15+48*distant)*smooth(.12,.32,crest)
  const outcrops=(18+46*distant)*smooth(.42,.59,crest+.07*Math.sin(.073*v))
  // Long gaps in the escarpment open onto the more distant low hills.
  // Vary the silhouette by direction as well as depth to avoid a ring wall.
  const opening=smooth(-.6,.8,.72*Math.sin(.003*u-.002*v)+.6*Math.sin(.005*v+.001*u))
  const skyline=distant*(22+56*smooth(-.52,.61,bedding)+60*smooth(.41,.92,crest))
  const reliefScale=.95-(.17+.48*opening)*smooth(310,1650,radius)
  const rough=grooves*(2+9*distant)+5*Math.sin(.017*u+.011*v)
  return groundHeight(x,z)+smooth(155,370,radius)*reliefScale*Math.max(0,apron+bench+outcrops+skyline+rough)
}

export function createRockyPlain(){
  const half=[0]
  for(const [edge,step] of [[140,10],[600,7],[1300,14],[2700,25],[4400,48]] as const){
    while(half[half.length-1]!<edge)half.push(Math.min(edge,half[half.length-1]!+step))
  }
  const axis=[...half.slice(1).reverse().map(x=>-x),...half]
  const n=axis.length
  const geometry=new THREE.PlaneGeometry(1,1,n-1,n-1)
  const p=geometry.getAttribute('position')
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){
    const x=axis[j]!,z=axis[i]!
    p.setXYZ(i*n+j,x,relief(x,z),z)
  }
  geometry.computeVertexNormals()
  function segment(value:number){
    let left=0,right=n-1
    while(right>left+1){const mid=(left+right)>>1;if(axis[mid]!<=value)left=mid;else right=mid}
    return left
  }
  function sample(x:number,z:number){
    const i=segment(x),j=segment(z)
    const u=(x-axis[i]!)/(axis[i+1]!-axis[i]!),v=(z-axis[j]!)/(axis[j+1]!-axis[j]!)
    const k=j*n+i,a=p.getY(k),b=p.getY(k+n),c=p.getY(k+n+1),d=p.getY(k+1)
    return u+v<=1?a+u*(d-a)+v*(b-a):c+(1-u)*(b-c)+(1-v)*(d-c)
  }
  return {geometry,sample}
}

// Haze depends on view distance, so walking up to a spur restores its contrast.
export const plainMaterial = `
  float reliefHeight=max(0.,gWorld.y);
  float scarp=1.-abs(inverseTransformDirection(normal,viewMatrix).y);
  float rockMask=smoothstep(.3,7.,reliefHeight)*(.3+.64*smoothstep(.015,.42,scarp));
  float bed=gWorld.y*.93+.3*sin(gWorld.x*.095)+.21*cos(gWorld.z*.076);
  float layer=.06*sin(bed)*(1.-smoothstep(.7,2.,fwidth(bed)));
  float streak=texture2D(rockPhoto,vec2(gWorld.x+gWorld.z*.8,gWorld.y)*.036).r;
  vec3 stone=vec3(.46,.30,.17)*(.81+layer+.42*streak);
  diffuseColor.rgb=mix(diffuseColor.rgb,stone,rockMask);
`
