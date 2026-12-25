import * as T from 'three'
import {ground, valley} from './land-valley'
import {village} from './land-village'
import {cloudShadows} from './land-shadow'
import type {Experiment} from './model'
import {weatherStations} from './land-station'

export function createLandscape(shadowMap:T.DataTexture){
  const root=new T.Group()
  root.name='observatory-valley'
  const {clock,mat,water,shadow,path}=valley(root)
  village(root,shadow,path)
  const wind=weatherStations(root,shadow)
  cloudShadows(root,mat,shadowMap)
  function update(time:number,wet:number,s:Experiment){
    clock.value=time
    mat.color.setRGB(1-.18*wet,1-.155*wet,1-.036*wet)
    water.color.setRGB(1-.15*wet,1-.17*wet,1-.12*wet)
    wind(time,s)
  }
  return {root,ground,update}
}
