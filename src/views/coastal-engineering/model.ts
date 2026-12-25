// x 沿岸，+z 指向外海。固定平均水位，岸线的正位移表示海滩向海推进。
// 本模型比较泥沙收支造成的相对变化，不将系数解释为实测速率。
export type Scheme='natural'|'groin'|'offshore'|'feed'
export type Options={scheme:Scheme;direction:number;supply:number;energy:number;size:number}
export const schemes:Record<Scheme,string>={natural:'自然岸',groin:'丁坝',offshore:'离岸堤',feed:'人工补沙'}
export const options=():Options=>({scheme:'groin',direction:1,supply:1,energy:1,size:1})
export const waveNames=['向左斜入','正入射','向右斜入']
export const energies=['较弱','中等','较强']
export const supplies=['不足','平衡','充足']
export const sizes=['小','中','大']
export const offshoreZ=19
export const fillEnd=.36
export const sideStations=[-8,8] as const
export const centreName=(scheme:Scheme)=>scheme==='feed'?'原补沙中心':scheme==='offshore'?'堤后中段':''
export function groinTip(m:Coast){return -14*(1-m.build)+m.reach}
export const stages=['原始岸线','工程介入','泥沙调整','岸线响应']
export const stageAt=(p:number,scheme:Scheme)=>p<.14?0:p<(scheme==='feed'?fillEnd:.31)?1:p<.7?2:3
export const power=(s:Options)=>[.65,1,1.3][s.energy]!
export const span=(s:Options)=>[10,15,20][s.size]!
export const leeWidth=(s:Options)=>span(s)*.6+3
export const baseline=(x:number)=>.98*Math.sin(x*.064)+.36*Math.sin(.23*x)+.14*Math.sin(.43*x)
export function smooth(a:number,b:number,t:number){
  const f=Math.min(1,Math.max(0,(t-a)/(b-a)))
  return f*f*(3-2*f)
}
export function rise(p:number){return smooth(.14,.31,p)}
const bell=(a:number)=>Math.exp(-a*a)
export function model(s:Options,p:number){
  const energy=power(s), length=span(s), build=rise(p), sign=s.direction
  const evolve=smooth(.28,1,p)**.72
  const reach=length*build
  // 补沙先在固定位置完成，再让外加沙体扩散、迁移。原补沙中心保持在 x=0。
  const dispersal=smooth(fillEnd,1,p)
  const amount=energy*(s.scheme==='feed'?dispersal:evolve)
  const spread=10+9*energy*dispersal
  // 相同方向下，外部来沙偏少或偏多会改变整段岸滩收支。两端渐近自然岸。
  const net=(s.supply-1)*3.1*evolve
  const captured=sign*length*.57*(1-Math.exp(-2.4*amount))*(.82+.18*s.supply)
  const width=leeWidth(s)
  const lee=(length*.38)*(1-Math.exp(-2*amount))*(.84+.16*s.supply)
  const fill=10*(6+3*s.size)*smooth(.14,fillEnd,p)
  function displacement(x:number) {
    let d=net*bell(x/55)
    switch(s.scheme){
      case 'groin':
        // 上游侧泥沙留存、下游侧补给减少。两侧相对自然岸的变化量互抵。
        d-=captured*Math.tanh(x/.65)*bell(x/(16+7*evolve))
        break
      case 'offshore':{
        // 简化为未连岛的舌状堆积；两侧供沙。两个高斯项积分相等。
        const u=(x-sign*3.4)/width
        d+=lee*(1.5*bell(u)-.75*bell((u-1.66)/1.25)/1.25-.75*bell((u+1.66)/1.25)/1.25)
        break
      }
      case 'feed':
        // 外加沙体随波浪摊宽，沿净输沙方向移动。展宽时总剖面积保持不变。
        d+=fill/spread*bell((x-sign*9*amount)/spread)
    }
    return d
  }
  const shore=(x:number)=>baseline(x)+displacement(x)
  return {shore,displacement,reach,build,amount}
}
export type Coast=ReturnType<typeof model>
export const signed=(v:number)=>Math.abs(v)<.05?'0.0':(v>0?'+':'−')+Math.abs(v).toFixed(1)
export function describe(s:Options){
  return [schemes[s.scheme],...(s.scheme==='natural'?[]:[sizes[s.size]]),waveNames[s.direction+1],energies[s.energy]+'浪','来沙'+supplies[s.supply]].join(' · ')
}
export function report(s:Options,p:number,showLine=true):[string,string]{
  const scheme=s.scheme, right=s.direction>0, up=right?'左':'右',down=right?'右':'左'
  const net=s.supply===1?'来沙与流失大体平衡。':s.supply===2?'来沙超过流失，海滩整体有向海推进的趋势。':'来沙不足以补偿流失，海滩整体有后退的趋势。'
  if(p<.14)return ['先认出原来的岸线',(showLine?'白色虚线标出初始位置。':'')+(s.direction?'观察斜向岸边推进的海浪，判断沙粒会沿岸向哪边移动。':'海浪正对岸边推进。观察沙粒的往复运动。')]
  if(scheme==='natural')return ['没有工程的海滩',net+(s.direction?'斜向入射的波浪可带动泥沙沿岸向'+down+'移动。':'此时沿岸净输沙很弱，但波浪仍能搬动泥沙。')]
  if(stageAt(p,scheme)===1){
    if(scheme==='groin')return ['垂直岸线筑起丁坝','丁坝伸向海里，拦截一部分沿岸输沙。看沙粒从哪里来，预测坝两侧会怎样变化。']
    if(scheme==='offshore')return ['在海上筑起离岸堤','堤与岸之间保留水域。观察波峰到达堤身和两端后，哪片水面先变平静？']
    return ['把外来的砂铺在滩面上','补沙直接增加海滩的泥沙储量。留意滩面最宽的位置，观察它能否一直保持。']
  }
  if(scheme==='groin'){
    if(!s.direction)return ['两侧没有明显差异','正入射时，沿岸净输沙很弱，丁坝两侧没有明显的截沙差异。'+net]
    return [up+'侧拦沙，'+down+'侧来沙减少','泥沙从'+up+'侧来，部分被坝拦住。与自然岸相比，'+up+'侧更易淤积，'+down+'侧更易受冲刷。换一个波向再观察。']
  }
  if(scheme==='offshore'){
    const d=model(s,p).displacement(0)
    if(d<=-.05)return ['堤后也会后退吗？','来沙不足，C 点仍向陆后退。与同条件的自然岸比较，看堤后减弱的波浪是否使这里退得更慢。']
    if(d<.05)return ['观察堤后中段','堤后浪弱，泥沙较易留存。C 点相对原岸线的位移还很小，比较它和两侧的变化。']
    return ['堤后中段向海推进',s.direction?'波浪绕过堤头，堤后浪弱，泥沙较易留存。比较 C 点和两侧的岸线，观察堤后水道。':'波浪正入射，两端绕射。堤后浪弱，部分砂粒从两侧向背浪区汇聚，整段海岸没有单一的净输沙方向。']
  }
  if(p===fillEnd)return ['补沙刚完成','记下原补沙中心 C 的位移。继续播放，观察补入的砂怎样向邻近岸段散开。']
  return ['补入的砂还在原处吗？','C 标出原补沙中心。补入的砂向两侧扩散，'+(s.direction?'还会沿岸向'+down+'移动。':'中心的增宽效果逐渐减弱。')+'和补沙完成时比较，注意来沙量也会影响岸线。']
}
export const trials=[
  {title:'预判丁坝两侧',ask:'波浪向右斜入海岸，丁坝哪侧会拦下更多沙？',answers:['左侧 A','右侧 B','两侧相同'],answer:0,scheme:'groin',direction:1,why:'沿岸输沙向右，左侧先接触来沙。比较 A 与 B 相对原岸线的位移。'},
  {title:'反转来沙方向',ask:'换成向左斜入的波浪，哪侧更容易缺沙？',answers:['左侧 A','右侧 B','两侧相同'],answer:0,scheme:'groin',direction:-1,why:'右侧先截沙，左侧获得的补给减少。换一个波向，易受冲刷的一侧也跟着换了。'},
  {title:'寻找背浪区',ask:'正入射时，离岸堤后哪一段更容易积沙？',answers:['堤外海域','堤后中段','远离堤的两岸'],answer:1,scheme:'offshore',direction:0,why:'堤后波能减弱，两侧输来的泥沙较容易沉积，岸线向海突出。'},
  {title:'补沙能维持多久？',ask:'来沙平衡，补沙结束后继续受浪，原补沙中心 C 处的沙滩会怎样？',answers:['持续加宽','一直不变','逐渐变窄'],answer:2,scheme:'feed',direction:1,why:'砂粒向两侧扩散，也沿岸向右移动。对比补沙刚完成和演示结束时 C 点的位移。'},
] as const
