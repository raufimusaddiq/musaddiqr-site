import {installOceanStudies} from '/assets/workflows.js?v=3e5ff5a41a'

const images={
  'fan':'/assets/reef/fan.webp?v=009e605be8',
  'staghorn':'/assets/reef/staghorn.webp?v=cb16df0989',
  'garden':'/assets/reef/garden.webp?v=051801672c',
  'ledge':'/assets/reef/ledge.webp?v=b28c659e11',
  'anthias':'/assets/reef/anthias.webp?v=d2723a0dbc',
  'butterfly':'/assets/reef/butterfly.webp?v=0a9f55da18',
  'manta':'/assets/reef/manta.webp?v=b23f375639',
  'caldera-tall':'/assets/reef/caldera-tall.webp?v=d22f301fac',
  'caldera-wide':'/assets/reef/caldera-wide.webp?v=6f84544b43',
  'wide-day':'/assets/reef/wide-day.webp?v=592a587b03',
  'wide-deep':'/assets/reef/wide-deep.webp?v=307b5de87c',
  'tall-day':'/assets/reef/tall-day.webp?v=ca9513db6e',
  'tall-deep':'/assets/reef/tall-deep.webp?v=8241f9ca1a',
}
const loads=new Map()
function loadImage(name){
  if(!loads.has(name)){
    const image=new Image()
    image.src=images[name]
    loads.set(name,image.decode().then(()=>{stills[name]=image}))
  }
  return loads.get(name)
}

async function loadShaders(){
  const files=['/assets/lighting.wgsl?v=6a5940c272','/assets/ocean.wgsl?v=d1826c9725','/assets/terrain.wgsl?v=4a1a26c3a0',
    '/assets/principles.wgsl?v=0aaecb4194','/assets/workflows.wgsl?v=b34045532a']
  return Promise.all(files.map(async url=>{
    const response=await fetch(url)
    if(!response.ok)throw Error(`Shader ${url}: ${response.status}`)
    return response.text()
  }))
}

let refresh
function loseDevice(reason){
  fallbackOnly(reason).catch(error=>console.warn('Using static artwork',error))
}

const under=document.querySelector('#underwater');
const bg=document.querySelector('#world');
const stills={};
const current={gpu:null,flows:null,budget:1720000};
const presets=['fan','staghorn','garden','ledge','anthias','butterfly'];
const sprites=[];
const tau=2*Math.PI;
const {min,max,sin,cos,abs}=Math;
let W=1,H=1,bufferWidth=1,bufferHeight=1;
const fallback=under.getContext('2d',{alpha:false});
const swell=x=>{const u=max(0,min(x,1));return u*u*(3-2*u)}
const reefColors=['#12a1bc','#ff8246','#fdd38e','#36b3fa','#badd51','#53d8a3','#ed5684','#137f99'];
function place(name,x,base,width,aspect,light,fog,opacity,angle=0,shift=0,motion=1,flipped=false){
  const h=width*W/H/aspect;
  if(opacity<.005 || base-h>1.2 || base<-.2 || x+width<-.1 || x-width>1.1)return;
  const fish=Number(name==='butterfly'||name==='anthias');
  sprites.push({name,values:[x,base,flipped?-width:width,h,light,fog,opacity,angle,fish,shift,motion,0]});
}
function arrangement({departure,sceneDepth,ending,focus,progress,phase,yaw,tilt}){
  sprites.length=0;
  if(departure===0)return;
  const A=W/H,portrait=A<.94;
  const u=1/A;
  const open=1-swell(departure);
  const z=sceneDepth;
  const end=ending;
  const read=focus*(1-end);
  const pass=portrait?swell(z/.75)*(1-end):sin(progress*Math.PI);
  const shift=.015*sin(phase*tau*2);
  const dx=-yaw,dy=-tilt;
  const tide=phase*tau;
  const zoom=1+.13*pass;
  const span=min(u,.96);
  const cover=(1-read*.84)*(1-.5*end);
  const camera=sin(z*.85)*.043*(1-end);
  const bank=(side)=>side<0?0:1;
  const fin=(type,x,y,len,angle,gap,alpha,flip,dist)=>{
    place(type,x+dx*.056*dist,y+dy*.046*dist,len,2.15,1.03,1-dist,alpha,angle,gap,1,flip);
  };
  function school(x,y,turn,scale,amount,fish,level){
    const speed=(turn?1:-1),dist=.68+.2*level;
    const t=phase*tau;
    let mx=x+speed*(.11*sin(t+level)+.035*cos(t*2+level))-.14*camera;
    let my=y+sin(t*2+level)*.035-.23*pass;
    for(let i=0;i<amount;i++){
      const k=i*2.4;
      const len=scale*span*(1-.39*i/amount)*(.9+.1*cos(k+3*t));
      let X=mx-speed*(i*scale*span*.66)+sin(2*t+k)*.022;
      if(!portrait)X=x<.5?.102+.069*sin(t*2+level*3.1)-speed*(i-1)*scale*span*.54+.016*sin(2*t+k):.899+.055*cos(t*2+level*3)-speed*(i-1)*scale*span*.55+.016*sin(2*t+k);
      const Y=my+cos(k)*scale*span*A*.61+i*.007+.013*sin(3*t+k);
      if(portrait && end>.2 && y>.45) continue;
      fin(fish,X,Y,len,.1*cos(2*t+k)+.14*speed,2*i+level,cover*.90,!turn,dist);
    }
  }
  school(.73,portrait?.186:.26,false,.064,4,'butterfly',.7);
  school(.205,portrait?.209:.365,true,.068,4,'anthias',.3);
  const wash=(1-read*.71)*(1-.5*end);
  const base=1.038+dy*.052-.09*pass;
  const shove=read*(.14+.085*sin(z*1.37));
  for(const side of [-1,1]){
    const pos=bank(side)+dx*.043+camera+side*(shove-.08*span);
    place(side<0?'ledge':'fan',pos,base,span*(side<0?.62:.765),1.17,.59,.47,wash,.075*side,side,1.17,side<0);
  }
  const width=span*(portrait?.77:.604)*zoom;
  const spread=portrait?.01:.016;
  const offset=side=>bank(side)+side*(spread+shove-open*.04)+dx*.097+camera*1.4;
  let nearbase=1.09+dy*.088+shift*.25-pass*.114;
  place('garden',offset(-1)+.043,nearbase,width,1.0,.97,.048,cover,.035+tilt*.045,2,.58);
  place('ledge',offset(1)-.057,nearbase-.015,width*1.035,1.,1.0,.055,cover,-.036,.75,.96,true);
  const nearX=offset(1)+dx*.052+.097;
  place('staghorn',nearX,nearbase+.052,width*.79,.99,1,.086,cover*.97,-.05,4,.48,true);
  place('fan',offset(-1)-.075+dx*.056,nearbase+.073,width*.73,1.04,1.02,.075,cover*.97,.09,2,1.36);
  const low=portrait?.768:.612;
  school(.79,low,true,.097,2,'anthias',1.18);
  school(.09,low+.042,false,.088,2,'butterfly',1.34);
  if(departure<1)for(const s of sprites)s.values[6]*=swell((departure-.43)/.57);
}
function drawOpening(g,portrait,t,{departure,tilt,yaw}){
  const dissolve=swell(departure);
  const scale=1.024+.012*sin(t)+.61*dissolve;
  g.save();
  g.globalAlpha=1-swell((departure-.11)/.8);
  g.translate(W*(.5-.039*yaw),H*(.5-.036*tilt));g.scale(scale,scale);
  g.drawImage(stills['caldera-'+current.plates],-W/2,-H/2,W,H);
  g.restore();
  const size=min(W,H)*(W>H?.986:1.01)*(1+.45*dissolve);
  g.save();
  g.translate(W*(.5+.07*yaw),H*(.5-.055*tilt-.9*dissolve+.013*sin(t*2)));
  g.rotate(.039*sin(3*t)+.16*yaw);
  g.globalAlpha=1-departure;
  const manta=stills.manta;
  const slices=94;
  for(let j=0;j<slices;j++){
    const x=j/slices;const w=manta.width/slices;
    const wave=.093*size*Math.pow(Math.abs(2*x-1),2)*sin(6*t+abs(x-.5)*9);
    g.drawImage(manta,j*w,0,w,manta.height,(x-.5)*size,-.5*size+wave,size/slices+.62,size)
  }
  g.restore();
}
function fallbackPaint(state){
  const {sceneDepth,ending,phase,focus,departure,progress,yaw,tilt,chapter}=state;
  const g=fallback;
  const portrait=W/H<.91;
  const name=current.plates;
  const d=swell((sceneDepth-.04)/1.12)*(1-ending);
  const t=phase*tau;
  const opacity=focus*(1-ending);
  g.setTransform(under.width/W,0,0,under.height/H,0,0);
  g.fillStyle='#041929';g.fillRect(0,0,W,H);
  if(!departure){drawOpening(g,portrait,t,state);return}
  function layer(asset,weight,z){
    if(!weight)return;
    const s=1.105+.05*sin(progress*Math.PI)+.038*d*z;
    let w=W*s,h=H*s;
    let x=W*(.5-yaw*.067*z+.009*sin(t*2))-.5*w;
    let y=H*(.5-tilt*.05*z-.031*d+.006*cos(t))-.5*h;
    g.globalAlpha=weight;
    g.drawImage(stills[name+'-'+asset],x,y,w,h);
  }
  layer('day',1,.62);layer('deep',d,1.32);
  g.globalAlpha=1;
  if(opacity>0){
    const tint=g.createLinearGradient(0,0,0,H);
    tint.addColorStop(0,reefColors[Math.round(chapter)]+'72');tint.addColorStop(.48,'#03141d00');tint.addColorStop(1,'#02141c77');
    g.globalAlpha=opacity;g.fillStyle=tint;g.fillRect(0,0,W,H);
  }
  const darkness=g.createLinearGradient(0,0,0,H);
  darkness.addColorStop(0,`rgba(1,11,21,${.77*departure})`);
  darkness.addColorStop(.21,`rgba(1,11,21,${.27*departure})`);
  darkness.addColorStop(.55,`rgba(1,11,21,${.53*departure})`);darkness.addColorStop(1,'rgba(1,11,21,.36)');
  g.globalAlpha=1;g.fillStyle=darkness;g.fillRect(0,0,W,H);
  for(const item of sprites){
    const [x,y,w,h,light,fog,op,angle,kind,delay,m]=item.values;
    g.save();
    g.translate(x*W,y*H);
    g.rotate(angle+sin(t*(kind?5:2)+delay)*(.018*m));
    g.scale(Math.sign(w),1);
    g.globalAlpha=min(1,op*(1-.69*fog)*light);
    g.drawImage(stills[item.name],-abs(w)*W/2,-h*H,abs(w)*W,h*H);g.restore();
  }
  g.fillStyle='rgba(1,12,25,.2)';g.globalAlpha=opacity;g.fillRect(0,0,W,H);g.globalAlpha=1;
  for(let n=0;n<98;n++){
    const x=((n*.61803399+.024*sin(t+n)-yaw*.055+1)%1)*W;
    const y=((n*.38335-3*phase+.019*cos(t*2+n)-.076*sceneDepth-tilt*.084+10)%1)*H;
    g.fillStyle=`rgba(172,236,247,${.14+.14*sin(n+t)})`;
    g.beginPath();g.arc(x,y,.6+n%7*.16,0,tau);g.fill();
  }
  if(departure<1)drawOpening(g,portrait,t,state);
}
function sizeScene(){
  W=innerWidth;H=innerHeight;
  const ds=min(Math.max(1.15,devicePixelRatio||1),1.5,Math.sqrt(current.budget/(W*H)));
  bufferWidth=Math.round(W*ds);bufferHeight=Math.round(H*ds);
  for(const c of [bg,under]){c.width=bufferWidth;c.height=bufferHeight}
  if(current.fallback)loadPlates().catch(error=>console.warn('Reef resize',error));
  refresh();
}

async function loadPlates(){
  const format=W/H<.91?'tall':'wide';
  const names=['caldera-'+format,format+'-day',format+'-deep','manta'];
  await Promise.all(names.map(loadImage));
  if(format===(W/H<.91?'tall':'wide')){
    current.plates=format;
    refresh();
  }
}

async function fallbackOnly(reason){
  if(current.fallback)return;
  current.fallback=true;
  if(current.flows){current.flows.close();current.flows=null}
  document.body.classList.add('static-studies');
  if(reason)console.warn('Using layered reef fallback:',reason);
  current.gpu=null;bg.style.visibility='hidden';under.style.visibility='visible';
  await loadPlates();
  bg.dataset.renderer='canvas2d';
  refresh();
}
async function prepareGPU(texturesReady){
  const ad=await navigator.gpu?.requestAdapter();
  if(!ad)return fallbackOnly();
  const [device,sources]=await Promise.all([ad.requestDevice(),loadShaders()]);
  if(ad.info?.isFallbackAdapter || /swiftshader|llvmpipe/i.test(ad.info?.architecture||'')){
    current.budget=440000;
    sizeScene();
  }
  device.lost.then(reason=>loseDevice(reason.message));
  device.onuncapturederror=e=>loseDevice(e.error.message);
  device.pushErrorScope('validation');
  const format=navigator.gpu.getPreferredCanvasFormat();
  const [common,...passes]=sources;
  const shaders=passes.map(source=>device.createShaderModule({code:common+'\n'+source}));
  const [module,shelfModule,mantaModule,workShader]=shaders;
  const infos=await Promise.all(shaders.map(shader=>shader.getCompilationInfo?.()??{messages:[]}));
  const reports={messages:infos.flatMap(info=>Array.from(info.messages))};
  bg.dataset.shaderDiagnostics=String(reports.messages.length);
  const errors=reports.messages.filter(m=>m.type==='error');
  bg.dataset.shaderErrors=String(errors.length);
  if(errors.length)throw Error(errors.map(m=>`${m.lineNum}: ${m.message}`).join(';'));
  const blend={color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}};
  const shelves=await device.createRenderPipelineAsync({layout:'auto',vertex:{module:shelfModule,entryPoint:'vertex'},fragment:{module:shelfModule,entryPoint:'fragment',targets:[{format,blend}]}});
  const manta=await device.createRenderPipelineAsync({layout:'auto',vertex:{module:mantaModule,entryPoint:'fly'},fragment:{module:mantaModule,entryPoint:'shade',targets:[{format,blend}]}});
  const rayShadow=await device.createRenderPipelineAsync({layout:'auto',vertex:{module:mantaModule,entryPoint:'castWing'},fragment:{module:mantaModule,entryPoint:'wingShadow',targets:[{format,blend}]}});
  const sky=await device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vertex'},fragment:{module,entryPoint:'fragment',targets:[{format}]}});
  const flora=await device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'frond'},fragment:{module,entryPoint:'reefShade',targets:[{format,blend:{color:{srcFactor:'one',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}}}]}});
  const floraShadow=await device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'frond'},fragment:{module,entryPoint:'reefShadow',targets:[{format,blend}]}});
  const state=new Float32Array(44),models=new Float32Array(48*12);
  const uniform=device.createBuffer({size:state.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const parts=device.createBuffer({size:models.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
  const bindOne=pipeline=>device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniform}}]});
  const reefBind=bindOne(shelves),mantaBind=bindOne(manta),wingBind=bindOne(rayShadow);
  const bind=device.createBindGroup({layout:sky.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniform}}]});
  const sampler=device.createSampler({minFilter:'linear',magFilter:'linear',mipmapFilter:'linear'});
  const groups={},castGroups={};
  await texturesReady;
  for(const name of presets){
    let image=stills[name];
    let cw=image.width,ch=image.height;
    const mips=5;
    const tex=device.createTexture({size:[cw,ch],format:'rgba8unorm',mipLevelCount:mips,usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT});
    for(let i=0;i<mips;i++){
      const level=document.createElement('canvas');level.width=cw;level.height=ch;
      level.getContext('2d').drawImage(image,0,0,cw,ch);
      device.queue.copyExternalImageToTexture({source:level},{texture:tex,mipLevel:i,premultipliedAlpha:true},[cw,ch]);
      image=level;cw=cw>>1;ch=ch>>1;
    }
    groups[name]=device.createBindGroup({layout:flora.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniform}},{binding:1,resource:{buffer:parts}},{binding:2,resource:tex.createView()},{binding:3,resource:sampler}]});
    castGroups[name]=device.createBindGroup({layout:floraShadow.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniform}},{binding:1,resource:{buffer:parts}},{binding:2,resource:tex.createView()},{binding:3,resource:sampler}]});
  }
  current.flows=await installOceanStudies(device,format,uniform,workShader,refresh);
  const failure=await device.popErrorScope();
  if(failure)throw failure;
  const context=bg.getContext('webgpu');
  context.configure({device,format,alphaMode:'opaque'});
  let visible=false;
  current.gpu=({phase,progress,yaw,tilt,wake,focus,ending,velocity,sceneDepth,chapter,departure,workflow})=>{
    state.set([phase,progress,yaw,tilt,Number(wake.some((a,i)=>i%4>=2&&abs(a)>.0001)),0,0,bufferWidth/bufferHeight]);
    state.set(wake,8);
    state.set([focus,ending,velocity,sceneDepth,bufferWidth,bufferHeight,chapter,96.72262007,departure],32);
    sprites.forEach((s,i)=>models.set(s.values,i*12));
    device.queue.writeBuffer(uniform,0,state);if(sprites.length)device.queue.writeBuffer(parts,0,models,0,sprites.length*12);
    const e=device.createCommandEncoder();
    const pass=e.beginRenderPass({colorAttachments:[{view:context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
    if(departure>0){
      pass.setPipeline(sky);pass.setBindGroup(0,bind);pass.draw(3);
      pass.setPipeline(floraShadow);
      sprites.forEach(({name},i)=>{pass.setBindGroup(0,castGroups[name]);pass.draw(24*24*6,1,0,i)});
      pass.setPipeline(flora);
      sprites.forEach(({name},i)=>{pass.setBindGroup(0,groups[name]);pass.draw(24*24*6,1,0,i)});
    }
    if(departure<1){
      pass.setPipeline(shelves);pass.setBindGroup(0,reefBind);pass.draw(3);
      pass.setPipeline(rayShadow);pass.setBindGroup(0,wingBind);pass.draw(6*192*64,9);
      pass.setPipeline(manta);pass.setBindGroup(0,mantaBind);
      pass.draw(6*2*64,5,0,1);pass.draw(6*192*64);
    }
    pass.end();
    current.flows.render(e,workflow);
    device.queue.submit([e.finish()]);
    if(!visible){
      visible=true;document.body.classList.remove('static-studies');bg.style.visibility='visible';under.style.visibility='hidden';bg.dataset.renderer='webgpu';
    }
  }
  refresh();
}

// Decode just the visible orientation's backdrops when WebGPU is unavailable.
export async function createOcean(requestFrame){
  refresh=requestFrame
  sizeScene()
  addEventListener('resize',sizeScene)
  const texturesReady=Promise.all(presets.map(loadImage))
  await Promise.all([texturesReady,prepareGPU(texturesReady).catch(fallbackOnly)])
  return state=>{
    arrangement(state)
    if(current.gpu) current.gpu(state)
    else if(current.plates) fallbackPaint(state)
  }
}
