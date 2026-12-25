// 课件自含的程序建模资源，采用与洋流分布图一致的船体与岸线尺度。
import * as THREE from 'three'

const { sin, cos, PI } = Math
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

export class Paint {
  points: number[] = []
  colors: number[] = []
  face(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: number, shade = 1) {
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
    const brightness = (.65 + .31*Math.abs(n.y) + .17*Math.abs(n.x*.76 + n.z*.2 - n.y*.51)) * shade
    const tint = new THREE.Color(color).multiplyScalar(brightness)
    for (const v of [a,b,c]) {
      this.points.push(v.x,v.y,v.z)
      this.colors.push(tint.r,tint.g,tint.b)
    }
  }
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: number, shade = 1) {
    this.face(a,b,c,color,shade)
    this.face(a,c,d,color,shade)
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,color:number) {
    const p = (a:number,b:number,c:number) => vec(x+a*w*.5,y+b*h*.5,z+c*d*.5)
    for(const i of [-1,1]) {
      this.quad(p(i,-1,-1),p(i,1,-1),p(i,1,1),p(i,-1,1),color)
      this.quad(p(-1,i,-1),p(1,i,-1),p(1,i,1),p(-1,i,1),color)
      this.quad(p(-1,-1,i),p(1,-1,i),p(1,1,i),p(-1,1,i),color)
    }
  }
  rock(x:number,y:number,z:number,r:number,h:number,d:number,color:number) {
    const p = (i:number,top:boolean) => {
      const a=i*PI/3 + (top?.29:0)
      const k=(top?.68:1)*(1+.13*cos(3*a+x))
      return vec(x+k*r*cos(a),y+(top?.72:-.5)*h+.15*h*cos(a+z),z+k*d*sin(a))
    }
    for(let i=0;i<6;i++) {
      this.quad(p(i,false),p(i,true),p(i+1,true),p(i+1,false),color)
      this.face(p(i,true),p(i+1,true),vec(x+.12*r,y+h,z),color)
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.points,3))
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3))
    return g
  }
  mesh() {
    return new THREE.Mesh(this.geometry(),new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}))
  }
}
