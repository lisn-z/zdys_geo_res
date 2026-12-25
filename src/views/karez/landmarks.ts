import * as T from 'three'
import { surface } from './surfaces'
import type { XYZ } from '@/components/common/landform-lab/water-types'
import { Drawing, type Tint, generator, mix, shade, tau } from './drawing'
import { type Sides, support, grade, streamX, back, front, left, wells, bank } from './terrain'

export function timber(d: Drawing, a: XYZ, b: XYZ, width: number, tint: Tint) {
  const start = new T.Vector3(...a), end = new T.Vector3(...b)
  const unit = end.clone().sub(start).normalize()
  const side = unit.clone().cross(new T.Vector3(0,0,1))
  if (side.lengthSq() < .0001) side.set(1,0,0)
  side.normalize().multiplyScalar(width)
  const up = unit.clone().cross(side)
  const vertex = (p: T.Vector3, th: number): XYZ =>
    p.clone().addScaledVector(side,Math.cos(th)).addScaledVector(up,Math.sin(th)).toArray()
  for (let i = 0; i < 8; i++) {
    const p = i*tau/8, q = (i+1)*tau/8
    const u = vertex(start,p), v = vertex(start,q), w = vertex(end,p), k = vertex(end,q)
    d.quad(u,v,k,w,shade(tint,.72+.28*Math.sin(p)))
    d.tri(a,u,v,tint)
    d.tri(b,w,k,tint)
  }
}

// 在一眼井的两侧架木辘轳，绳端吊土筐。竖井只通风和运土。
function hoist(d: Drawing) {
  const x = -20, y = grade(x)+3.12
  for (const dx of [-2.24,2.24]) {
    timber(d,[x+dx,grade(x+dx)-.18,-.45],[x+dx*.91,y+.34,-.45],.135,'#945a2d')
    timber(d,[x+dx,grade(x+dx)-.2,-2.31],[x+dx*.91,y,-.45],.1,'#985827')
    timber(d,[x+dx*.91,y-.21,-.71],[x+dx*.91,y-.21,-.17],.12,'#664120')
  }
  timber(d,[x-2.61,y,-.45],[x+2.63,y,-.45],.14,'#935222')
  timber(d,[x-.64,y,-.45],[x+.64,y,-.45],.234,'#deb473')
  for (const dx of [-.65,.65]) timber(d,[x+dx-.05,y,-.45],[x+dx+.05,y,-.45],.35,'#743f22')
  for (let i = -5; i <= 5; i++) timber(d,[x+i*.101-.016,y,-.45],[x+i*.101+.016,y,-.45],.24,'#84532a')
  timber(d,[x+2.56,y,-.45],[x+2.56,y+.44,-.12],.078,'#875025')
  timber(d,[x+2.56,y+.44,-.12],[x+2.97,y+.44,-.12],.073,'#8e562b')
  const base = 8.23
  timber(d,[x,y,-.23],[x,base+1,-.23],.034,'#c49659')
  for (const dx of [-.24,.24]) timber(d,[x,base+1,-.23],[x+dx,base+.42,-.28],.024,'#ecbe72')
  for (let i = 0; i < 7; i++) {
    timber(d,[x,base+i*.069,-.28],[x,base+(i+1)*.069,-.28],.2+i*.012,
      i%2 ? '#dd9948' : '#ffd582')
  }
}

function house(d: Drawing, x: number, z: number, w: number, h: number, depth: number, walls: string,
               drying = false) {
  const y = grade(x), front = z + depth / 2, roof = y + h
  d.box(x,y-.25,z,w,h+.25,depth,walls)
  d.box(x,roof-.14,z,w+.31,.165,depth+.31,'#754327')
  d.box(x,roof,z,w+.25,.13,depth+.22,'#e8b47b')
  for (const side of [-1,1]) {
    d.box(x,roof+.122,z+side*depth*.48,w+.15,.2,.175,walls)
    d.box(x+side*w*.48,roof+.122,z,.175,.2,depth,walls)
  }
  for (let k = -w/2+.19; k < w/2; k+=.46) d.box(x+k,roof-.14,front+.17,.136,.12,.25,'#71452c')
  if (drying) {
    // 葡萄晾房的通风花砖墙
    const brickRows = Math.floor(h/.38)-2
    for (let j = 0; j < brickRows; j++) {
      for (let k = -w*.5+.36; k < w*.5-.22; k += .397) {
        d.box(x+k+(j%2)*.14, y+.33+j*.38,front+.021,.188,.223,.058,'#6e3922')
      }
      for (let k = -depth*.5+.25; k < depth*.5-.27; k += .397) {
        d.box(x+w*.5+.02,y+.33+j*.38,z+k+(j%2)*.14,.05,.222,.206,'#58331f')
      }
    }
    return
  }
  const door = x-w*.21
  d.box(door,y-.12,front+.061,1.07,1.94,.14,'#8c5435')
  d.box(door,y-.12,front+.143,.83,1.8,.05,'#355d64')
  for (const sign of [-1,1]) {
    d.box(door+sign*.19,y+.09,front+.176,.29,.59,.034,'#456e69')
    d.box(door+sign*.19,y+.79,front+.176,.29,.76,.034,'#456e69')
  }
  d.box(door,y+1.79,front+.18,1.39,.116,.57,'#71472a')
  const win = x + w*.213
  d.box(win,y+.81,front+.03,.94,.99,.089,'#744428')
  d.box(win,y+.89,front+.09,.78,.81,.052,'#30404a')
  d.box(win,y+.89,front+.13,.063,.81,.049,'#d09a6a')
  d.box(win,y+1.23,front+.13,.78,.065,.049,'#d09a6a')
  d.box(win,y+.76,front+.12,1.12,.089,.4,'#ffe0a2')
  for (let k = -depth*.5+.84; k < depth*.5-.29; k += 1.15) {
    d.box(x+w*.5+.026,y+1.06,z+k,.063,.54,.44,'#573e2f')
  }
}

// 利用平坦的扇缘台地放置民居和田垄。阴影随地面纵坡变化。
function shadow(d: Drawing, x: number, z: number, w: number, length: number, tint: Tint = '#443520') {
  const p = (u: number, v: number): XYZ => [x+u,grade(x+u)+.009,z+v]
  d.quad(p(-w/2,0),p(w/2,0),p(w/2+.83*length,-length),p(-w/2+.83*length,-length),tint)
}

function poplar(d: Drawing, shadows: Drawing, x: number, z: number, h: number, r: () => number) {
  const y = support(x,z)
  const canopy = mix('#4c7830','#93af35',r())
  const w = .125 * h
  shadow(shadows,x,z,w*1.34,.58*h)
  timber(d,[x,y-.23,z],[x+.14,y+.72*h,z],h*.022,'#855837')
  d.lump(x,y+.25*h,z,w,.54*h,w*.88,shade(canopy,.79),r,8)
  for (let i = 0; i < 11; i++) {
    const a = 2.44 * i, k = 1-i/15
    d.lump(x+Math.cos(a)*w*.68*k,y+h*(.32+.047*i),z+Math.sin(a)*w*.63*k,
      w*.73*k,h*(.14+.138*r()),w*.73*k,shade(canopy,.85+i*.049),r,6)
    for (let j = 0; j < 3; j++) {
      const spread = .71 + r()*.27, angle = a+r()-.5
      d.lump(x+Math.cos(angle)*w*spread*k,y+h*(.39+.047*i+r()*.073),z+Math.sin(angle)*w*spread*k,
        w*.32*k,h*(.067+.044*r()),w*.34*k,shade(canopy,.66+i*.05+r()*.52),r,5)
    }
  }
}

function vineyard(d: Drawing, shadows: Drawing, x: number, z: number, rows: number, r: () => number) {
  const length = 12.4
  for (let i = 0; i < rows; i++) {
    const u = x + i*1.31, y = grade(u)
    const tint = mix('#67932d','#a7b932',r())
    d.box(u,y-.036,z,.79,.084,length+.3,'#b08142')
    shadow(shadows,u,z+length*.51,.89,.76)
    d.box(u+.17,y+.05,z,.59,.038,length-.2,'#917139')
    for (let j = 0; j <= 4; j++) {
      const v = z+(j/4-.5)*length
      d.box(u,y-.16,v,.105,1.72,.105,'#936136')
      d.box(u,y+1.23,v,.98,.09,.11,'#79532d')
    }
    for (const side of [-1,1]) d.box(u+.31*side,y+1.31,z,.06,.072,length,'#7e6e39')
    for (let j = 0; j < 24; j++) {
      const v = z + length*((j+.5)/24-.5)
      d.lump(u+.13*(r()-.5),y+1.05,v,.51+r()*.1,.61+.37*r(),.44,shade(tint,.77+.41*r()),r,6)
      if (j%2 === 0) d.lump(u+.38,y+.96,v,.12,.35,.12,'#564059',r,5)
    }
  }
}

function orchard(d: Drawing, shadows: Drawing, r: () => number) {
  const homes: [number,number,number,number,number,string,boolean?][] = [
    [32,-16.3,5.7,2.95,4.6,'#dfa16a'], [34,-21.3,4.4,2.46,3.7,'#c98959'],
    [39.9,-21.1,5.8,3.12,4.1,'#e5b277'], [40,-15.4,4.7,2.54,3.4,'#f0bd84'],
    [46,-20.9,4.95,3.29,4.2,'#d99355',true], [45.85,-15.42,4.1,2.46,3.34,'#d79861',true],
    [27.2,-21.1,4.4,3.32,4.4,'#dcac79',true],
  ]
  for (const h of homes) {
    house(d,...h)
    shadow(shadows,h[0]+h[2]/2,h[1]+h[4]/2,.18,h[3]*.83)
    shadow(shadows,h[0],h[1]-h[4]/2,h[2],h[3]*.62)
  }
  d.box(30,grade(30)-.2,-12.02,6.3,1.07,.31,'#cb945d')
  d.box(26.93,grade(26.93)-.13,-14.64,.32,1.01,5.6,'#cc8952')
  vineyard(d,shadows,49.56,-15.75,5,r)
  vineyard(d,shadows,60.54,-15.75,5,r)
  for (const [x,z] of [[28,-10.9],[30,-11.5],[33,-12.86],[37,-13.06],[43,-12.75],[46.1,-12.74],
                        [48.5,-11.7],[28.5,-16.3],[37.85,-17.4],[47.2,-10.7],[36.3,-15.4],
                        [45,-24],[46.6,-24],[32.8,-8.1],[37.4,-11.3]] as const) {
    poplar(d,shadows,x,z,3.04+r()*2.71,r)
  }
  for (let i = 0; i < 10; i++) {
    const x = 49.32 + i*1.78 + r()*.42
    poplar(d,shadows,x,-2.44+r()*.62,2.38+r()*2.18,r)
    poplar(d,shadows,x,-23.74,3.6+r()*2.3,r)
  }
  for (let i = 0; i < 78; i++) {
    const x = 27+r()*25, z = -14+r()*13.55
    const k = bank(x,z)
    if (k < .92 || k > 1.65 || (x>47 && z < -8.7)) continue
    const y = support(x,z)
    d.lump(x,y-.06,z,.24,.31+r()*.26,.2,mix('#779b3a','#a8b72f',r()),r,6)
  }
}

// 土石筑坝，沿明渠和涝坝岸线分布砾石、草丛。
function banks(d: Drawing,r: () => number) {
  for (let i = 0; i < 4100; i++) {
    const x = 24.3 + r()*28, z = -.25 - r()*12.74
    const k = bank(x,z)
    if (k < .38 || k > 1.24) continue
    const y = support(x,z), s = .042 + .226 * r() ** 1.4
    const color = mix('#97633f','#dab68b',r())
    d.lump(x,y-s*.16,z,s,1.05*s,s*.89,color,r,6)
    if (k>.77 && r()<.09) {
      for (let j = 0; j < 16; j++) {
        const v = (r()-.5)*.29, u = (r()-.5)*.29, a = (r()-.5)*.53
        const h = support(x+u,z+v), top = h+.13+r()*.44
        d.tri([x+u-.043,h-.034,z+v],[x+u+.043,h-.034,z+v+.03],[x+u+a,top,z+v+a*.54],
          '#69792d','#596c27',mix('#c1c853','#abb03a',r()))
      }
    }
  }
}

function desert(d: Drawing, side: number, r: () => number, wild = false) {
  const count = side < 0 ? 1480 : 385
  for (let i=0; i<count; i++) {
    const x = wild ? 17.5 + r()*49.3 : left+1+r()*84, z = side*(.5+r()*(side<0?-back-1:front-1))
    if (!wild && Math.abs(z)<3.36 && wells.some(w=>Math.abs(x-w)<3.41)) continue
    if (x < -40 && Math.abs(x-streamX(z))<1.43) continue
    const y = support(x,z,wild)
    if (y>29) continue
    const scale = .069 + .51 * r() ** 4
    const tone = mix('#8d6853','#dbac79',r())
    d.lump(x,y-scale*.22,z,scale,scale*(.44+r()*.75),scale*.82,tone,r,5)
    if (i%7===0 && z < -4) {
      for (let k=0;k<4;k++) {
        const u = x+r()*.73, v = z+r()*.73
        const w = .14 + r()*.23
        const h = support(u,v,wild)
        d.lump(u,h-.06,v,w,.23+r()*.34,w*.94,mix('#8d7b3a','#cbb24f',r()),r,5)
      }
    }
  }
}

export function landmarks(common: Sides,built: Sides,wild: Sides) {
  const [parent,cover] = built
  const r = generator(41573)
  const main = new Drawing(), shadows = new Drawing(), near = new Drawing(), nearShadows = new Drawing()
  const gear = new Drawing()
  hoist(gear)
  orchard(main,shadows,r)
  banks(main,r)

  for (let i = 0; i < 12; i++) {
    const x = 39 + i*2.32, z = 7.9+r()*.81
    poplar(near,nearShadows,x,z,3.27+r()*1.8,r)
  }
  const village = surface('village')
  for (const i of [0,1] as const) {
    const desertFloor = new Drawing(), dry = new Drawing()
    desert(desertFloor,i ? 1 : -1,r)
    desert(dry,i ? 1 : -1,r,true)
    desertFloor.mesh(common[i],village)
    dry.mesh(wild[i],village)
  }
  gear.mesh(parent,village).name = 'old-winch'
  const settlement = surface('village')
  settlement.transparent = true
  settlement.forceSinglePass = true
  main.mesh(parent,settlement).name = 'settlement'
  near.mesh(cover,village)
  const shadeMaterial = new T.MeshBasicMaterial({
    vertexColors:true, side:T.DoubleSide, transparent:true, opacity:.27, depthWrite:false,
    polygonOffset:true, polygonOffsetUnits:-1, polygonOffsetFactor:-1,
  })
  shadows.mesh(parent,shadeMaterial).name = 'court-shadows'
  nearShadows.mesh(cover,shadeMaterial)
}
