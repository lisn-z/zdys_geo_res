import * as T from 'three'
import {bed,halfWidth,smooth,type Options} from './model'

const {abs,sin,cos,max,floor}=Math
export const span=264
export const east=(p:number)=>span*(.5-p)
export const station=(x:number)=>.5-x/span
export const axis=(x:number)=>7*sin(x*.018+.43)+6*sin(.039*x-1.92)
export const shore=(o:Options,x:number,side:number,d=0)=>axis(x)+side*(halfWidth(o,station(x))+d)
export const plain=6.82, crest=7.55
export function randomSource(seed:number){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
}
function hash(x:number,z:number){
  let h=Math.imul(x,374761393)+Math.imul(z,668265263)
  h=Math.imul(h^(h>>>13),1274126177)
  return ((h^(h>>>16))>>>0)/4294967296
}
function noise(x:number,z:number){
  const i=floor(x),k=floor(z),a=smooth(i,i+1,x),b=smooth(k,k+1,z)
  return (1-b)*((1-a)*hash(i,k)+a*hash(i+1,k))+b*((1-a)*hash(i,k+1)+a*hash(i+1,k+1))
}
function relief(x:number,z:number,d:number){
  // 两岸先是低平海积平原，越过农田、村庄后渐入低山丘陵。
  const seed=z<0?27:9
  const foot=102+17*sin(x*.036)+6*cos(x*.089)+13*sin(seed+x*.021)
  const ridge=1-abs(2*noise(x*.013+seed,z*.016)-1)
  const crestline=1-abs(2*noise(x*.038,z*.031+seed)-1)
  const shade=noise(.007*x,.011*z)
  const south=z>0?1:.69
  const hills=10+29*ridge+10*crestline+5*noise(x*.092,z*.08)
  return plain+smooth(foot,foot+115,d)*hills*south*(.42+1.1*shade)+
    smooth(190,384,d)*(68*shade+18*ridge)+smooth(85,124,d)*3*crestline
}
function bankHeight(x:number,z:number,d:number){
  if(d>=14)return relief(x,z,d)
  if(d>=9)return crest+(plain-crest)*smooth(9,14,d)
  if(d>=4)return crest
  const flats=.58+.39*sin(.082*x+z*.1)+.2*cos(.34*x-.39*z)
  if(d>=0)return flats+(crest-flats)*d/4
  return flats+.29*d
}
export function ground(o:Options,x:number,z:number){
  const p=station(x),d=abs(z-axis(x))-halfWidth(o,p)
  return max(bed(o,p),bankHeight(x,z,d))
}

function axisGrid(){
  const grid=[0]
  for(let x=1;x<=790;x+=x<190?1:x<260?2:x<396?4:8)grid.push(-x,x)
  return grid.sort((a,b)=>a-b)
}
export const grid=axisGrid()
export function coast(parent:T.Group,o:Options){
  const xyz:number[]=[],colors:number[]=[],ix:number[]=[]
  const moss=new T.Color('#70974a'),grass=new T.Color('#adc763'),forest=new T.Color('#276553'),leaf=new T.Color('#659847')
  const rocks=new T.Color('#829388'),sand=new T.Color('#c1a573'),silt=new T.Color('#886543')
  const glacier=new T.Color('#9c9d87'),paint=new T.Color()
  const dist=[-16,-12,-9,-7,-5,-3,-2,-1,0,4,9,11,14,22,36,51,68,76]
  for(let d=79;d<=785;d+=d<155?4:d<280?6:12)dist.push(d)
  const rows=grid.filter(x=>x%2===0&&abs(x)<=260||abs(x)>260&&x%4===0)
  for(const side of [-1,1]){
    for(const [i,x] of rows.entries()){
      for(let j=0;j<dist.length;j++){
        const d=dist[j]!,z=shore(o,x,side,d),y=ground(o,x,z),k=xyz.length/3
        const n=noise(.12*x,.1*z),f=noise(x*.041,z*.034)
        paint.copy(moss).lerp(grass,.4*n+.57*f)
        if(d<4)paint.copy(silt).lerp(sand,.44+.45*n)
        if(d===4||d===9)paint.copy(glacier)
        const wild=smooth(70,113,d),stone=smooth(12,24,y)*smooth(.53,.92,f)
        if(wild>0)paint.lerp(forest,wild).lerp(leaf,.85*n*wild).lerp(rocks,stone)
        paint.multiplyScalar(.9+.16*noise(x*.23,z*.28))
        xyz.push(x,y,z);colors.push(paint.r,paint.g,paint.b)
        if(i&&j){
          const a=k-dist.length-1,b=k-1,c=k-dist.length
          if(side>0)ix.push(a,c,k,a,k,b)
          else ix.push(a,k,c,a,b,k)
        }
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(ix);g.computeVertexNormals()
  const mat=new T.MeshLambertMaterial({vertexColors:true})
  mat.onBeforeCompile=s=>{
    s.vertexShader='varying vec3 site;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n site=position;')
    s.fragmentShader='varying vec3 site;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 uvQ=site.xz+.56*site.y;
      float grain=sin(uvQ.x*2.1+1.2*sin(uvQ.y*4.))*cos(uvQ.y*2.2+.8*cos(uvQ.x*3.));
      float area=sin(uvQ.x*.54+sin(uvQ.y*.93))*sin(uvQ.y*.59+cos(uvQ.x*.81));
      diffuseColor.rgb*=1.+grain*.073*(1.-smoothstep(.2,1.,length(fwidth(uvQ))))+area*.1;
      if(site.y<6.80&&site.y>.78){
        // 海塘迎水坡砌石。远景按像素覆盖率淡出水平石缝。
        vec2 face=vec2(site.x*.84,site.y*1.72);
        float aa=length(fwidth(face));
        face.x+=.5*mod(floor(face.y),2.);
        vec2 margin=abs(fract(face)-.5);
        float seam=smoothstep(.43,.5,max(margin.x,margin.y));
        diffuseColor.rgb*=(.88+.2*smoothstep(.7,2.6,site.y))*(1.-.32*seam*(1.-smoothstep(.06,.59,aa)));
      }
    `)
  }
  const land=new T.Mesh(g,mat)
  land.name='杭州湾两岸滩地与远山'
  land.receiveShadow=true;parent.add(land)
  const pos=g.getAttribute('position')
  const wetCols=dist.indexOf(0)
  let depth=o.depth
  // 单独切换沙坎水深时，同步更新水下岸坡。堤顶、村庄和水尺仍留在原处。
  return (v:Options)=>{
    if(depth===v.depth)return
    depth=v.depth
    for(let row=0;row<pos.count;row+=dist.length){
      const x=pos.getX(row)
      for(let j=0;j<wetCols;j++){
        const k=row+j
        pos.setY(k,ground(v,x,pos.getZ(k)))
      }
    }
    pos.needsUpdate=true
    g.computeVertexNormals()
    g.computeBoundingSphere()
  }
}
