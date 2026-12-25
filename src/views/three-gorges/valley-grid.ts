// 峡谷与库湾共用网格对角线。按真实三角形取高程，避免切坡和山脊处
// 再算连续地形函数时，采到两个网格节点之间并不存在的低点。
export function gridFloor(xs:number[],zs:number[],height:(k:number)=>number){
  function cell(axis:number[],p:number){
    let lo=0,hi=axis.length-1
    while(hi-lo>1){
      const mid=(lo+hi)>>>1
      if(axis[mid]!>p)hi=mid
      else lo=mid
    }
    return lo
  }
  return (x:number,z:number)=>{
    const i=cell(xs,x),j=cell(zs,z)
    const u=(x-xs[i]!)/(xs[i+1]!-xs[i]!)
    const v=(z-zs[j]!)/(zs[j+1]!-zs[j]!)
    const k=j*xs.length+i
    const diagonal=height(k+xs.length+1)
    return u>v ? (1-u)*height(k)+(u-v)*height(k+1)+v*diagonal :
      (1-v)*height(k)+(v-u)*height(k+xs.length)+u*diagonal
  }
}

// 越过远雾后才让地表收口。沿用原网格最外圈，远山只加稀疏采样，
// 避免额外的承底平面穿过江面，也不增加每帧绘制次数。
export const farStations=[364,382,403,426,451,478,507,539,574,612,654,700,750,806,870,944,1030,1130]
