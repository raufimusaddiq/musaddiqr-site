// Shared with principles.wgsl: 44 floats written by sections.js and og.html.
struct State {
  phase:f32, progress:f32, yaw:f32, tilt:f32,
  stirred:f32, pad0:f32, pad1:f32, aspect:f32,
  wake:array<vec4f,6>,
  focus:f32, ending:f32, velocity:f32, depth:f32,
  resolution:vec2f, chapter:f32, seed:f32, departure:f32
}
@group(0) @binding(0) var<uniform> world:State;
@vertex fn vertex(@builtin(vertex_index) id:u32) -> @builtin(position) vec4f {
  let corners=array(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
  return vec4f(corners[id],0,1);
}
fn rotate(a:f32)->mat2x2f{return mat2x2f(cos(a),sin(a),-sin(a),cos(a));}
fn height(p:vec2f,t:f32)->f32{
  var q=p;
  for(var i=1;i<5;i++){
    let f=f32(i);
    q+=vec2f(sin(3.1*q.y*f+t+f),cos(3.6*q.x*f-t+f*.7))*.19/f;
  }
  return length(q)+.08*cos(5.*q.x-3.*q.y+t)+.035*sin(8.*q.y+t*2.);
}
@fragment fn fragment(@builtin(position) px:vec4f)->@location(0) vec4f{
  let screen=(px.xy/world.resolution-.5)*vec2f(2.,-2.);
  let p=screen*vec2f(max(1.,world.aspect),max(1.,1./world.aspect));
  let t=world.phase*6.283185;
  var flow=vec2f(0.);
  if(world.stirred>0.){
    for(var i=0;i<6;i++){
      let w=world.wake[i];
      let d=p-w.xy;
      flow+=exp(-dot(d,d)*3.8)*(w.zw+vec2f(-d.y,d.x)*length(w.zw)*2.);
    }
  }
  let dive=sin(world.progress*3.14159);
  let angle=.23*sin(t)+.85*world.progress+world.depth*.33+world.velocity*.25;
  let field=rotate(angle)*(p-flow-vec2f(world.yaw,-world.tilt)*.23);
  let altitude=height(field*(1.-dive*.28),t+world.depth*.32);
  let basin=length(screen*vec2f(.99,.91));
  let h=mix(altitude,basin,.56)+.04*sin(3.*altitude+t);
  let z=h*9.-world.depth*2.6-world.progress*4.+sin(t);
  let stripe=fract(z);
  let slope=vec2f(dpdx(z),dpdy(z))*min(world.resolution.x,world.resolution.y)*.023;
  let normal=normalize(vec3f(slope*cos(stripe*3.14159),.44));
  let spec=pow(max(0.,dot(normal,normalize(vec3f(-.48,.61,.64)))),10.);
  let band=.5+.5*cos(.91*z+1.8*field.y+t+world.depth*.45);
  let ocean=vec3f(.013,.060,.091);
  let blue=vec3f(.065,.18,.97);
  let cyan=vec3f(.04,.96,.95);
  let lime=vec3f(.80,1.,.06);
  let tint=mix(mix(blue,cyan,smoothstep(.0,.7,band)),lime,smoothstep(.70,1.,band));
  let depth=mix(.08,.94,pow(sin(stripe*3.14159),1.3));
  let inner=pow(max(0.,cos(stripe*6.283-.92)),12.);
  var color=tint*(depth*(.72+.26*normal.y)+inner*.27)+spec*.76;
  color+=vec3f(.32,.51,.55)*pow(max(0.,1.-abs(stripe-.11)*25.),3.);
  let mobile=1.-smoothstep(.65,1.2,world.aspect);
  let safe=length(screen*mix(vec2f(1.08,1.),vec2f(.83,1.15),mobile));
  let reveal=smoothstep(.46,.93,safe+clamp((h-basin)*.38,-.18,.15)+dive*.65);
  let margin=smoothstep(.73,1.12,max(abs(screen.x),abs(screen.y)));
  let cover=mix(.018+reveal*.98,.08+.45*margin,world.focus);
  let finish=mix(cover,.06+.84*smoothstep(.52,1.15,safe),world.ending);
  let shade=1.-.86*smoothstep(.69,.92,abs(screen.y));
  let water=length((screen-vec2f(0.,.14))*vec2f(.88,1.36));
  let underwing=mix(.15,.77,smoothstep(.40,1.07,water));
  // Smoothly cross the spectrum as each application enters the foreground.
  let accents=array(cyan,vec3f(1.,.46,.16),vec3f(.98,.78,.46),vec3f(.12,.58,1.),lime,
    vec3f(.16,1.,.7),vec3f(1.,.22,.52),cyan);
  let index=min(6u,u32(world.chapter));
  let accent=mix(accents[index],accents[index+1u],smoothstep(.2,.8,fract(world.chapter)));
  let gallery=smoothstep(.0,.8,world.chapter)*(1.-smoothstep(6.1,7.,world.chapter));
  color=mix(color,(accent*(.29+band)+.1)*depth+spec*.46,gallery*.88);
  return vec4f(mix(ocean,color*1.18,finish*shade*mix(underwing,1.,world.departure)),1.);
}
