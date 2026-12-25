import * as T from 'three'
import {Drawing,ease,generator} from './drawing'
import {timber} from './landmarks'
import {bed} from './hydraulics'
import {digEnd,digStart,heading,stroke,progressBetweenWells} from './dig-plan'

// 施工剖面中的工匠另作放大。用相同的掘进进度驱动落镐、土块脱落与掘进面后移。
export function digger(parent:T.Group){
  const site=new T.Group(),body=new T.Group(),tool=new T.Group()
  parent.add(site)
  site.add(body,tool)
  const unit=new T.SphereGeometry(1,14,10)
  const mats=new Map<string,T.MeshStandardMaterial>()
  function oval(group:T.Group,color:string,x:number,y:number,z:number,w:number,h:number,d:number,tilt=0){
    if(!mats.has(color))mats.set(color,new T.MeshStandardMaterial({color,roughness:.97}))
    const m=new T.Mesh(unit,mats.get(color))
    m.scale.set(w,h,d);m.position.set(x,y,z);m.rotation.z=tilt
    group.add(m)
    return m
  }
  const boots='#613420',blue='#15577a',cloth='#398599',linen='#f7d597',skin='#be7141'
  // 一膝着地，一脚踏实，躯干前倾，双手握镐。
  const legs=new Drawing()
  timber(legs,[1.66,.55,-.17],[1.29,.17,-.16],.16,blue)
  timber(legs,[1.29,.17,-.16],[2.06,.13,-.18],.124,'#224665')
  timber(legs,[1.7,.57,.1],[1.12,.68,.14],.17,blue)
  timber(legs,[1.12,.68,.14],[1.23,.17,.14],.124,'#235578')
  legs.mesh(site)
  oval(site,boots,1.14,.087,.14,.246,.085,.132)
  oval(site,boots,2.08,.18,-.16,.121,.206,.136,.26)
  oval(site,blue,1.11,.665,.14,.161,.165,.161)
  oval(site,blue,1.68,.551,0,.272,.19,.29)
  oval(body,cloth,1.54,.925,0,.28,.47,.281,.395)
  oval(body,'#94472a',1.63,.69,0,.275,.081,.282,.27)
  oval(body,linen,1.356,1.278,0,.251,.122,.261,.44)
  oval(body,skin,1.256,1.504,0,.206,.258,.198,.24)
  oval(body,'#472b21',1.211,1.37,0,.176,.149,.207,.4)
  oval(body,skin,1.048,1.492,0,.057,.053,.069)
  oval(body,'#462f21',1.094,1.549,.131,.023,.019,.017)
  oval(body,skin,1.336,1.492,.185,.042,.057,.032)
  oval(body,linen,1.254,1.716,0,.251,.147,.24,.16)
  oval(body,'#c98339',1.257,1.636,0,.262,.059,.249,.07)
  oval(body,linen,1.498,1.51,0,.092,.238,.19,.36)
  const metal=new Drawing()
  timber(metal,[-.03,0,0],[1.20,0,0],.046,'#e0a567')
  timber(metal,[0,-.255,0],[0,.25,0],.083,'#98aeb6')
  timber(metal,[0,-.255,0],[-.055,-.36,0],.049,'#e4ede3')
  timber(metal,[0,.25,0],[-.06,.4,0],.048,'#e4ede3')
  metal.mesh(tool)
  const arms=[-1,1].map(dir=>{
    const upper=oval(site,cloth,0,0,0,1,.092,.107)
    const lower=oval(site,skin,0,0,0,1,.064,.067)
    const grip=oval(tool,skin,dir<0?.47:.91,0,dir*.036,.091,.084,.081)
    const hand=new T.Vector3(),elbow=new T.Vector3(),shoulder=new T.Vector3()
    return (sway:number)=>{
      hand.copy(grip.position).applyQuaternion(tool.quaternion).add(tool.position)
      shoulder.set(1.409-sway,1.162-sway*.6,dir*.222)
      elbow.lerpVectors(shoulder,hand,.50)
      elbow.y-=dir>0?.27:.12
      elbow.z+=dir*.077
      for(const part of [upper,lower]){
        const a=part===upper?shoulder:elbow,b=part===upper?elbow:hand
        part.position.lerpVectors(a,b,.5)
        part.scale.x=a.distanceTo(b)*.5+.055
        part.rotation.z=Math.atan2(b.y-a.y,b.x-a.x)
      }
    }
  })
  const basket=new Drawing(),soil=new Drawing(),random=generator(415)
  for(let i=0;i<8;i++)timber(basket,[0,.055*i,0],[0,.055*i+.056,0],.296+i*.024,i%2?'#d18a43':'#f1ba62')
  for(let i=0;i<20;i++)soil.lump((random()-.5)*.55,0,(random()-.5)*.49,.137,.113+random()*.12,.143,'#b4703d',random)
  const bin=basket.mesh(parent),fill=soil.mesh(parent)
  const grit=new T.InstancedMesh(new T.DodecahedronGeometry(.072),new T.MeshBasicMaterial(),32)
  const fragments=Array.from({length:grit.count},(_,i)=>{
    grit.setColorAt(i,new T.Color(i%3===0?'#ffd293':i%3===1?'#b66b3a':'#e9a864'))
    return [random(),random(),random()] as const
  })
  const m=new T.Matrix4()
  grit.frustumCulled=false
  parent.add(grit)
  const pile=new Drawing()
  for(let i=0;i<29;i++)pile.lump(random()*.89,0,-random()*.45,.16,.09+random()*.16,.13,'#bf7943',random)
  pile.mesh(site)
  return (p:number)=>{
    site.visible=bin.visible=fill.visible=grit.visible=p>=digStart&&p<digEnd
    if(!site.visible)return
    const x=heading(p),u=stroke(p),amount=progressBetweenWells(p)
    site.position.set(x,bed(x,1),-.38)
    site.rotation.z=-Math.atan(.05)
    const strike=ease(.28,.60,u)-ease(.75,1,u)
    const sway=.103*strike
    body.position.set(-sway,-sway*.6,0)
    tool.rotation.z=-.89*(1-strike)
    tool.position.set(.075+.422*(1-strike),.998+.731*(1-strike),.074)
    for(const arm of arms)arm(sway)
    bin.position.set(x+2.82,bed(x+2.82,1),-.45)
    fill.position.copy(bin.position);fill.position.y+=.23+amount*.21
    fragments.forEach(([a,b,c],i)=>{
      const t=(u-.555-a*.085)/.38,scale=t>0&&t<1?(.35+c*.96)*(1-ease(.73,1,t)):0
      const startX=x+.604*(amount*10-Math.floor(amount*10))
      m.makeScale(scale,scale,scale).setPosition(startX+.062+.89*b*t,bed(startX,1)+(.75+c*.49)*(1-t*t),-.055-a*.51)
      grit.setMatrixAt(i,m)
    })
    grit.instanceMatrix.needsUpdate=true
  }
}
