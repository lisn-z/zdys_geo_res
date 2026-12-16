import * as THREE from 'three'
import type { SaltSceneState } from './types'
import { dryingDayNight } from './day-night'

/** Local sunlight and a restrained air shimmer: no boiling bubbles or steam. */
export function createDryingEffects(scene: THREE.Scene, pan: THREE.Vector3, sunDirection: THREE.Vector3) {
  const group = new THREE.Group(); scene.add(group)
  const geometry = new THREE.PlaneGeometry(1, 1)
  const direction=sunDirection.clone().normalize()
  const uniforms = {
    time: {value: 0}, strength: {value: 0}, moving: {value: 0}, wet: {value: 1},
    sunDirection: {value: direction}, mud: {value: 0},
    panCenter: {value: new THREE.Vector2(pan.x,pan.z)},
  }
  const beamMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    uniforms,
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 vUv;uniform float strength;
      void main(){float x=abs(vUv.x-.5)*2.;float soft=pow(max(0.,1.-x*x),3.);
        float ends=smoothstep(0.,.035,vUv.y)*(1.-smoothstep(.25,1.,vUv.y));
        gl_FragColor=vec4(.98,.88,.65,soft*ends*strength*.036);}`,
  })
  // A single diffuse band shares the actual sky/light vector. Its lower end is
  // on a sun-facing rim, never a separately aimed spotlight through the wall.
  const beam=new THREE.Mesh(geometry,beamMaterial);beam.renderOrder=3;group.add(beam)
  const lightMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    uniforms,
    vertexShader: 'varying vec2 vUv;varying vec3 vWorld;void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `varying vec2 vUv;varying vec3 vWorld;uniform float time,strength,moving,wet,mud;
      uniform vec3 sunDirection;uniform vec2 panCenter;
      float directSun(){
        if(sunDirection.y<=0.)return 0.;
        vec2 d=sunDirection.xz;float distanceToWall=1000.;float wallHeight=.6;
        if(mud>.5){
          // Intersect the upstream sides of the real 7 x 5 m retaining bank.
          vec2 lo=vec2(-8.5,-2.9),hi=vec2(-1.5,2.1);
          if(abs(d.x)>.00001)distanceToWall=min(distanceToWall,((d.x>0.?hi.x:lo.x)-vWorld.x)/d.x);
          if(abs(d.y)>.00001)distanceToWall=min(distanceToWall,((d.y>0.?hi.y:lo.y)-vWorld.z)/d.y);
          wallHeight=.375;
        }else{
          // The pan is an irregular ellipse. Conservative inner radii prevent
          // a highlight from leaking through its thick, rounded stone walls.
          vec2 radii=vec2(1.78,.99),p=(vWorld.xz-panCenter)/radii,ray=d/radii;
          float a=dot(ray,ray),b=dot(p,ray),c=dot(p,p)-1.;
          if(c>=0.||a<.000001)return 0.;
          distanceToWall=(-b+sqrt(max(0.,b*b-a*c)))/a;
        }
        return smoothstep(wallHeight+.005,wallHeight+.025,vWorld.y+sunDirection.y*max(0.,distanceToWall));
      }
      void main(){vec2 p=(vUv-.5)*2.;float mask=1.-smoothstep(.5,.98,length(p));
        float glint=pow(max(0.,sin(p.x*29.+sin(p.y*17.-time*.8)*.8+time*.7)),20.);
        glint*=pow(max(0.,sin(p.y*39.+time*.35)),14.);
        gl_FragColor=vec4(1.,.93,.75,mask*directSun()*strength*(.035+glint*.22*wet));}`,
  })
  const light=new THREE.Mesh(geometry,lightMaterial); light.rotation.x=-Math.PI/2;light.renderOrder=2;group.add(light)
  // Fine warm/cool refraction contours rise slowly, with no opaque white plumes.
  const airMaterial=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false,uniforms,
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 vUv;uniform float time,strength,moving;
      void main(){float y=vUv.y;float drift=sin(y*14.-time*1.1)*.012+sin(y*23.-time*.7)*.006;
        float bands=sin((vUv.x+drift)*83.);float edge=pow(max(0.,bands),36.);
        float envelope=smoothstep(0.,.15,y)*(1.-smoothstep(.45,1.,y));
        envelope*=smoothstep(0.,.16,vUv.x)*(1.-smoothstep(.84,1.,vUv.x));
        float breaks=.4+.6*pow(sin(vUv.x*37.+y*11.+time*.4),2.);
        gl_FragColor=vec4(.91,.91,.74,edge*envelope*breaks*strength*moving*.15);}`,
  })
  const air=new THREE.Mesh(geometry,airMaterial);air.renderOrder=4;group.add(air)
  const side=new THREE.Vector3(), toward=new THREE.Vector3()
  const midpoint=new THREE.Vector3(),end=new THREE.Vector3(),beamEnd=new THREE.Vector3(),basis=new THREE.Matrix4(),forward=new THREE.Vector3()
  let clock=0
  return {
    update(state:SaltSceneState,camera:THREE.Camera,delta:number){
      const mud=state.stage===1&&state.raked>=1&&state.drying<1
      const brine=state.stage===3&&state.filled&&state.water>.025
      group.visible=mud||state.stage===3&&state.filled
      if(!group.visible)return
      const running=mud||brine&&state.evaporating
      if(running)clock+=delta
      direction.copy(sunDirection).normalize()
      const daylight=mud?dryingDayNight(state.drying).daylight:1
      uniforms.time.value=clock;uniforms.strength.value=(.45+(state.sunshine-.65)/.7*.55)*daylight
      uniforms.moving.value=running?1:0;uniforms.wet.value=brine?1:0;uniforms.mud.value=mud?1:0
      end.set(mud?-5:pan.x,mud?.089:.19+THREE.MathUtils.clamp(state.water/8,0,1)*.21+.008,mud?-.4:pan.z)
      light.position.copy(end);light.scale.set(mud?6.5:3.55,mud?4.3:1.95,1)
      if(mud){
        // At the current low sun, only the far, down-sun corner clears the bank.
        beamEnd.set(direction.x<0?-2.2:-7.8,.091,direction.z<0?1.7:-2.5)
      }else{
        const angle=Math.atan2(direction.z*1.42,direction.x*2.45)
        beamEnd.set(pan.x+Math.cos(angle)*2.45*.875,.595,pan.z+Math.sin(angle)*1.42*.875)
      }
      toward.copy(camera.position).sub(beamEnd).normalize();side.crossVectors(direction,toward)
      if(side.lengthSq()<.0001)side.crossVectors(direction,new THREE.Vector3(0,1,0))
      side.normalize();forward.crossVectors(side,direction).normalize();basis.makeBasis(side,direction,forward)
      const length=14
      midpoint.copy(beamEnd).addScaledVector(direction,length*.5)
      beam.visible=direction.y>0;beam.position.copy(midpoint);beam.quaternion.setFromRotationMatrix(basis);beam.scale.set(mud?.8:.55,length,1)
      air.visible=running;air.position.copy(end);air.position.y+=.42
      air.rotation.set(0,Math.atan2(camera.position.x-end.x,camera.position.z-end.z),0)
      air.scale.set(mud?5.2:3.25,.86,1)
    },
    dispose(){scene.remove(group);geometry.dispose();beamMaterial.dispose();lightMaterial.dispose();airMaterial.dispose()},
  }
}
