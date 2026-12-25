// 启动 zdys 开发服务器后，使用带 Playwright 的 Node 环境运行本脚本。
// 无参数抽查全部可用课件，也可传入路由名。只改变浏览器临时状态，不生成生产文件。
// 截图和网格统计是人工看图的依据。它们不能单独证明几何接缝、朝向和地理过程正确。
import {createRequire} from 'node:module'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
const {chromium}=createRequire(import.meta.url)('playwright')
const out=process.env.COURSE_REPORT||join(tmpdir(),'zdys-scene-review')
const url=process.env.COURSE_URL||'http://localhost:5173'
const targets=process.argv.slice(2)
const routes=readFileSync(fileURLToPath(new URL('../src/routes/index.ts',import.meta.url)),'utf8')
const ids=[...routes.matchAll(/^\s*path:\s*'\/([\w-]+)'/gm)].map(r=>r[1]).filter(id=>id!=='machu-picchu-guardian'&&(!targets.length||targets.includes(id)))
mkdirSync(out,{recursive:true})
if(!ids.length)throw new Error('未匹配课件路由')
const summary=[]
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--enable-unsafe-swiftshader']})
try{
 for(const id of ids){
  const page=await browser.newPage({viewport:{width:1360,height:820},deviceScaleFactor:.65})
  const a={id,errors:[],failedAssets:[],frames:[],inputs:[]}
  page.on('pageerror',e=>a.errors.push(String(e).slice(0,240)))
  page.on('console',m=>{if(m.type()==='error'&&/shader|WebGL|NaN|uncaught/i.test(m.text()))a.errors.push(m.text().slice(0,180))})
  page.on('response',r=>{if(r.status()>=400&&a.failedAssets.length<10)a.failedAssets.push([r.status(),r.url().split('?')[0]])})
  page.setDefaultTimeout(4800)
  try{
   await page.addInitScript(()=>{
    const stats=window.__sceneCheck={lost:0,draws:0}
    document.addEventListener('webglcontextlost',()=>stats.lost++,true)
    for(const name of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
     const p=WebGL2RenderingContext.prototype,original=p[name]
     p[name]=function(...args){stats.draws++;return original.apply(this,args)}
    }
   })
   await page.goto(url+'/'+id,{waitUntil:'domcontentloaded',timeout:15500})
   // 本地开发工具的悬浮按钮会截获居中的进度条点击。
   await page.addStyleTag({content:'#__vue-devtools-container__,vite-plugin-vue-devtools{pointer-events:none!important;visibility:hidden!important}'})
   await page.waitForSelector('#app > *',{state:'attached',timeout:6000}).catch(()=>{})
   await page.waitForTimeout(1450)
   if(/earth-motion|earth-rotation|moon-phase|flying-into-space|solar-and-lunar-eclipses|shijing-shanhe|seawater-properties/.test(id))
     await page.waitForTimeout(8000)
   if(!await page.locator('canvas:visible,svg:visible').count())await page.waitForTimeout(1800)
   async function save(tag){
    const frame=await page.evaluate(()=>({
     text:document.body.innerText.replace(/\s+/g,' ').slice(0,1100),...window.__sceneCheck,
     canvases:[...document.querySelectorAll('canvas')].filter(c=>c.clientWidth).map(c=>[c.width,c.height])
    }))
    frame.file=id+'-'+tag+'.jpg'
    await page.screenshot({path:join(out,frame.file),quality:83,timeout:6500})
    a.frames.push(frame)
   }
   await save('open')
   // 区分时间轴和风力、温度等条件。滑动只作用在可见的时间轴上。
   const ranges=page.locator('input[type=range]:visible, .el-slider__runway:visible')
   for(let i=0;i<await ranges.count();i++){
    const input=ranges.nth(i)
    const meta=await input.evaluate(e=>({name:[e.getAttribute('aria-label'),e.className,e.parentElement?.className,e.parentElement?.parentElement?.className].join(' '),v:e.value,lo:e.min,hi:e.max}))
    a.inputs.push(meta)
    if(!/进度|演变|时间轴|垂直升降|考察海拔|timeline|progress|ws-time|time-track|year-slider|scrub|seek/i.test(meta.name))continue
    const box=await input.boundingBox()
    if(!box||Math.max(box.width,box.height)<100||box.y<0||box.y+box.height>820){
      meta.review='滑块未完整显示，请手动检查'
      continue
    }
    let previous
    for(const [j,f] of [0,.299,.30,.301,.5,.75,1,.3].entries()){
     const rect=await input.boundingBox()||box
     const vertical=rect.height>rect.width
     const x=vertical?rect.x+rect.width/2:rect.x+1+(rect.width-2)*f
     const y=vertical?rect.y+1+(rect.height-2)*(1-f):rect.y+rect.height/2
     await page.mouse.move(previous?.x??x,previous?.y??y);await page.mouse.down()
     try{await page.mouse.move(x,y,{steps:previous===undefined?1:6})}finally{await page.mouse.up()}
     previous={x,y}
     await page.waitForTimeout(530)
     await save(i+'-'+j)
     const frame=a.frames.at(-1)
     frame.requested=f;frame.actual=await input.evaluate(e=>e.value||e.parentElement?.querySelector('[role=slider]')?.getAttribute('aria-valuenow'))
    }
    const observed=a.frames.slice(-8).map(f=>f.actual)
    if(new Set(observed).size<2)meta.review='进度值未变或读取不到，请核对遮挡、禁用及控件实现'
   }
  }catch(e){a.interrupted=String(e).slice(0,260)}
  finally{
   await page.close().catch(()=>{})
   writeFileSync(join(out,id+'.json'),JSON.stringify(a,null,2))
   const needsReview=!!(a.interrupted||a.errors.length||a.failedAssets.length||a.inputs.some(v=>v.review)||a.frames.some(f=>f.lost||/NaN|undefined|Infinity/.test(f.text)))
   summary.push({id,frames:a.frames.length,needsReview,sliders:a.inputs.filter(i=>i.review).map(i=>i.name)})
   if(needsReview)process.exitCode=1
   console.log(id,a.frames.length,a.errors.length,a.failedAssets.length,a.interrupted||'')
  }
 }
} finally{
 await browser.close()
 writeFileSync(join(out,'scene-summary.json'),JSON.stringify(summary,null,2))
}
