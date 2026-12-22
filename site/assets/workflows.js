// Coordinates are in world units, with +Y up and +Z towards the reader.
// One shared mesh for the six studies and the interactive scenario player.
const {sin,cos,PI}=Math
const tau=2*PI
const navy=[.018,.096,.137], black=[.004,.036,.069], steel=[.11,.30,.38]
const cyan=[.175,.79,.84], blue=[.065,.38,.626], lime=[.345,.945,.726], gold=[1.,.628,.26]
const white=[.923,.957,.885], coral=[1.,.385,.244]
const clamp=x=>Math.max(0,Math.min(1,x))
function smooth(x){
  const v=clamp(x)
  return v*v*(3-2*v)
}
const mix=(a,b,t)=>a+(b-a)*t
const labels=['T1','T2','T3','T4','WORKTREE','a1f3c9e','PR','fix/login','feat/ledger','docs/api',
  'A','B','C','</>','>_','WAIT','STOP']
const lights=[coral,lime,cyan], owners=[cyan,lime,coral]
const ticketTags=['A','B','C'], ticketNames=['T1','T2','T3','T4'], branchNames=['fix/login','feat/ledger','docs/api']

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
function indexGrid(cols,rows,inc=1){
  const out=[]
  for(let j=0;j<rows-1;j+=inc)for(let i=0;i<cols-1;i+=inc){
    const v=j*cols+i
    out.push(v,v+inc,v+inc*cols,v+inc,v+inc*(cols+1),v+inc*cols)
  }
  return out
}
function indexBox(rows){
  const cols=33, out=[]
  for(let r=0;r<rows.length-1;r++){
    const a=rows[r]*cols, b=rows[r+1]*cols
    for(let i=0;i<cols-1;i++){
      if(r===0)out.push(a+i+1,b+i+1,b+i)
      else if(r===rows.length-2)out.push(a+i,a+i+1,b+i)
      else out.push(a+i,a+i+1,b+i,a+i+1,b+i+1,b+i)
    }
  }
  return out
}
function packParts(src,dst,count,counts){
  let full=0,box=0,flat=0,letter=0
  for(let i=0;i<count;i++){
    const k=src[i*stride+19]
    if(k<0)letter++
    else if(k===5)flat++
    else if(k>=1&&k<=3)full++
    else box++
  }
  let pf=0, pb=full*stride, pfl=(full+box)*stride, pt=(full+box+flat)*stride
  for(let i=0;i<count;i++){
    const o=i*stride, k=src[o+19]
    let d
    if(k<0){d=pt;pt+=stride}
    else if(k===5){d=pfl;pfl+=stride}
    else if(k>=1&&k<=3){d=pf;pf+=stride}
    else{d=pb;pb+=stride}
    for(let c=0;c<stride;c++)dst[d+c]=src[o+c]
  }
  counts[0]=full;counts[1]=box;counts[2]=flat;counts[3]=letter
}
export async function installOceanStudies(device,format,worldUniform,module,refresh){
  const atlas=await makeLabels(device);
  const count=4;
  const shadowFormat='depth24plus';
  const blend={color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}};
  const depthStencil={format:shadowFormat,depthWriteEnabled:true,depthCompare:'less'};
  const [caster,solid,shade]=await Promise.all([
    device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'occluder'},depthStencil:{...depthStencil,depthBias:2,depthBiasSlopeScale:1.1}}),
    device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'model'},fragment:{module,entryPoint:'finish',targets:[{format,blend}]},multisample:{count},depthStencil}),
    device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'shadowPlane'},fragment:{module,entryPoint:'penumbra',targets:[{format,blend}]},multisample:{count},depthStencil:{format:shadowFormat,depthWriteEnabled:false,depthCompare:'always'}})
  ]);
  const inc=matchMedia('(pointer:coarse)').matches?2:1;
  const fullIndices=indexGrid(65,17,inc);
  const boxRows=inc===2?[0,1,3,5,7,9,11,13,14]:[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14];
  const boxIndices=indexBox(boxRows);
  const flatIndices=[0,1,2,1,3,2];
  const makeGrid=list=>{
    const data=new Uint16Array(list);
    const buffer=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.INDEX|GPUBufferUsage.COPY_DST});
    device.queue.writeBuffer(buffer,0,data);
    return buffer;
  };
  const gridFull=makeGrid(fullIndices), gridBox=makeGrid(boxIndices), gridFlat=makeGrid(flatIndices);
  const sampler=device.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear',maxAnisotropy:4});
  const cmp=device.createSampler({magFilter:'linear',minFilter:'linear',compare:'less-equal'});
  const lightTexture=device.createTexture({format:shadowFormat,size:inc===2?[640,384]:[1024,576],usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT});
  const map=lightTexture.createView();
  const data=new Float32Array(maxParts*stride);
  const sorted=new Float32Array(maxParts*stride);
  const counts=[0,0,0,0];
  const cameraData=new Float32Array(12);
  const visible=[];
  const scene=new Assembly(data);
  const targets=new Map();
  function release(view){
    const target=view.target;
    if(!target)return;
    view.target=null;
    if(--target.users===0){
      target.color.destroy();target.depth.destroy();
      targets.delete(target.key);
    }
  }
  function use(view,w,h){
    if(view.target&&view.target.w===w&&view.target.h===h)return view.target;
    release(view);
    const key=`${w}:${h}`;
    let target=targets.get(key);
    if(!target){
      const attachment=fmt=>device.createTexture({size:[w,h],sampleCount:count,format:fmt,usage:GPUTextureUsage.RENDER_ATTACHMENT});
      const color=attachment(format),depth=attachment(shadowFormat);
      target={users:0,key,w,h,color,depth,colorView:color.createView(),depthView:depth.createView()};
      targets.set(key,target);
    }
    view.target=target;target.users++;
    return target;
  }
  const sceneList=[...document.querySelectorAll('.rules canvas'),document.querySelector('#orbits')];
  const byCanvas=new Map();
  const observed=sceneList.map((canvas,index)=>{
    const context=canvas.getContext('webgpu');
    if(!context)throw Error('No 3D canvas context');
    context.configure({device,format,alphaMode:'premultiplied'});
    const camera=device.createBuffer({size:48,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    const parts=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
    const resources=[{buffer:camera},{buffer:parts},atlas.createView(),sampler,{buffer:worldUniform},map,cmp];
    const bind=(pipeline,list)=>device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:list.map(binding=>({binding,resource:resources[binding]}))});
    const view={canvas,index,context,camera,parts,visible:false,cast:bind(caster,[0,1,4]),finish:bind(solid,[0,1,2,3,4,5,6]),penumbra:bind(shade,[0,4,5,6])};
    byCanvas.set(canvas,view);
    return view;
  });
  const io=new IntersectionObserver(entries=>{
    for(const e of entries){
      const view=byCanvas.get(e.target);
      view.visible=e.isIntersecting;
      if(!view.visible)release(view);
    }
    refresh();
  },{rootMargin:'80px 0px'});
  const ro=new ResizeObserver(()=>refresh());
  for(const view of observed){io.observe(view.canvas);ro.observe(view.canvas)}
  const fullCount=fullIndices.length, boxCount=boxIndices.length, flatCount=flatIndices.length;
  function drawBatches(pass,pipeline,group,shadow,nFull,nBox,nFlat,nLetter){
    pass.setPipeline(pipeline);pass.setBindGroup(0,group);
    if(nFull){pass.setIndexBuffer(gridFull,'uint16');pass.drawIndexed(fullCount,nFull)}
    const boxN=nBox+(shadow?0:nFlat);
    if(boxN){pass.setIndexBuffer(gridBox,'uint16');pass.drawIndexed(boxCount,boxN,0,0,nFull)}
    if(!shadow&&nLetter){pass.setIndexBuffer(gridFlat,'uint16');pass.drawIndexed(flatCount,nLetter,0,0,nFull+nBox+nFlat)}
  }
  function render(encoder,params){
    const vw=innerWidth,vh=innerHeight,invW=1/vw,invH=1/vh;
    visible.length=0;
    for(const v of observed){
      if(!v.visible)continue;
      const r=v.canvas.getBoundingClientRect();
      if(r.width<=0||r.height<=0||r.right<=0||r.bottom<=0||r.left>=vw||r.top>=vh)continue;
      v.rx=r.x;v.ry=r.y;v.rw=r.width;v.rh=r.height;
      visible.push(v);
    }
    for(const v of visible){
      const {canvas,index}=v, rectW=v.rw, rectH=v.rh;
      const scale=Math.min(2,Math.max(1.5,devicePixelRatio),Math.sqrt(1200000/(rectW*rectH)));
      const w=Math.max(1,Math.round(rectW*scale)),h=Math.max(1,Math.round(rectH*scale));
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
      const aspect=w/h;
      const width=index===6?Math.max(12,3.94*aspect):12.42;
      const height=width/aspect;
      scene.reset();
      if(index===6)walkthrough(scene,width,height,params);
      else scene.pose(0,0,0,1,0,params.x*.14,.115+params.y*.12,()=>studies[index](scene,params.time));
      if(scene.count<1||scene.count>maxParts)throw Error('Workflow mesh count out of bounds');
      packParts(data,sorted,scene.count,counts);
      const nFull=counts[0],nBox=counts[1],nFlat=counts[2],nLetter=counts[3];
      cameraData[0]=width;cameraData[1]=height;cameraData[2]=params.time;cameraData[3]=.027;
      cameraData[4]=v.rx*invW;cameraData[5]=v.ry*invH;cameraData[6]=rectW*invW;cameraData[7]=rectH*invH;
      cameraData[8]=1/w;cameraData[9]=1/h;cameraData[10]=0;cameraData[11]=0;
      device.queue.writeBuffer(v.camera,0,cameraData);
      device.queue.writeBuffer(v.parts,0,sorted,0,scene.count*stride);
      const shadow=encoder.beginRenderPass({colorAttachments:[],depthStencilAttachment:{view:map,depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'store'}});
      drawBatches(shadow,caster,v.cast,true,nFull,nBox,nFlat,nLetter);
      shadow.end();
      const target=use(v,w,h);
      const pass=encoder.beginRenderPass({colorAttachments:[{view:target.colorView,resolveTarget:v.context.getCurrentTexture().createView(),loadOp:'clear',clearValue:[0,0,0,0],storeOp:'discard'}],depthStencilAttachment:{view:target.depthView,depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'discard'}});
      pass.setPipeline(shade);pass.setBindGroup(0,v.penumbra);pass.draw(3);
      drawBatches(pass,solid,v.finish,false,nFull,nBox,nFlat,nLetter);
      pass.end();
      if(!v.drawn){v.drawn=true;canvas.dataset.renderer='webgpu'}
    }
  }
  return {render,close(){
    io.disconnect();ro.disconnect();
    for(const view of observed){release(view);view.context.unconfigure();view.camera.destroy();view.parts.destroy();delete view.canvas.dataset.renderer}
    atlas.destroy();gridFull.destroy();gridBox.destroy();gridFlat.destroy();lightTexture.destroy();
  }};
}

const identity=[1,0,0,0,1,0,0,0,1,0,0,0]
class Assembly {
  constructor(data){this.data=data;this.stack=[]}
  reset(){this.count=0;this.depth=0;this.basis=identity}
  // Each pose inherits the previous assembly's three axes and origin.
  transform(x,y,z,scale,roll,yaw,pitch){
    const b=this.basis
    const a=cos(roll),d=sin(roll),c=cos(yaw),s=sin(yaw),u=cos(pitch),v=sin(pitch)
    const m=this.stack[this.depth]||(this.stack[this.depth]=[])
    for(let i=0;i<3;i++){
      const h=b[i]*a+b[i+3]*d, k=-b[i]*d+b[i+3]*a, l=h*s+b[i+6]*c
      m[i]=scale*(h*c-b[i+6]*s)
      m[i+3]=scale*(k*u+l*v)
      m[i+6]=scale*(l*u-k*v)
      m[i+9]=b[i+9]+b[i]*x+b[i+3]*y+b[i+6]*z
    }
    this.basis=m;this.depth++
    return b
  }
  pose(x,y,z,scale,roll,yaw,pitch,draw){
    const b=this.transform(x,y,z,scale,roll,yaw,pitch)
    draw()
    this.depth--;this.basis=b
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
    const b=this.transform((x+X)/2,(y+Y)/2,z,1,Math.atan2(Y-y,X-x),0,0)
    this.part(0,0,0,Math.hypot(X-x,Y-y)+w,w,w,w/2,color,kind)
    this.depth--;this.basis=b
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
  for(let j=0;j<3;j++)m.ball(-.93+j*.17,.8,.27,.053,lights[j])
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
  m.line(0,0,.71*sin(angle),.71*cos(angle),.43,.085,gold)
  m.ball(0,0,.46,.13,coral)
}
function bell(m,ringing){
  const color=ringing?coral:gold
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
      mail(m,u<.5?gold:cyan)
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
        ticket(m,i<step?lime:gold,ticketNames[i],step>i+.5)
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
      const y=1.32*(1-i), color=owners[i], u=(t/4+i/3)%1
      track(m,-4.65,4.65,y,color,smooth(u))
      m.pose(-4.47,y,0,.73,0,.25,0,()=>ticket(m,color,ticketTags[i],false))
      m.pose(0,y,0,.9,0,.06*sin(t+i),0,()=>{
        m.part(0,0,0,4.21,1.22,.24,.21,navy)
        m.pose(-1.56,0,.15,.65,0,0,0,()=>branch(m,color))
        m.ink(.36,.015,.14,branchNames[i],.83,white)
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
          if(i===0)owner(m,broken?coral:hue)
          else if(i===2)mail(m,broken?gold:hue,true)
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
      if(pathIndex===0)mail(m,gold,false)
      else if(stopped&&broken)m.ink(0,0,0,pathIndex===3?'WAIT':'STOP',.87,coral)
      else badge(m,broken?coral:lime,!broken)
    }else if(pathIndex===0)mail(m,white,true)
    else m.ball(0,0,0,.43,white)
  })
}
