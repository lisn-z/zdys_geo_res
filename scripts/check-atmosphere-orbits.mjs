// node scripts/check-atmosphere-orbits.mjs
// 不依赖 WebGL，按升降顺序检查实际模型、尾迹、卫星距地高度和轨道面。
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {buildSync} from 'esbuild'

const result = buildSync({
  stdin:{
    resolveDir:fileURLToPath(new URL('../src/views/atmosphere-vertical-layers/',import.meta.url)),
    contents:"export {createTravelers} from './travelers';export {createOrbitView,overviewFrame} from './orbit';export {Group,PerspectiveCamera,Vector3} from 'three'",
  },
  format:'esm',bundle:true,write:false,platform:'node',
})
const {createTravelers,createOrbitView,overviewFrame,Group,PerspectiveCamera,Vector3} = await import(
  'data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64')
)
const root = new Group(), lens = new PerspectiveCamera(63)
const view=createOrbitView()
const objects = createTravelers(root,lens,view)
const jet = root.getObjectByName('高空巡航客机')
assert.equal(jet.children.length,2)
const sample = [0,.1,2.2,6.2,8,9.8,10.4,11,12,13,25,31,76,85,110,160,300,400,490,500,550,950,1200,1350,1600,1900,2200,2500,3000]
let checks = 0
for(const [w,h] of [[1440,850],[1024,768],[390,844],[360,640],[844,390]]){
  lens.setViewOffset(w,h,0,0,w,h)
  let clock=0
  for(const km of [...sample,...sample.toReversed()]){
    for(const step of [1,15,230]){
      clock+=step
      view.update(km,w,w/h)
      objects.update(km,clock,0)
      const seen = new Set()
      root.traverseVisible(o=>seen.add(o))
      for(const o of [jet,...jet.children]){
        assert.equal(seen.has(o),km>=9&&km<13,'客机及尾迹高度错误 '+km)
      }
      for(const altitude of [400,1200]){
        const orbit=root.getObjectByName(altitude+' km 圆轨道')
        const expected=altitude===400?km>85&&km<500:km>500
        assert.equal(seen.has(orbit),expected,'卫星轨道在错误分层显示 '+km)
        if(!expected)continue
        const [ribbon,sat]=orbit.children
        assert(seen.has(ribbon)&&seen.has(sat)&&sat.material.uniforms.fade.value>0)
        const uniforms=ribbon.material.uniforms
        const eye=uniforms.eye.value
        assert(eye.clone().multiplyScalar(100).distanceTo(view.eyeKm)<1e-8,'轨迹与地球眼点不一致')
        if(km<=1200)assert(eye.distanceTo(new Vector3(0,(6371+km)/100,0))<1e-8,'近景改变探测器位置')
        const radius=sat.position.clone().add(eye)
        const normal=new Vector3().crossVectors(uniforms.axis.value,uniforms.tangent.value)
        assert(Math.abs(radius.dot(normal))<1e-8,'卫星离开轨道平面')
        assert(Math.abs(radius.length()*100-6371-altitude)<1e-8,'卫星高度随观察者变化')
        assert(Math.abs(uniforms.radius.value-radius.length())<1e-8,'轨迹半径与卫星不符')
        if(km>=2200){
          const {x,y,diameter}=overviewFrame(w,h)
          assert(Math.abs(normal.dot(eye)/eye.length()+1)<1e-8,'远景镜头未正对轨道')
          assert(Math.min(x,y,w-x,h-y)>diameter/2,'轨道超出屏幕')
          // 正对轨道时，每条到轨道的视线与地心的最短距离相同。
          assert(eye.length()*75.71/Math.hypot(eye.length(),75.71)>63.71,'地球遮挡全景轨道')
        }
      }
      checks++
    }
  }
}
console.log(checks+' 组客机、尾迹及绕地轨道检查通过')
