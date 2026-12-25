import * as T from 'three'
import {noise,fbm,smooth} from '@/components/common/landform-lab/math'

// Fractal scallops, a level condensation base and a soft drift of falling rain.
// Compute lighting at creation so the cloud costs only a few translucent quads.
function cloudMap(seed:number) {
  const w=300,h=136,bytes=new Uint8Array(w*h*4)
  function height(x:number,y:number) {
    const n=fbm(x*7+seed,y*3+13)+.27*fbm(x*22,y*10)+.09*noise(x*82,y*40)
    const arch=.48+.28*Math.sin(x*3.1)-.17*Math.abs(x-.48)
    return arch-y+.42*(n-.67)
  }
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=i/w,y=j/h,k=(j*w+i)*4
    const n=fbm(x*14+seed,y*6)
    const f=height(x,y)
    const side=smooth(0,.1,Math.min(x,1-x)+.067*(n-.5))
    const density=smooth(-.025,.07,f)*smooth(.07,.27,y+.2*(n-.5))*side
    const light=smooth(.17,.86,y+n*.31+.13*smooth(.15,.01,f))
    const rim=.32*smooth(.22,0,f)+.15*fbm(x*6+seed,y*5)
    const depth=height(x-.022,y+.048)-f
    const lum=.55*light+.19*(1-smooth(-.14,.08,depth))+rim
    bytes[k]=Math.min(255,68+205*lum)
    bytes[k+1]=Math.min(255,107+172*lum)
    bytes[k+2]=Math.min(255,160+129*lum)
    bytes[k+3]=255*density
  }
  const tex=new T.DataTexture(bytes,w,h)
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter
  tex.generateMipmaps=true;tex.needsUpdate=true
  return tex
}

export function cumulus(group:T.Group) {
  const near=cloudMap(1), far=cloudMap(9)
  // 同一朵云由远及近合成。按每张云片中心排序会在转动镜头时交换前后层。
  let order=7
  function sheet(map:T.Texture,w:number,h:number,x:number,y:number,z:number,opacity:number){
    const m=new T.SpriteMaterial({map,opacity,depthWrite:false,transparent:true})
    const sprite=new T.Sprite(m)
    sprite.position.set(x,y,z)
    sprite.scale.set(w,h,1)
    sprite.renderOrder=order++
    group.add(sprite)
    return sprite
  }
  sheet(far,43,15,-4,1,-3,.99)
  sheet(near,36,17,1,2,0,.99)
  sheet(far,26,9,12,-.2,2,.93)
  const base=sheet(near,29,7,-5,-1.1,2.3,.83)
  const veil=sheet(far,40,5,-.5,-2,4,.48)
  return (wet:number,time:number)=>{
    base.material.color.setRGB(1-.32*wet,1-.26*wet,1-.17*wet)
    veil.position.x=1.8*Math.sin(time*.36)
  }
}

export function surf(root:T.Group,shore:(x:number)=>number){
  const geom=new T.PlaneGeometry(300,1,580,1).rotateX(-Math.PI/2)
  const pos=geom.attributes.position!
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i)
    pos.setXYZ(i,x,.065,shore(x)+pos.getZ(i)*10+3.75)
  }
  const clock={value:0}
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{clock},
    vertexShader:`
    varying vec2 c;
    void main(){c=vec2(position.x,8.75-10.*uv.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
    uniform float clock;
    varying vec2 c;
    void main(){
      float t=clock*1.5;
      float a=.14*sin(c.x*3.+t)+.18*sin(c.x*1.1+t*.85)+.09*sin(c.x*9.-t)+.08*sin(c.x*17.-t);
      float d=c.y+a;
      float l=.5+.5*cos(4.*d+.8*sin(c.x*1.3)+t);
      float streak=smoothstep(.54,.95,l)*(1.-smoothstep(0.,3.,d));
      float foam=max(1.-smoothstep(.3,1.25,d),streak);
      vec3 color=mix(vec3(.026,.78,.66),vec3(.85,.98,1.),foam);
      gl_FragColor=vec4(color,.54*(1.-smoothstep(.1,8.7,d))+.39*foam);
      #include <colorspace_fragment>
    }`
  })
  const sea=new T.Mesh(geom,mat)
  sea.renderOrder=2
  root.add(sea)
  return (time:number)=>{clock.value=time}
}
