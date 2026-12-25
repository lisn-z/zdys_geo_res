<script setup lang="ts">
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import {computed} from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import Icon from '@/components/common/landform-lab/Icon.vue'
import {useWaterTour} from '@/components/common/landform-lab/water-tour'
import '@/components/common/landform-lab/lesson-logo.css'
import '@/components/common/landform-lab/water.css'
import {createScene} from './scene'
import {sources,conditions,stages as works,natural,tasks,flow} from './model'
const {host,help,guideCard,inset,failed,labels,panel,folded,s,playing,speed,tab,question,answer,task,locked,
  persisted,reference,scenario,play,move,view,focus,save,ask,reveal,switchTab,reset,openHelp}=useWaterTour('dujiangyan',createScene,tasks,2)
const stages=computed(()=>s.built?works:natural)
const here=computed(()=>stages.value[s.stage]!)
const effect=computed(()=>[
  '低滩大面积露出，水集中在主槽。山体另一侧缺少这一路灌溉水。',
  '江水沿天然河道下泄，水流不能经宝瓶口引入平原。',
  '在这组丰水情景中，水漫过低滩。江边可能受淹，山体另一侧仍缺少引水。'
][s.source])
const data=computed(()=>flow(s.source,s.condition))
const before=computed(()=>reference.value&&flow(reference.value.source,reference.value.condition))
const modes=['工程导览','条件对照','探究任务']
const views=['渠首全景','俯瞰水系','沿江近看']
const second='宝瓶口宽度'
const metrics=['内江分水','越堰回流','灌区进水']
const values=(q:ReturnType<typeof flow>)=>[q.inner,q.spill,q.intake]
const summary=computed(()=>{
  const q=data.value
  return q.spill?'内江 '+q.inner+' 份水中，'+q.spill+' 份经飞沙堰回到外江，'+q.intake+' 份通过宝瓶口。':'内江水位未超过堰顶，分入内江的 '+q.inner+' 份水流向灌区。'
})
const tips=computed(()=>{
  if(s.stage===0)return [
    '岷江从山区流向成都平原。枯水时，鱼嘴上游的浅滩露出水面，来水绕滩而行。切换到丰水看看。',
    '留意鱼嘴上游的浅滩。水位升高时露出的滩面缩小，主流路径也会改变。',
    '丰水时，鱼嘴上游的浅滩被淹没，主流较直地流向外江。切到枯水，找一找露出水面的浅滩。'
  ][s.source]
  if(s.stage===1&&!locked.value){
    const why=['浅滩出露，主流沿弯道偏向河床较低的内江。','平水时，模型假设两江各分一半。','浅滩被淹，主流较直地进入更宽的外江。'][s.source]
    return why+'鱼嘴分出内、外江。外江一侧另设进水闸，引水进入沙黑总河。'
  }
  if(s.stage===2){
    if(!data.value.spill)return '两根红白水尺之间是飞沙堰。当前堰顶露出，内江来水都能通过宝瓶口。调到丰水，观察哪边出现白浪。'
    if(!s.detail)return '内江水位超过堰顶，余水从侧面越堰回到外江。打开泥沙示踪，观察金色颗粒的去向。'
    return '宝瓶口限流，上游水位超过两根水尺之间的堰顶。弯道环流使部分近底泥沙偏向低堰，随溢流水进外江。'
  }
  if(s.stage===3&&data.value.spill)return '离堆和玉垒山之间是宝瓶口。窄口限制进水，水在上游壅高。多出的 '+data.value.spill+' 份水越过飞沙堰，汇入外江。'
  if(s.stage===3)return '离堆和玉垒山之间是宝瓶口。当前内江来水都能通过，灌区进水受来水量限制。试试在丰水时改变口门宽度。'
  return here.value.body
})
const line=(dx:number,dy:number)=>({width:Math.hypot(dx,dy)+'px',transform:'rotate('+Math.atan2(dy,dx)+'rad)'})
</script>

<template>
  <main class="water-lab djy-lab">
    <div ref="host" class="ws-world" aria-label="拖动旋转，滚轮缩放，点击标注近看"></div>
    <div v-if="failed" class="ws-box ws-error">三维场景加载失败，请检查浏览器对 WebGL 2 的支持。</div>
    <div v-for="l in labels" :key="l.name" class="ws-mark" :style="{left:l.x+'px',top:l.y+'px'}">
      <i :style="line(l.dx,l.dy)"/>
      <button :aria-label="'查看'+l.name" :disabled="locked" :class="{lit:s.stage===l.stage}" :style="{left:l.dx+'px',top:l.dy+'px'}" @click="focus(l.stage)">{{l.name}}</button>
    </div>
    <header class="ws-brand">
      <img class="lesson-brand-logo" alt="智地有申" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png">
      <div><small>岷江 · 成都平原</small><h1>都江堰水利工程</h1></div>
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
      <div class="ws-over"><b>{{locked?'先预测':'0'+(s.stage+1)+'  '+here.name}}</b><i/><small>{{sources[s.source]}} · {{s.built?conditions[s.condition]:'无工程'}}</small></div>
      <h2>{{locked?task.title:here.title}}</h2>
      <p>{{locked?task.ask:s.built?tips:here.body}}</p>
      <template v-if="!s.built">
        <div class="ws-key"><span>岷江来水 {{data.total}} 份</span><span>渠首引水 0 份</span></div>
        <p>{{effect}}</p>
      </template>
      <template v-else-if="!locked">
        <div class="ws-key"><span>岷江来水 {{data.total}} 份</span><span>鱼嘴分水示意</span></div>
        <div class="ws-bar"><i :style="{width:data.share+'%'}"/></div>
        <div class="ws-key"><b>内江 {{data.share}}%</b><span>外江 {{100-data.share}}%</span></div>
        <p v-if="s.stage===1">外江侧共 {{data.outer}} 份，其中 {{data.mainOuter}} 份过外江闸，{{data.canal}} 份入沙黑总河。</p>
        <div class="ws-meter"><div v-for="(m,i) in metrics" :key="m">{{m}}<b>{{values(data)[i]}}</b></div></div>
      </template>
      <div v-if="tab!==2" class="ws-actions">
        <button @click="focus((s.stage+1)%5)">{{s.stage===4?'回到来水':'下一站 · '+stages[s.stage+1]!.name}} ↗</button>
        <button v-if="s.built" @click="save()">{{reference?'更新参照':'保留作对照'}}</button>
      </div>
      <div v-else-if="!panel||folded" class="ws-actions"><button @click="panel=true;folded=false">返回探究</button></div>
    </aside>
    <FloatingFeatureCard mobile-slide ref="guideCard" v-show="panel" v-model:collapsed="folded" class="ws-guide" light variant="control"
      title="渠首考察" :initial-top="92" :initial-right="22" :min-width="228" :min-height="210" :bottom-inset="inset">
      <template #title-prefix><Icon name="section" :size="22"/></template>
      <div class="ws-body">
        <div class="ws-row ws-tabs"><button v-for="(m,i) in modes" :key="m" :aria-pressed="tab===i" @click="switchTab(i)">{{m}}</button></div>
        <template v-if="tab!==2">
          <template v-if="tab===0">
            <div class="ws-caption">循水考察 <small>点选位置近看</small></div>
            <button v-for="(b,i) in stages" :key="b.name" class="ws-station" :aria-label="'前往'+b.name" :aria-pressed="s.stage===i" @click="focus(i)">
              <span><strong>0{{i+1}}</strong>{{b.name}}</span><small>{{b.short}} ↗</small>
            </button>
          </template>
          <div class="ws-caption">岷江来水 <small>{{s.built?'对比分水与越堰':'观察天然河滩'}}</small></div>
          <div class="ws-row"><button v-for="(text,i) in sources" :key="text" :aria-pressed="s.source===i" @click="s.source=i">{{text}}</button></div>
          <p v-if="!s.built">当前为无工程假设。切换来水观察漫滩范围。切回有工程，可继续实验和保存条件。</p>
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
          <button :aria-pressed="s.detail" @click="s.detail=!s.detail"><i/>泥沙示踪</button>
          <button :aria-pressed="s.motion" @click="s.motion=!s.motion"><i/>水流动画</button>
        </div>
        <small>浅色箭头表示流向，金点示意泥沙路径。水量用相对份数表示，分水比例以读数为准。</small>
      </div>
    </FloatingFeatureCard>
    <nav class="ws-views ws-box">
      <button v-for="(v,i) in views" :key="v" :aria-pressed="s.view===i" @click="view(i)"><Icon :name="['eye','top','walk'][i]!" :size="16"/>{{v}}</button>
    </nav>
    <div class="ws-deck ws-box">
      <button class="ws-play" :disabled="locked" @click="play"><Icon :name="playing?'pause':'play'" :size="16"/>{{locked?'请先预测':playing?'暂停导览':s.progress>=1?'重新导览':'自动导览'}}</button>
      <div class="ws-time">
        <div><strong>{{here.name}} · {{Math.round(s.progress*1000)/10}}%</strong><small>沿线导览 · {{sources[s.source]}} · {{s.built?conditions[s.condition]:'无工程'}}</small></div>
        <input type="range" aria-label="导览进度" min="0" max="1000" :disabled="locked" :value="Math.round(s.progress*1000)" :style="{'--done':s.progress*100+'%'}" @input="move(($event.target as HTMLInputElement).valueAsNumber/1000)">
        <div><button v-for="(b,i) in stages" :disabled="locked" :key="b.name" :aria-pressed="s.stage===i" @click="focus(i)">{{b.short}}</button></div>
      </div>
      <button aria-label="切换导览速度" @click="speed=speed===2?.5:speed*2">{{speed}}×</button>
    </div>
    <dialog ref="help" class="ws-help ws-box">
      <button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button>
      <small>上海地理 · 七年级下册 · 第三单元第二节 · 第 58 页</small>
      <h2>都江堰怎样兼顾灌溉与防洪？</h2>
      <p>战国时期，李冰等利用岷江出山口的地势分水引流。顺流看，内江在左，外江在右。全景朝上游，沙黑总河在画面左侧。点“分水”可顺流观察两座水闸。</p>
      <p>上游弯道、江心滩和两江河槽共同影响分流。枯水时主流绕滩偏向内江，丰水时滩面被淹，更多水直向外江。鱼嘴分水，金刚堤分隔两江。</p>
      <p>弯道环流使较多近底砂石偏向外江。进入内江的水受宝瓶口约束，水位壅高至超过飞沙堰顶时，部分水和泥沙越堰排入外江。仍有泥沙留在内江，需要定期清淤。</p>
      <p>沿成都平原西北高、东南低的地势，水可从干渠流入支渠，灌溉地势较低的农田。</p>
      <h3>怎样读图？</h3>
      <p>平水来水设为 100 份。内江分水量＝灌区进水量＋越堰回流量。外江侧的水一部分经沙黑总河引走，其余流过外江闸，在下游接纳越堰回流。传统“四六分水”只说明变化趋势，实际比例会受河床、流量和调度影响。</p>
      <p>图中八孔外江闸与两孔沙黑总河进水闸为现代增建，均按开闸示意。模型压缩距离，省略部分泄洪通道。各闸分配份数为教学假设。宽度实验固定同档来水的鱼嘴分水比，只比较口门变化。田块亮色表示相对供水范围。金点把泥沙路径投影到水面，不表示实际运动深度或含沙量。</p>
      <p>“无工程”保留当前水源条件和视角，用未开引水口、未筑分水堤的天然河道说明漫滩与缺水风险。这里的滩地和淹没范围是假设情景，不对应历史河道或洪水预报。</p>
    </dialog>
  </main>
</template>
