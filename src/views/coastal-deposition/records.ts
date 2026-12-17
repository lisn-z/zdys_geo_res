import { ref, computed, watch } from 'vue'
import { fields, type Conditions } from './coast'

type RecordRow={id:number; conditions:Conditions}
const key='geo-coastal-deposition-v1'
function isRecord(a:unknown):a is RecordRow{
  const row=a as RecordRow
  return Number.isSafeInteger(row?.id)&&row.id>0&&fields.every(f=>{
    const n=row.conditions?.[f.key]
    return Number.isInteger(n)&&n>=0&&n<f.options.length
  })
}

export function useRecords(notify:(msg:string)=>void){
  const list=ref<RecordRow[]>([])
  const selected=ref(0)
  const reference=computed(()=>list.value.find(r=>r.id===selected.value))
  try{
    const stored=JSON.parse(localStorage.getItem(key)||'null')
    if(Array.isArray(stored?.list)){
      list.value=stored.list.filter(isRecord).slice(-4)
      selected.value=list.value.find(r=>r.id===stored.selected)?.id??list.value[0]?.id??0
    }
  }catch{ /* 旧记录损坏或浏览器不允许存储时，仍可在本页对照。 */ }
  watch([list,selected],()=>{
    try{localStorage.setItem(key,JSON.stringify({list:list.value,selected:selected.value}))}
    catch{notify('本机存储不可用，改动仅在当前页面生效。')}
  })
  function save(c:Conditions){
    const existing=list.value.find(r=>fields.every(f=>r.conditions[f.key]===c[f.key]))
    if(existing){selected.value=existing.id;notify('这组条件已保留。');return}
    const id=Math.max(0,...list.value.map(r=>r.id))+1
    list.value=[...list.value.slice(-3),{id,conditions:{...c}}]
    if(!reference.value)selected.value=list.value[0]!.id
    notify('已保留条件。调整一项参数，比较同一进度的湾口剖面。')
  }
  function remove(){
    list.value=list.value.filter(r=>r.id!==selected.value)
    selected.value=list.value[0]?.id??0
  }
  return {list,selected,reference,save,remove}
}
