import {createWorkflows} from '/assets/workflows.js?v=385ee332d0'

const $ = selector => document.querySelector(selector)
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const flight = $('.flight'), hero = $('.hero')
const main = $('#world')
const orbits=$('#orbits')
const studies=[...document.querySelectorAll('.rules canvas')]
const gate=$('#enter')
const shareDialog=$('#share')
const siteLink=$('link[rel=canonical]').href
const statusText=$('#share-status')
let storyFile
async function prepareStory(){
  if(!navigator.share||!navigator.canShare||storyFile)return
  // Fetch before the share gesture: a network round trip can use up the
  // transient activation required by the mobile share sheet.
  try{
    const response=await fetch($('#share img').src)
    if(!response.ok)return
    const file=new File([await response.blob()],'musaddiqr-story.jpg',{type:'image/jpeg'})
    if(navigator.canShare({files:[file]})){
      storyFile=file
      $('#share-file').hidden=false
    }
  }catch{
    statusText.textContent='Use Save Story image to download the file.'
  }
}
for(const link of document.querySelectorAll('.share')){
  link.onclick=e=>{
    e.preventDefault()
    statusText.textContent=''
    $('#share-url').hidden=!navigator.share
    shareDialog.showModal()
    prepareStory()
  }
}
$('.close-share').onclick=()=>shareDialog.close()
$('#copy-url').onclick=async()=>{
  try{
    await navigator.clipboard.writeText(siteLink)
    statusText.textContent='Link copied.'
  }catch{
    statusText.textContent=`Copy this link: ${siteLink}`
  }
}
async function nativeShare(data){
  try{
    await navigator.share(data)
  }catch(error){
    if(error.name!=='AbortError')statusText.textContent='Sharing is unavailable. Copy the link or save the image instead.'
  }
}
$('#share-url').onclick=()=>nativeShare({title:document.title,url:siteLink})
$('#share-file').onclick=()=>nativeShare({files:[storyFile]})
let opening=!location.hash && scrollY===0
let restoring=performance.getEntriesByType('navigation')[0]?.type==='reload'
if(restoring){
  opening=true
  scrollTo(0,0)
  addEventListener('pageshow',()=>{
    requestAnimationFrame(()=>{
      scrollTo(0,0)
      restoring=false
      scroll()
    })
  },{once:true})
}
let departure=opening?0:1
function reveal(){
  if(!opening)return
  opening=false
  if(paused)departure=1
  gate.hidden=true
  document.body.classList.remove('opening')
  for(const el of document.querySelectorAll('main,header,footer,.controls'))el.inert=false
  refresh()
}
if(opening){
  document.body.classList.add('opening')
  for(const el of document.querySelectorAll('main,header,footer,.controls'))el.inert=true
  gate.hidden=false
  gate.onclick=()=>{
    const keyboard=gate.matches(':focus-visible')
    reveal()
    if(keyboard)$('.enter').focus({preventScroll:true})
  }
  addEventListener('keydown',e=>{
    if(opening&&(e.key==='Enter'||e.key===' '||e.key==='Escape')){
      e.preventDefault()
      reveal()
      $('.enter').focus({preventScroll:true})
    }
  })
  addEventListener('hashchange',reveal,{once:true})
}
document.documentElement.classList.remove('arriving')
const paths=[
  {nodes:['Human','Agent','Handoff','Coding agent'],gate:2,
    guard:'The handoff attaches context automatically, even when the brief is short.',
    good:'The brief carries its original conversation. The reply comes back in the same thread.',
    bad:'The agent sent only one line. The coding agent can still read the attached thread and see why the change matters.'},
  {nodes:['Mission','Pull request','Review','Merge'],gate:2,stop:1,
    guard:'A reviewer checks the exact commit. A new commit needs a new review.',
    good:'The reviewer checked the latest commit and the tests passed. The pull request can merge.',
    bad:'A test failed on the latest commit. The merge is blocked until the fix passes review.'},
  {nodes:['Schedule','Agent','Check','Alert'],gate:2,stop:0,
    guard:'A scheduled check alerts a person only when something goes wrong.',
    good:'The disk has enough free space. The check finishes without sending an alert.',
    bad:'The disk is almost full. The agent sends an alert so someone can act now.'},
  {nodes:['Change','Approval','Deployment'],gate:1,stop:1,
    guard:'Only a person can approve deployment. Waiting longer never counts as approval.',
    good:'A person approved the change. Deployment starts.',
    bad:'Nobody has approved the change. Deployment stays on hold.'}
]
let pathIndex=0, broken=0, elapsed=0
function replay(){
  const path=paths[pathIndex]
  const stop=path.stop===broken
  elapsed=paused?1:0
  document.querySelectorAll('.switches [role=group]').forEach((group,g)=>{
    Array.from(group.children).forEach((b,i)=>{
      b.setAttribute('aria-pressed',String(i===(g?broken:pathIndex)))
      b.onclick=()=>{
        if(g)broken=i
        else pathIndex=i
        replay()
      }
    })
  })
  $('.runway ol').replaceChildren(...path.nodes.map((label,i)=>{
    const node=document.createElement('li')
    node.textContent=label
    if(stop && i>path.gate)node.className='waiting'
    if(i===(stop?path.gate:path.nodes.length-1))node.className=broken&&stop?'blocked':'reached'
    return node
  }))
  $('.outcome p').textContent=broken?path.bad:path.good
  $('.outcome div:last-child p').textContent=path.guard
  refresh()
}
const motion = $('#motion'), slider = $('#time')
const limit = x => Math.max(0,Math.min(1,x))
const ease = x => limit(x)**2*(3-2*limit(x))
const links = [...document.querySelectorAll('.gallery nav a')]
const projects = links.map(link=>$(link.hash))
const gallery=$('.gallery')
const viewer=$('#enlarge')
viewer.querySelector('button').onclick=()=>viewer.close()
viewer.onclick=e=>{if(e.target===viewer)viewer.close()}
const screens=projects.map((project,i)=>{
  const copy=document.createElement('div')
  copy.className='copy'
  const screen=project.firstElementChild
  while(screen.nextSibling)copy.append(screen.nextSibling)
  project.append(copy)
  const image=screen.matches('img')?screen:screen.querySelector('img')
  const link=links[i]
  const title=link.textContent
  link.setAttribute('aria-label',title)
  const thumbnail=image?new Image():document.createElement('b')
  if(image){
    thumbnail.alt=''
    thumbnail.loading='lazy'
    thumbnail.decoding='async'
    thumbnail.src=image.src.replace(/\.webp$/, '-thumb.webp')
  }else thumbnail.textContent='</>'
  const caption=document.createElement('span')
  caption.textContent=title
  link.replaceChildren(thumbnail,caption)
  if(!image)return screen
  const trigger=document.createElement('button')
  trigger.className='preview'
  trigger.setAttribute('aria-label',`Enlarge ${title} screenshot`)
  screen.before(trigger)
  trigger.append(screen)
  trigger.onclick=()=>{
    const large=viewer.querySelector('img')
    large.src=image.src
    large.alt=image.alt
    viewer.showModal()
  }
  return trigger
})
let focus=0, ending=0, velocity=0, lastScroll=0, sceneDepth=0
let phase=0, progress=0, pointerX=0, pointerY=0, yaw=0, tilt=0, chapter=0
let clock=0
const samples=4
const touchScreen=matchMedia('(pointer: coarse)')
let scrolling=false, settleTimer, touchLayout
const pendingResizes=new Set()
const onTouch=()=>touchScreen.matches||navigator.maxTouchPoints>0
const intro=$('.intro'), work=$('#work'), contact=$('#contact')
const copies=projects.map(project=>project.querySelector('.copy'))
const lastPosition=[]
let selected=-1, lastProgress=-1
let paused=reduced.matches, request, previous=0
let drag=null,spin=0
const views=[]
const wake=new Float32Array(24)
const flightSeed=Math.random()*100

// The opening and ambient objects share the full-window terrain.
async function sculpture(){
  const adapter=await navigator.gpu?.requestAdapter()
  if(!adapter) return
  const device=await adapter.requestDevice()
  const format=navigator.gpu.getPreferredCanvasFormat()
  const [skySource,raySource]=await Promise.all([
    fetch('/assets/terrain.wgsl?v=690c0c3653').then(r=>r.text()),
    fetch('/assets/principles.wgsl?v=f94f4d41cf').then(r=>r.text())
  ])
  const sky=device.createShaderModule({code:skySource})
  const sceneryLayout=device.createPipelineLayout({bindGroupLayouts:[
    device.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,buffer:{type:'uniform'}}]})
  ]})
  const landscape=await device.createRenderPipelineAsync({
    layout:sceneryLayout,vertex:{module:sky,entryPoint:'vertex'},
    multisample:{count:samples},
    depthStencil:{format:'depth24plus',depthWriteEnabled:false,depthCompare:'always'},
    fragment:{module:sky,entryPoint:'fragment',targets:[{format}]}
  })
  const agents=device.createShaderModule({code:raySource})
  const objects=await device.createRenderPipelineAsync({
    layout:sceneryLayout,
    vertex:{module:agents,entryPoint:'fly'},
    multisample:{count:samples},
    depthStencil:{format:'depth24plus',depthWriteEnabled:false,depthCompare:'always'},
    fragment:{module:agents,entryPoint:'shade',targets:[{format,blend:{
      color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},
      alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}
    }}]},
    primitive:{topology:'triangle-list'}
  })
  const makeScene=await createWorkflows(device,format,samples).catch(error=>{
    document.body.classList.add('static-studies')
    console.warn('Static agent illustrations',error)
  })
  orbits.hidden=!makeScene
  // All passes resolve straight to their canvas. Identically sized studies
  // can share the transient attachments because their commands run in order.
  const targets=new Map()
  function acquire(canvas){
    const size=[canvas.width,canvas.height]
    const key=size.join('x')
    let target=targets.get(key)
    if(!target){
      const create=format=>device.createTexture({size,format,sampleCount:samples,usage:GPUTextureUsage.RENDER_ATTACHMENT})
      const color=create(format), depth=create('depth24plus')
      target={refs:0,color:color.createView(),depth:depth.createView(),release(){
        if(--this.refs===0){
          color.destroy()
          depth.destroy()
          targets.delete(key)
        }
      }}
      targets.set(key,target)
    }
    target.refs++
    return target
  }
  const uniforms=new Float32Array(44)
  const buffer=device.createBuffer({size:uniforms.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
  const group=device.createBindGroup({layout:landscape.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer}}]})
  for(const canvas of [main,orbits,...studies]){
    const world=canvas===main
    const study=studies.indexOf(canvas)
    if(!makeScene&&!world)continue
    const drawModels=makeScene?.()
    const context=canvas.getContext('webgpu')
    context.configure({device,format,alphaMode:'premultiplied'})
    let target
    const view={active:false,draw(){
      target??=acquire(canvas)
      const aspect=canvas.width/canvas.height
      const encoder=device.createCommandEncoder()
      const pass=encoder.beginRenderPass({
        colorAttachments:[{view:target.color,resolveTarget:context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'discard'}],
        depthStencilAttachment:{view:target.depth,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}
      })
      if(world){
        const disturbed=wake.some((value,i)=>i%4>=2&&Math.abs(value)>.0001)
        uniforms.set([phase,progress,yaw,tilt,Number(disturbed),0,0,aspect])
        uniforms.set(wake,8)
        uniforms.set([focus,ending,velocity,sceneDepth,canvas.width,canvas.height,chapter,flightSeed,departure],32)
        device.queue.writeBuffer(buffer,0,uniforms)
        pass.setPipeline(landscape)
        pass.setBindGroup(0,group)
        pass.draw(3)
        if(departure<1){
          pass.setPipeline(objects)
          pass.draw(6*2*64,5,0,1)
          pass.draw(6*192*64)
        }
      }
      if(drawModels&&(!world||departure>0)){
        const path=paths[pathIndex]
        drawModels(pass,aspect,{
          study:canvas===orbits?6:study,time:clock,x:yaw,y:tilt,depth:sceneDepth,
          reading:focus*(1-ending),departure,pathIndex,broken,elapsed,count:path.nodes.length,
          destination:path.stop===broken?path.gate:path.nodes.length-1
        })
      }
      pass.end()
      device.queue.submit([encoder.finish()])
      if(!canvas.dataset.renderer)canvas.dataset.renderer='webgpu'
    }}
    views.push(view)
    const release=()=>{
      target?.release()
      target=null
    }
    function resize(){
      // Safari changes its visual viewport as the address bar collapses.
      // Keep drawing at the current size instead of reallocating textures.
      if(scrolling){
        pendingResizes.add(resize)
        return
      }
      const width=canvas.clientWidth,height=canvas.clientHeight
      // Reserve device-resolution rendering for text. The fluid field is
      // fill-rate bound on high-DPR phones, even when no project is visible.
      const budget=world?3840000:1800000
      const maxScale=onTouch()?(world?1.5:2):3
      const scale=Math.min(maxScale,Math.max(world?1.15:2,devicePixelRatio),
        Math.sqrt(budget/Math.max(1,width*height)),device.limits.maxTextureDimension2D/Math.max(width,height,1))
      const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale))
      if(canvas.width===w&&canvas.height===h)return
      release()
      canvas.width=w
      canvas.height=h
      refresh()
    }
    resize()
    new ResizeObserver(resize).observe(canvas)
    window.addEventListener('resize',resize)
    if(world)view.active=true
    else new IntersectionObserver(([entry])=>{
      view.active=entry.isIntersecting
      if(!view.active)release()
      refresh()
    },{rootMargin:onTouch()?'0px':'100px'}).observe(canvas)
  }
  $('.controls').hidden=false
  device.lost.then(()=>{
    views.length=0
    $('.controls').hidden=true
    delete main.dataset.renderer
    document.body.classList.add('static')
    orbits.hidden=true
    studies.forEach(canvas=>delete canvas.dataset.renderer)
  })
}

function frame(now){
  request=undefined
  if(document.hidden||!views.some(view=>view.active))return
  if(!paused){
    request=requestAnimationFrame(frame)
    // Follow the browser's display cadence, including ProMotion frames.
    const dt=Math.max(0,Math.min(.05,(now-previous)/1000))
    clock+=dt
    if(!opening)departure=limit(departure+dt*1.7)
    if(!drag)phase=(phase+dt*(1/35+spin)+1)%1
    spin*=Math.exp(-5*dt)
    velocity*=Math.exp(-5*dt)
    elapsed=limit(elapsed+dt*.65)
    for(let i=23;i>=4;i--)wake[i]+=(wake[i-4]-wake[i])*Math.min(1,dt*14)
    wake[2]*=Math.exp(-13*dt)
    wake[3]*=Math.exp(-13*dt)
    yaw+=(pointerX-yaw)*dt*4
    tilt+=(pointerY-tilt)*dt*4
    if(!opening&&!document.body.classList.contains('reading')&&document.activeElement!==slider){
      const value=Math.round(phase*1000)
      if(slider.valueAsNumber!==value)slider.value=value
    }
    previous=now
  }
  views.forEach(view=>{if(view.active)view.draw()})
}
function refresh(){
  if(request===undefined&&!document.hidden)request=requestAnimationFrame(frame)
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    cancelAnimationFrame(request)
    request=undefined
  }else{
    previous=performance.now()
    refresh()
  }
})
function setPaused(value){
  paused=value
  if(paused){spin=0;wake.fill(0);elapsed=1;if(!opening)departure=1}
  motion.textContent=paused?'▶':'Ⅱ'
  motion.setAttribute('aria-label',paused?'Play motion':'Pause motion')
  refresh()
}
motion.onclick=()=>setPaused(!paused)
slider.oninput=()=>{phase=slider.valueAsNumber/1000;setPaused(true)}
for(const element of [document.body]){
  element.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0 || e.target.closest('a,button,input,label,dialog,form,article,footer'))return
    if(e.pointerType==='mouse')element.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp,start:e.clientX,tracking:e.pointerType==='mouse'}
    spin=0
  }
  element.onpointermove=e=>{
    if(!e.isPrimary||scrolling)return
    if(drag?.id===e.pointerId&&!drag.tracking){
      const dx=Math.abs(e.clientX-drag.start)
      const dy=Math.abs(e.clientY-drag.y)
      if(dy>dx&&dy>5)drag=null
      if(!drag||dx<6)return
      drag.tracking=true
    }
    const r=main.getBoundingClientRect()
    const held=drag?.id===e.pointerId
    const dx=held?e.clientX-drag.x:e.movementX
    const dy=held?e.clientY-drag.y:e.movementY
    if(held){
      phase=(phase+dx/r.width+1)%1
      spin=Math.max(-.75,Math.min(.75,dx/r.width*1000/Math.max(8,e.timeStamp-drag.t)))
      Object.assign(drag,{x:e.clientX,y:e.clientY,t:e.timeStamp})
      slider.value=Math.round(phase*1000)
      if(paused)refresh()
    }
    if(paused)return
    pointerX=(e.clientX-r.left)/r.width-.5
    pointerY=(e.clientY-r.top)/r.height-.5
    const k=2/Math.min(r.width,r.height)
    wake[0]=pointerX*r.width*k
    wake[1]=-pointerY*r.height*k
    wake[2]=Math.max(-.09,Math.min(.09,wake[2]+dx*k*.36))
    wake[3]=Math.max(-.09,Math.min(.09,wake[3]-dy*k*.36))
  }
  element.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return
    if(e.timeStamp-drag.t>100)spin=0
    if(!paused&&Math.abs(e.clientX-drag.start)<4){
      const r=main.getBoundingClientRect()
      wake[0]=(e.clientX-r.left)/r.width*2-1
      wake[1]=1-(e.clientY-r.top)/r.height*2
      wake[3]=.16
    }
  }
  element.onpointercancel=()=>{spin=0;drag=null}
  element.onlostpointercapture=e=>{if(drag?.id===e.pointerId)drag=null}
  element.onpointerleave=()=>{pointerX=pointerY=0}
}

function selectProject(current){
  if(current===selected)return
  links[selected]?.removeAttribute('aria-current')
  links[current].setAttribute('aria-current','true')
  selected=current
}

// Give each project its own entrance using only transform and opacity.
// The untransformed article centres are cached outside the swipe handler.
const touchPoses=[
  t=>`rotateY(${t*52}deg)`,
  t=>`rotateZ(${-20*t}deg) scale(${1-.32*t})`,
  t=>`translateX(${t*24}%) rotateY(${-25*t}deg)`,
  t=>`rotateX(${t*36}deg) rotateZ(${-6*t}deg)`,
  t=>`translateY(${t*10}%) rotateX(${-32*t}deg)`,
  t=>`scaleX(${1-.45*t}) rotateZ(${t*7}deg)`
]
function animateTouchScreens(y){
  const {height,centres}=touchLayout
  screens.forEach((screen,i)=>{
    const distance=(centres[i]-y)/height
    const enter=ease((distance-.58)/.62)
    const exit=ease((.38-distance)/.5)
    const pose=enter-exit
    if(lastPosition[i]===pose)return
    lastPosition[i]=pose
    screen.style.transform=pose===0?'none':
      `perspective(1000px) translate3d(0,${pose*12}%,0) ${touchPoses[i](enter)} scale(${1-.1*enter-.16*exit})`
    screen.style.opacity=1-.5*enter-.55*exit
  })
}

// Measure once per layout change. During a swipe only the native scroll
// offset changes, so the shader can follow it without a layout read.
function syncTouchScene(y){
  const {height,workTop,contactTop,centres}=touchLayout
  focus=ease((y+height*.95-workTop)/(height*.55))
  ending=ease((y+height-contactTop)/(height*.72))
  sceneDepth=reduced.matches?0:y/height
  const centre=y+height*.52
  let current=0
  while(current<centres.length-1&&centre>(centres[current]+centres[current+1])*.5)current++
  const next=centre<centres[current]?current-1:current+1
  const span=Math.abs(centres[next]-centres[current])||height
  chapter=Math.min(centres.length+1,Math.max(0,1+current+(centre-centres[current])/span))
  selectProject(current)
  if(!reduced.matches)animateTouchScreens(y)
  document.body.classList.toggle('reading',y>height*.25)
}

function scroll(){
  if(restoring)return
  if(scrollY>0)reveal()
  const h=innerHeight
  if(onTouch()){
    const y=scrollY
    touchLayout={
      height:h,
      workTop:work.getBoundingClientRect().top+y,
      contactTop:contact.getBoundingClientRect().top+y,
      centres:projects.map(project=>{
        const box=project.getBoundingClientRect()
        return y+box.top+box.height/2
      })
    }
    progress=0
    syncTouchScene(y)
    if(paused)refresh()
    return
  }
  // Complete the layout reads before moving any of the sections.
  const top=flight.getBoundingClientRect().top
  const native=reduced.matches
  progress=native?0:limit((-top-.55*h)/Math.max(1,flight.offsetHeight-hero.offsetHeight-.55*h))
  focus=ease((.95-work.getBoundingClientRect().top/h)/.55)
  ending=ease((1-contact.getBoundingClientRect().top/h)/.72)
  sceneDepth=reduced.matches?0:scrollY/h
  if(!native&&!paused)velocity=Math.min(1,Math.max(-1,velocity+(scrollY-lastScroll)/h*2))
  lastScroll=scrollY
  const positions=projects.map(project=>{
    const box=project.getBoundingClientRect()
    return (box.top+box.height/2-h*.52)/Math.max(h,box.height)
  })
  const current=positions.reduce((best,y,i)=>Math.abs(y)<Math.abs(positions[best])?i:best,0)
  chapter=Math.min(projects.length+1,Math.max(0,1+current-positions[current]))
  selectProject(current)
  document.body.classList.toggle('reading',native?scrollY>h*.25:progress>.08)
  if(native){
    if(paused)refresh()
    return
  }
  if(progress!==lastProgress){
    const zoom=ease(progress/.76)
    intro.style.transform=`scale(${1+zoom*.75}) rotate(${zoom*5}deg)`
    intro.style.opacity=1-ease(progress/.48)
    intro.inert=progress>.46
    lastProgress=progress
  }
  projects.forEach((project,i)=>{
    const distance=positions[i]
    const enter=reduced.matches?0:ease((distance-.13)/.67)
    const exit=reduced.matches?0:ease((-distance-.18)/.68)
    if(lastPosition[i]===enter-exit)return
    lastPosition[i]=enter-exit
    const angle=enter*(i%2?1:-1)
    const screen=screens[i]
    screen.style.transform=`perspective(1400px) translateY(${exit*-8}%) rotateY(${angle*(i===0?69:27)}deg) rotateX(${(enter-exit)*15}deg) rotateZ(${angle*7+exit*5}deg) scale(${1-enter*.14-exit*.22})`
    screen.style.clipPath=[
      'none',
      `circle(${74-67*enter}% at ${50+enter*36}% 50%)`,
      `inset(0 0 0 ${enter*86}%)`,
      `polygon(0 ${enter*42}%,100% 0,100% ${100-enter*42}%,0 100%)`,
      `inset(0 0 ${enter*90}% 0)`,
      `inset(0 ${enter*32}% 0 ${enter*32}%)`
    ][i]
    copies[i].style.transform=`translateY(${enter*60-exit*40}px)`
    project.style.opacity=1-exit*.76
  })
  if(paused) refresh()
}
addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight'].includes(event.key)||event.altKey||event.ctrlKey||event.metaKey||
    event.target.closest('input,dialog,textarea,select')||$('dialog[open]'))return
  const rect=gallery.getBoundingClientRect()
  if(rect.top>innerHeight*.5||rect.bottom<innerHeight*.5)return
  const at=links.findIndex(link=>link.hasAttribute('aria-current'))
  const next=links[at+(event.key==='ArrowRight'?1:-1)]
  if(next){
    event.preventDefault()
    next.focus({preventScroll:true})
    next.click()
  }
})
function layout(){
  const moving=!reduced.matches&&!onTouch()
  document.documentElement.classList.toggle('moving',moving)
  lastPosition.length=0
  screens.forEach(screen=>screen.style.removeProperty('opacity'))
  if(!moving){
    intro.style.removeProperty('transform')
    intro.style.removeProperty('opacity')
    intro.inert=false
    lastProgress=-1
    projects.forEach((project,i)=>{
      screens[i].style.removeProperty('transform')
      screens[i].style.removeProperty('clip-path')
      copies[i].style.removeProperty('transform')
      project.style.removeProperty('opacity')
    })
  }
  setPaused(reduced.matches)
  scroll()
}
function settle(){
  if(!scrolling)return
  clearTimeout(settleTimer)
  scrolling=false
  pendingResizes.forEach(resize=>resize())
  pendingResizes.clear()
  scroll()
  refresh()
}
function onScroll(){
  if(!onTouch()||restoring||!touchLayout)return scroll()
  const y=scrollY
  if(opening&&y>0)reveal()
  if(!scrolling){
    scrolling=true
    drag=null
    spin=velocity=0
  }
  syncTouchScene(y)
  if(paused)refresh()
  clearTimeout(settleTimer)
  settleTimer=setTimeout(settle,145)
}
new ResizeObserver(()=>{if(!scrolling)scroll()}).observe($('.gallery'))
layout()
$('.switches').hidden=false
replay()
new IntersectionObserver(([entry])=>{if(entry.isIntersecting)replay()},{threshold:.6}).observe($('.runway'))
reduced.onchange=layout
touchScreen.onchange=layout
addEventListener('scroll',onScroll,{passive:true})
addEventListener('resize',()=>{if(!scrolling)scroll()})
sculpture().catch(error=>{
  console.warn('Static sculpture fallback',error)
}).finally(()=>{
  if(views.length)return
  document.body.classList.add('static')
  orbits.hidden=true
  studies.forEach(canvas=>delete canvas.dataset.renderer)
})

async function simulate(){
  const response=await fetch('/assets/echo.wasm?v=939c5b37ef')
  const {instance}=await WebAssembly.instantiate(await response.arrayBuffer())
  const {ledger}=instance.exports
  const play=$('#play'),dialog=$('#review')
  play.hidden=false
  const decisions=dialog.querySelectorAll('[data-same]')
  const initial=$('#total').textContent
  play.onclick=()=>{
    $('#total').textContent=initial
    decisions.forEach(button=>button.setAttribute('aria-pressed','false'))
    dialog.showModal()
  }
  $('#back').onclick=()=>dialog.close()
  for(const button of decisions){
    button.onclick=()=>{
      const same=+button.dataset.same
      decisions.forEach(choice=>choice.setAttribute('aria-pressed',String(choice===button)))
      $('#total').textContent=`Rp ${ledger(same).toLocaleString('id-ID')} spent. ${same?'Both records support one entry.':'Each record adds a separate expense.'}`
    }
  }
}
simulate().catch(error=>console.warn('Static example',error))
