import {duration,stationX,type Experiment} from './model'
import {soundAt,stormAt} from './storm'

// 合成一次雷击的炸响、低频滚雷和山谷反射。每种音色只在首次使用时生成。
function makeRumble(ctx:AudioContext,variant:number){
  const rate=24000,buffer=ctx.createBuffer(1,rate*4,rate)
  const samples=buffer.getChannelData(0)
  let seed=74191+variant*1217,peak=.001
  function noise(){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return seed/2147483648-1
  }
  // 并行带通噪声经不同衰减包络叠加，保留普通教室音箱可播放的中低频。
  let low=0,sub=0,mid=0,body=0,air=0,drift=0
  for(let i=0;i<samples.length;i++){
    const t=i/rate,n=noise()
    low+=.024*(n-low);sub+=.008*(low-sub)
    mid+=.101*(n-mid);body+=.036*(mid-body)
    air+=.47*(n-air)
    drift+=.0014*(noise()-drift)
    const boom=(low-sub)*7+(mid-body)*1.45
    const snap=(air-mid)*(.85+.13*variant)*Math.exp(-14*t)
    const swell=.8+Math.min(.65,Math.abs(drift)*22)
    const roll=boom*swell*(Math.exp(-1.34*t)+.34*Math.exp(-6*Math.abs(t-.76-variant*.12)))
    const direct=(snap+roll)*Math.min(1,t*160)
    const echo=.26*(samples[i-3811]??0)+.17*(samples[i-8141]??0)
    samples[i]=(direct+echo)*Math.min(1,(4-t)*5)
    peak=Math.max(peak,Math.abs(samples[i]!))
  }
  for(let i=0;i<samples.length;i++)samples[i]=.8*Math.tanh(1.7*samples[i]!/peak)
  return buffer
}

export function thunderPlayer(){
  let ctx:AudioContext|undefined,last=-1
  const buffers:AudioBuffer[]=[]
  const voices=new Map<AudioBufferSourceNode,GainNode>()
  function unlock(){
    if(!window.AudioContext)return
    try{
      ctx??=new AudioContext()
      if(ctx.state==='suspended')void ctx.resume().catch(()=>{})
    }catch{ /* 浏览器禁用音频时仍保留画面 */ }
  }
  // 暂停演示时保留已排定的雷声及剩余延时，换场景和拖动进度才丢弃。
  function pause(){
    if(ctx&&ctx.state!=='closed')void ctx.suspend().catch(()=>{})
  }
  function stop(){
    if(!ctx)return
    const now=ctx.currentTime
    for(const [source,gain] of voices){
      if(ctx.state==='suspended')source.stop(now)
      else {
        gain.gain.setTargetAtTime(0,now,.008)
        source.stop(now+.04)
      }
    }
    voices.clear()
  }
  function update(s:Experiment){
    if(!ctx||document.hidden)return
    const event=stormAt(s,s.t*duration)
    if(!event){last=-1;return}
    if(last===event.id)return
    last=event.id
    const {delay,gain,cutoff}=soundAt(event.x,event.z,stationX(s))
    const source=ctx.createBufferSource(),volume=ctx.createGain(),filter=ctx.createBiquadFilter()
    const variant=event.id%3
    source.buffer=buffers[variant]??=makeRumble(ctx,variant)
    source.playbackRate.value=.86+.045*(event.id%5)
    filter.type='lowpass';filter.frequency.value=cutoff;filter.Q.value=.6
    volume.gain.value=gain*event.energy
    source.connect(filter).connect(volume).connect(ctx.destination)
    voices.set(source,volume)
    source.onended=()=>{
      voices.delete(source)
      source.disconnect();filter.disconnect();volume.disconnect()
    }
    source.start(ctx.currentTime+delay)
  }
  function reset(){stop();last=-1}
  function dispose(){
    reset()
    buffers.length=0
    if(ctx)void ctx.close().catch(()=>{})
    ctx=undefined
  }
  return {unlock,update,pause,stop,reset,dispose}
}

