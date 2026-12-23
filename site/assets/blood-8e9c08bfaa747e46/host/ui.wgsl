// Shared by every pass. The 44-float layout is filled by ocean.js and scripts/og/og.html.
struct State {
  phase:f32, progress:f32, yaw:f32, tilt:f32,
  stirred:f32, pad0:f32, pad1:f32, aspect:f32,
  wake:array<vec4f,6>,
  focus:f32, ending:f32, velocity:f32, depth:f32,
  resolution:vec2f, chapter:f32, seed:f32, departure:f32
}
// A single light in viewport space for the water, reef, ray and smaller 3D scenes.
fn surfaceX() -> f32 {
  let y=world.depth;
  let t=world.phase*6.283185+.24*y;
  let side=mix(.208,.758,world.ending)+.031*sin(t)+.145*sin(.82*y)*(1.-world.ending);
  let crossfade=smoothstep(.23,.87,world.chapter)*(1.-smoothstep(6.1,7.,world.chapter));
  return mix(side,.5-.34*cos(world.chapter*3.14159265),crossfade);
}
fn opticalDepth()->f32{
  return smoothstep(.02,1.24,world.depth)*(1.-world.ending);
}
fn incoming(uv:vec2f)->vec3f{
  let x=uv.x+world.yaw*.02325;
  let y=uv.y+world.tilt*.02325+.043*world.velocity;
  return normalize(vec3f((surfaceX()-x)*min(world.aspect,1.95),.74+.34*y,.77+.095*opticalDepth()));
}
fn sunPool(uv:vec2f)->f32{
  let y=max(0.,uv.y+world.tilt*.02325+.043*world.velocity+.39*opticalDepth()+.06*world.ending);
  let d=(uv.x+world.yaw*.02325-surfaceX()-.23*y)/(.255+.54*y);
  return exp(-1.1025*d*d);
}
// The same refracted rays remain continuous across adjacent canvases.
fn lace(uv:vec2f)->f32{
  let t=world.phase*6.283185;
  let q=(uv+vec2f(world.yaw,world.tilt)*.02325)*vec2f(world.aspect,1.);
  let a=24.*q.x+17.*q.y+2.1*sin(q.y*14.+2.*t)+3.*t;
  let b=42.*q.y-13.*q.x+1.63*sin(22.*q.x-2.*t)-t*3.;
  let track=sin(a+1.27*cos(b))+cos(b+.75*sin(a))+sin(21.*q.x+29.*q.y+1.37*cos(b)+4.*t);
  return .42*exp(-2.1*track*track)+.58*exp(-65.*track*track);
}
// The Blood browser host binds its shared 16-byte uniforms and 80-byte
// instances. A grid cell uses the same six vertices as a UI rectangle.
struct Frame { size:vec2f, scale:f32, serial:u32 }
struct Instance {
  rect:vec4f, clip:vec4f, kind:u32, flags:u32, radii:vec2u,
  extra:vec2u, fill:vec2u, second:vec2u, shadow:vec2u
}
@group(0) @binding(0) var<uniform> frame:Frame;
@group(0) @binding(1) var<storage,read> items:array<Instance>;
@group(0) @binding(3) var<storage,read> clips:array<vec4f>;
var<private> world:State;

fn scene() {
  world.phase=bitcast<f32>(items[0].extra.x);
  world.departure=bitcast<f32>(items[0].extra.y);
  world.yaw=bitcast<f32>(items[0].second.x);
  world.tilt=bitcast<f32>(items[0].second.y);
  world.aspect=frame.size.x/frame.size.y;
  world.seed=96.72262;
  world.depth=bitcast<f32>(items[0].shadow.x)*.24;
}

// Adapted from site/assets/principles.wgsl. Preserve the projection,
// animated normals, anti-aliased eyespots and the shared incoming light.
const tau=6.2831853;
fn rot(a:f32)->mat2x2f{let c=cos(a);let s=sin(a);return mat2x2f(c,s,-s,c);}

struct Ray {
  @builtin(position) position:vec4f,
  @location(0) uv:vec2f,
  @location(1) coord:vec3f,
  @location(2) info:vec2f
}
// Layer zero forms the wing. Layers one to five form the separate tendrils.
fn wing(vertexID:u32,id:u32,cols:u32,rows:u32,metric:vec2f)->Ray{
  let cell=vertexID/6u;
  let corner=array(0u,1u,2u,2u,1u,3u)[vertexID%6u];
  let u=(f32(cell/rows+corner%2u)/f32(cols)-.5)*2.;
  let v=f32(cell%rows+corner/2u)/f32(rows);
  let t=tau*world.phase+.045*world.seed;
  var p:vec3f;
  if(id>0u){
    let i=f32(id)-3.;
    let x=.044*i*(1.-v)+.29*v*sin(v*5.+t*4.+i*.34);
    p=vec3f(x+u*(.017-.014*v),-.22-1.65*v+.012*i,.14*cos(v*7.+t*4.));
  } else {
    let wing=abs(u);
    let beat=t*6.+6.*wing-2.*v;
    let chord=pow(max(.001,1.-wing),1.22);
    let d=abs(wing-.13)*19.;
    let snout=.57-.43*wing+.19*exp(-(d*d));
    let swim=.25*wing*sin(beat)+.06*sin(13.*wing+t*4.)*v;
    p=vec3f(u*1.15,snout-v*(1.08*chord+.035)+swim,.48*wing*sin(beat-1.2)+.23*chord*sin(v*3.14));
  }
  let bank=rot(-.18+.15*sin(3.*t)+.15*world.yaw);
  let yz=rot(.27*cos(t*2.)+world.tilt*.5)*p.yz;
  let pos=bank*vec2f(p.x,yz.x)/(1.-yz.y*.36);
  let leave=smoothstep(0.,1.,world.departure);
  let anchor=vec2f(.06*world.yaw,.13+.028*sin(t*2.)-.11*world.tilt+leave*.18);
  let size=mix(.65,.635,smoothstep(1.,1.5,world.aspect));
  let travel=pos*size*(1.+.25*leave)/metric;
  return Ray(vec4f(anchor+travel,0.,1.),vec2f(u,v),p,vec2f(t,f32(id)));
}
// Same light equations as lighting.wgsl, with its frame-constant terms
// (ending, chapter and velocity are zero here) hoisted into the vertex stage.
fn mantaLight(uv:vec2f,surface:f32,optical:f32)->vec3f{
  let x=uv.x+world.yaw*.02325;
  let y=uv.y+world.tilt*.02325;
  return normalize(vec3f((surface-x)*min(world.aspect,1.95),.74+.34*y,.77+.095*optical));
}
fn mantaPool(uv:vec2f,surface:f32,optical:f32)->f32{
  let y=max(0.,uv.y+world.tilt*.02325+.39*optical);
  let d=(uv.x+world.yaw*.02325-surface-.23*y)/(.255+.54*y);
  return exp(-1.1025*d*d);
}
fn pow5(x:f32)->f32{let x2=x*x;return x2*x2*x;}
fn pow9(x:f32)->f32{let x2=x*x;let x4=x2*x2;return x4*x4*x;}
fn pow12(x:f32)->f32{let x2=x*x;let x4=x2*x2;return x4*x4*x4;}
fn shade(f:Ray,normal:vec3f,spot:f32,spotWidth:f32,wingWidth:f32,surface:f32,optical:f32,departure:f32)->vec4f{
  let a=abs(f.uv.x);
  let v=f.uv.y;
  let t=f.info.x;
  let pearl=vec3f(1.,.97,.83);
  let gold=vec3f(1.,.79,.37);
  let coral=vec3f(1.,.25,.16);
  let edge=mix(pearl,gold,smoothstep(.2,.9,a));
  if(f.info.y>.5){
    let pulse=.55+.45*cos(t*5.-v*16.+f.info.y*.65);
    let thread=mix(edge,coral,smoothstep(.48,.84,v));
    return vec4f(mix(thread,vec3f(1.),pulse*.65),(1.-v)*(.54+.46*pulse)*(1.-departure));
  }
  let core=vec3f(.98,.28,.27);
  let irisAA=1.-smoothstep(1.,3.14,spotWidth*120.);
  let ribAA=1.-smoothstep(1.,3.14,wingWidth*132.);
  let t2=t*2.;
  let shell=sin(a*34.-v*9.+2.*sin(4.*a+v*6.)+t2);
  let veins=pow12(max(0.,shell));
  let seaUV=f.position.xy/(frame.size*frame.scale);
  let L=mantaLight(seaUV,surface,optical);
  let lit=abs(dot(normal,L));
  let gleam=pow5(lit);
  let hue=.47+.31*sin(11.*a-5.*v+t2)+.22*cos(v*12.+t);
  let rim=pow9(1.-min(v,1.-v)*2.);
  var color=mix(core,edge,hue)*(.66+.4*abs(normal.z))+veins*.21+gleam*.42;
  color=mix(color,pearl,exp(-a*7.)*.93);
  let iris=.5+.5*cos(spot*120.-t*4.)*irisAA;
  let eyespot=mix(vec3f(.09,.028,.18),vec3f(.16,.98,.99),iris);
  color=mix(color,eyespot,1.-smoothstep(.114,.165,spot));
  let warm=smoothstep(.60,.91,a)*.92+smoothstep(.82,1.,v)*.38;
  color=mix(color,coral*(.87+.35*veins),min(1.,warm)*(.53+.31*rim));
  color+=pearl*rim*.74+pow12(max(0.,cos(a*132.+sin(17.*v))))*.18*v*ribAA;
  let dapple=lace(seaUV)*mantaPool(seaUV,surface,optical);
  color*=mix(vec3f(.82,.88,.973),vec3f(1.025,1.,1.),lit);
  color+=vec3f(.10,.119,.111)*dapple*(1.-smoothstep(.03,.32,1.-lit));
  return vec4f(color,(1.-departure));
}

struct Vertex {
  @builtin(position) position:vec4f,
  @location(0) uv:vec2f,
  @location(1) coord:vec3f,
  @location(2) info:vec2f,
  @location(3) @interpolate(flat) slot:u32,
  @location(4) @interpolate(flat) kind:u32,
  @location(5) @interpolate(flat) ink:vec4f,
  @location(6) @interpolate(flat) sceneA:vec4f,
  @location(7) @interpolate(flat) sceneB:vec4f
}

@vertex fn quad_vs(@builtin(vertex_index) vid:u32,@builtin(instance_index) ix:u32)->Vertex{
  let kind=items[ix].kind;
  var o:Vertex;
  o.slot=ix;
  o.kind=kind;
  if(kind>=10u && kind<=12u) {
    scene();
    let grid=items[ix].second;
    let cols=grid.x;
    let rows=grid.y;
    let count=cols*rows;
    let index=items[ix].extra.x;
    let layer=index/count;
    let cell=index%count;
    let fin=select(0u,layer+1u,kind==11u);
    let metric=vec2f(max(1.,world.aspect),max(1.,1./world.aspect));
    let ray=wing(cell*6u+vid,fin,cols,rows,metric);
    o.position=ray.position;
    o.uv=ray.uv;
    o.coord=ray.coord;
    o.info=ray.info;
    o.sceneA=vec4f(world.phase,world.departure,world.yaw,world.tilt);
    if(kind==10u){
      let L=incoming(vec2f(.5,.42));
      let phi=f32(layer)*2.39996;
      let offset=vec2f(cos(phi),sin(phi))*sqrt((f32(layer)+.5)/5.)*.057;
      let pos=o.position.xy*1.036+(-L.xy*.135+offset)/metric;
      o.position=vec4f(pos,0.,1.);
    } else {
      o.sceneB=vec4f(world.aspect,surfaceX(),opticalDepth(),0.);
    }
    return o;
  }
  let q=items[ix];
  // Canvas 2D draws these strips in place of the mesh.
  if(kind==5u || kind==7u || kind==9u){o.position=vec4f(2.,2.,0.,1.);return o;}
  let corner=array(0u,1u,2u,2u,1u,3u)[vid];
  let uv=vec2f(f32(corner%2u),f32(corner/2u));
  if(q.kind==17u){
    let arc=bitcast<vec2f>(q.extra);
    let angle=(arc.x+uv.x)*arc.y;
    let width=unpack2x16float(q.radii.x).x;
    let offset=(uv.y-.5)*(width+2./frame.scale);
    let pt=q.clip.xy+(q.clip.zw+offset)*vec2f(cos(angle),sin(angle));
    o.position=vec4f(pt/frame.size*vec2f(2.,-2.)+vec2f(-1.,1.),0.,1.);
    o.ink=vec4f(unpack2x16float(q.fill.x),unpack2x16float(q.fill.y));
    o.uv=vec2f(offset,width);
    return o;
  }
  let margin=select(.85/frame.scale,q.rect.w*1.24,q.kind==15u);
  var pos=q.rect.xy+uv*q.rect.zw+margin*(2.*uv-1.);
  if(q.kind==16u) {
    pos.x+=bitcast<vec2f>(q.extra).x*uv.y*frame.size.x;
    pos.x+=(uv.x-.5)*uv.y*q.rect.z*1.6;
  }
  o.position=vec4f(pos/frame.size*vec2f(2.,-2.)+vec2f(-1.,1.),0.,1.);
  o.uv=select((pos-q.rect.xy)/q.rect.zw,uv,q.kind==16u);
  o.ink=vec4f(unpack2x16float(q.fill.x),unpack2x16float(q.fill.y));
  o.info=bitcast<vec2f>(q.extra);
  return o;
}

fn cover(d:f32)->f32 {return clamp(.5-d*frame.scale,0.,1.);}

fn fish(uv:vec2f,info:vec2f,ink:vec4f,extent:f32)->vec4f{
  let p=(uv-.5)*vec2f(info.x,.40);
  let fin=p.y-.052*sin(info.y)*smoothstep(.16,.48,p.x);
  let belly=length(vec2f((p.x+.102)*.44,fin))-.16;
  let tail=max(abs(fin)-max(.0,(p.x-.13)*.49),p.x-.48);
  let shape=cover(min(belly,tail)*extent);
  let eye=length(p-vec2f(-.30,-.026));
  let shine=1.-smoothstep(.015,.032,abs(eye-.034));
  let scale=.88+.22*cos(15.*fin)+.022*sin(110.*p.x+sin(78.*fin));
  var col=ink.rgb*scale+vec3f(.24,.20,.094)*shine*ink.a;
  col*=mix(.036,1.,smoothstep(.024,.037,eye));
  return vec4f(col,ink.a)*shape;
}

@fragment fn quad_fs(v:Vertex)->@location(0) vec4f{
  // Derivatives must run in uniform control flow, before the kind dispatch.
  let duv=fwidth(v.uv);
  let spot=length((vec2f(abs(v.uv.x),v.uv.y)-vec2f(.46,.42))*vec2f(1.,.52));
  let spotWidth=fwidth(spot);
  let wingNormal=cross(dpdx(v.coord),dpdy(v.coord));
  let k=v.kind;
  if(k==10u){
    let edge=smoothstep(0.,.15,min(v.uv.y,1.-v.uv.y));
    return vec4f(0.,0.,0.,edge*.123*(1.-v.sceneA.y));
  }
  if(k==11u || k==12u) {
    let normal=normalize(wingNormal);
    world.phase=v.sceneA.x;
    world.yaw=v.sceneA.z;
    world.tilt=v.sceneA.w;
    world.aspect=v.sceneB.x;
    let f=Ray(v.position,v.uv,v.coord,v.info);
    let c=shade(f,normal,spot,spotWidth,duv.x,v.sceneB.y,v.sceneB.z,v.sceneA.y);
    let dist=min(v.uv.y,1.-v.uv.y);
    let aa=clamp(dist/max(duv.y,.00001)+.28,0.,1.);
    let release=.48-.24*abs(v.uv.x)+.07*sin(v.uv.y*9.+5.*v.uv.x);
    let alpha=c.a*aa*(1.-smoothstep(release,release+.24,v.sceneA.y));
    return vec4f(pow(clamp(c.rgb*alpha,vec3f(0.),vec3f(1.)),vec3f(2.2)),alpha);
  }
  if(k==18u) {
    let q=items[v.slot];
    return water(v.position.xy/(frame.size*frame.scale),v.info.x,bitcast<vec2f>(q.second),frame.size.x/frame.size.y);
  }
  if(k==16u) {
    let fade=1.-v.uv.y;
    let x=2.*v.uv.x-1.;
    let a=fade*fade*(1.-x*x)*v.ink.a;
    return vec4f(v.ink.rgb*a*fade*fade*(1.-x*x),a);
  }
  if(k==13u) {
    let q=items[v.slot];
    return fish(v.uv,v.info,v.ink,q.rect.z);
  }
  if(k==17u){
    let a=cover(abs(v.uv.x)-v.uv.y*.5);
    return vec4f(v.ink.rgb*v.ink.a*a*a,v.ink.a*a);
  }
  if(k==14u){
    let q=items[v.slot];
    let rgb=vec4f(unpack2x16float(q.second.x),unpack2x16float(q.second.y));
    let d=abs(length(v.uv-.5)-.5)*min(q.rect.z,q.rect.w);
    let mask=cover(d-unpack2x16float(q.extra.x).x*.5);
    return vec4f(rgb.rgb*rgb.a*mask*mask,rgb.a*mask);
  }
  if(k==15u){
    let q=items[v.slot];
    let u=2.*length(v.uv-.5);
    let core=cover((u-1.)*q.rect.w*.5);
    let a=max(core,.21*exp(-.32*u*u));
    return vec4f(v.ink.rgb*v.ink.a*a*a,v.ink.a*a);
  }
  let q=items[v.slot];
  let p=v.position.xy/frame.scale;
  var clip=q.clip;
  if((q.flags&32u)!=0u){clip=clips[(q.flags>>16u)*2u];}
  if(clip.z>0. && (any(p<clip.xy)||any(p>=clip.xy+clip.zw))){discard;}
  let r=unpack2x16float(q.radii.x).x;
  var d=0.;
  if(k==8u) {
    let ab=bitcast<vec2f>(q.second)-v.info;
    let ap=p-v.info;
    d=length(ap-ab*clamp(dot(ap,ab)/max(.00001,dot(ab,ab)),0.,1.))-r;
  } else {
    let halfSize=q.rect.zw*.5;
    let corner=abs(p-q.rect.xy-halfSize)-halfSize+r;
    d=length(max(corner,vec2f(0.)))+min(max(corner.x,corner.y),0.)-r;
  }
  let a=cover(d);
  return vec4f(v.ink.rgb*v.ink.a*a*a,v.ink.a*a);
}

// Refract the bright patch above the reef, blending the moving surface
// into the matching production water pass at the sides and at depth.
// The noise and wave equations are from site/assets/ocean.wgsl.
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
fn water(uv:vec2f,phase:f32,gaze:vec2f,aspect:f32)->vec4f {
  let clock=phase*tau;
  let sun=.208+.031*sin(clock);
  let ray=uv+gaze*.02325;
  let pool=(ray.x-sun-.23*ray.y)/(.255+ray.y*.54);
  let light=pulse(pool*1.05);
  let shaft=(ray.x-sun)/(.4+ray.y*.86);
  let caustic=n2(vec2f(shaft*6.2,2.46+.56*sin(clock*2.)))+.53*n2(vec2f(shaft*21.3+sin(clock),5.+.65*cos(clock)))+.21*n2(vec2f(shaft*64.6,1.87+.52*sin(clock)));
  let beam=(.20+.80*pow(sat(caustic*.86),3.1))*light*exp(-ray.y*2.3);
  let rip=ray.y+.022*(fb(ray*vec2f(17.,45.)+sin(clock))-.4);
  let pos=vec2f((ray.x-sun)*aspect*.86,.52)/max(.042,.32-rip);
  let wave=waves(pos*2.64,clock);
  let aqua=vec3f(.018,.71,.7);
  var color=mix(vec3f(.006,.036,.099),vec3f(.012,.29,.48),exp(-ray.y*2.7));
  color+=aqua*(.21+.69*light)*exp(-3.68*ray.y);
  color+=vec3f(.28,.83,.84)*beam*1.18;
  color+=vec3f(.47,.79,.96)*pulse((ray.x-sun)*5.1)*exp(-ray.y*9.);
  let sparkle=vec3f(.65,.96,1.)*wave*1.85*(.28+.72*light);
  color=mix(color,color*(.28+.39*wave)+sparkle*.85,1.-smoothstep(.015,.247,rip));
  color+=vec3f(.16,.76,.83)*.26*beam;
  let nav=1.-smoothstep(.05,.19,uv.y);
  let text=smoothstep(.057,.255,uv.y)*(1.-smoothstep(.14,.46,abs(uv.x-.5)));
  color*=(1.-.78*nav)*(1.-.70*text);
  let a=(1.-smoothstep(.44,.68,uv.x))*(1.-smoothstep(.12,.223,uv.y));
  let lit=clamp(color,vec3f(0.),vec3f(1.));
  return vec4f(pow(lit*a,vec3f(2.2)),a);
}
