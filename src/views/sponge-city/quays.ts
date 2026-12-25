import * as T from 'three'
import {group,kit} from './draw'
import type {Frame} from './lesson'
import {rainSplash,waterfront} from './waterfront'

// 路口只铺一次，过街线、车道分界和桥面在同一高程。
export function buildStreets(root:T.Group){
  const {box,link,post,finish}=kit(root,'道路与跨江桥')
  const asphalt='#61717a', white='#fff2d8',gold='#fcc668'
  const north=[-42,-14,14,42],east=[-30,0,27]
  for(const z of east){
    box(0,-.085,z,90,.23,5.2,asphalt)
    for(const side of [-1,1]){
      const edge=z+2.65*side
      const sections=edge===-2.65?[[-39.4,-16.6],[-11.4,-4.8],[-3.2,3.2],[4.8,11.4],[16.6,25.4],[30.6,39.4]]:
        [[-39.4,-16.6],[-11.4,11.4],...edge===-27.35?[[16.6,25.4],[30.6,39.4]]:[[16.6,39.4]]]
      for(const [a,b] of sections as [number,number][]){
        box((a+b)/2,-1.51,edge,b-a,3,.105,'#e6e4d6')
        box((a+b)/2,.058,edge,b-a,.09,.105,'#f3ead5')
      }
    }
  }
  function line(x:number,z:number,start:number,end:number,alongZ:boolean){
    function dash(t:number,d:number,w:number,l:number,col:string){
      box(x+(alongZ?d:t),.041,z+(alongZ?t:d),alongZ?w:l,.016,alongZ?l:w,col)
    }
    for(const d of [-2.37,0,2.37])dash((start+end)/2,d,.064,end-start,d?white:gold)
    for(const d of [-1.18,1.18])for(let t=start+.62;t<end-.48;t+=2.2)dash(t,d,.056,.84,white)
    for(const edge of [start-.56,end+.56])for(let j=-5;j<=5;j++)dash(edge,j*.4,.216,.82,white)
  }
  for(const x of [-28,0,28]){
    for(const z of east)line(x,z,-10.32,10.32,false)
  }
  for(const x of north){
    box(x,-.085,-32.8,5.2,.23,.4,asphalt)
    for(const [from,to] of [[-27.4,-2.6],[2.6,24.4]] as const){
      box(x,-.085,(to+from)/2,5.2,.23,to-from,asphalt)
      if(Math.abs(x)===14)for(const side of [-1,1]){
        box(x+side*2.65,.045,(to+from)/2,.12,.12,to-from,white)
      }
      if(x===-42&&from<0){
        line(x,0,from+1.08,-17.98,true)
        line(x,0,-12.02,to-1.08,true)
      }else line(x,0,from+1.08,to-1.08,true)
    }
    for(const z of [-25,-15,-5,5,14,23]){
      const sign=x<0?1:-1
      const sx=x+sign*2.72
      post(sx,1.24,z,.044,2.48,'#30505e')
      link([sx,2.37,z],[sx-sign*.68,2.57,z],.045,'#27464f')
      box(sx-sign*.71,2.56,z,.47,.09,.19,white)
    }
  }
  for(const z of [-15,13.5])box(44.8,-.01,z,.4,.1,z<0?24.8:21.8,'#ebd9ae')
  // 西侧道路在下穿通道上方与引桥平接。
  box(-44.8,-.01,13.5,.4,.1,21.8,'#ebd9ae')
  for(const z of [-22.2,-7.8])box(-44.8,-.01,z,.4,.1,10.4,'#ebd9ae')
  box(-44.8,-.085,-15,.4,.23,4,asphalt)
  for(const x of [-42,42]){
    const accent=x<0?'#df6946':'#f8e7c5'
    box(x,-.3,40.3,5.2,.66,21.4,asphalt)
    line(x,0,30.7,49.9,true)
    for(const side of [-1,1]){
      const sx=x+side*2.75
      box(sx,-.1,40.3,.59,.41,21.4,'#f5deba')
      box(sx,.35,40.4,.088,.096,21.2,accent)
      function arch(z:number){return .18+4.9*(1-((z-40.45)/10.45)**2)}
      for(let j=0;j<38;j++){
        const a=30+j*.55,b=a+.55
        link([sx,arch(a),a],[sx,arch(b),b],.17,accent)
        if(j%2===1)link([sx,0,a],[sx,arch(a),a],.04,'#fff9e1')
      }
    }
    for(const z of [31,50]){
      box(x,-1.45,z,5.76,2.7,.9,'#c9c1ab')
      box(x,-.58,z,6,.38,1.2,'#f6dcb5')
    }
  }
  for(const z of [30,51]){
    box(0,-1.52,z,900,2.88,.15,'#9b9888')
    for(const [x,w] of [[0,77.8],[-241,391],[241,391]] as const){
      box(x,.014,z,w,.22,.48,'#eadebf')
      if(z===51&&!x){
        // 两端各给浮码头活动跳板留一个出入口。
        box(0,.392,z,46.8,.06,.052,'#fdf5e6')
        for(const s of [-1,1]){
          box(31.75*s,.392,z,14.3,.06,.052,'#fdf5e6')
          for(const u of [23.4,24.6])post(s*u,.25,z,.045,.41,'#fdf5e6')
        }
      }else box(x,.392,z,w,.06,.052,'#fdf5e6')
    }
    for(let x=-90;x<=90;x+=1.1){
      if(Math.abs(Math.abs(x)-42)<=3.15||z===51&&Math.abs(Math.abs(x)-24)<.75)continue
      post(x,.228,z,.038,.36,'#ede1bf')
    }
  }
  // 自排口的格栅固定在闸门内侧。
  for(const x of [-14,14]){
    box(x,-.69,30.14,2.08,1.27,.31,'#cbc4b2')
    box(x,-.71,30.31,1.69,.84,.06,'#1f4050')
    for(let j=-3;j<=3;j++)box(x+.23*j,-.71,30.37,.038,.84,.05,'#425664')
    for(const a of [-1,1]){
      box(x+2.19*a,.047,22,.39,.02,1,'#293b46')
      for(let j=-4;j<=4;j++)box(x+2.19*a,.061,22+.107*j,.37,.012,.03,'#9ba89f')
    }
  }
  // 边界和街区底板。三处凹地留空，由设施本身封底。
  const base=(x:number,z:number,w:number,d:number,top=0)=>box(x,top-.33,z,w,.66,d,'#ccbda5')
  base(0,-32.8,90,.4)
  base(-28,-15,22.8,24.8);base(28,-15,22.8,24.8)
  base(0,-18.6,22.8,17.6);base(-10.2,-6.2,2.4,7.2);base(10.2,-6.2,2.4,7.2)
  base(0,-6.2,18,7.2,-.55)
  base(28,13.5,22.8,21.8)
  base(0,29.8,78.4,.4)
  base(-28,13.5,22.8,21.8,-1.65)
  base(0,13.5,22.8,21.8,-1.65)
  finish()
}

export function riverfront(root:T.Group){
  const updateBank=waterfront(root)
  const water=new T.Mesh(new T.PlaneGeometry(900,21.06),new T.ShaderMaterial({
    fog:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),time:{value:0},rain:{value:0}},
    vertexShader:`varying vec2 pos;
      #include <fog_pars_vertex>
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        pos=p.xz;
        vec4 mvPosition=viewMatrix*p;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <fog_pars_fragment>
      uniform float time,rain;varying vec2 pos;
      ${rainSplash}
      float hash(vec2 p){return fract(sin(dot(p,vec2(133.23,74.1)))*3542.36);}
      float noise(vec2 p){
        vec2 f=fract(p),q=f*f*(3.-2.*f),k=floor(p);
        return mix(mix(hash(k),hash(k+vec2(1,0)),q.x),mix(hash(k+vec2(0,1)),hash(k+vec2(1)),q.x),q.y);
      }
      void main(){
        float edge=min(pos.y-30.,51.-pos.y);
        vec2 p=pos-vec2(time*.84,0.);
        float a=noise(p*vec2(.61,3.7)),b=noise(p*vec2(.21,1.1)+a*.6);
        float f=noise(p*vec2(1.27,6.1)+b*1.25);
        vec3 c=mix(vec3(.017,.246,.48),vec3(.063,.674,.67),clamp((b+.4*a)*.51+exp(-edge*.63),0.,1.));
        c+=smoothstep(.79,.98,f)*(.21+smoothstep(.38,.94,b))*.88+.19*smoothstep(.82,.99,a);
        c*=1.-.32*(1.-smoothstep(1.7,3.6,abs(abs(pos.x-1.)-42.)));
        c=mix(c,vec3(.62,.94,1.),1.-smoothstep(.03,.32,edge-.23*b));
        vec2 deck=max(abs(pos-vec2(10.91,31.46))-vec2(1.66,1.46),0.);
        c*=.63+.37*smoothstep(.02,.77,length(deck)+.13*b);
        c=mix(c,vec3(.085,.29,.36),rain*.32);
        c+=rainSplash(pos,time,rain)*vec3(.22,.29,.28);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  }))
  water.name='城市河道';water.rotation.x=-Math.PI/2;water.position.set(0,-2.64,40.5);root.add(water)
  const boats=[-1,1].map(sign=>{
    const boat=group(root,'滨江渡船')
    const {box,post,link,finish}=kit(boat,'船舷')
    box(0,.14,0,4.1,.46,1.29,'#173f58')
    box(0,.39,0,4.25,.18,1.4,'#ffe9c1')
    box(-.34,.81,0,2.44,.75,1.11,'#f8f1da')
    box(-.34,.91,0,2.46,.34,1.13,'#266481')
    box(-.34,1.22,0,2.71,.14,1.28,sign<0?'#e76b3b':'#f8bd35')
    post(-.88,1.51,0,.056,.55,'#e7d8b2')
    for(const s of [-1,1]){
      for(let j=0;j<6;j++)box(-1.54+.475*j,.91,s*.57,.052,.375,.032,'#fff6d1')
      for(const x of [1.06,1.54,1.98])post(x,.644,s*.633,.025,.35,'#ffeed3')
      box(1.52,.813,s*.634,1,.044,.036,'#ffeed3')
      link([.33,.72,s*.553],[.33,.72,s*.635],.184,'#fc652e')
      link([.33,.72,s*.631],[.33,.72,s*.642],.089,'#f8e9c4')
    }
    box(1.98,.811,0,.042,.045,1.3,'#ffeed3')
    finish()
    const wake=kit(boat,'尾迹')
    for(const side of [-1,1])for(let j=0;j<6;j++)wake.box(-1.83-j*.67,.036,side*(.67+j*.17),.58,.025,.103,'#bcf5ef',side*.22)
    wake.finish()
    // 船和尾迹会移动，不烘入固定阴影。
    boat.children.forEach(obj=>obj.castShadow=false)
    boat.rotation.y=sign===1?0:Math.PI
    return {boat,foam:boat.getObjectByName('尾迹 · 方构件')!}
  })
  return (time:number,rain:number,cut:boolean,v:Frame)=>{
    updateBank(v,time,cut)
    const sea=v.water.sea
    water.visible=!cut
    water.position.y=sea
    water.material.uniforms.time!.value=time
    water.material.uniforms.rain!.value=rain
    // 桥底 -0.63，桅杆高出水面最多 1.84。高水时移泊对岸浮码头。
    const sail=sea+1.84<-.73
    boats.forEach(({boat,foam},i)=>{
      boat.visible=!cut
      foam.visible=sail
      const sign=i===0?-1:1
      const x=sail?sign*((time*(i?1.44:1.1)+173)%390-195):sign*31.8
      boat.position.set(x,sea+.03+.024*Math.sin(time*2),sail?(i?44.4:37.9):48.49)
    })
  }
}
