import {baseHeight,clamp,smooth,type Feature} from './model'
export type DuneKind='barchan'|'star'|'reticulate'|'transverse'|'linear'|'parabolic'
export const FORM_EXTENT=570,FORM_SEGMENTS=176
export type FormFeature='summit'|'arms'|'multi-lee'|'main-ridge'|'cross-ridge'|'hollow'|'transverse-ridge'|'sand-sheet'|'long-ridge'|'resultant'|'parabolic-head'|'anchored-arms'|'vegetation'|'form-source'|'form-transport'
export const DUNE_KINDS=[
  {id:'barchan' as DuneKind,name:'新月形沙丘',tag:'单一主导风 · 迁移实验'},
  {id:'star' as DuneKind,name:'金字塔形沙丘',tag:'多方向风 · 辐射沙脊'},
  {id:'reticulate' as DuneKind,name:'格状沙丘',tag:'主、副梁 · 网格状洼地'},
  {id:'transverse' as DuneKind,name:'横向沙丘',tag:'供沙充足 · 横向沙脊'},
  {id:'linear' as DuneKind,name:'纵向沙丘',tag:'两组斜向风 · 长沙脊'},
  {id:'parabolic' as DuneKind,name:'抛物线形沙丘',tag:'植被固定 · 两翼迎风'},
]
export const FORM_COPY={
  star:{title:'金字塔形（星状）沙丘',body:'多方向风反复输沙，中央高峰与辐射沙脊逐渐突出。不同侧面交替发生搬运和沉积，不能用新月沙丘的单一风向解释。',condition:'多方向、复杂风况；沙量充足。三组来风代表交替输沙，不同时吹向中心。'},
  reticulate:{title:'格状沙丘',body:'较高主梁与连接其间的副梁组成网格，分隔丘间洼地。主、次输沙方向共同作用，次方向风促进副梁发育。',condition:'展示一种主、次输沙方向的组合。真实格状沙丘可由更复杂风况维持，并非两股严格垂直的风必然形成。'},
  transverse:{title:'横向沙丘',body:'较稳定的主导风与充足供沙形成连续沙脊，脊线大致垂直主导风向。迎风坡较缓，背风坡较陡；新月形沙丘相连也可形成新月形链。',condition:'一个占优势的风向、较充足供沙、植被稀少。横向沙脊与新月形链形态可以过渡，不另设重复入口。'},
  linear:{title:'纵向沙丘',body:'长而连续的沙脊大致沿合成输沙方向延伸。这里演示两组斜向来风交替作用，沙脊两侧轮流受到风沙搬运。',condition:'展示双向风形成纵向沙脊的一种常见机制。不能仅凭一条脊线反推出唯一风况。'},
  parabolic:{title:'抛物线形沙丘',body:'植被使两翼移动较慢，中央裸沙继续顺风推进，形成U形或抛物线形轮廓。两翼伸向迎风方向，与新月形沙丘相反。',condition:'有可搬运的沙、较稳定主导风，边缘存在固定沙体的植被。绿色植株标示固定作用。'},
}
export const FORM_FEATURES:Record<Exclude<DuneKind,'barchan'>,{id:FormFeature;name:string;detail:string;x:number;z:number}[]>={
  star:[{id:'summit',name:'中央高峰',detail:'多方向输沙使中心沙体累积增高',x:0,z:0},{id:'arms',name:'辐射沙脊',detail:'不等长的沙脊从中央峰向外延伸',x:195,z:55},{id:'multi-lee',name:'交替沉积坡',detail:'风向改变，背风沉积坡也随之转换',x:70,z:100}],
  reticulate:[{id:'main-ridge',name:'主梁',detail:'较高、较连续的主沙脊',x:0,z:-130},{id:'cross-ridge',name:'副梁',detail:'较低的连接沙脊，与主梁围成网格',x:145,z:12},{id:'hollow',name:'丘间洼地',detail:'主、副梁之间地势较低的格状凹地',x:150,z:150}],
  transverse:[{id:'transverse-ridge',name:'横向沙脊',detail:'脊线大致垂直主导风向',x:100,z:12},{id:'sand-sheet',name:'连续供沙区',detail:'充足沙量可维持连片沙脊',x:-200,z:-400},{id:'multi-lee',name:'背风陡坡',detail:'越脊沙粒在下风侧沉积',x:40,z:65}],
  linear:[{id:'long-ridge',name:'纵向长沙脊',detail:'长轴大致沿合成输沙方向',x:0,z:200},{id:'resultant',name:'双向风交替',detail:'两组斜向来风交替输送沙粒',x:110,z:-160},{id:'hollow',name:'丘间低地',detail:'平行长脊之间的低地',x:150,z:80}],
  parabolic:[{id:'parabolic-head',name:'顺风推进的弧顶',detail:'中央裸沙较易继续顺风移动',x:0,z:210},{id:'anchored-arms',name:'迎风两翼',detail:'两翼朝向上风，区别于新月形沙丘',x:315,z:-135},{id:'vegetation',name:'植被固定',detail:'植被使两翼移动较慢',x:-305,z:-140}],
}
export const FORM_WINDS={star:[{name:'来风①',angle:.18},{name:'来风②',angle:2.3},{name:'来风③',angle:4.35}],reticulate:[{name:'主输沙方向',angle:0},{name:'次输沙方向',angle:1.38}],transverse:[{name:'主导风向',angle:Math.PI/2}],linear:[{name:'斜向来风①',angle:1.05},{name:'斜向来风②',angle:2.10}],parabolic:[{name:'主导风向',angle:Math.PI/2}]}
export const FORM_SOURCES=[
  {title:'美国国家公园管理局 · 风沙地貌',url:'https://www.nps.gov/articles/aeolian.htm',note:'星状沙丘的中央峰、辐射沙脊、多滑落坡与复杂风况。'},
  {title:'中科院地理所 · 塔克拉玛干沙漠',url:'https://www.igsnrr.cas.cn/cbkx/kpyd/tpjj/202009/t20200910_5693410.html',note:'金字塔状沙丘与几组不同方向风的作用。'},
  {title:'《中国沙漠》· 格状沙丘风况研究',url:'https://www.geores.com.cn/zgsm/CN/abstract/article/1000-694X/66996',note:'主梁、副梁共同发育及多风向维持，不把一种简化风向组合当成普遍定律。'},
  {title:'《地理学报》· 中国沙丘研究综述',url:'https://www.geog.com.cn/EN/abstract/article/0375-5444/47211',note:'格状主、副梁及实际风向组合的复杂性。新增形态为配套拓展。'},
  {title:'美国国家公园管理局 · 沙丘类型',url:'https://www.nps.gov/grsa/learn/nature/dune-types.htm',note:'星状、新月形与植被固定的抛物线沙丘；抛物线形两翼朝向上风。'},
  {title:'美国地质调查局 · 纵向沙丘的多种成因',url:'https://www.usgs.gov/publications/multiple-origins-linear-dunes-earth-and-titan',note:'双向风是本课件采用的典型示意，并非所有纵向沙丘的唯一成因。'},
]
/** Conceptual, continuous heightfields; not a numerical wind/transport forecast. */
export function formHeight(kind:Exclude<DuneKind,'barchan'>,x:number,z:number,progress=1){
  const p=clamp(progress),growth=.25+.75*smooth(0,1,p)
  if(kind==='star'){
    const radius=Math.hypot(x,z),height=145*growth,central=height*Math.pow(Math.max(0,1-radius/(175+45*growth)),1.12)
    let arms=0
    for(let i=0;i<4;i++){
      const angle=[.18,1.75,3.36,4.92][i]!,length=[430,340,395,315][i]!,u=x*Math.cos(angle)+z*Math.sin(angle),v=-x*Math.sin(angle)+z*Math.cos(angle)
      if(u<0||u>length)continue
      const bend=20*Math.sin(u/length*Math.PI)*(i%2?1:-1),along=1-u/length,peak=height*Math.pow(along,1.25),slope=v-bend<0?.48:.58
      arms=Math.max(arms,Math.max(0,peak-Math.abs(v-bend)*slope)*smooth(.16,.9,p))
    }
    return Math.max(central,arms)
  }
  if(kind==='parabolic'){
    const n=Math.abs(x)/365;if(n>=1)return 0
    const nose=40+170*smooth(0,1,p),ridge=nose-(nose+220)*Math.pow(n,1.65),height=(78*(1-n)+29*n)*growth,delta=z-ridge,spread=delta<0?height*3.6:height*1.72
    return height*Math.pow(Math.max(0,1-Math.abs(delta)/spread),1.05)*(1-smooth(.92,1,n))
  }
  const length=kind==='linear'?270+280*smooth(0,1,p):550
  const edge=(1-smooth(445,550,Math.abs(x)))*(1-smooth(length-110,length,Math.abs(z)))
  if(kind==='transverse'){
    let result=0
    for(let i=-1;i<=1;i++){const ridge=i*300+24*Math.sin(x/190+i*.5),height=(74+9*Math.cos(x/340))*growth,delta=z-ridge,width=delta<0?height*3.5:height*1.75;result=Math.max(result,height*Math.pow(Math.max(0,1-Math.abs(delta)/width),1.04))}
    return result*edge
  }
  let main=0,cross=0
  for(let i=-1;i<=1;i++){
    const center=i*300+19*Math.sin(z/180+i*.9),distance=Math.abs(x-center),height=(i===0?82:73)*growth
    main=Math.max(main,height*Math.pow(Math.max(0,1-distance/170),1.12))
    const crossCenter=i*290+18*Math.sin(x/170+i*.8),side=Math.abs(z-crossCenter),crossHeight=(43+5*Math.cos(x/290))*smooth(.18,.95,p)
    cross=Math.max(cross,crossHeight*Math.pow(Math.max(0,1-side/115),1.12))
  }
  return (kind==='linear'?main:Math.max(main,cross))*edge
}
export function formSurface(kind:Exclude<DuneKind,'barchan'>,x:number,z:number,p=1){return baseHeight(x,z)+formHeight(kind,x,z,p)}
export function renderedFormSurface(kind:Exclude<DuneKind,'barchan'>,x:number,z:number,p=1){
  if(Math.abs(x)>FORM_EXTENT||Math.abs(z)>FORM_EXTENT)return baseHeight(x,z)
  const step=FORM_EXTENT*2/FORM_SEGMENTS,gx=(x+FORM_EXTENT)/step,gz=(z+FORM_EXTENT)/step,ix=Math.min(FORM_SEGMENTS-1,Math.floor(gx)),iz=Math.min(FORM_SEGMENTS-1,Math.floor(gz)),u=gx-ix,v=gz-iz,x0=ix*step-FORM_EXTENT,z0=iz*step-FORM_EXTENT
  const a=formSurface(kind,x0,z0,p)-.015,b=formSurface(kind,x0+step,z0,p)-.015,c=formSurface(kind,x0,z0+step,p)-.015,d=formSurface(kind,x0+step,z0+step,p)-.015
  return u+v<=1?a*(1-u-v)+b*u+c*v:d*(u+v-1)+c*(1-u)+b*(1-v)
}
export function formDeposits(kind:Exclude<DuneKind,'barchan'>,p:number,windIndex:number):[number,number][]{
  const angle=FORM_WINDS[kind][windIndex%FORM_WINDS[kind].length]!.angle,dx=Math.cos(angle),dz=Math.sin(angle)
  if(kind==='star'){const arm=[.18,1.75,3.36,4.92].sort((a,b)=>Math.cos(angle-b)-Math.cos(angle-a))[0]!;return [[dx*45,dz*45],[Math.cos(arm)*125+dx*12,Math.sin(arm)*125+dz*12],[Math.cos(arm)*210+dx*12,Math.sin(arm)*210+dz*12]]}
  if(kind==='reticulate')return windIndex%2===0?[[35,-200],[35,0],[35,200]]:[[-155,40],[145,42],[145,-250]]
  if(kind==='transverse')return [-220,0,220].map(x=>[x,24*Math.sin(x/190)+15+25*p])
  if(kind==='linear'){const end=140+220*smooth(0,1,p),side=dx>0?27:-27;return [[side,-140],[side,50],[side,end]]}
  const nose=40+170*smooth(0,1,p);return [[-55,nose+10],[0,nose+22],[55,nose+10]]
}
/** Individual short hops follow the rendered surface; variation avoids synchronized particle rows. */
export function formFlowPoint(kind:Exclude<DuneKind,'barchan'>,p:number,windIndex:number,lane:number,q:number,offset=0,variation=0):[number,number,number]{
  const angle=FORM_WINDS[kind][windIndex%FORM_WINDS[kind].length]!.angle,dx=Math.cos(angle),dz=Math.sin(angle),target=formDeposits(kind,p,windIndex)[lane%3]!,length=kind==='star'?370:440
  const x=target[0]-dx*length*(1-q)-dz*offset,z=target[1]-dz*length*(1-q)+dx*offset,hop=Math.sin(Math.PI*((clamp(q)*(12+variation*5)+variation)%1))*(2.1+variation*2.4)*(1-smooth(.94,1,q))
  return [x,Math.max(baseHeight(x,z),renderedFormSurface(kind,x,z,p))+.06+hop,z]
}
/** Each visible grain reaches the mesh, slows along it, and remains at rest before recycling. */
export function formGrainPoint(kind:Exclude<DuneKind,'barchan'>,p:number,windIndex:number,lane:number,phase:number,offset=0,variation=0):[number,number,number]{
  const q=Math.min(1,clamp(phase)/.8),point=formFlowPoint(kind,p,windIndex,lane,q,offset,variation)
  if(phase>=.8){
    const angle=FORM_WINDS[kind][windIndex%FORM_WINDS[kind].length]!.angle,settle=Math.min(1,(phase-.8)/.1),drift=2.8*(2*settle-settle*settle)
    point[0]+=Math.cos(angle)*drift;point[2]+=Math.sin(angle)*drift
    point[1]=Math.max(baseHeight(point[0],point[2]),renderedFormSurface(kind,point[0],point[2],p))+.06
  }
  return point
}
export function formMechanismText(kind:Exclude<DuneKind,'barchan'>,p:number,windIndex:number){
  const wind=FORM_WINDS[kind][windIndex%FORM_WINDS[kind].length]!.name,early=p<.2
  if(kind==='star')return {title:early?`${wind} · 来沙停积`:`${wind} · 换向堆积`,body:`${early?'从低矮沙体开始。':'来风已多次交替。'}细沙粒沿地表短距离跃移，随后落下、减速停积。换向后另一侧继续得到来沙，中央沙体与辐射沙脊逐渐增高。`}
  if(kind==='reticulate')return windIndex%2===0?{title:early?'主方向来沙 · 初始堆积':'主方向输沙 · 主梁发育',body:'当前主方向来风把沙粒搬过低沙脊，沙粒在下风侧减速落定，主沙脊逐渐增高。随后次方向来风参与，连接沙脊才能发育；不是一股风直接吹出网格。'}:{title:early?'次方向来沙 · 局部停积':'次方向输沙 · 副梁连接',body:'当前次方向来风搬运沙粒，在主沙脊之间局部停积，较低的连接沙脊逐渐发育。主、次方向反复作用后，主梁和副梁围出格状低地。'}
  if(kind==='transverse')return {title:early?'稳定来风 · 来沙停积':'越过沙脊 · 背风侧积沙',body:'稳定的主导风搬运充足的沙粒。细沙粒沿迎风侧短距离跃移，越脊后在背风侧落定；连续沙脊逐渐增高，脊线大致横过主导风向。'}
  if(kind==='linear')return {title:early?`${wind} · 初始搬运`:`${wind} · 一侧输沙`,body:'两组斜向来风轮流作用，沙脊两侧交替搬运、沉积。注意长沙脊在增高的同时沿合成输沙方向延长；这里演示双向风形成纵向沙丘的一种典型机制。'}
  return {title:early?'植被固沙 · 裸沙受风搬运':'两翼较慢 · 前端顺风推进',body:'绿色植被固定两侧沙体，中央裸沙仍被主导风搬运。细沙粒向前跃移、落下停积，前端逐渐向下风推进，两条移动较慢的沙臂留在上风侧。'}
}
/** Both the scene and the inspection panel use these phase-aware names and explanations. */
export function formFeatures(kind:Exclude<DuneKind,'barchan'>,p=1,windIndex=0){
  const features=FORM_FEATURES[kind].map(f=>({...f})),wind=FORM_WINDS[kind][windIndex%FORM_WINDS[kind].length]!,distance=kind==='star'?380:480
  const source={id:'form-source' as FormFeature,name:'沙源',detail:'松散沙粒为后续搬运和堆积提供物质',x:-Math.cos(wind.angle)*distance,z:-Math.sin(wind.angle)*distance}
  const transport={id:'form-transport' as FormFeature,name:'风沙搬运',detail:FORM_WINDS[kind].length>1?'当前来风搬运沙粒，不同方向的多次作用共同塑造沙体':'近地沙粒随主导风移动，部分沙粒在沙体附近停积',x:-Math.cos(wind.angle)*distance*.65,z:-Math.sin(wind.angle)*distance*.65}
  if(p<.2){
    const body={...features[0]!,name:'初始沙体',detail:'低矮沙体是本生长示意的起点，完整部位尚未形成'}
    return kind==='parabolic'?[body,{...features[2]!,name:'固定植被',detail:'两侧植被已存在，会减缓附近沙体移动'},transport]:[body,source,transport]
  }
  if(p<.78){
    const names:Record<Exclude<DuneKind,'barchan'>,string[]>={star:['中央堆沙渐高','辐射沙脊雏形','交替搬运与沉积'],reticulate:['主沙脊发育','连接沙脊雏形','丘间低地渐明'],transverse:['横向沙脊雏形','连续供沙','背风侧局部堆积'],linear:['长沙脊雏形','两侧交替输沙','丘间低地渐明'],parabolic:['中央沙体顺风伸展','两翼轮廓显现','植被减缓移动']}
    features.forEach((feature,i)=>{feature.name=names[kind][i]!;feature.detail=kind==='parabolic'&&i===0?'裸沙部分继续向下风伸展，两侧植被使沙臂移动较慢':`发育中的部位：${feature.detail}`})
    return kind==='reticulate'?[features[0]!,features[1]!,transport,features[2]!]:features
  }
  if(kind==='transverse')features[2]!.name='背风坡积沙'
  return kind==='reticulate'?[features[0]!,features[1]!,transport,features[2]!]:features
}
export function formPoint(kind:Exclude<DuneKind,'barchan'>,id:FormFeature,p=1,windIndex=0):[number,number,number]{const f=formFeatures(kind,p,windIndex).find(f=>f.id===id)||FORM_FEATURES[kind].find(f=>f.id===id)||FORM_FEATURES[kind][0]!;let z=f.z;if(kind==='parabolic'&&(id==='parabolic-head'||id==='anchored-arms')){const nose=40+170*smooth(0,1,p);z=nose-(nose+220)*Math.pow(Math.abs(f.x)/365,1.65)}return [f.x,formSurface(kind,f.x,z,p)+2,z]}
export const isFormFeature=(id:Feature|FormFeature|'transport'):id is FormFeature=>!['stoss','crest','lee','horns','transport'].includes(id)
