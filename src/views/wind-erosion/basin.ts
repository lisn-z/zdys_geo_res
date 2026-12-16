import {smooth} from './model'

const unchanged=()=>0

/** Deflation relative to the original surface. The north wind travels along
 * +z. The shallow apron and the deeper scours all remove material, so there
 * is no raised rim or pile of sand surrounding the hollow. */
export function prepareBasin(x:number,z:number){
  if(Math.abs(x)>96||Math.abs(z)>112)return unchanged
  const drift=x+3.2*Math.sin(z*.054)-.08*z
  const u=(drift+1.7*Math.cos(.12*x+.05*z))/(65+.073*z)
  const v=(z+7+.095*x+2.9*Math.sin(x*.089))/82
  const distance=Math.hypot(u,v)
  const broad=1-smooth(.13,1.025,distance)
  // A strip of loose sediment to the west leaves a lower shoulder on one
  // side. It merges into the floor rather than cutting another round pit.
  const shoulder=1-smooth(.08,1,Math.hypot((drift+35)/38,(z-17)/55))
  const loss=broad+.41*shoulder*(1-broad)
  if(loss<=0)return unchanged

  // Short, discontinuous furrows follow the wind, not the steepest descent.
  const furrow=(axis:number,center:number,width:number,reach:number)=>
    (1-smooth(.06,1,Math.abs(x-axis)/width))*(1-smooth(.24,1,Math.abs(z-center)/reach))
  const scour=1.58*furrow(4+1.6*Math.sin(z*.08),-16,5.5,46)
    +1.13*furrow(-9+.055*z,14,4.8,37)
    +1.37*furrow(21+.07*z+Math.cos(z*.15),8,6,51)
    +.96*furrow(-33+1.4*Math.cos(z*.07),17,5.6,41)
  // Patchy gravel lag shields the underlying fines, leaving a slightly
  // higher patch within the hollow, still below the original surface.
  const lag=1-smooth(.14,1,Math.hypot((x+19)/18,(z+20)/23))
  const ripple=.31*Math.sin(x*.47+z*.08)+.21*Math.cos(.27*x-.19*z)
  const depth=loss*(19.25+scour+ripple-2.2*lag)
  // Margins widen later. |lead| < 1 guarantees monotone lowering at every
  // point, including during reverse scrubbing and cached interpolation.
  const lead=.63-.99*smooth(.22,.95,distance)+.18*lag
  return (t:number)=>-depth*t*(1+lead*(1-t))
}

export function basinLabels(p:number){
  if(p<.16)return [
    {id:'parent',title:'松散地表',note:'干燥、裸露的地面上，细颗粒和较粗的砾石混杂。',x:-10,z:7},
    {id:'removal',title:'细粒移出',note:'风将较易起动的细颗粒带离原地。',x:18,z:-24},
  ]
  const late=p>=.72
  return [
    {id:'hollow',title:late?'洼底与浅沟':'吹蚀降低',note:'细颗粒不断移出，地面低于周围，部分浅沟沿主导风向延伸。',x:4,z:0},
    {id:'margin',title:late?'缓坡边缘':'吹蚀范围扩大',note:'从周围的原地面沿缓坡向下，逐渐过渡到洼底。',x:43,z:13},
    ...(p>.35?[{id:'gravel',title:'粗砾残留',note:'较难搬走的粗砾逐渐露出，覆盖地面后可减弱进一步吹蚀。',x:-19,z:-20}]:[]),
  ]
}
