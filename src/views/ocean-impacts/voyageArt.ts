import * as T from 'three'

export type Point = [number, number, number]
const v = new T.Vector3()
const c = new T.Color()

// 烘入顶点色，码头和船上所有细节各用一次绘制。
export class Yard {
  pos:number[]=[]
  colors:number[]=[]
  tri(a:Point,b:Point,d:Point,col:number,lit=1) {
    this.pos.push(...a,...b,...d)
    c.setHex(col).multiplyScalar(lit)
    for(let i=0;i<3;i++) this.colors.push(c.r,c.g,c.b)
  }
  quad(a:Point,b:Point,d:Point,e:Point,col:number,lit=1) {
    this.tri(a,b,d,col,lit)
    this.tri(a,d,e,col,lit)
  }
  box(x:number,y:number,z:number,w:number,h:number,l:number,col:number,lit=1) {
    const a=x-w/2,b=x+w/2,u=y-h/2,t=y+h/2,f=z-l/2,k=z+l/2
    this.quad([a,t,f],[a,t,k],[b,t,k],[b,t,f],col,lit)
    this.quad([a,u,f],[b,u,f],[b,u,k],[a,u,k],col,lit*.6)
    this.quad([a,u,k],[b,u,k],[b,t,k],[a,t,k],col,lit*.94)
    this.quad([a,u,f],[a,t,f],[b,t,f],[b,u,f],col,lit*.9)
    this.quad([a,u,f],[a,u,k],[a,t,k],[a,t,f],col,lit*.89)
    this.quad([b,u,f],[b,t,f],[b,t,k],[b,u,k],col,lit*.89)
  }
  rod(a:Point,b:Point,r:number,col:number,n=6,r2=r) {
    const dir = new T.Vector3().subVectors(v.fromArray(b),new T.Vector3(...a)).normalize()
    const p = new T.Vector3(0,Math.abs(dir.y)>.95?0:1,Math.abs(dir.y)>.95?1:0).cross(dir).normalize()
    const q = new T.Vector3().crossVectors(dir,p)
    let lastA:Point|undefined, lastB:Point|undefined
    for(let i=0;i<=n;i++) {
      const phi=i*Math.PI*2/n
      v.copy(p).multiplyScalar(Math.cos(phi)).addScaledVector(q,Math.sin(phi))
      const lo:Point=[a[0]+r*v.x,a[1]+r*v.y,a[2]+r*v.z]
      const hi:Point=[b[0]+r2*v.x,b[1]+r2*v.y,b[2]+r2*v.z]
      if(lastA && lastB) {
        this.quad(lastA,lo,hi,lastB,col)
        if(r2>0)this.tri(lastB,hi,b,col)
      }
      lastA=lo;lastB=hi
    }
  }
  build(){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(this.pos,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    geo.computeVertexNormals()
    return new T.Mesh(geo,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
  }
}
