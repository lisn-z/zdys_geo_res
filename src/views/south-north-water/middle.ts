import * as T from 'three'
import type {XYZ,WaterPin} from '@/components/common/landform-lab/water-types'
import type {Transfer} from './model'
import {axis,level,geology} from './middle-land'
import {flow} from './middle-flow'
import {works} from './middle-works'
import {middleLayout} from './reach-layout'
import {surroundings} from './middle-life'

type Pose={eye:XYZ,target:XYZ}
const shots:Pose[]=[
  {eye:[23,38,42],target:[-8,14,76]},
  {eye:[46,55,78],target:[2,12,37]},
  {eye:[43,25,10],target:[0,8,-5]},
  {eye:[51,32,-32],target:[0,10,-45]},
  {eye:[25,37,-47],target:[0,10,-84]},
]
export function middlePose(i:number,cut=false):Pose{
  if(i===-2)return {eye:[0,620,43],target:[0,9,30]}
  if(i===3&&cut)return middleLayout.close({eye:[51,30,-41],target:[0,3,-45]})
  return shots[i]?middleLayout.close(shots[i]):{eye:[280,152,245],target:[0,40,-6]}
}
export function middlePins(v:Transfer):WaterPin[]{
  const labels:WaterPin[]=[
    {stage:0,name:'丹江口水库',at:[-20,14,88],dx:-12,dy:-20},
    {stage:0,name:'陶岔渠首闸',at:[axis(75),20,75],dx:19,dy:-16},
    {stage:1,name:'中线总干渠',at:[axis(35),level(35),35],dx:3,dy:-22},
    {stage:2,name:'跨河渡槽',at:[0,12,-5],dx:9,dy:-24},
    {stage:3,name:'黄河',at:[-14,8,-49],dx:-6,dy:-16},
    {stage:3,name:v.cut?'穿黄双隧洞':'穿黄工程',at:v.cut?[1.68,-5.3,-45]:[2,12,-28],dx:4,dy:18},
    {stage:4,name:'京津受水区',at:[2,14,-85],dx:20,dy:-15},
  ]
  if(v.cut){
    labels.push({stage:3,name:'进口竖井',at:[1.68,4,-29.7],dx:-12,dy:9},
      {stage:3,name:'出口竖井',at:[1.68,4,-60.3],dx:8,dy:6})
  }
  return labels
}

export function middle(root:T.Group){
  const cut=new T.Group(),hidden=new T.Group()
  root.add(hidden,cut)
  geology(root,hidden,cut)
  const stream=flow(root,hidden,cut),operate=works(root,hidden,cut)
  surroundings(root,hidden)
  middleLayout.place(root)
  return (v:Transfer,t:number)=>{
    hidden.visible=!v.cut
    cut.visible=v.cut
    stream(v,t)
    operate(v.built?v.amount:0)
  }
}
