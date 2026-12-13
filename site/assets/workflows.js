// Coordinates are in world units, with +Y up and +Z towards the reader.
// A kit of solid parts is shared by the six studies, the scenario player
// and the objects that drift through the margins of the portfolio.
const {sin,cos,PI}=Math
const tau=2*PI
const navy=[.018,.052,.13], black=[.005,.018,.048], steel=[.08,.19,.29]
const cyan=[.03,.91,.99], blue=[.10,.29,1], lime=[.78,1,.075]
const white=[.88,.98,1], coral=[1,.32,.18], purple=[.53,.31,1]
const clamp=x=>Math.max(0,Math.min(1,x))
function smooth(x){
  const v=clamp(x)
  return v*v*(3-2*v)
}
const mix=(a,b,t)=>a+(b-a)*t
const labels=['T1','T2','T3','T4','WORKTREE','a1f3c9e','PR','fix/login','feat/ledger','docs/api',
  'A','B','C','</>','>_','WAIT','STOP']

// Only type is rasterised. The printed faces follow the solid objects in 3D.
async function makeLabels(device){
  await document.fonts.load('700 64px Space')
  const sheet=document.createElement('canvas')
  sheet.width=2048
  sheet.height=96*Math.ceil(labels.length/8)
  const ctx=sheet.getContext('2d')
  ctx.font='700 74px Space, sans-serif'
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  labels.forEach((text,i)=>{
    ctx.save()
    ctx.translate((i%8)*256+128,Math.floor(i/8)*96+50)
    ctx.scale(236/ctx.measureText(text).width,1)
    ctx.fillText(text,0,0)
    ctx.restore()
  })
  const image=device.createTexture({
    size:[sheet.width,sheet.height],format:'rgba8unorm',mipLevelCount:5,
    usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT
  })
  let level=sheet
  for(let mipLevel=0;mipLevel<5;mipLevel++){
    if(mipLevel){
      const smaller=document.createElement('canvas')
      smaller.width=level.width/2
      smaller.height=level.height/2
      smaller.getContext('2d').drawImage(level,0,0,smaller.width,smaller.height)
      level=smaller
    }
    device.queue.copyExternalImageToTexture({source:level},{texture:image,mipLevel},[level.width,level.height])
  }
  return image
}

const stride=20, maxParts=256
export async function createWorkflows(device,format,samples){
  const [code,atlas]=await Promise.all([
    fetch('/assets/workflows.wgsl?v=c8c54a7a6e').then(response=>response.text()),makeLabels(device)
  ])
  const module=device.createShaderModule({code})
  const pipeline=await device.createRenderPipelineAsync({
    layout:'auto',vertex:{module,entryPoint:'model'},
    multisample:{count:samples},
    fragment:{module,entryPoint:'finish',targets:[{format,blend:{
      color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},
      alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}
    }}]},
    depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less'}
  })
  const indices=[]
  // Sample the same grid at half density for the smaller touch canvases.
  // Preserve the vertex IDs so the shader and the bevel positions match.
  const strideUV=matchMedia('(pointer: coarse)').matches?2:1
  for(let j=0;j<16;j+=strideUV)for(let i=0;i<64;i+=strideUV){
    const v=j*65+i, right=v+strideUV, below=v+65*strideUV
    indices.push(v,right,below,right,below,below+strideUV)
  }
  const grid=device.createBuffer({size:indices.length*2,usage:GPUBufferUsage.INDEX|GPUBufferUsage.COPY_DST})
  device.queue.writeBuffer(grid,0,new Uint16Array(indices))
  const sampler=device.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear',maxAnisotropy:4})
  const data=new Float32Array(maxParts*stride)
  const scene=new Assembly(data)
  return function createView(){
    const camera=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
    const parts=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST})
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:camera}},{binding:1,resource:{buffer:parts}},
      {binding:2,resource:atlas.createView()},{binding:3,resource:sampler}
    ]})
    return (pass,aspect,state)=>{
      const {study,time,x,y}=state
      const width=study===-1?Math.max(12,12*aspect):study===6?Math.max(12,3.9*aspect):12
      const height=width/aspect
      scene.reset()
      if(study===-1)flyers(scene,width,height,state)
      else if(study===6)walkthrough(scene,width,height,state)
      else{
        scene.pose(0,0,0,1,0,x*.13,.13+y*.12,()=>studies[study](scene,time))
      }
      if(!scene.count)return
      device.queue.writeBuffer(camera,0,new Float32Array([width,height,time*.94,study===-1?0:.028]))
      device.queue.writeBuffer(parts,0,data,0,scene.count*stride)
      pass.setPipeline(pipeline)
      pass.setBindGroup(0,group)
      pass.setIndexBuffer(grid,'uint16')
      pass.drawIndexed(indices.length,scene.count)
    }
  }
}

const identity=[1,0,0,0,1,0,0,0,1,0,0,0]
class Assembly {
  constructor(data){this.data=data}
  reset(){this.count=0;this.basis=identity}
  // Each pose inherits the previous assembly's three axes and origin.
  pose(x,y,z,scale,roll,yaw,pitch,draw){
    const b=this.basis
    const a=cos(roll),d=sin(roll),c=cos(yaw),s=sin(yaw),u=cos(pitch),v=sin(pitch)
    const m=[]
    for(let i=0;i<3;i++){
      const h=b[i]*a+b[i+3]*d, k=-b[i]*d+b[i+3]*a, l=h*s+b[i+6]*c
      m[i]=scale*(h*c-b[i+6]*s)
      m[i+3]=scale*(k*u+l*v)
      m[i+6]=scale*(l*u-k*v)
      m[i+9]=b[i+9]+b[i]*x+b[i+3]*y+b[i+6]*z
    }
    this.basis=m
    draw()
    this.basis=b
  }
  part(x,y,z,w,h,d,r,color,kind=0){
    const b=this.basis, data=this.data, at=this.count++*stride
    for(let i=0;i<3;i++){
      data[at+i]=b[i]
      data[at+4+i]=b[i+3]
      data[at+8+i]=b[i+6]
      data[at+12+i]=b[i+9]+b[i]*x+b[i+3]*y+b[i+6]*z
      data[at+16+i]=color[i]
    }
    data[at+3]=w*.5
    data[at+7]=h*.5
    data[at+11]=d*.5
    data[at+15]=r
    data[at+19]=kind
  }
  ball(x,y,z,r,color){this.part(x,y,z,2*r,2*r,2*r,0,color,1)}
  ring(x,y,z,r,t,color){this.part(x,y,z,2*r,2*r,t,t,color,2)}
  coin(x,y,z,r,d,color){this.part(x,y,z,2*r,2*r,d,r,color,4)}
  line(x,y,X,Y,z,w,color,kind=0){
    this.pose((x+X)/2,(y+Y)/2,z,1,Math.atan2(Y-y,X-x),0,0,()=>{
      this.part(0,0,0,Math.hypot(X-x,Y-y)+w,w,w,w/2,color,kind)
    })
  }
  ink(x,y,z,text,h,color){
    this.part(x,y,z,Math.min(3.24,text.length*.49+.17)*h,h,.001,0,color,-1-labels.indexOf(text))
  }
}

function check(m,x,y,z,size,color){
  m.pose(x,y,z,size,0,0,0,()=>{
    m.line(-.38,0,-.12,-.26,0,.14,color,5)
    m.line(-.12,-.26,.4,.3,0,.14,color,5)
  })
}
function chevron(m,x,y,z,color,direction=1){
  for(const k of [-1,1])m.line(x-.13*direction,y+.16*k,x+.04*direction,y,z,.072,color,5)
}
function track(m,left,right,y,color,progress,z=-.72){
  m.line(left,y,right,y,z,.14,steel)
  m.line(left,y,right,y,z+.07,.033,color,5)
  m.ball(mix(left,right,progress),y,z+.12,.10,white)
}
function terminal(m,color,code=false){
  m.part(0,-1.04,-.07,1.8,.21,1.04,.1,steel)
  m.part(0,-.75,-.14,.52,.55,.35,.08,color,4)
  m.part(0,.19,-.1,2.64,1.87,.56,.24,color,4)
  m.part(0,.19,.2,2.4,1.64,.12,.17,black)
  for(let j=0;j<3;j++)m.ball(-.93+j*.17,.8,.27,.053,[coral,lime,cyan][j])
  m.ink(0,.15,.28,code?'</>':'>_',.94,color)
  m.line(-.91,-.39,-.26,-.39,.27,.043,steel)
}
function mail(m,color,thread=true){
  m.part(0,0,0,1.94,1.32,.26,.14,color,4)
  for(const side of [-1,1]){
    m.line(0,-.07,side*.87,.53,.14,.065,navy)
    m.line(side*.27,.08,side*.87,-.51,.14,.05,navy)
  }
  if(thread)m.pose(.74,.58,.27,.92,.15,0,0,()=>{
    m.part(0,0,0,1.24,.81,.26,.27,white)
    m.line(-.22,-.26,-.34,-.51,.02,.17,white)
    for(let j=-1;j<=1;j++)m.ball(.26*j,0,.14,.072,navy)
  })
}
function ticket(m,color,tag,done){
  m.part(0,0,0,1.91,1.42,.21,.145,color,4)
  for(const edge of [-1,1])m.coin(.36,edge*.72,.093,.12,.1,navy)
  for(let j=-2;j<=2;j++)m.line(.36,j*.19-.04,.36,j*.19+.04,.112,.033,navy)
  m.ink(-.29,.04,.12,tag,tag.length===1?.9:.69,black)
  if(done){
    m.coin(.79,.54,.19,.36,.12,navy)
    check(m,.79,.54,.26,.55,lime)
  }
}
function clock(m,angle){
  m.coin(0,0,0,1.18,.46,blue)
  m.ring(0,0,.23,1.05,.11,cyan)
  m.coin(0,0,.24,1,.11,navy)
  for(let j=0;j<12;j++){
    const a=j*tau/12
    m.line(.81*sin(a),.81*cos(a),.9*sin(a),.9*cos(a),.31,.058,white,5)
  }
  m.line(0,0,.48*sin(angle/12+1),.48*cos(angle/12+1),.36,.125,white)
  m.line(0,0,.71*sin(angle),.71*cos(angle),.43,.085,lime)
  m.ball(0,0,.46,.13,coral)
}
function bell(m,ringing){
  const color=ringing?coral:cyan
  m.ball(0,.78,0,.17,color)
  m.part(0,0,0,1,1,1,0,color,3)
  m.pose(0,-.62,0,1,0,0,PI/2,()=>m.ring(0,0,0,.76,.095,color))
  m.ball(0,-.7,0,.22,white)
  if(ringing)for(const side of [-1,1]){
    m.line(.75*side,.47,1.02*side,.69,0,.082,coral,5)
    m.line(.87*side,.15,1.19*side,.19,0,.082,coral,5)
  }
}
function badge(m,color,ok=true){
  m.coin(0,0,0,.61,.28,color)
  m.coin(0,0,.14,.49,.08,navy)
  if(ok)check(m,0,0,.21,.87,color)
  else{
    m.line(0,.28,0,-.04,.22,.127,color,5)
    m.ball(0,-.24,.22,.075,color)
  }
}
function branch(m,color){
  m.line(-.27,-.45,-.27,.43,0,.10,color,5)
  m.line(-.27,-.15,.31,.14,0,.10,color,5)
  m.line(.31,.14,.31,.42,0,.10,color,5)
  for(const [x,y] of [[-.27,-.49],[-.27,.48],[.31,.48]])m.ring(x,y,.02,.125,.057,color)
}
function folder(m,color){
  m.part(-.57,.63,-.26,1.05,.46,.23,.11,color)
  m.part(0,0,-.26,2.23,1.39,.25,.12,color)
  m.part(0,.12,.01,1.94,1.06,.11,.075,white)
  m.pose(0,-.18,.24,1,0,0,.26,()=>m.part(0,0,0,2.29,1.17,.21,.12,color,4))
}
function commit(m){
  m.part(0,0,0,2.56,1.69,.29,.19,white)
  m.pose(-.76,0,.17,.94,0,0,0,()=>branch(m,blue))
  m.ink(.37,.29,.17,'PR',.59,navy)
  m.ink(.35,-.31,.17,'a1f3c9e',.47,navy)
}
function barrier(m,open){
  m.part(0,-1.13,0,2.89,.29,1.1,.11,steel)
  m.part(-1.04,-.36,0,.48,1.53,.64,.12,blue,4)
  m.part(1.04,-.5,0,.29,1.12,.4,.09,steel)
  m.pose(-1.04,.2,.38,1,open*1.17,0,0,()=>{
    m.part(1.11,0,0,2.42,.28,.19,.06,white)
    for(let i=0;i<5;i++)m.line(.31+i*.4,-.11,.44+i*.4,.11,.11,.115,coral,5)
  })
  m.coin(-1.04,.2,.55,.211,.12,open>.5?lime:coral)
}
function owner(m,color){
  m.coin(0,0,0,.59,.22,steel)
  m.ring(0,0,.13,.54,.044,color)
  m.ball(0,.14,.18,.19,color)
  m.part(0,-.24,.18,.67,.28,.24,.138,color)
}

const studies=[
  function handoff(m,t){
    const u=(t/6)%1
    const out=smooth((u-.04)/.39), back=smooth((u-.54)/.39)
    const travel=out-back
    track(m,-4.32,4.32,-.44,cyan,travel)
    m.pose(-4.32,-.08,0,1,0,.37,0,()=>terminal(m,cyan))
    m.pose(4.32,-.08,0,1,0,-.37,0,()=>terminal(m,lime,true))
    m.pose(mix(-2.20,1.82,travel),.17+.49*sin(PI*travel),.96,1-.24*Math.abs(2*travel-1),.12*cos(u*tau),.3*sin(t),0,()=>{
      mail(m,u<.5?lime:cyan)
    })
    for(let i=0;i<3;i++)chevron(m,(u<.5?1:-1)*(i*.37-.36),-.98,.1,white,u<.5?1:-1)
  },
  function missions(m,t){
    const step=(t/1.35)%4
    m.part(0,-.28,-.44,10.65,2.63,.47,.22,steel,4)
    m.part(-3.4,1.09,-.48,3.65,.98,.32,.16,cyan)
    m.ink(-3.39,1.27,-.29,'WORKTREE',.56,navy)
    m.part(0,-.28,-.18,10.33,2.28,.09,.2,navy)
    for(let i=0;i<4;i++){
      const x=(i-1.5)*2.56, lift=Math.max(0,1-Math.abs(step-i-.5)*2)
      m.pose(x,-.29+.49*lift,.19+lift*.43,1.08,.055*lift,0,-.14*lift,()=>{
        ticket(m,i<step?lime:cyan,`T${i+1}`,step>i+.5)
      })
    }
  },
  function scheduled(m,t){
    const beat=(t/1.1)%5, alarm=beat>3.1
    track(m,-4.12,4.12,0,cyan,clamp(beat/4))
    m.pose(-4.25,0,0,1.16,0,.3,0,()=>clock(m,beat*tau))
    for(let i=0;i<4;i++){
      const lift=Math.max(0,1-Math.abs(beat-i-.25)*3)
      m.pose((i-1.5)*1.4,lift*.15,0,.89+.15*lift,0,0,0,()=>{
        if(i>beat)m.ring(0,0,0,.49,.065,steel)
        else badge(m,i===3?coral:lime,i!==3)
      })
    }
    m.pose(4.23,.02,0,1.24,alarm?.27*sin(15*t):0,-.25,-.14,()=>bell(m,alarm))
  },
  function delegate(m,t){
    const u=(t/6)%1
    const sent=smooth(u/.42),returned=smooth((u-.53)/.39)
    const travel=sent-returned
    for(const d of [1,-1]){
      m.line(-3.3,0,-2.39,d*.89,-.56,.11,d===1?cyan:lime)
      track(m,-2.39,2.39,d*.89,d===1?cyan:lime,d===1?sent:1-returned,-.56)
      m.line(2.39,d*.89,3.3,0,-.56,.11,d===1?cyan:lime)
    }
    m.pose(-4.25,0,0,1,0,.25,0,()=>terminal(m,cyan))
    m.pose(4.1,.1,0,1.26,0,-.22,0,()=>{
      folder(m,blue)
      m.ink(0,-.18,.48,'</>',.92,white)
    })
    m.pose(mix(-2.15,2.15,travel),u<.5?.89:-.89,.65,.79,.08*sin(t*3),0,0,()=>{
      if(u<.5)mail(m,cyan,false)
      else badge(m,lime)
    })
    chevron(m,0,.89,.03,cyan)
    chevron(m,0,-.89,.03,lime,-1)
  },
  function review(m,t){
    const u=(t/6)%1
    const opened=smooth((u-.33)/.15)-smooth((u-.78)/.2)
    const done=smooth((u-.46)/.32)
    m.pose(-4.1,0,0,1.04,0,.24,0,()=>commit(m))
    track(m,-3.1,4.16,-.45,cyan,u)
    m.pose(.18,-.13,0,.98,0,-.17,0,()=>barrier(m,opened))
    m.pose(4.22,0,0,1.17,0,-.3,0,()=>{
      m.coin(0,0,0,1.04,.35,done>.94?lime:blue)
      m.coin(0,0,.16,.89,.12,navy)
      m.pose(0,0,.25,1.12,0,0,0,()=>branch(m,done>.94?lime:cyan))
    })
    const x=-2.36+.61*smooth(u/.31)+5.88*done
    m.pose(x,-.46+.23*sin(PI*done),1.12,.86,0,.2,0,()=>badge(m,opened>.63||done>.8?lime:coral,opened>.63||done>.8))
  },
  function ownership(m,t){
    for(let i=0;i<3;i++){
      const y=1.32*(1-i), color=[cyan,lime,coral][i], u=(t/4+i/3)%1
      track(m,-4.65,4.65,y,color,smooth(u))
      m.pose(-4.47,y,0,.73,0,.25,0,()=>ticket(m,color,['A','B','C'][i],false))
      m.pose(0,y,0,.9,0,.06*sin(t+i),0,()=>{
        m.part(0,0,0,4.21,1.22,.24,.21,navy)
        m.pose(-1.56,0,.15,.65,0,0,0,()=>branch(m,color))
        m.ink(.36,.015,.14,['fix/login','feat/ledger','docs/api'][i],.83,white)
      })
      m.pose(4.45,y,.1,.95+.13*sin(u*PI),0,-.22,0,()=>owner(m,color))
    }
  }
]

function upload(m,color){
  m.part(0,-.23,0,2.1,.86,.63,.43,color,4)
  m.ball(-.22,.11,0,.67,color)
  m.ball(.48,.03,0,.45,color)
  m.line(0,-.43,0,.36,.69,.12,navy,5)
  for(const d of [-1,1])m.line(0,.36,d*.26,.11,.69,.12,navy,5)
}

// Stage centres line up with the HTML labels. Both views use the same
// destination index, including the quiet/healthy and blocked states.
function walkthrough(m,width,height,{pathIndex,count,destination,broken,elapsed,time}){
  const spacing=width/count
  const centre=i=>(i-(count-1)/2)*spacing
  // Leave headroom for the chat bubble above a moving, tilted envelope
  // and for the raised barrier. Account for perspective at the front plane.
  const size=Math.min(height*.205,spacing*.265)
  const arrived=elapsed*destination
  const at=Math.floor(arrived)+smooth(arrived%1)
  const stopped=destination<count-1
  const result=broken&&stopped?coral:lime
  const motion=sin(PI*(arrived%1))
  const reached=at>=destination-.03
  for(let i=0;i<count;i++){
    const x=centre(i), hue=i>destination?steel:i===destination?result:cyan
    const active=at>=i-.04
    if(i<count-1){
      track(m,x,centre(i+1),-.32*size,i>=destination?steel:active?hue:blue,clamp(at-i),-.95)
      if(i<destination)chevron(m,x+spacing*.5,-.32*size,-.15,active?white:cyan)
    }
    const angle=.42*(1-i*2/(count-1))
    m.pose(x,-.26*size,0,size*(active?1:.86),0,angle,.12,()=>{
      switch(pathIndex){
        case 0:
          if(i===0)owner(m,hue)
          else if(i===2)mail(m,hue,true)
          else terminal(m,hue,i===3)
          break
        case 1:
          if(i===0)folder(m,cyan)
          else if(i===1)commit(m)
          else if(i===2)barrier(m,broken?0:smooth((at-1.65)/.48))
          else{
            m.coin(0,0,0,.98,.3,navy)
            m.ring(0,0,.14,.96,.074,hue)
            m.pose(0,0,.25,1.18,0,0,0,()=>branch(m,hue))
          }
          break
        case 2:
          if(i===0)clock(m,time*2.8)
          if(i===1)terminal(m,hue)
          if(i===2)badge(m,broken?coral:lime,!broken)
          if(i===3)m.pose(0,0,0,1,active?.22*sin(time*15):0,0,0,()=>bell(m,broken&&active))
          break
        case 3:
          if(i===0)commit(m)
          if(i===1){
            owner(m,broken?coral:lime)
            m.pose(.55,-.34,.52,.65,0,0,0,()=>badge(m,broken?coral:lime,!broken))
          }
          if(i===2)upload(m,active?hue:steel)
          break
      }
    })
  }
  m.pose(centre(at),size*(1.11+motion*.28),1.38,size*.59,.12*motion,0,0,()=>{
    if(reached){
      if(pathIndex===0)mail(m,lime,false)
      else if(stopped&&broken)m.ink(0,0,0,pathIndex===3?'WAIT':'STOP',.87,coral)
      else badge(m,broken?coral:lime,!broken)
    }else if(pathIndex===0)mail(m,white,true)
    else m.ball(0,0,0,.43,white)
  })
}

// Randomise the cast and orbital phase once, never the frame-to-frame motion.
const pool=[0,1,2,3,4]
for(let i=pool.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1))
  ;[pool[i],pool[j]]=[pool[j],pool[i]]
}
const cast=pool.map(kind=>({kind,offset:Math.random()*tau}))
function flyers(m,width,height,{time,x,y,depth,reading,departure}){
  if(departure<=0)return
  const portrait=width<height
  const visible=portrait?2:4
  const show=smooth(departure)
  for(let i=0;i<visible;i++){
    const {kind,offset}=cast[i]
    const side=i%2?1:-1, row=i<2?1:-1
    const t=offset+time*(i%2?tau/7:tau/8.75)+depth*(1+i*.2)
    const orbit=.5+.5*cos(t)
    const size=(.57+.34*orbit)*(portrait?1.04:1)*show*(1-.61*reading)
    let u=side*(.374+.052*sin(t)), v=row*(.227+.074*cos(t*.8))
    if(portrait){
      u=.22*side+.10*sin(t)
      v=side*(.318+.026*cos(t))
    }
    const repel=Math.exp(-22*((u-x)**2+(v+y)**2))
    u=mix(u,side*.472,reading)+side*repel*.038
    v+=.035*sin(depth*2+offset)-.035*y
    const zoom=1+(1-show)*.45
    u=side*Math.min(Math.abs(u),.5-size*1.82/width)
    m.pose(width*u*zoom,height*v*zoom,0,size,.27*sin(t)+side*.22,.54*cos(t)-x*.54,.27*sin(t)+.18,()=>{
      switch(kind){
        case 0: // A flying dispatch, with wings hinged to its envelope.
          for(const d of [-1,1])m.pose(d*.89,0,-.18,.84,d*(.42+.42*sin(3*t)),0,0,()=>{
            for(let k=0;k<3;k++)m.part(d*(.42-.08*k),.28-k*.26,0,1.12-k*.23,.26,.23,.13,k===0?white:cyan,4)
          })
          mail(m,lime,false)
          break
        case 1:
          clock(m,t*2)
          m.pose(0,0,0,1,-.42,0,1.15,()=>m.ring(0,0,0,1.49,.043,lime))
          break
        case 2: // A key whose bow is a little three-pronged git fork.
          m.pose(0,0,0,1,.74,0,0,()=>{
            m.ring(0,.66,0,.67,.14,cyan)
            m.pose(0,.66,0,.78,0,0,0,()=>branch(m,lime))
            m.line(0,-.02,0,-1.34,0,.235,cyan)
            for(const h of [-.87,-1.26])m.line(0,h,.38,h,0,.22,cyan)
          })
          break
        case 3:
          m.pose(0,0,0,1,.26*sin(t*4),0,.14,()=>bell(m,true))
          break
        default:
          m.ball(0,0,0,.95,blue)
          for(const r of [1.22,1.42,1.52])m.pose(0,0,0,1,.43,0,1.18,()=>m.ring(0,0,0,r,.048,r>1.4?cyan:lime))
          m.ball(cos(t)*1.57,sin(t)*.67,sin(t)*1.42,.17,white)
      }
    })
  }
}
