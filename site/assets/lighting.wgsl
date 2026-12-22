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
