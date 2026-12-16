/** A capped clock which sleeps completely when nothing is moving or the page is covered. */
export function createRenderLoop(
  draw:(time:number,dt:number)=>void,
  rate:(time:number)=>number,
  request:(callback:FrameRequestCallback)=>number=requestAnimationFrame,
  cancel:(id:number)=>void=cancelAnimationFrame,
  sleep?:()=>void,
){
  let frame=0,dirty=true,suspended=false,disposed=false,last:number|null=null,due=0,previousRate=-1
  function schedule(){if(!frame&&!suspended&&!disposed)frame=request(tick)}
  function tick(time:number){
    frame=0
    if(suspended||disposed)return
    const fps=rate(time),interval=1000/(fps||60)
    if(fps!==previousRate){due=Math.min(due,time);previousRate=fps}
    if((dirty||fps>0)&&time+.5>=due){
      const dt=last===null?0:Math.min(.25,(time-last)/1000)
      last=time;dirty=false
      // Preserve the fractional remainder on 60/120/144 Hz screens; never catch up in a burst.
      due=due>time-interval?due+interval:time+interval
      draw(time,dt)
    }
    if(dirty||rate(time)>0)schedule()
    else{last=null;sleep?.()}
  }
  return {
    invalidate(){dirty=true;schedule()},
    suspend(value:boolean){
      if(suspended===value)return
      suspended=value;last=null;due=0
      if(value){cancel(frame);frame=0}else{dirty=true;schedule()}
    },
    dispose(){disposed=true;cancel(frame);frame=0},
  }
}

/** Bound fragment work on large/high-DPI windows without changing terrain or shadow detail. */
export function scenePixelRatio(width:number,height:number,dpr:number,pixelBudget=3_000_000){
  return Math.min(dpr||1,1.25,Math.sqrt(pixelBudget/Math.max(1,width*height)))
}

/** Pausing geological time still permits rain/water; an entirely still scene needs no GPU frames. */
export function sceneRenderRate(demand:{active:boolean;hidden:boolean;interacting:boolean;playing:boolean;ambient:boolean},budget={interaction:60,evolution:30,rainAndWater:20}){
  if(!demand.active||demand.hidden)return 0
  return demand.interacting?budget.interaction:demand.playing?budget.evolution:demand.ambient?budget.rainAndWater:0
}
