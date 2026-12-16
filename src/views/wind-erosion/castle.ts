import { smooth } from './model'

const plain=()=>0
function erode(parent:number,loss:number,rate:number){
 return (t:number)=>parent-loss*(t+(1-t)*Math.min(1,t*rate))
}

// Bedding is shared across the outcrop. Irregular joints truncate each bed
// differently, leaving buttresses, steep scarps and a lower rubble apron.
export function prepareCastle(x:number,z:number):(t:number)=>number{
 const {abs,min,max,sin,cos}=Math
 if(abs(x)>=142||abs(z)>=137)return plain
 const a=.945*x+.327*z,b=.945*z-.327*x
 const ripple=sin(.83*a+.27*b)+.65*cos(.51*b-.47*a)+.31*sin(1.47*b+.32*a)
 const bend=sin(.111*a-.088*b)+.62*cos(.225*a+.114*b)
 const u=a+3.8*sin(b*.089)+2.1*sin(b*.233+.05*a)+.54*ripple
 const v=b+3.5*cos(a*.082-.023*b)+1.7*cos(.172*a+.205*b)-.42*ripple
 const edge=min(104-abs(u+.08*v),81-abs(v-.1*u),.71*(151-abs(u)-abs(v)),.85*(119+v-.61*u))+3*bend
 if(edge<=-12)return plain
 const top=67-.022*x+.04*z+.62*bend+.11*ripple
 const main=u+.17*v-7,cross=v-.14*u+12
 const fissure=min(abs(main),abs(cross)+.34,abs(u+49-.27*v)+.62)
 const parent=(top-4.6*(1-smooth(.3,2.15,fissure)))*
  (.22*smooth(-12,9,edge)+.78*smooth(2,13,edge+1.8*bend))
 // The central slot reaches the floor. Subsidiary gullies initially
 // terminate on ledges and connect to it only later in the sequence.
 const slot=abs(main)-8+1.4*bend,channel=abs(cross)-4.7
 const floor=min(edge-14,slot,channel+2)
 const apron=(10.5+1.3*bend+.35*ripple)*smooth(-19,11,min(edge-14,2.5*slot,2.9*channel))
 const bench=min(floor-2,abs(u+49-.27*v)-2+.14*abs(cross))
 const base=apron+(9+4.8*sin(.061*u+.03*v)+1.1*bend)*smooth(-2,7,bench)
 // The upper remnants share their original stratigraphy, but their outlines
 // and the fraction of the caprock that survives are deliberately unequal.
 const r=main,s=cross
 const crown=min(r-13,43-r+.16*s,s-11-.24*r,65-s-.29*r,abs(s-38+.17*r)+.78*(r-21))
 const spur=min(r-34-.18*s,77-r-.13*s,s-9,48-s-.19*r,.7*(88-r-s))
 const ridge=min(-r-12,r+52-.08*s,s-13+.21*r,75-s+.17*r)
 const notch=abs(r+35-.07*s)-2.3
 const tower=min(ridge,notch+.23*max(0,s-47),.86*(s+13+.92*r),abs(s-39+.14*r)-1.5-.29*(r+17))
 const side=min(-r-55+.32*s,85+r-.1*s,s-8,72-s+.31*r)
 const bluff=min(-r-19-.46*s,r+72+.21*s,-s-12+.08*r,s+67+.32*r)
 const bluffCut=min(bluff,abs(r+33-.51*s)-3.5,54+r-.14*s)
 const toe=min(r-12,72-r+.25*s,-s-9-.16*r,s+58-.42*r)
 const step=max(
  45*smooth(-9,2,crown),33*smooth(-8,3,spur),
  41*smooth(-10,2,ridge),26*smooth(-8,3,side),
  27*smooth(-10,1,bluff),21*smooth(-7,3,toe)
 )
 const turret=min(bluff,8-abs(r+50+.19*s),12-abs(s+32-.21*r))
 const high=max(
  61*smooth(-2,4,crown),44*smooth(-1,6,spur),
  (49+8*smooth(-36,-31,r-.07*s))*smooth(-1,4,tower),
  37*smooth(1,6,side),39*smooth(-1,5,bluffCut),46*smooth(-3,3,turret),
  31*smooth(0,5,min(toe,39-r-.15*s))
 )
 const stone=max(step,high)*smooth(-1,5,min(edge-9,slot+1,channel+3))
 const remnant=min(parent,max(base,stone+(.62*bend+.14*ripple-.02*x+.035*z)*smooth(0,11,stone)))
 // Loose material is removed earliest at the joints. This weight is
 // monotone at every point, including where two retreating walls meet.
 const weak=1-smooth(.4,12,fissure)
 return erode(parent,parent-remnant,.27+1.38*weak)
}

export function castleHeight(x:number,z:number,t:number):number{
 return prepareCastle(x,z)(t)
}

export function castleLabels(p:number){
 if(p<.16)return [
  {id:'parent',title:'原始岩体',note:'近水平的岩层相互叠置，较坚硬的岩层更耐侵蚀。',x:-30,z:10},
  {id:'joint',title:'初始节理',note:'原有的窄裂隙是岩体中较薄弱的部位。',x:37,z:-52},
  {id:'removal',title:'细颗粒移出',note:'风将地表松散的细颗粒搬走。',x:53,z:32}
 ]
 return [
  {id:'roof',title:p<.72?'耐蚀岩层':'层状平顶',note:'较硬的近水平岩层保留下来，形成高低不同的平顶残丘。',x:22,z:45},
  {id:'wall',title:'退缩的陡壁',note:'较软的岩层先退缩，岩体沿节理剥落，形成陡坎和台阶。',x:-54,z:-29},
  {id:'slot',title:p<.72?'沟隙扩大':'分割沟壑',note:'碎屑被搬走，沟槽沿节理逐渐加深、拓宽。',x:37,z:-52}
 ]
}
