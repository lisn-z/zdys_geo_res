import { computed, ref, watch } from 'vue'
import type { Conditions, Model } from './contract'

const storageKey='geo-loess-conditions-v1'
type Entry={ id:number; conditions:Conditions }
const validLevel=(n:number)=>Number.isInteger(n)&&n>=0&&n<=2
function validEntry(row:Entry){
  const c=row?.conditions
  return !!c&&Number.isSafeInteger(row.id)&&row.id>0&&validLevel(c.rain)&&validLevel(c.cover)
    &&(c.resistance===undefined||validLevel(c.resistance))&&typeof c.dam==='boolean'&&typeof c.terrace==='boolean'
}

// 只记录实际生效的条件。重看时以当前进度重算剖面，不保存地形或播放状态。
export function effective(m:Model):Conditions{
  return {rain:m.rain,cover:m.cover,resistance:m.resistance,terrace:m.human&&m.terrace,dam:m.human&&m.dam}
}
export function differences(a:Conditions,b:Conditions){
  return (['rain','cover','resistance','terrace','dam'] as const).filter(k=>a[k]!==b[k])
}
export function useRecords(notify:(msg:string)=>void){
  const list=ref<Entry[]>([]),selected=ref(0)
  const reference=computed(()=>list.value.find(row=>row.id===selected.value))
  try{
    const stored=JSON.parse(localStorage.getItem(storageKey)||'null')
    if(Array.isArray(stored?.list)){
      list.value=stored.list.filter(validEntry).slice(-4)
      for(const row of list.value)row.conditions.resistance??=1
      selected.value=list.value.find(row=>row.id===stored.selected)?.id??list.value[0]?.id??0
    }
  }catch{ /* 无本机存储时仍可临时保留。 */ }

  watch([list,selected],()=>{
    try{ localStorage.setItem(storageKey,JSON.stringify({list:list.value,selected:selected.value})) }
    catch{ notify('本机存储不可用，条件仅在本页保留。') }
  })
  function save(c:Conditions){
    const match=list.value.find(row=>differences(row.conditions,c).length===0)
    if(match){selected.value=match.id;notify('已选中之前保留的相同条件。');return}
    const id=Math.max(0,...list.value.map(row=>row.id))+1
    list.value=[...list.value.slice(-3),{id,conditions:{...c}}]
    selected.value=id
    notify('条件已保留。试着只改变一项，比较剖面。')
  }
  function remove(){
    list.value=list.value.filter(row=>row.id!==selected.value)
    selected.value=list.value[list.value.length-1]?.id??0
  }
  return {list,selected,reference,save,remove}
}
