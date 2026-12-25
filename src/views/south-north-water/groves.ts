import * as T from 'three'

// 沿三角网面落根。中线地表取左上至右下的对角线，东线相反。
export function treeGround(sample:(x:number,z:number)=>number,spacing:number,mainDiagonal:boolean){
  return (x:number,z:number)=>{
    const a=Math.floor(x/spacing)*spacing,b=Math.floor(z/spacing)*spacing
    const u=(x-a)/spacing,v=(z-b)/spacing
    const h00=sample(a,b),h11=sample(a+spacing,b+spacing)
    if(mainDiagonal)return u>v?
      h00*(1-u)+sample(a+spacing,b)*(u-v)+h11*v:
      h00*(1-v)+sample(a,b+spacing)*(v-u)+h11*u
    const h10=sample(a+spacing,b),h01=sample(a,b+spacing)
    return u+v<=1?h00*(1-u-v)+h10*u+h01*v:h11*(u+v-1)+h10*(1-v)+h01*(1-u)
  }
}

// 用树冠本地坐标生成叶簇明暗，近看仍有细节，远看按像素宽度淡出避免闪烁。
export function leaves(){
  const mat=new T.MeshLambertMaterial()
  mat.onBeforeCompile=p=>{
    p.vertexShader='varying vec3 crown;\n'+p.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncrown=position;')
    p.fragmentShader='varying vec3 crown;\n'+p.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float nearLeaf=1.-smoothstep(.018,.18,length(fwidth(crown)));
      vec3 lobes=crown*13.+2.1*sin(8.*crown.yzx)+1.73*cos(5.*crown.zxy);
      float fleck=sin(lobes.x+.74*lobes.z)*sin(lobes.y-.57*lobes.z);
      float lit=smoothstep(-.48,.67,crown.y+.24*fleck);
      diffuseColor.rgb*=mix(vec3(.45,.63,.81),vec3(1.22,1.21,.97),lit);
      diffuseColor.rgb+=vec3(.072,.092,.026)*lit;
      diffuseColor.rgb+=vec3(.095,.124,.035)*smoothstep(.35,.58,fleck)*nearLeaf*(.36+.64*lit);
    `)
  }
  return mat
}
export function canopy(){
  const g=new T.OctahedronGeometry(1,1)
  const p=g.getAttribute('position'),n=g.getAttribute('normal')
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const spread=1+.135*Math.sin(5*x+6*y-2*z)
    p.setXYZ(i,x*spread,y*.93+.09*Math.sin(5*z+3*x),z*spread)
    n.setXYZ(i,x*.84,y,z*.84)
  }
  return g
}
