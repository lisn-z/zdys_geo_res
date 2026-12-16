import * as THREE from 'three'
import type { Process } from './types'
import type { createWeathering } from './weathering'

export function createProcesses(surface: (x: number,z: number) => number, weathering: ReturnType<typeof createWeathering>) {
  let elapsed = 0
  const duration = 9
  function reset() {
    elapsed = 0
    weathering.end()
  }
  function inspect(process: Process) {
    reset()
    if (process === 'weathering') return weathering.begin()
    const target = new THREE.Vector3(40,surface(40,40)+5,40)
    const position = target.clone().add(new THREE.Vector3(35,16,44))
    position.y = Math.max(position.y,surface(position.x,position.z)+5)
    return { target, position }
  }
  function update(dt: number) {
    elapsed = Math.min(duration,elapsed+dt)
    weathering.update(elapsed/duration)
  }
  return { inspect, reset, update, get weatheringProgress() { return elapsed/duration } }
}
