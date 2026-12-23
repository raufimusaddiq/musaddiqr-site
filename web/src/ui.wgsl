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
  let first=items[0];
  let time=bitcast<vec2f>(first.extra);
  let gaze=bitcast<vec2f>(first.second);
  world.phase=time.x;
  world.departure=time.y;
  world.yaw=gaze.x;
  world.tilt=gaze.y;
  world.aspect=frame.size.x/frame.size.y;
  world.resolution=frame.size*frame.scale;
  world.seed=96.72262;
  world.depth=bitcast<vec2f>(first.shadow).x*.24;
}

// Adapted from site/assets/principles.wgsl. Preserve the projection,
// animated normals, anti-aliased eyespots and the shared incoming light.
const tau=6.2831853;
fn rot(a:f32)->mat2x2f{return mat2x2f(cos(a),sin(a),-sin(a),cos(a));}

struct Ray {
  @builtin(position) position:vec4f,
  @location(0) uv:vec2f,
  @location(1) coord:vec3f,
  @location(2) info:vec2f
}
// Layer zero forms the wing. Layers one to five form the separate tendrils.
fn wing(vertexID:u32,id:u32,cols:u32,rows:u32)->Ray{
  let cell=vertexID/6u;
  let corner=array(0u,1u,2u,2u,1u,3u)[vertexID%6u];
  let u=(f32(cell/rows+corner%2u)/f32(cols)-.5)*2.;
  let v=f32(cell%rows+corner/2u)/f32(rows);
  let wing=abs(u);
  let t=tau*world.phase+.045*world.seed;
  let beat=t*6.+6.*wing-2.*v;
  let chord=pow(max(.001,1.-wing),1.22);
  let snout=.57-.43*wing+.19*exp(-pow(abs(wing-.13)*19.,2.));
  let swim=.25*wing*sin(beat)+.06*sin(13.*wing+t*4.)*v;
  var p=vec3f(u*1.15,snout-v*(1.08*chord+.035)+swim,.48*wing*sin(beat-1.2)+.23*chord*sin(v*3.14));
  if(id>0u){
    let i=f32(id)-3.;
    let x=.044*i*(1.-v)+.29*v*sin(v*5.+t*4.+i*.34);
    p=vec3f(x+u*(.017-.014*v),-.22-1.65*v+.012*i,.14*cos(v*7.+t*4.));
  }
  let bank=rot(-.18+.15*sin(3.*t)+.15*world.yaw);
  let yz=rot(.27*cos(t*2.)+world.tilt*.5)*p.yz;
  let pos=bank*vec2f(p.x,yz.x)/(1.-yz.y*.36);
  let metric=vec2f(max(1.,world.aspect),max(1.,1./world.aspect));
  let leave=smoothstep(0.,1.,world.departure);
  let anchor=vec2f(.06*world.yaw,.13+.028*sin(t*2.)-.11*world.tilt+leave*.18);
  let size=mix(.65,.635,smoothstep(1.,1.5,world.aspect));
  let travel=pos*size*(1.+.25*leave)/metric;
  return Ray(vec4f(anchor+travel,0.,1.),vec2f(u,v),p,vec2f(t,f32(id)));
}
fn shade(f:Ray,normal:vec3f,spotWidth:f32,wingWidth:f32)->vec4f{
  let a=abs(f.uv.x);
  let v=f.uv.y;
  let t=f.info.x;
  let spot=length((vec2f(a,v)-vec2f(.46,.42))*vec2f(1.,.52));
  let irisAA=1.-smoothstep(1.,3.14,spotWidth*120.);
  let ribAA=1.-smoothstep(1.,3.14,wingWidth*132.);
  let pearl=vec3f(1.,.97,.83);
  let gold=vec3f(1.,.79,.37);
  let coral=vec3f(1.,.25,.16);
  let edge=mix(pearl,gold,smoothstep(.2,.9,a));
  let core=vec3f(.98,.28,.27);
  if(f.info.y>.5){
    let pulse=.55+.45*cos(t*5.-v*16.+f.info.y*.65);
    let thread=mix(edge,coral,smoothstep(.48,.84,v));
    return vec4f(mix(thread,vec3f(1.),pulse*.65),(1.-v)*(.54+.46*pulse)*(1.-world.departure));
  }
  let shell=sin(a*34.-v*9.+2.*sin(4.*a+v*6.)+t*2.);
  let veins=pow(max(0.,shell),12.);
  let seaUV=f.position.xy/world.resolution;
  let L=incoming(seaUV);
  let gleam=pow(abs(dot(normal,L)),5.);
  let hue=.47+.31*sin(11.*a-5.*v+t*2.)+.22*cos(v*12.+t);
  let rim=pow(1.-min(v,1.-v)*2.,9.);
  var color=mix(core,edge,hue)*(.66+.4*abs(normal.z))+veins*.21+gleam*.42;
  color=mix(color,pearl,exp(-a*7.)*.93);
  let iris=.5+.5*cos(spot*120.-t*4.)*irisAA;
  let eyespot=mix(vec3f(.09,.028,.18),vec3f(.16,.98,.99),iris);
  color=mix(color,eyespot,1.-smoothstep(.114,.165,spot));
  let warm=smoothstep(.60,.91,a)*.92+smoothstep(.82,1.,v)*.38;
  color=mix(color,coral*(.87+.35*veins),min(1.,warm)*(.53+.31*rim));
  color+=pearl*rim*.74+pow(max(0.,cos(a*132.+sin(17.*v))),12.)*.18*v*ribAA;
  let lit=abs(dot(normal,L));
  let dapple=lace(seaUV)*sunPool(seaUV);
  color*=mix(vec3f(.82,.88,.973),vec3f(1.025,1.,1.),lit);
  color+=vec3f(.10,.119,.111)*dapple*(1.-smoothstep(.03,.32,1.-lit));
  return vec4f(color,(1.-world.departure));

}

struct Vertex {
  @builtin(position) position:vec4f,
  @location(0) uv:vec2f,
  @location(1) coord:vec3f,
  @location(2) info:vec2f,
  @location(3) @interpolate(flat) slot:u32,
  @location(4) @interpolate(flat) kind:u32,
  @location(5) @interpolate(flat) ink:vec4f
}

@vertex fn quad_vs(@builtin(vertex_index) vid:u32,@builtin(instance_index) ix:u32)->Vertex{
  let q=items[ix];
  var o:Vertex;
  o.slot=ix;
  o.kind=q.kind;
  if(q.kind>=10u && q.kind<=12u) {
    scene();
    let cols=q.second.x;
    let rows=q.second.y;
    let count=cols*rows;
    let layer=q.extra.x/count;
    let cell=q.extra.x%count;
    let fin=select(0u,layer+1u,q.kind==11u);
    let ray=wing(cell*6u+vid,fin,cols,rows);
    o.position=ray.position;
    o.uv=ray.uv;
    o.coord=ray.coord;
    o.info=ray.info;
    if(q.kind==10u){
      let L=incoming(vec2f(.5,.42));
      let phi=f32(layer)*2.39996;
      let offset=vec2f(cos(phi),sin(phi))*sqrt((f32(layer)+.5)/5.)*.057;
      let metric=vec2f(max(1.,world.aspect),max(1.,1./world.aspect));
      let pos=o.position.xy*1.036+(-L.xy*.135+offset)/metric;
      o.position=vec4f(pos,0.,1.);
    }
    return o;
  }
  // Canvas 2D draws these strips in place of the mesh.
  if(q.kind==5u || q.kind==7u || q.kind==9u){o.position=vec4f(2.,2.,0.,1.);return o;}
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
  let duv=fwidth(v.uv);
  let spotWidth=fwidth(length((abs(v.uv)-vec2f(.46,.42))*vec2f(1.,.52)));
  let normal=cross(dpdx(v.coord),dpdy(v.coord));
  let k=v.kind;
  let q=items[v.slot];
  if(k==10u){
    let edge=smoothstep(0.,.15,min(v.uv.y,1.-v.uv.y));
    return vec4f(0.,0.,0.,edge*.123*(1.-bitcast<vec2f>(items[0].extra).y));
  }
  if(k==11u || k==12u) {
    scene();
    let f=Ray(v.position,v.uv,v.coord,v.info);
    let c=shade(f,normalize(normal),spotWidth,duv.x);
    let dist=min(v.uv.y,1.-v.uv.y);
    let aa=clamp(dist/max(duv.y,.00001)+.28,0.,1.);
    let release=.48-.24*abs(v.uv.x)+.07*sin(v.uv.y*9.+5.*v.uv.x);
    let alpha=c.a*aa*(1.-smoothstep(release,release+.24,world.departure));
    return vec4f(pow(clamp(c.rgb*alpha,vec3f(0.),vec3f(1.)),vec3f(2.2)),alpha);
  }
  if(k==18u) {
    return water(v.position.xy/(frame.size*frame.scale),v.info.x,bitcast<vec2f>(q.second),frame.size.x/frame.size.y);
  }
  if(k==16u) {
    let fade=1.-v.uv.y;
    let x=2.*v.uv.x-1.;
    let a=fade*fade*(1.-x*x)*v.ink.a;
    return vec4f(vec3f(.21,.69,1.)*a*a,a);
  }
  if(k==13u) {return fish(v.uv,v.info,v.ink,q.rect.z);}
  if(k==17u){
    let a=cover(abs(v.uv.x)-v.uv.y*.5);
    return vec4f(v.ink.rgb*v.ink.a*a*a,v.ink.a*a);
  }
  if(k==14u){
    let rgb=vec4f(unpack2x16float(q.second.x),unpack2x16float(q.second.y));
    let d=abs(length(v.uv-.5)-.5)*min(q.rect.z,q.rect.w);
    let mask=cover(d-unpack2x16float(q.extra.x).x*.5);
    return vec4f(rgb.rgb*rgb.a*mask*mask,rgb.a*mask);
  }
  if(k==15u){
    let u=2.*length(v.uv-.5);
    let core=cover((u-1.)*q.rect.w*.5);
    let a=max(core,.21*exp(-.32*u*u));
    return vec4f(v.ink.rgb*v.ink.a*a*a,v.ink.a*a);
  }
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
