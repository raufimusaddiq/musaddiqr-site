@group(0) @binding(0) var<uniform> world:State;

const tau=6.2831853;
fn rot(a:f32)->mat2x2f{return mat2x2f(cos(a),sin(a),-sin(a),cos(a));}

struct Ray {
  @builtin(position) position:vec4f,
  @location(0) uv:vec2f,
  @location(1) coord:vec3f,
  @location(2) info:vec2f
}
// Instance 0 is the wing on a 192 by 64 grid; castWing uses 64 by 16.
// Instances 1-5 are the tendrils, each a 2 by 64 strip drawn behind the wing.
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
  let anchor=vec2f(.06*world.yaw,.13+.028*sin(t*2.)-.11*world.tilt+leave*1.7);
  let size=mix(.65,.635,smoothstep(1.,1.5,world.aspect));
  let travel=pos*size*(1.+.45*leave)/metric;
  return Ray(vec4f(anchor+travel,0.,1.),vec2f(u,v),p,vec2f(t,f32(id)));
}
@fragment fn shade(f:Ray)->@location(0) vec4f{
  let a=abs(f.uv.x);
  let v=f.uv.y;
  let t=f.info.x;
  let normal=normalize(cross(dpdx(f.coord),dpdy(f.coord)));
  let spot=length((vec2f(a,v)-vec2f(.46,.42))*vec2f(1.,.52));
  let irisAA=1.-smoothstep(1.,3.14,fwidth(spot)*120.);
  let ribAA=1.-smoothstep(1.,3.14,fwidth(a)*132.);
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
  return vec4f(color,.99*(1.-world.departure));

}

@vertex fn fly(@builtin(vertex_index) id:u32,@builtin(instance_index) k:u32)->Ray{
  return wing(id,k,select(192u,2u,k>0u),64u);
}
@vertex fn castWing(@builtin(vertex_index) id:u32,@builtin(instance_index) k:u32)->Ray{
  var v=wing(id,0u,64u,16u);
  let L=incoming(vec2f(.5,.42));
  let offset=vec2f(cos(f32(k)*2.39996),sin(f32(k)*2.39996))*sqrt((f32(k)+.5)/9.)*.057;
  let metric=vec2f(max(1.,world.aspect),max(1.,1./world.aspect));
  let shadow=(v.position.xy*1.036+(-L.xy*.135+offset)/metric);
  v.position=vec4f(shadow,0.,1.);
  return v;
}
@fragment fn wingShadow(f:Ray)->@location(0) vec4f{
  let edge=smoothstep(0.,.15,min(f.uv.y,1.-f.uv.y));
  return vec4f(.001,.007,.018,edge*.044*(1.-world.departure));
}
