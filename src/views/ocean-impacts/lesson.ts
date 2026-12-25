import type {Mode,State} from './types'
import {trip} from './voyageMath'
import {rainIntensity} from './climate'
import {amount,drift} from './drift'

export const lessons={
  climate:{name:'沿岸气候',title:'同纬度的海岸，为什么冷暖干湿不同？',focus:'迎风坡',steps:['水温变化','海气交换','水汽输送','沿岸降水','植被响应'],start:1,
    ask:'同样吹向岸风，哪种条件更有利于海风带来充足水汽？',options:['寒流经过','暖流经过','海温不影响蒸发'],answer:1,why:'其他条件相近时，暖海面通常蒸发更旺。向岸风把水汽带到陆地，遇山抬升冷却后更易降水。'},
  voyage:{name:'远洋航运',title:'航程短，就一定先到吗？',focus:'跟随货轮',steps:['出港','航行 ¼','航行 ½','航行 ¾','结束'],start:.4,
    ask:'船速 12 节，洋流向东 4 节。西行时，哪条航线先到？',options:['直航 720 海里','两船同时到','绕行 810 海里'],answer:2,why:'直航逆流，对地速度为 8 节，需要 90 小时。绕行避流只需 67.5 小时。若反向航行，直航能借助洋流。'},
  fish:{name:'海洋渔场',title:'不同的海水运动，怎样养育鱼群？',focus:'水下食物网',steps:['海水运动','营养补给','浮游生物','鱼群聚集','渔船作业'],start:1,
    ask:'秘鲁沿岸的表层海水被带向外海后，什么过程能补充营养盐？',options:['次表层冷水上涌','渔船聚集','表层海水蒸发'],answer:0,why:'次表层水带来营养盐，促进浮游植物生长。北海道则主要观察寒暖流交汇形成的锋区。'},
  spill:{name:'污染扩散',title:'泄漏点变清，污染就消失了吗？',focus:'追踪油膜',steps:['泄漏','12 小时','24 小时','36 小时','48 小时'],start:.63,
    ask:'泄漏点附近的示踪物减少，可以直接说明什么？',options:['污染物已经降解','当地示踪物减少','海岸已安全'],answer:1,why:'示踪物可能随洋流移到别处。局部浓度降低的同时，更远的海岸也可能受到影响。'},
}
export const initial=(mode:Mode):State=>({
  mode,t:lessons[mode].start,time:0,arrows:true,current:1,onshore:true,
  route:0,east:false,knots:12,drift:4,peru:false,power:2,currentSpeed:1,wind:2,spread:true
})
export function caption(s:State){
  const t=s.t
  switch(s.mode){
    case 'climate':
      if(t<.26)return '保持纬度、地形和背景气候相同，改变沿岸海水的相对温度。红色表示暖流，蓝色表示寒流。'
      if(t<.56)return '海洋与大气交换热量和水分。暖流使近海空气偏暖，寒流使近海空气偏冷，海面蒸发也会改变。'
      if(!s.onshore)return '风从陆地吹向海洋，海面蒸发的水汽难以输送到这片山坡。此时沿岸降水对洋流冷暖的响应较弱。'
      if(s.current<0)return '寒流使近海空气偏冷，海面蒸发较弱，低层空气较稳定。即使有向岸风，山坡得到的水汽也较少。'
      return s.current?'暖流使近海空气偏暖。向岸风带来水汽，气流沿山坡抬升、冷却，形成降水。植被变化代表长期响应。':'移除海水冷暖异常，保留背景蒸发和向岸风，观察作为对照的坡地降水。'
    case 'voyage': {
      const a=trip(s),b=trip({...s,route:s.route?0:1})
      const time=Math.abs(a.hours-b.hours)
      return (s.drift?(s.east?'直航顺流，对地速度增加。':'直航逆流，对地速度降低。'):'无流时两船对地速度相同。')+
        (time<.01?'两条航线同时到达。':(a.hours<b.hours?'所选航线早到':'所选航线晚到')+time.toFixed(1)+' 小时。')+
        (a.progress===1?'所选货轮已抵港。':'金线是所选航线，白色虚线是对照。')
    }
    case 'fish':{
      const action=s.peru?'沿岸风驱动表层海水离岸，富含营养盐的次表层冷水上涌。':'日本暖流与千岛寒流交汇，寒流输入和锋区混合有利于补充营养盐。'
      if(s.peru&&t<.045)return '沿着秘鲁海岸，风大致吹向北方。先预测近岸表水会流向哪里，再推进时间。'
      if(s.peru&&t<.31)return '受地转偏向力影响，南半球风驱动的表层海水净输运偏向风向左侧。这里表水向西离岸，下层冷水上涌补位。'
      if(!s.peru&&t<.28)return '日本暖流和千岛寒流在北海道附近相遇，形成海洋锋区。'
      return action+(t<.56?'光照充足的表层，浮游植物利用营养盐生长。':'浮游植物支撑食物网，饵料丰富的海域吸引鱼群和渔船。')
    }
    case 'spill':{
      const d=drift(s)
      if(!t)return '油轮一次性泄漏。先判断风和洋流各自的方向，再预测哪些海岸可能受到影响。'
      const move=s.currentSpeed===1?'向东':s.currentSpeed===-1?'向西':'无沿岸流'
      return (s.currentSpeed?'洋流把油膜带'+move+'。':'关闭洋流，油膜仍会扩散。')+(s.wind?'向岸风推动油膜靠岸。':'关闭风，观察沿岸输送与扩散。')+(d.landed?'已触岸的示踪物留在岸边，继续计入总量。':'当前尚无示踪物触岸。')
    }
  }
}
const pct=(v:number)=>v>0&&v<.01?'<1%':v>.99&&v<1?'>99%':Math.round(100*v)+'%'
const smooth=(a:number,b:number,x:number)=>{const r=Math.max(0,Math.min(1,(x-a)/(b-a)));return r*r*(3-2*r)}
export type Metric={name:string;value:string;ratio:number}
export function metrics(s:State):Metric[]{
  if(s.mode==='climate'){
    const wet=rainIntensity(s)
    return [{name:'近海气温趋势',value:s.t===0||!s.current?'基准':s.current>0?'偏暖':'偏冷',ratio:.5+s.current*.38*smooth(0,.3,s.t)},
      {name:'坡地降水指数',value:String(Math.round(100*wet)),ratio:wet}]
  }
  if(s.mode==='fish'){
    const feed=.23+.385*s.power
    return ['营养补给','浮游植物','鱼群聚集'].map((name,i)=>{
      const v=feed*smooth([.045,.28,.56][i]!,[.31,.59,.96][i]!,s.t)
      return {name,value:String(Math.round(v*100)),ratio:v}
    })
  }
  if(s.mode==='voyage'){
    const r=trip(s)
    return [{name:'对地速度',value:r.speed+' 节',ratio:r.speed/24},{name:'全程用时',value:r.hours.toFixed(1)+' h',ratio:r.hours/90},
      {name:'全程耗油',value:r.fuel.toFixed(1)+' 吨',ratio:r.fuel/110}]
  }
  const d=drift(s)
  return [{name:'源区留存',value:pct(d.near/amount),ratio:d.near/amount},{name:'累计触岸',value:pct(d.landed/amount),ratio:d.landed/amount}]
}
export function describe(s:State){
  switch(s.mode){
    case 'climate':return ['寒流','无流','暖流'][s.current+1]+' · '+(s.onshore?'向岸风':'离岸风')
    case 'voyage':return (s.east?'东行':'西行')+' · '+(s.route?'绕行':'直航')+' · 船 '+s.knots+' 节 · 流 '+s.drift+' 节'
    case 'fish':return (s.peru?'秘鲁 · 沿岸风':'北海道 · 交汇')+['弱','中','强'][s.power]
    case 'spill':return ['西向流','无流','东向流'][s.currentSpeed+1]+' · '+['无风','弱风','强风'][s.wind]+' · '+(s.spread?'强扩散':'弱扩散')
  }
}
