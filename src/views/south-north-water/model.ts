export type Route='middle'|'east'
export interface Transfer {
  route:Route
  progress:number
  stage:number
  amount:number
  motion:boolean
  cut:boolean
  built:boolean
  pump:boolean
}

export const stations={
  middle:['陶岔渠首','干渠自流','渡槽跨河','隧洞穿黄','京津供水'],
  east:['江都取水','逐级提水','湖泊调蓄','穿黄北送','北方用水']
}
export const focusStage=(p:number)=>Math.max(0,Math.min(4,Math.round(p*4)))
// 相同时间段的相对水量。只把可调水量中受水地需要且干线能输送的部分送出。
export function balance(route:Route,built:boolean,pump:boolean,available:number,need:number){
  const local=36,capacity=60
  const enabled=built&&(route==='middle'||pump)
  const diverted=enabled?Math.min(available,capacity,Math.max(0,need-local)/.9):0
  const delivered=diverted*.9
  const shortfall=Math.max(0,need-local-delivered)
  return {delivered,shortfall,diverted,local,loss:diverted-delivered,amount:diverted/capacity}
}
export const texts={
  middle:[
    ['汉江的水从哪里出发？','丹江口水库蓄水抬高了起始水位。汉江水从陶岔渠首进入总干渠，渠首闸调节入渠水量。'],
    ['渠水为什么能一路向北？','中线总干渠的水面总体向北缓降，利用上下游水位差，水能沿渠道自流北上。'],
    ['让渠道从河面上方通过','渡槽把水渠架在河谷上方。桥墩支承槽身，本地河水从下方通过，两股水各走各的。'],
    ['长江水从黄河床下穿过','两条隧洞内充满水。进口渠道水位高于出口渠道，水在水头差作用下沿倒虹吸隧洞先降后升。'],
    ['调来的水如何利用？','水经分水口送往沿线受水区。观察当地供水和外调来水能否满足需求，再试试减少用水。']
  ],
  east:[
    ['长江下游取水','江都水利枢纽抽引长江水，利用京杭大运河及与其平行的河道向北输水。'],
    ['水怎样走向高处？','黄河以南的输水路线总体北高南低。东线一期用多级泵站分段提升水位，消耗电能。'],
    ['湖泊怎样参与调水？','南四湖、东平湖等与输水河道相连，可暂存来水、调节供水。沿线水质保护也很重要。'],
    ['从黄河下方穿过去','这里追踪东线向北的支路。水穿过黄河河床下的隧洞后，向北利用地势自流输送。'],
    ['调水给北方带来什么？','沿线地区增加了可用水源。可调水量有限，调水仍需配合节水和水源地保护。']
  ]
}
