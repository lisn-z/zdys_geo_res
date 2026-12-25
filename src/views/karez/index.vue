<script setup lang="ts">
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import {computed} from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import Icon from '@/components/common/landform-lab/Icon.vue'
import {useWaterTour} from '@/components/common/landform-lab/water-tour'
import '@/components/common/landform-lab/lesson-logo.css'
import '@/components/common/landform-lab/water.css'
import ExcavationProfile from './ExcavationProfile.vue'
import {createScene} from './scene'
import {digStart,digEnd} from './dig-plan'
import {sources,conditions,stages as works,natural,tasks,flow,waterJourney,construction} from './model'
const {host,help,guideCard,inset,failed,labels,panel,folded,s,playing,speed,tab,question,answer,task,locked,
  persisted,reference,scenario,traceWater,excavate,showConstruction,play,move,view,focus,save,ask,reveal,switchTab,reset,openHelp}=useWaterTour('karez',createScene,tasks,1)
const digging=computed(()=>s.excavation!==undefined)
const tracing=computed(()=>digging.value||s.journey!==undefined)
// 换视角后，新一帧投影前不把上个模式的标注当作可点按钮。
const visibleLabels=computed(()=>labels.value.filter(pin=>pin.tracing===tracing.value))
const level=computed(()=>4+6*s.source)
const bed=computed(()=>3*data.value.slope)
const stages=computed(()=>digging.value?construction:tracing.value?waterJourney(level.value,bed.value):s.built?works:natural)
const here=computed(()=>stages.value[s.stage]!)
const effect=computed(()=>s.source===0?'地下水位较低，仍有地下水，图中没有引水通道。':'地下水仍在砂砾层中流动，没有暗渠和明渠，图中绿洲失去这一路补给。')
const data=computed(()=>flow(s.source,s.condition))
const before=computed(()=>reference.value&&flow(reference.value.source,reference.value.condition))
const modes=['工程导览','条件对照','探究任务']
const views=['地层剖面','地表鸟瞰','沿渠近看']
const second='暗渠坡度'
const metrics=['水位差 m','集水段 %','出水指数']
const values=(q:ReturnType<typeof flow>)=>[q.head,q.length,q.water]
const summary=computed(()=>{
  const q=data.value
  return '母井处地下水位比渠底'+(q.head>0?'高 '+q.head+' 米，暗渠上游能集水。':'低 '+(-q.head)+' 米，整条暗渠无法集水。')
})
const tips=computed(()=>{
  if(digging.value&&s.stage===3){
    if(s.progress<digStart)return '从下游的出水口向山前掏挖，先接通右边这口井。看两口井的底部，中间还隔着一段土。'
    if(s.progress>=digEnd)return '两口井的井底接通了！继续往左挖到含水层，地下水就能沿着刚挖好的暗渠向右流。'
  }
  if(!tracing.value&&s.stage>=2&&!data.value.water)return '当前暗渠高于地下水位，出口断流。提高地下水位或固定出口、减小坡度，看看何时能重新集水。'
  return here.value.body
})
const line=(dx:number,dy:number)=>({width:Math.hypot(dx,dy)+'px',transform:'rotate('+Math.atan2(dy,dx)+'rad)'})
</script>

<template>
  <main class="water-lab karez-lab">
    <div ref="host" class="ws-world" aria-label="拖动旋转，滚轮缩放，点击标注近看"></div>
    <div v-if="failed" class="ws-box ws-error">三维场景加载失败，请检查浏览器对 WebGL 2 的支持。</div>
    <div v-for="l in visibleLabels" :key="l.name" class="ws-mark" :class="{'kr-static':tracing}" :style="{left:l.x+'px',top:l.y+'px'}">
      <i :style="line(l.dx,l.dy)"/>
      <span v-if="tracing" class="kr-note" :style="{left:l.dx+'px',top:l.dy+'px'}">{{l.name}}</span>
      <button v-else :aria-label="'查看'+l.name" :disabled="locked" :class="{lit:s.stage===l.stage}" :style="{left:l.dx+'px',top:l.dy+'px'}" @click="focus(l.stage)">{{l.name}}</button>
    </div>
    <header class="ws-brand">
      <img class="lesson-brand-logo" alt="智地有申" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png">
      <div><small>天山 · 吐鲁番盆地</small><h1>坎儿井水利工程</h1></div>
    </header>
    <nav class="ws-tools">
      <button aria-label="复位" title="复位" @click="reset"><Icon name="reset"/></button>
      <button aria-label="教材与说明" title="教材与说明" @click="openHelp"><Icon name="info"/></button>
      <button :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel"><Icon name="panel"/><span>{{panel?'收起':'展开'}}操作</span></button>
    </nav>
    <aside v-mobile-story class="ws-story ws-box">
      <div v-if="tab!==2" class="ws-scenario" role="group" aria-label="相同水源下比较">
        <button :aria-pressed="s.built" @click="scenario(true)">有工程</button>
        <button :aria-pressed="!s.built" @click="scenario(false)">无工程</button>
      </div>
      <div v-if="tab===0&&s.built" class="kr-modes">
        <button class="kr-build" :aria-pressed="digging" @click="digging?excavate():showConstruction(digStart)">
          <Icon :name="digging?'close':'play'" :size="13"/>{{digging?'退出施工演示':'暗渠怎么挖'}}
        </button>
        <button class="kr-explain" :aria-pressed="s.journey!==undefined" @click="traceWater">
          <Icon :name="s.journey!==undefined?'close':'play'" :size="13"/>{{s.journey!==undefined?'退出原理演示':'跟着水滴看原理'}}
        </button>
      </div>
      <div class="ws-over"><b>{{locked?'先预测':'0'+(s.stage+1)+'  '+here.name}}</b><i/><small>{{sources[s.source]}} · {{s.built?conditions[s.condition]:'无工程'}}</small></div>
      <h2>{{locked?task.title:here.title}}</h2>
      <p>{{locked?task.ask:s.built?tips:here.body}}</p>
      <template v-if="digging">
        <div class="kr-replay">
          <button @click="showConstruction(0)">从选线开始</button>
          <button @click="showConstruction(digStart)">重看井底横挖</button>
        </div>
        <ExcavationProfile :step="s.stage" :progress="s.progress"/>
      </template>
      <div v-else-if="tracing" class="kr-evidence">
        <div class="ws-key"><b>母井剖面</b><span>以出水口为 0 米</span></div>
        <svg viewBox="0 0 244 114" role="img" aria-label="同一口井处，比较天然地下水位和暗渠底部的高度">
          <rect x="9" y="8" width="78" height="92" rx="5" fill="#e5c9a2"/>
          <path d="M9 26H87M9 50H87M9 82H87" stroke="#c9a477" stroke-width="1.5"/>
          <rect x="9" :y="100-level*5" width="78" :height="level*5" fill="#339dc5" opacity=".84"/>
          <path d="M9 100H234" stroke="#617383" stroke-dasharray="3 3"/>
          <path :d="'M37 8V'+(100-bed*5)+'H87'" fill="none" stroke="#73523c" stroke-width="9"/>
          <path :d="'M37 '+(100-bed*5)+'H87'" stroke="#ffd684" stroke-width="3"/>
          <path :d="'M9 '+(100-level*5)+'H91L104 '+(data.water?28:66)" stroke="#096897" fill="none" stroke-width="1.8"/>
          <path :d="'M87 '+(100-bed*5)+'L104 '+(data.water?66:28)" stroke="#974105" stroke-width="1.8"/>
          <text x="108" :y="data.water?32:70" fill="#075e8f">地下水位 {{level}} 米</text>
          <text x="108" :y="data.water?70:32" fill="#853f13">暗渠底 {{bed}} 米</text>
          <text x="108" y="96" fill="#405968">出水口 0 米</text>
        </svg>
        <strong>{{data.water?'水位高出渠底 '+data.head+' 米，能集水':'水位低于渠底 '+(-data.head)+' 米，不能集水'}}</strong>
      </div>
      <template v-else-if="!s.built">
        <div class="ws-key"><span>地下水位仍为{{sources[s.source]}}</span><span>坎儿井供水 0</span></div>
        <p>{{effect}}</p>
      </template>
      <template v-else-if="!locked">
        <div class="ws-key"><span>母井水位相对出口 +{{4+6*s.source}} m</span><span>{{data.water?'暗渠自流':'断流'}}</span></div>
        <div class="ws-bar"><i :style="{width:data.length+'%'}"/></div>
        <div class="ws-key"><b>集水段 {{data.length}}%</b><span>{{data.water?'输水段':'无水段'}} {{100-data.length}}%</span></div>
        <div class="ws-meter"><div v-for="(m,i) in metrics" :key="m">{{m}}<b>{{values(data)[i]}}</b></div></div>
      </template>
      <div v-if="tab!==2&&!tracing" class="ws-actions">
        <button @click="focus((s.stage+1)%5)">{{s.stage===4?'回到山前':'下一站 · '+stages[s.stage+1]!.name}} ↗</button>
        <button v-if="s.built" @click="save()">{{reference?'更新参照':'保留作对照'}}</button>
      </div>
      <div v-else-if="tab===2&&(!panel||folded)" class="ws-actions"><button @click="panel=true;folded=false">返回探究</button></div>
    </aside>
    <FloatingFeatureCard mobile-slide ref="guideCard" v-show="panel" v-model:collapsed="folded" class="ws-guide" light variant="control"
      title="沿渠考察" :initial-top="92" :initial-right="22" :min-width="228" :min-height="210" :bottom-inset="inset">
      <template #title-prefix><Icon name="section" :size="22"/></template>
      <div class="ws-body">
        <div class="ws-row ws-tabs"><button v-for="(m,i) in modes" :key="m" :aria-pressed="tab===i" @click="switchTab(i)">{{m}}</button></div>
        <template v-if="tab!==2">
          <template v-if="tab===0">
            <button v-if="s.built&&!tracing" class="kr-all" @click="showConstruction(0)">
              <Icon name="play" :size="14"/>完整施工演示<small>打井 · 挖渠 · 通水</small>
            </button>
            <div class="ws-caption">{{digging?'暗渠开挖过程':tracing?'一滴水的旅程':'循水考察'}} <small>{{tracing?'点击停在这一步':'点选位置近看'}}</small></div>
            <button v-for="(b,i) in stages" :key="b.name" class="ws-station" :aria-label="'前往'+b.name" :aria-pressed="s.stage===i" @click="focus(i)">
              <span><strong>0{{i+1}}</strong>{{b.name}}</span><small>{{b.short}} ↗</small>
            </button>
          </template>
          <template v-if="digging">
            <div class="ws-caption">施工与水流 <small>山前在左，绿洲在右</small></div>
            <div class="kr-directions">
              <span>山前</span><b>← 向上游掘进</b><span>出口</span>
              <span>水源</span><b>向下游自流 →</b><span>绿洲</span>
            </div>
            <p>这里演示从出口往山前开挖的一种做法。施工时，打井、提土和掏挖常常交替进行。</p>
          </template>
          <template v-else>
          <div class="ws-caption">地下水位 <small>{{s.built?'观察集水段长短':'观察天然水位'}}</small></div>
          <div class="ws-row"><button v-for="(text,i) in sources" :key="text" :aria-pressed="s.source===i" @click="s.source=i">{{text}}</button></div>
          <p v-if="!s.built">当前为无工程假设。切换水位观察含水层。切回有工程，可继续实验和保存条件。</p>
          <template v-else>
          <div class="ws-caption">{{second}} <small>假设实验</small></div>
          <div class="ws-row"><button v-for="(text,i) in conditions" :key="text" :aria-pressed="s.condition===i" @click="s.condition=i">{{text}}</button></div>
          <p>{{summary}}</p>
          <template v-if="tab===1">
            <template v-if="reference&&before">
              <div class="ws-compare"><span>示意值</span><small>当前</small><small>已保留</small></div>
              <div class="ws-compare"><span>条件</span><small>{{sources[s.source]}}<br>{{conditions[s.condition]}}</small><small>{{sources[reference.source]}}<br>{{conditions[reference.condition]}}</small></div>
              <div v-for="(m,i) in metrics" :key="m" class="ws-compare"><span>{{m}}</span><b>{{values(data)[i]}}</b><b>{{values(before)[i]}}</b></div>
              <p v-if="reference.source===s.source&&reference.condition===s.condition">两组条件相同。只改一个条件，比较两列数据。</p>
              <div class="ws-actions"><button @click="Object.assign(s,reference)">恢复条件</button><button @click="save(true)"><Icon name="trash" :size="14"/>清除参照</button></div>
            </template>
            <div v-else class="ws-actions"><button @click="save()"><Icon name="save" :size="15"/>保存当前条件</button></div>
            <small v-if="!persisted">浏览器未能保存，参照仅在当前页有效。</small>
          </template>
          </template>
          </template>
        </template>
        <template v-else>
          <div class="ws-caption">先预测，再验证 <small>{{question+1}} / {{tasks.length}}</small></div>
          <div class="ws-row ws-questions"><button v-for="(q,i) in tasks" :key="i" :aria-pressed="question===i" :aria-label="q.title" @click="ask(i)">0{{i+1}}</button></div>
          <h3>{{task.title}}</h3><p>{{task.ask}}</p>
          <div class="ws-answers"><button v-for="(a,i) in task.options" :key="a" :aria-pressed="answer===i" :disabled="!locked" @click="reveal(i)">{{a}}</button></div>
          <div v-if="!locked" class="ws-feedback" role="status">
            <b>{{answer===task.answer?'预测正确':'观察结果为「'+task.options[task.answer]+'」'}}</b>
            <p>{{task.explain}}</p>
            <div class="ws-row"><button @click="ask(question)">重试本题</button><button @click="ask((question+1)%tasks.length)">{{question===tasks.length-1?'再来一轮':'下一题'}}</button></div>
          </div>
        </template>
        <div class="ws-flags">
          <button :aria-pressed="s.labels" @click="s.labels=!s.labels"><i/>工程标注</button>
          <button v-if="!digging" :aria-pressed="s.detail" @click="s.detail=!s.detail"><i/>含水层</button>
          <button v-if="!digging" :aria-pressed="s.motion" @click="s.motion=!s.motion"><i/>水流动画</button>
        </div>
        <small v-if="digging">施工采用正常水位和 2‰ 坡度。工匠和井渠放大显示，井距和施工时间仅作示意。</small>
        <small v-else-if="tracing">金色虚线与上游渠底等高。水滴代表水路，移动速度和时间为示意。</small>
        <small v-else-if="s.built">纵剖面竖向放大 25 倍。暗渠水平长 3 千米，出口位置固定。</small>
        <small v-else>纵剖面竖向放大 25 倍。保留天然入渗，移去人工引水设施。</small>
      </div>
    </FloatingFeatureCard>
    <nav class="ws-views ws-box">
      <button v-for="(v,i) in views" :key="v" :aria-pressed="s.view===i" @click="view(i)"><Icon :name="['eye','top','walk'][i]!" :size="16"/>{{v}}</button>
    </nav>
    <div class="ws-deck ws-box">
      <button class="ws-play" :disabled="locked" @click="play"><Icon :name="playing?'pause':'play'" :size="16"/>{{tracing?(playing?'暂停演示':s.progress>=1?'重新演示':'继续演示'):locked?'请先预测':playing?'暂停导览':s.progress>=1?'重新导览':'自动导览'}}</button>
      <div class="ws-time">
        <div><strong>{{here.name}} · {{Math.round(s.progress*1000)/10}}%</strong><small>{{tracing?'纵剖面竖向放大 25 倍':'沿线导览'}} · {{sources[s.source]}} · {{s.built?conditions[s.condition]:'无工程'}}</small></div>
        <input type="range" aria-label="导览进度" min="0" max="1000" :disabled="locked" :value="Math.round(s.progress*1000)" :style="{'--done':s.progress*100+'%'}" @input="move(($event.target as HTMLInputElement).valueAsNumber/1000)">
        <div><button v-for="(b,i) in stages" :disabled="locked" :key="b.name" :aria-pressed="s.stage===i" @click="focus(i)">{{b.short}}</button></div>
      </div>
      <button aria-label="切换导览速度" @click="speed=speed===2?.5:speed*2">{{speed}}×</button>
    </div>
    <dialog ref="help" class="ws-help ws-box">
      <button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button>
      <small>上海地理 · 七年级下册 · 第四单元第一节 · 第 85 页</small>
      <h2>坎儿井怎样把地下水引到绿洲？</h2>
      <p>点“暗渠怎么挖”，看工匠怎样从右井向左掏挖。点“从选线开始”可看完整施工过程。工匠从下游出口向山前掘进，沿途的竖井方便人员进出、通风、提土和检修。</p>
      <p>再点“跟着水滴看原理”。山前冰雪融水和雨水渗入砂砾层，补给地下水。暗渠上游切入饱水层后可集水。沿缓坡向下游看，地面降得更快，暗渠逐渐接近地表，最后自然出流。</p>
      <p>对照教材图 4-4，在地表找到成串的井口，再切到纵剖面，沿竖井、暗渠、明渠、涝坝追踪水路。母井位于暗渠上游。</p>
      <h3>怎样读剖面？</h3>
      <p>以出口为零点。水位差＝母井处天然地下水位高度－该处渠底高度。暗渠水平长 3 千米，坡度 2‰ 表示每向下游前进 1 千米，渠底下降 2 米。</p>
      <p>图中假定地下水位从母井到出口呈直线下降，出口处水位低于渠底 8 米。渠底低于天然水位的部分计作集水段，未模拟取水造成的局部水位下降。</p>
      <p>出水指数综合集水段占比与坡度，范围为 0 至 100，仅用于比较图中情景。实际水量还受岩土渗透性、渗漏和维护情况影响。</p>
      <p>剖面竖向相对水平放大 25 倍，井筒、渠道和地表景物另作放大。水位线简化为直线，断流时只表示失去新的来水，未模拟池中原有蓄水。</p>
      <p>“无工程”保留当前水源条件和视角，假设当地没有这条坎儿井，也无其他灌溉水源接替。图示长期差异，不代表所有绿洲都依赖坎儿井。</p>
    </dialog>
  </main>
</template>

<style>
.water-lab.karez-lab .kr-modes{display:flex;gap:6px;margin:0 0 11px}
.water-lab.karez-lab .kr-modes button{
  display:flex;align-items:center;justify-content:center;gap:4px;padding:8px 3px;flex:1 0 auto;
  background:#0b628d;color:#fff;border:1px solid #18648c;border-radius:8px;white-space:nowrap;
  font-size:13px;font-weight:bold;box-shadow:0 3px 9px #10516e20
}
.water-lab.karez-lab .ws-body .kr-all{
  width:100%;display:flex;align-items:center;gap:5px;margin-top:8px;justify-content:flex-start;
  padding:8px;background:#155e86;color:#fff;border-radius:8px;font-weight:bold;flex-wrap:wrap
}
.water-lab.karez-lab .ws-body .kr-all small{color:#d7f1ff;font-size:11px;margin-left:auto;font-weight:400}
.water-lab.karez-lab .kr-replay{display:flex;gap:5px;margin:0 0 6px}
.water-lab.karez-lab .kr-replay button{
  flex:auto;background:#deedf8;color:#11567a;border:1px solid #b9d6e9;border-radius:7px;
  padding:6px 2px;font-size:12px;font-weight:bold
}
.water-lab.karez-lab .kr-replay button:hover,.water-lab.karez-lab .ws-body .kr-all:hover:not(:disabled){background:#094f76;color:white}
.water-lab.karez-lab .kr-directions{
  display:grid;grid-template-columns:auto 1fr auto;gap:6px;padding:9px;
  text-align:center;background:#e9f3fa;border-radius:8px;color:#175071;font-size:13px
}
.water-lab.karez-lab .kr-directions b:first-of-type{color:#975120}
.water-lab.karez-lab .kr-modes button:hover{background:#084f77}
.water-lab.karez-lab .kr-modes button[aria-pressed=true]{background:#e1eff9;color:#164e70;border-color:#bbd8eb;box-shadow:none}
.water-lab.karez-lab .kr-evidence{padding:9px 10px;background:#e9f3fa;border-radius:10px}
.water-lab.karez-lab .kr-evidence svg{display:block;width:100%;max-height:137px;font:600 13px 'Microsoft YaHei',sans-serif}
.water-lab.karez-lab .kr-evidence strong{display:block;text-align:center;color:#134c6a;font-size:13px}
.water-lab.karez-lab .ws-mark.kr-static:before{display:none}
.water-lab.karez-lab .ws-mark.kr-static i{clip-path:inset(0 0 0 11px)}
.water-lab.karez-lab .ws-mark .kr-note{
  position:absolute;transform:translate(-50%,-50%);white-space:nowrap;pointer-events:none;
  font-size:13px;line-height:1.3;font-weight:600;color:#fff7d4;background:#133549f2;
  border-radius:7px;border:1px solid #ffe2a1;box-shadow:0 3px 9px #04283b34;padding:5px 8px
}
@media(max-height:810px),(max-width:1100px){
  .water-lab.karez-lab .kr-modes{margin-bottom:6px;gap:4px}
  .water-lab.karez-lab .kr-modes button{padding:6px 2px;font-size:12px;gap:2px}
}
@media(max-width:960px),(max-height:730px){
  .water-lab.karez-lab .kr-modes svg{display:none}
  .water-lab.karez-lab .kr-evidence svg{max-height:105px}
}
@media(min-width:481px) and (max-width:640px) and (max-height:479px){
  .water-lab.karez-lab .ws-story{max-height:calc(100dvh - 212px);padding:7px 9px}
  .water-lab.karez-lab .kr-modes button{font-size:11px}
}
@media(max-width:640px) and (min-height:480px),(max-width:480px){
  .water-lab.karez-lab .ws-scenario{display:inline-flex;width:36%;vertical-align:middle}
  .water-lab.karez-lab .ws-scenario button{font-size:11px;padding:3px 0}
  .water-lab.karez-lab .kr-modes{display:inline-flex;width:62%;vertical-align:middle;margin:0 0 4px 2%}
  .water-lab.karez-lab .kr-modes button{font-size:11px;padding:5px 1px}
  .water-lab.karez-lab .kr-modes+.ws-over,.water-lab.karez-lab .ws-scenario+.ws-over{display:block}
  .water-lab.karez-lab .ws-over b{font-size:12px}
  .water-lab.karez-lab .ws-mark .kr-note{font-size:11px;padding:3px 5px}
}
</style>
