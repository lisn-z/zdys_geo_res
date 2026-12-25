import * as T from 'three'
const {abs,sin,cos,max,min,floor}=Math
export function step(a:number,b:number,x:number){
  const t=min(1,max(0,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
export const mix=(a:number,b:number,t:number)=>a+(b-a)*t
const hash=(x:number,z:number)=>{const t=sin(x*92.71+z*258.4)*32617.79;return t-floor(t)}
function noise(x:number,z:number){
  const i=floor(x),k=floor(z),u=step(0,1,x-i),v=step(0,1,z-k)
  return mix(mix(hash(i,k),hash(i+1,k),u),mix(hash(i,k+1),hash(i+1,k+1),u),v)
}
export const level=(z:number)=>12.125+.025*z
export const axis=(z:number)=>step(11,35,z)*(8.5*sin((z-25)*.093)+.6)
export const yellow=(x:number)=>-45+sin(.082*x)*5+2*sin(.188*x)
export const creek=(x:number)=>-5+sin(.117*x)*3.1+1.25*sin(.29*x)
export const isCut=(x:number,z:number)=>x>=-6&&z>=-62&&z<=-28
function ridge(x:number,z:number){return 1-abs(noise(x,z)*2-1)}
export function height(x:number,z:number){
  const dx=abs(x-axis(z)),u=x+9*noise(.1*x,.08*z),v=z+.43*x
  const n=noise(x*.12,z*.107),q=noise(x*.54,z*.36)
  const hills=step(25,72,z)*step(9,45,dx)+step(49,95,abs(x))*.75
  const relief=12*ridge(u*.023,v*.036)+5*ridge(u*.06,v*.07)+3*n+q
  let h=level(z)-.88+.51*n+.24*q+relief*hills
  if(z>52){
    const r=Math.hypot((x+8+4*sin(z*.35))/43,(z-92)/17)+.16*(n-.5)
    h=mix(6+7*r**2,h+3.2*step(52,67,z),step(.79,1.2,r))
  }
  if(z< -17){
    const d=abs(z-yellow(x)),w=7.7+1.33*sin(x*.21)
    const bed=3.1+5*(d/w)**2+n*.68+q*.19
    h=mix(bed,h,step(.93,1.5,d/w))
  }else if(z<16){
    const d=abs(z-creek(x)),w=4.2+.76*cos(.31*x)
    const bed=.08+2.35*(d/w)**1.68+.27*n
    h=mix(bed,h,step(.88,2.2,d/w))
  }
  // Keep an intact riverbed above the tunnel. On the aqueduct reach
  // the canal is entirely carried by the bridge deck.
  if(z>=-87&&z<=76&&(z<=-62||z>=-28)&&(z<=-17||z>=7)){
    const track=level(z)+min(.37,dx-3.15)-.26*max(0,dx-5)
    h=mix(track,h,step(5,10,dx))
  }
  if(z>72&&z<84)h=mix(h,level(z)-1.67,(1-step(2.7,4.1,dx))*step(72,75,z)*(1-step(80,84,z)))
  if(z<-71&&abs(x)<44)h=mix(h,9.66+.06*sin(x*.28),step(7,13,dx)*step(-71,-76,z))
  const margin=step(86+4.1*sin(x*.171)+2.21*sin(x*.3),100,z)
  if(z>80)h=mix(h,max(h,15.1+4*ridge(x*.078,z*.056)+1.43*n),margin)
  h+=step(-97,-100,z)*(.25+.12*relief)
  return h
}
export function geology(root:T.Group,hidden:T.Group,cut:T.Group){
  const geo=new T.BufferGeometry(),pts:number[]=[],rgb:number[]=[],keep:number[]=[],remove:number[]=[]
  const c=new T.Color(),green=new T.Color(0x478357),sand=new T.Color(0xcfb075),rock=new T.Color(0x817963)
  const grid=401
  for(let j=0;j<grid;j++)for(let i=0;i<grid;i++){
    const x=.5*i-100,z=.5*j-100,h=height(x,z)
    pts.push(x,h,z)
    const n=.64*noise(x*.15,z*.17)+.36*hash(i,j)
    c.setHex(0xb9c460).lerp(green,.79*n+.18).lerp(rock,step(16,32,h))
    if(z>63)c.lerp(sand,1-step(14,16,h))
    if(z< -22&&z> -68)c.lerp(sand,1-step(8.5,10.2,h))
    if(z> -19&&z<9)c.lerp(sand,1-step(2.3,6.1,h))
    c.multiplyScalar(.79+.41*hash(i,j))
    rgb.push(c.r,c.g,c.b)
    const k=i+j*grid
    if(i&&j)(isCut(x-.25,z-.25)?remove:keep).push(k-grid-1,k-1,k,k-grid-1,k,k-grid)
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(pts,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setIndex([...keep,...remove]);geo.computeVertexNormals()
  const material=new T.MeshLambertMaterial({vertexColors:true})
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 scape;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nscape=position;')
    shader.fragmentShader=`
      varying vec3 scape;
      float schash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float scNoise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(schash(i),schash(i+vec2(1.,0.)),f.x),mix(schash(i+vec2(0.,1.)),schash(i+1.),f.x),f.y);
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 hill=scape.xz+scape.y*vec2(.41,-.39);
        float stain=scNoise(hill*.78);
        float speck=scNoise(hill*4.);
        float band=scNoise(vec2(hill.x*.5+hill.y*.5,scape.y*4.+stain));
        diffuseColor.rgb*=.64+stain*.26+speck*.29+band*.18;
      `)
  }
  const block=new T.Mesh(geo,material),piece=new T.Mesh(geo.clone(),material)
  block.geometry.setIndex(keep);piece.geometry.setIndex(remove)
  block.receiveShadow=piece.receiveShadow=true
  root.add(block);hidden.add(piece)
  const side:number[]=[],colors:number[]=[],ix:number[]=[]
  function face(x0:number,z0:number,x1:number,z1:number){
    const n=Math.hypot(x1-x0,z1-z0)*2
    const layers=[0xc6a06b,0xae7749,0x886348,0xd2a369,0x976c51,0x756053]
    for(let i=0;i<=n;i++){
      const x=mix(x0,x1,i/n),z=mix(z0,z1,i/n)
      let y=height(x,z)
      for(let r=0;r<6;r++){
        const bottom=r===5?-12:min(y,2-r*2.58+.6*sin(x*.19+z*.17)+.22*hash(i,r))
        const k=side.length/3
        c.setHex(layers[r]!).multiplyScalar(.73+.34*hash(i,r))
        side.push(x,y,z,x,bottom,z);colors.push(c.r,c.g,c.b,c.r*.78,c.g*.78,c.b*.78)
        if(i)ix.push(k-12,k,k+1,k-12,k+1,k-11)
        y=bottom
      }
    }
  }
  function strata(parent:T.Group){
    const wall=new T.BufferGeometry()
    wall.setAttribute('position',new T.Float32BufferAttribute(side,3))
    wall.setAttribute('color',new T.Float32BufferAttribute(colors,3));wall.setIndex(ix);wall.computeVertexNormals()
    parent.add(new T.Mesh(wall,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})))
    side.length=colors.length=ix.length=0
  }
  face(-6,-62,-6,-28);face(-6,-28,100,-28);face(100,-62,-6,-62);face(100,-62,100,-28)
  strata(cut)
  face(-100,-100,100,-100);face(100,-100,100,-62);face(100,-28,100,100)
  face(100,100,-100,100);face(-100,100,-100,-100);strata(root)
  face(100,-62,100,-28);strata(hidden)
  const base=new T.Mesh(new T.PlaneGeometry(106,34),new T.MeshLambertMaterial({color:0x876951}))
  base.rotation.x=-Math.PI/2;base.position.set(47,-11.99,-45);cut.add(base)
}
