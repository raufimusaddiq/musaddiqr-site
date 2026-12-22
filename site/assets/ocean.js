import {installOceanStudies} from '/assets/workflows.js?v=61ddf8bab4'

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
    loads.set(name,image.decode().then(()=>{stills[name]=image;return image}))
  }
  return loads.get(name)
}

async function loadShaders(){
  const files=['/assets/lighting.wgsl?v=6a5940c272','/assets/ocean.wgsl?v=c230e8181e','/assets/terrain.wgsl?v=4a1a26c3a0',
    '/assets/principles.wgsl?v=29a7a7f7fe','/assets/workflows.wgsl?v=dc24b087bd']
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
const current={gpu:null,flows:null,budget:1720000,plates:'',fallback:false,staticStudies:false};
const presets=['fan','staghorn','garden','ledge','anthias','butterfly'];
const sprites=[];
const tau=2*Math.PI;
const {min,max,sin,cos,abs}=Math;
let W=0,H=0,bufferWidth=0,bufferHeight=0,context2d,fallbackShown=false,resizeTimer,studiesObserver;
const coarse=matchMedia('(pointer: coarse)');
const fallbackContext=()=>context2d||(context2d=under.getContext('2d'));
function streamReef(onImage){
  for(const name of presets){
    loadImage(name).then(image=>{
      try{onImage?.(name,image)}catch(error){console.warn('Reef '+name,error)}
      refresh();
    },error=>console.warn('Reef '+name,error));
  }
}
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
  const g=fallbackContext();
  const portrait=W/H<.91;
  const name=current.plates;
  const d=swell((sceneDepth-.04)/1.12)*(1-ending);
  const t=phase*tau;
  const opacity=focus*(1-ending);
  const day=stills[name+'-day'],deep=stills[name+'-deep'];
  g.setTransform(under.width/W,0,0,under.height/H,0,0);
  g.fillStyle='#041929';g.fillRect(0,0,W,H);
  if(!departure){drawOpening(g,portrait,t,state);return}
  function layer(image,weight,z){
    if(!image||!weight)return;
    const s=1.105+.05*sin(progress*Math.PI)+.038*d*z;
    let w=W*s,h=H*s;
    let x=W*(.5-yaw*.067*z+.009*sin(t*2))-.5*w;
    let y=H*(.5-tilt*.05*z-.031*d+.006*cos(t))-.5*h;
    g.globalAlpha=weight;
    g.drawImage(image,x,y,w,h);
  }
  if(!deep)layer(day,1,.62);
  else if(d===1)layer(deep,1,1.32);
  else if(!day)layer(deep,1,1.32);
  else{layer(day,1,.62);layer(deep,d,1.32)}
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
    const image=stills[item.name];if(!image)continue;
    const [x,y,w,h,light,fog,op,angle,kind,delay,m]=item.values;
    g.save();
    g.translate(x*W,y*H);
    g.rotate(angle+sin(t*(kind?5:2)+delay)*(.018*m));
    g.scale(Math.sign(w),1);
    g.globalAlpha=min(1,op*(1-.69*fog)*light);
    g.drawImage(image,-abs(w)*W/2,-h*H,abs(w)*W,h*H);g.restore();
  }
  g.fillStyle='rgba(1,12,25,.2)';g.globalAlpha=opacity;g.fillRect(0,0,W,H);g.globalAlpha=1;
  for(let n=0;n<98;n++){
    const x=((n*.61803399+.024*sin(t+n)-yaw*.055+1)%1)*W;
    const y=((n*.38335-3*phase+.019*cos(t*2+n)-.076*sceneDepth-tilt*.084+10)%1)*H;
    g.fillStyle=`rgba(172,236,247,${.14+.14*sin(n+t)})`;
    g.beginPath();g.arc(x,y,.6+n%7*.16,0,tau);g.fill();
  }
  if(departure<1&&stills.manta&&stills['caldera-'+name])drawOpening(g,portrait,t,state);
}
function clearFallback(){
  if(!fallbackShown)return;
  const g=fallbackContext();
  g.setTransform(1,0,0,1,0,0);
  g.clearRect(0,0,under.width,under.height);
  fallbackShown=false;
}
function fit(canvas){
  let resized=false;
  if(canvas.width!==bufferWidth){canvas.width=bufferWidth;resized=true}
  if(canvas.height!==bufferHeight){canvas.height=bufferHeight;resized=true}
  return resized;
}
function sizeScene(force=false){
  const width=innerWidth,height=innerHeight;
  if(!force&&width===W&&height===H){
    if(resizeTimer){clearTimeout(resizeTimer);resizeTimer=0}
    return;
  }
  // Mobile address bars only change height; defer one settle resize so the
  // backing store does not thrash while scrolling, unless the aspect side flips.
  if(!force&&width===W&&coarse.matches&&abs(height-H)<=120&&(W/H<.91)===(width/height<.91)){
    clearTimeout(resizeTimer);
    resizeTimer=setTimeout(()=>{resizeTimer=0;sizeScene(true)},150);
    return;
  }
  if(resizeTimer){clearTimeout(resizeTimer);resizeTimer=0}
  const ds=min(Math.max(1.15,devicePixelRatio||1),1.5,Math.sqrt(current.budget/(width*height)));
  const w=Math.round(width*ds),h=Math.round(height*ds);
  if(width===W&&height===H&&w===bufferWidth&&h===bufferHeight)return;
  W=width;H=height;bufferWidth=w;bufferHeight=h;
  if(current.fallback){if(fit(under))fallbackShown=false}
  else if(current.gpu)fit(bg);
  refresh();
}
function requestPlate(name){
  if(loads.has(name))return;
  loadImage(name).then(refresh,error=>console.warn('Reef artwork',error));
}
function ensurePlates(departure){
  const format=W/H<.91?'tall':'wide';
  current.plates=format;
  if(departure<1){requestPlate('caldera-'+format);requestPlate('manta')}
  if(departure>0){requestPlate(format+'-day');requestPlate(format+'-deep')}
}
function showStaticStudies(){
  if(current.staticStudies)return;
  current.staticStudies=true;
  document.body.classList.add('static-studies');
  if(studiesObserver){studiesObserver.disconnect();studiesObserver=null}
}
function observeStaticStudies(){
  if(current.staticStudies||studiesObserver)return;
  const agents=document.querySelector('#agents');
  if(!agents)return;
  studiesObserver=new IntersectionObserver(entries=>{
    if(entries.some(entry=>entry.isIntersecting))showStaticStudies();
  },{rootMargin:`${innerHeight}px 0px`});
  studiesObserver.observe(agents);
  const rect=agents.getBoundingClientRect();
  if(location.hash==='#agents'||(rect.bottom>-innerHeight&&rect.top<innerHeight*2))showStaticStudies();
}

function closeFlows(){
  if(!current.flows)return;
  const flows=current.flows;
  current.flows=null;
  flows.close();
}
async function fallbackOnly(reason){
  if(current.fallback)return;
  current.fallback=true;
  closeFlows();
  if(reason)console.warn('Using layered reef fallback:',reason);
  current.gpu=null;bg.style.visibility='hidden';under.style.visibility='visible';
  if(bg.dataset.renderer!=='canvas2d')bg.dataset.renderer='canvas2d';
  fallbackContext();
  if(fit(under))fallbackShown=false;
  observeStaticStudies();
  refresh();
}
async function prepareGPU(){
  const ad=await navigator.gpu?.requestAdapter();
  if(!ad)return fallbackOnly();
  const [device,sources]=await Promise.all([ad.requestDevice(),loadShaders()]);
  if(ad.info?.isFallbackAdapter || /swiftshader|llvmpipe/i.test(ad.info?.architecture||'')){
    current.budget=440000;
    sizeScene(true);
  }
  device.lost.then(reason=>loseDevice(reason.message));
  device.onuncapturederror=e=>loseDevice(e.error.message);
  device.pushErrorScope('validation');
  const format=navigator.gpu.getPreferredCanvasFormat();
  const [common,...passes]=sources;
  const shaders=passes.map(source=>device.createShaderModule({code:common+'\n'+source}));
  const [module,shelfModule,mantaModule,workShader]=shaders;
  const infos=await Promise.all(shaders.map(shader=>shader.getCompilationInfo?.()??{messages:[]}));
  if(current.fallback)return;
  const reports={messages:infos.flatMap(info=>Array.from(info.messages))};
  bg.dataset.shaderDiagnostics=String(reports.messages.length);
  const errors=reports.messages.filter(m=>m.type==='error');
  bg.dataset.shaderErrors=String(errors.length);
  if(errors.length)throw Error(errors.map(m=>`${m.lineNum}: ${m.message}`).join(';'));
  const blend={color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}};
  const state=new Float32Array(44),models=new Float32Array(48*12);
  const uniform=device.createBuffer({size:state.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const parts=device.createBuffer({size:models.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
  const pipelinesPromise=Promise.all([
    device.createRenderPipelineAsync({layout:'auto',vertex:{module:shelfModule,entryPoint:'vertex'},fragment:{module:shelfModule,entryPoint:'fragment',targets:[{format,blend}]}}),
    device.createRenderPipelineAsync({layout:'auto',vertex:{module:mantaModule,entryPoint:'fly'},fragment:{module:mantaModule,entryPoint:'shade',targets:[{format,blend}]}}),
    device.createRenderPipelineAsync({layout:'auto',vertex:{module:mantaModule,entryPoint:'castWing'},fragment:{module:mantaModule,entryPoint:'wingShadow',targets:[{format,blend}]}}),
    device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vertex'},fragment:{module,entryPoint:'fragment',targets:[{format}]}}),
    device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'frond'},fragment:{module,entryPoint:'reefShade',targets:[{format,blend:{color:{srcFactor:'one',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}}}]}}),
    device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'frond'},fragment:{module,entryPoint:'reefShadow',targets:[{format,blend}]}})
  ]);
  const flowsPromise=installOceanStudies(device,format,uniform,workShader,refresh).then(flows=>{
    if(current.fallback){flows.close();return flows}
    current.flows=flows;
    return flows;
  });
  const [pipesResult,flowsResult]=await Promise.allSettled([pipelinesPromise,flowsPromise]);
  if(current.fallback)return;
  if(pipesResult.status==='rejected'||flowsResult.status==='rejected'){
    if(flowsResult.status==='fulfilled')closeFlows();
    throw pipesResult.status==='rejected'?pipesResult.reason:flowsResult.reason;
  }
  const [shelves,manta,rayShadow,sky,flora,floraShadow]=pipesResult.value;
  const bindOne=pipeline=>device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniform}}]});
  const reefBind=bindOne(shelves),mantaBind=bindOne(manta),wingBind=bindOne(rayShadow);
  const bind=device.createBindGroup({layout:sky.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniform}}]});
  const sampler=device.createSampler({minFilter:'linear',magFilter:'linear',mipmapFilter:'linear'});
  const groups={},castGroups={};
  let failure;
  try{failure=await device.popErrorScope()}
  catch(error){if(current.fallback)return;closeFlows();throw error}
  if(current.fallback)return;
  if(failure){closeFlows();throw failure}
  const context=bg.getContext('webgpu');
  fit(bg);
  context.configure({device,format,alphaMode:'opaque'});
  const addReef=(name,image)=>{
    let cw=image.width,ch=image.height;
    const mips=5;
    const tex=device.createTexture({size:[cw,ch],format:'rgba8unorm',mipLevelCount:mips,usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT});
    for(let i=0;i<mips;i++){
      const level=document.createElement('canvas');level.width=cw;level.height=ch;
      level.getContext('2d').drawImage(image,0,0,cw,ch);
      device.queue.copyExternalImageToTexture({source:level},{texture:tex,mipLevel:i,premultipliedAlpha:true},[cw,ch]);
      image=level;cw=cw>>1;ch=ch>>1;
    }
    const view=tex.createView();
    groups[name]=device.createBindGroup({layout:flora.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniform}},{binding:1,resource:{buffer:parts}},{binding:2,resource:view},{binding:3,resource:sampler}]});
    castGroups[name]=device.createBindGroup({layout:floraShadow.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniform}},{binding:1,resource:{buffer:parts}},{binding:2,resource:view},{binding:3,resource:sampler}]});
  };
  let reefStarted=false;
  const startReef=()=>{
    if(reefStarted)return;
    reefStarted=true;
    streamReef((name,image)=>{
      if(current.fallback)return;
      addReef(name,image);
    });
  };
  let visible=false;
  const render=({phase,progress,yaw,tilt,wake,focus,ending,velocity,sceneDepth,chapter,departure,workflow})=>{
    if(departure>0)startReef();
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
      sprites.forEach(({name},i)=>{if(castGroups[name]){pass.setBindGroup(0,castGroups[name]);pass.draw(24*24*6,1,0,i)}});
      pass.setPipeline(flora);
      sprites.forEach(({name},i)=>{if(groups[name]){pass.setBindGroup(0,groups[name]);pass.draw(24*24*6,1,0,i)}});
    }
    if(departure<1){
      pass.setPipeline(shelves);pass.setBindGroup(0,reefBind);pass.draw(3);
      // castWing derives its 64x16 grid from the vertex ID; keep 9 shadow samples.
      pass.setPipeline(rayShadow);pass.setBindGroup(0,wingBind);pass.draw(6*64*16,9);
      pass.setPipeline(manta);pass.setBindGroup(0,mantaBind);
      pass.draw(6*2*64,5,0,1);pass.draw(6*192*64);
    }
    pass.end();
    current.flows.render(e,workflow);
    device.queue.submit([e.finish()]);
    if(!visible){
      visible=true;document.body.classList.remove('static-studies');bg.style.visibility='visible';under.style.visibility='hidden';bg.dataset.renderer='webgpu';
    }
  };
  if(current.fallback)return;
  current.gpu=render;
  refresh();
}

// Decode just the visible orientation's backdrops when WebGPU is unavailable.
export async function createOcean(requestFrame){
  refresh=requestFrame
  sizeScene()
  addEventListener('resize',()=>sizeScene())
  await prepareGPU().catch(fallbackOnly)
  let reefRequested=false
  return state=>{
    arrangement(state)
    if(current.gpu){current.gpu(state);return}
    if(!current.fallback)return
    ensurePlates(state.departure)
    if(state.departure>0&&!reefRequested){reefRequested=true;streamReef()}
    const format=current.plates;
    if(state.departure===0){
      if(stills.manta&&stills['caldera-'+format]){
        fallbackPaint(state);fallbackShown=true;
      }else clearFallback();
      return;
    }
    if(!stills[format+'-day']&&!stills[format+'-deep']){clearFallback();return}
    fallbackPaint(state);fallbackShown=true;
  }
}
