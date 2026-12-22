@group(0) @binding(0) var<uniform> world:State;

@vertex fn vertex(@builtin(vertex_index) id:u32) -> @builtin(position) vec4f {
  let corners=array(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
  return vec4f(corners[id],0,1);
}
fn rotate(a:f32)->mat2x2f{return mat2x2f(cos(a),sin(a),-sin(a),cos(a));}
fn hash(p:vec2f)->f32 {
  var p3=fract(p.xyx*vec3f(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
fn n2(p:vec2f)->f32{
  let i=floor(p);
  let f=fract(p);
  let u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2f(1,0)),u.x),mix(hash(i+vec2f(0,1)),hash(i+vec2f(1,1)),u.x),u.y);
}
fn fb(p:vec2f)->f32{
  let m=mat2x2f(1.62,1.23,-1.23,1.62);
  var s=p;
  var g=0.;
  var a=.535;
  for(var i=0;i<4;i++){
    g+=a*n2(s);
    s=m*s+vec2f(13.731,2.427);
    a*=.5;
  }
  return g;
}
fn sat(x:f32)->f32{return clamp(x,0.,1.);}
fn pulse(x:f32)->f32{return exp(-x*x);}
fn waves(p:vec2f,t:f32)->f32{
  let q=p+vec2f(1.46*fb(p*.67+vec2f(.6*cos(t),.4*sin(t))),1.42*fb(p*.82-vec2f(.45*sin(t),.6*cos(t))));
  let h=fb(q+vec2f(.14*cos(2.*t),.15*sin(t*2.)));
  return .30*h+.34*pulse((h-.54)*8.)+.56*pulse((h-.54)*28.);
}
fn dust(p:vec2f,r:f32)->f32{
  let a=floor(p);
  let q=fract(p)-.18-.64*vec2f(hash(a),hash(a+17.));
  let dist=length(q);
  let b=hash(a-7.);
  let d=dist/(r*(.34+.68*b));
  return (exp(-d*d)+.108*exp(-.11*d*d))*b*b;
}
fn shoal(p:vec2f, t:f32, base:f32)->f32{
  let s=p*vec2f(1.,2.3);
  let id=floor(s);
  let u=hash(id+11.);
  let v=hash(id+1.);
  let q=(fract(s)-vec2f(.29+.43*u,.29+.43*v))*vec2f(1.,1./2.3);
  let tilt=sin(u*8.+t*4.)*.24+base;
  let st=rotate(tilt)*q/(.45+.82*v);
  let x=st.x;
  let y=st.y+.014*sin(18.*x+11.*t+u*31.);
  let fin=step(-.185,x)*step(x,-.07)*step(abs(y),(-x-.06)*.52);
  let scale=length(vec2f(x*6.2,y*29.));
  let body=1.-smoothstep(.6,1.23,scale);
  return max(body,fin)*step(.21,u);
}
@fragment fn fragment(@builtin(position) px:vec4f)->@location(0) vec4f{
  let uv=px.xy/world.resolution;
  let metric=vec2f(world.aspect,1.);
  let ratio=vec2f(max(1.,world.aspect),max(1.,1./world.aspect));
  let screen=(uv-.5)*vec2f(2.,-2.);
  let p=screen*ratio;
  let t=world.phase*6.283185;
  var flow=vec2f(0.);
  if(world.stirred>0.){
    for(var i=0;i<6;i++){
      let w=world.wake[i];
      let d=p-w.xy;
      flow+=exp(-dot(d,d)*3.8)*(w.zw+vec2f(-d.y,d.x)*length(w.zw)*2.);
    }
  }
  let mobile=1.-smoothstep(.64,1.16,world.aspect);
  let read=world.focus*(1.-world.ending);
  let rise=world.ending;
  let dive=sin(world.progress*3.14159);
  let travel=world.depth;
  let depth=opticalDepth();
  let timer=t+.24*travel;
  let accel=.043*world.velocity;
  let gaze=vec2f(world.yaw,world.tilt)*.093;
  let wake=flow/ratio*vec2f(-.42,.42);
  let ray=uv+wake+gaze*.25+vec2f(0.,accel);
  let accents=array(vec3f(.07,.82,.87),vec3f(1.,.46,.16),vec3f(.98,.78,.46),vec3f(.12,.58,1.),vec3f(.80,1.,.06),
    vec3f(.16,1.,.7),vec3f(1.,.22,.52),vec3f(.07,.82,.87));
  let index=min(6u,u32(world.chapter));
  let accent=mix(accents[index],accents[index+1u],smoothstep(.2,.8,fract(world.chapter)));
  let gallery=smoothstep(.0,.8,world.chapter)*(1.-smoothstep(6.1,7.,world.chapter));
  let sun=surfaceX();
  let sy=ray.y+.39*depth+.06*rise;
  let focus=(ray.x-sun-.23*sy)/(.255+sy*.54);
  let shaft=(ray.x-sun)/(.4+sy*.86);
  let light=pulse(focus*1.05);
  let caustic=n2(vec2f(shaft*6.2,2.46+.56*sin(timer*2.)))+.53*n2(vec2f(shaft*21.3+sin(timer),5.+.65*cos(timer)))+.21*n2(vec2f(shaft*64.6,1.87+.52*sin(timer)));
  let beams=(.20+.80*pow(sat(caustic*.86),3.1))*light*exp(-sy*2.3);
  let ink=vec3f(.006,.036,.099);
  let blue=vec3f(.012,.29,.48);
  let aqua=vec3f(.018,.71,.7);
  let beamColor=mix(vec3f(.16,.76,.83),accent,.83*gallery);
  let dither=fract(52.982*fract(dot(floor(px.xy),vec2f(.06711056,.00583715))))-.5;
  var col=vec3f(0.);
  let low=uv+gaze*1.53+wake*1.04;
  let cliffx=low.x+.096*sin(travel*.87)+.025*sin(travel*2.2);
  let ridge=.98+.16*sin(cliffx*4.+.15)-.47*smoothstep(.65,1.12,cliffx)-.21*smoothstep(.7,1.,1.-cliffx)-.22*dive+.12*rise;
  var cliffHit=false;
  // .137 conservatively exceeds the positive rocky/sand detail terms.
  if(low.y>ridge-.137){
    let rocky=fb(vec2f(cliffx*14.65,low.y*6.3));
    let sand=fb(vec2f(cliffx*86.,low.y*55.84));
    let d=low.y-ridge+.152*(rocky-.4)+.095*(sand-.53);
    if(d>0.){
      let edge=exp(-d*22.);
      let n=fb(vec2f(cliffx*30.,low.y*33.));
      let c=vec3f(.003,.012,.023)+beamColor*(.01+.13*edge)*n*n*2.;
      col=c+vec3f(.002,.029,.049)*(.6+edge)*rocky;
      let sparkle=dust(low*metric*91.,.17);
      col+=sparkle*beamColor*sat(.66+rocky)*(.11+.63*read)*edge;
      cliffHit=true;
    }
  }
  if(!cliffHit){
    let hall=ray+vec2f(.03*sin(timer)+travel*.033,0.);
    var mountainHit=false;
    if(ray.y>-.1){
      // Front-to-back layers: nearest first, exit on the first hit.
      for(var i=0;i<5;i++){
        let j=4.-f32(i);
        let z=j*.25;
        let u=(uv+gaze*(.41+.96*z)+wake*(.46+.52*z));
        let x=(u.x-.5)*mix(1.,.69,mobile)+.5+.04*sin(travel*.42)*z+.038*travel*(.44+z*1.23);
        let side=select(1.,-1.,i%2==1);
        let xx=(x-.5)*side+.5;
        let panning=sin(travel*.78+j*1.57);
        let peak=smoothstep(.53,1.04,xx)*(.27+.29*z)*(.74+.35*panning);
        let stack= .32*pulse((xx-.891-.12*panning)*13.) + .15*pulse((xx-.68)*20.);
        let mountain=peak+.44*stack;
        let rayY=u.y+accel*(1.+z);
        // 1.004 conservatively bounds fb() from above (max 1.003125).
        let ledgeMin=.712+.091*j-.45*(1.004-.46)-.132*(1.004-.5)-mountain;
        let heightMin=ledgeMin-(.1+.195*z)*dive+.017*depth-.08*read-.056*rise;
        if(rayY<heightMin-.020){continue;}
        let m=vec2f(x*(4.4+j*.36),j*8.87+.98);
        let shape=fb(m);
        let rough=fb(m*7.);
        let ledge=.712+.091*j-.45*(shape-.46)-.132*(rough-.5)-mountain;
        let height=ledge-(.1+.195*z)*dive+.017*depth+.08*sin(travel*.76+j*1.3)*read-.056*rise;
        if(rayY<height-.020){continue;}
        let fine=fb(vec2f(x*166.,u.y*59.+8.*j));
        let d=u.y-height+.036*(fine-.5)+accel*(1.+z);
        if(d>0.){
          let rock=fb(vec2f(x*25.+j*126.,u.y*11.));
          let shade=.37+.63*sat(.69*rough+.83*rock-.3);
          let dark=vec3f(.004,.023,.051);
          let mist=vec3f(.01,.31,.46);
          let mass=mix(mist,dark,pow(z,.63))*(.53+.47*light);
          let haze=vec3f(.02,.24,.38)*sat(1.-z*1.4)*exp(-d*4.);
          let cliff=mix(vec3f(.01,.17,.26),beamColor,.38*gallery);
          let rim=(.025+.2*light)*exp(-d*30.)*sat(fine*1.61);
          col=(mass*shade+haze+cliff*rim)*(.57+.66*fine);
          col+=cliff*.081*(.44+rock)*exp(-d*3.2);
          mountainHit=true;
          break;
        }
      }
    }
    if(!mountainHit){
      var water=mix(ink,blue,exp(-sy*2.7));
      water+=aqua*(.21+.69*light)*exp(-3.68*sy);
      water+=vec3f(.28,.83,.84)*beams*1.18;
      water+=vec3f(.47,.79,.96)*pulse((ray.x-sun)*5.1)*exp(-sy*9.);
      var rip=sy; if(sy<.35){rip+=.022*(fb(ray*vec2f(17.,45.)+sin(timer))-.4);}
      if(rip<.247){
        let v=max(.042,.32-rip);
        let pos=vec2f((ray.x-sun)*metric.x*.86,.52)/v;
        let wave=waves(pos*2.64, timer);
        let gleam=(.28+.72*pulse(focus*1.05));
        let see=1.-smoothstep(.015,.247,rip);
        let sparkle=vec3f(.65,.96,1.)*wave*1.85*gleam;
        water=mix(water,water*(.28+.39*wave)+sparkle*.85,see);
      }
      col=mix(water,water*.42+beamColor*(.17*light+.81*beams)*exp(-sy*1.5),gallery)+beamColor*(.26*beams+.19*read*light)+vec3f(.03,.17,.28)*pulse((ray.y-.69+depth*.12)*4.3)*(.29+.71*light);
    }
    let floorH=.82+.043*sin(hall.x*5.44+travel*.35)+.055*(hall.x-.48)-.086*dive+.28*read;
    let under=uv.y+gaze.y+wake.y-floorH;
    if(under>0.){
      let floorP=vec2f((hall.x-.3)*metric.x*1.5,.63)/(under+.11);
      let rayMask=pulse((hall.x-.44)*3.2);
      let sand=waves(floorP*1.6, timer);
      let s=mix(vec3f(.007,.06,.103),vec3f(.037,.43,.56),.83*rayMask)*(.55+.71*sand);
      col=mix(col,s,smoothstep(.0,.085,under)*(.71+.24*light));
    }
  }
  for(var i=0;i<2;i++){
    let j=f32(i);
    let v=select(vec2f(.753,.315),vec2f(.064,.314),i==1);
    let centre=v+vec2f(.126*sin(timer+j*2.4)-travel*.017,.051*cos(2.*timer+j*2.3)-.17*dive+.07*rise);
    let r=(uv+gaze*(.38+.62*j)+wake*.6-centre)*metric;
    let local=rotate(-.26+j*.54)*r;
    let dist=length(local*vec2f(4.86+1.45*j,17.2)+vec2f(0.,.31*sin(local.x*16.)));
    if(dist<1.18){
      let fish=shoal(local*(23.+j*13.),t,.17);
      col=mix(col,ink,(1.-smoothstep(.67,1.15,dist))*fish*.68);
    }
  }
  let plankton=(uv+gaze*.66+wake*.6)*metric;
  let flake=dust((plankton+vec2f(.012*cos(timer)+.048*travel,.018*sin(timer)+.021*travel))*23.,.032);
  let mote=dust((plankton+vec2f(.009*sin(timer),.025*cos(timer)+.1*travel))*8.7,.026);
  col+=mix(vec3f(.72,.96,.97),accent,.75*gallery)*(.52*flake+.50*mote)*(.25+.75*light+.25*read);
  let text=smoothstep(.057,.255,uv.y)*(1.-smoothstep(.63,.95,uv.y))*(1.-smoothstep(.14,.46,abs(uv.x-.5)));
  let nav=world.departure*(1.-world.focus)*(1.-smoothstep(.05,.19,uv.y));
  let hero=1.-world.departure*.70*text*(1.-dive);
  let about=rise*mobile*(1.-smoothstep(.065,.22,uv.y));
  let shade=(1.-.78*nav)*(1.-.84*about)*(1.-.3*world.departure*smoothstep(.8,1.,uv.y));
  let dim=mix(1.,.45+.28*abs(screen.y),read);
  col*=hero*shade*dim;
  col+=dither*(.014+.039*min(1.,length(col)));
  return vec4f(col,1.);
}
struct ReefPart {
  pose:vec4f,
  light:vec4f,
  kind:vec4f
}
@group(0) @binding(1) var<storage,read> items:array<ReefPart>;
@group(0) @binding(2) var colony:texture_2d<f32>;
@group(0) @binding(3) var linearSampler:sampler;
struct Branch {
  @builtin(position) position:vec4f,
  @location(0) uv:vec2f,
  @location(1) screen:vec2f,
  @location(2) @interpolate(flat) index:u32
}
@vertex fn frond(@builtin(vertex_index) vid:u32,@builtin(instance_index) idx:u32)->Branch {
  let part=items[idx];
  let cell=vid/6u;
  let corner=array(vec2f(0,0),vec2f(1,0),vec2f(0,1),vec2f(0,1),vec2f(1,0),vec2f(1,1))[vid%6u];
  let uv=(vec2f(f32(cell%24u),f32(cell/24u))+corner)/24.;
  var q=uv;
  let t=world.phase*6.283185;
  let f=part.kind.x;
  let a=part.kind.y;
  let sway=part.kind.z;
  let theta=part.light.w;
  if(f<.5){
    let h=1.-q.y;
    q.x+=sway*h*h*(.014*sin(3.*t+a+4.*h)+.006*sin(4.*t+q.x*7.+3.*q.y));
    q.y+=sway*.005*h*cos(2.*t+6.*q.x+a);
  }else{
    q.y+=.068*pow(1.-q.x,3.)*sin(28.*t+q.x*6.+a);
    q.x+=.059*(1.-q.x)*sin(28.*t+a);
  }
  let base=part.pose.xy;
  let d=(q-vec2f(.5,1.))*part.pose.zw;
  let metric=vec2f(world.aspect,1.);
  var pos=base+rotate(theta)*(d*metric)/metric;
  if(world.stirred>.5){
    let w=world.wake[0];
    let m=(pos-.5)*vec2f(2.,-2.)*vec2f(max(1.,world.aspect),max(1.,1./world.aspect))-w.xy;
    pos+=.23*exp(-4.*dot(m,m))*w.zw*vec2f(1.,-1.)*(1.-q.y);
  }
  return Branch(vec4f((pos-.5)*vec2f(2.,-2.),0.,1.),uv,pos,idx);
}
@fragment fn reefShade(v:Branch)->@location(0) vec4f {
  let c=textureSample(colony,linearSampler,v.uv);
  if(c.a==0.){return vec4f(0.);}
  let part=items[v.index];
  let t=world.phase*6.283185;
  let pos=v.screen;
  let depth=opticalDepth();
  let ray=sunPool(pos);
  let glints=lace(pos);
  let caustic=glints*(.132+.26*ray)*(1.-.72*depth);
  let ambient=vec3f(.82,.939,1.027);
  let sun=vec3f(.82,1.,1.04);
  let through=1.-smoothstep(.83,1.,pos.y)*.81;
  let lum=dot(c.rgb,vec3f(.24,.58,.18));
  let radiance=c.rgb*part.light.x*(ambient+sun*(caustic+.19*ray));
  let shaded=radiance+sun*lum*caustic*.16;
  let trans=mix(shaded,vec3f(.018,.18,.25)*c.a,part.light.y);
  let opacity=part.light.z;
  return vec4f(trans*opacity*mix(through,1.,part.kind.x),c.a*opacity);
}

@fragment fn reefShadow(v:Branch)->@location(0) vec4f{
  let part=items[v.index];
  let l=incoming(part.pose.xy-vec2f(0.,part.pose.w*.52));
  let across=vec2f(l.x,-l.y);
  let offset=across*vec2f(sign(part.pose.z),1.)*mix(.047,.112,part.kind.x);
  let sampleAt=v.uv+offset;
  let opacity=textureSampleLevel(colony,linearSampler,sampleAt,mix(3.91,3.,part.kind.x)).a;
  let boundary=min(min(v.uv.x,v.uv.y),min(1.-v.uv.x,1.-v.uv.y));
  let edge=smoothstep(.0,.055,boundary);
  let shade=part.light.z*opacity*edge*(.20+.16*sunPool(v.screen))*(1.-.59*part.light.y);
  return vec4f(.002,.026,.046,shade);
}
