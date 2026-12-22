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
  let screen=(px.xy/world.resolution-.5)*vec2f(2.,-2.)/(1.+.55*smoothstep(.0,.99,world.departure));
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

  let mobile=1.-smoothstep(.65,1.2,world.aspect);
  let read=world.focus*(1.-world.ending);
  let accents=array(vec3f(.07,.82,.87),vec3f(1.,.46,.16),vec3f(.98,.78,.46),vec3f(.12,.58,1.),vec3f(.80,1.,.06),
    vec3f(.16,1.,.7),vec3f(1.,.22,.52),vec3f(.07,.82,.87));
  let index=min(6u,u32(world.chapter));
  let accent=mix(accents[index],accents[index+1u],smoothstep(.2,.8,fract(world.chapter)));
  let gallery=smoothstep(.0,.8,world.chapter)*(1.-smoothstep(6.1,7.,world.chapter));
  let pan=(p-flow-vec2f(world.yaw,-world.tilt)*.23)/vec2f(max(1.,world.aspect),max(1.,1./world.aspect));
  let timer=t+world.depth*.32;
  let threshold=mix(vec2f(1.1,1.),vec2f(.69,1.28),mobile);
  let safe=length(screen*threshold);
  let outer=max(abs(screen.x),abs(screen.y));
  let clear=smoothstep(.39,.91,safe+dive*.63);
  let edge=smoothstep(.68,1.04,outer);
  let nav=1.-world.departure*.76*smoothstep(.78,.98,abs(screen.y))*(1.-world.focus);
  let after=world.ending;
  let along=smoothstep(.65,1.06,abs(screen.y));
  let topOrBottom=mix(1.,1.-.82*along,world.departure*(1.-world.focus));
  let contact=mix(1.,mix(.52+.44*edge, .23+.44*edge,mobile),after);
  let window=mix(mix(.09,1.,clear)*min(nav,topOrBottom), .15+.52*edge,read)*contact;
  let noise=fract(52.982*fract(dot(floor(px.xy),vec2f(.06711056,.00583715))))-.5;
  let ocean=vec3f(.009,.047,.077);
  let side=-cos(world.chapter*3.14159265)*(1.-mobile)*gallery;
  let offset=vec2f(.37*side,.045*read*sin(timer));
  let alt=height((field+rotate(angle)*offset)*(.82-dive*.26),timer);
  let uv=rotate(.22*sin(timer)+.12*world.velocity)*(pan+offset);
  let basin=length(uv*vec2f(.96,1.03))+.085*sin(3.8*uv.x+1.2*uv.y+timer)-.15*uv.x*uv.y;
  let h=mix(alt,basin,.73)*(1.-.14*read*gallery)+.028*sin(5.*alt+timer)+.022*sin(8.8*uv.y+4.*uv.x-2.*timer);
  let z=h*(8.+dive*1.4-read*.75)-world.depth*2.6-world.progress*4.+sin(t)+.18*sin(h*11.7+timer);
  let grad=vec2f(dpdx(z),dpdy(z));
  let n=normalize(grad+vec2f(.0001));
  let lamp=incoming(vec2f(.5,.43));
  let key=.5+.5*dot(n,normalize(vec2f(-lamp.x,lamp.y)));
  let stepNo=floor(z);
  let drift=sin(.73*stepNo-timer);
  let s=fract(z);
  let aa=clamp(.6*length(grad),.003,.08);
  let shelfDepth=(stepNo+world.depth*2.6+world.progress*4.-sin(t))/(8.+dive*1.4-read*.75);
  let vein=exp(-pow(abs(shelfDepth-.93+.037*cos(timer))*11.,2.));
  let graphite=vec3f(.027,.144,.195);
  let malachite=vec3f(.112,.69,.665);
  let amber=mix(vec3f(1.,.738,.356),accent,gallery);
  let tint=mix(malachite,accent,gallery*.86);
  let body=mix(graphite,tint,clamp(.08+.13*drift+.76*(shelfDepth-.51+dive*.34),.06,.83));
  let edgeColor=mix(tint,amber,min(1.,vein*1.31));
  let thickness=.061+.075*key;
  let face=smoothstep(thickness-aa,thickness+aa,s);
  let shadow=1.-.86*exp(-max(0.,1.-s)*4.4);
  let bevel=1.-smoothstep(.0,.018+aa,abs(s-thickness));
  let halo=pow(key,3.);
  let cliff=mix(vec3f(.004,.038,.047),edgeColor, .035+.72*halo);
  let grain=fract(sin(dot(floor(px.xy*.54),vec2f(23.1,151.7)))*137.8)-.5;
  let land=body*(.58+.4*key+grain*.105)*shadow;
  var color=mix(cliff*(.55+.35*s/thickness),land,face);
  color+=mix(edgeColor,vec3f(.82,1.,.95),.32)*bevel*(.16+.43*halo);
  color+=amber*vein*bevel*(.64+key*.29);
  color+=amber*vein*exp(-abs(s-thickness)*11.)*.27;
  let center=ocean+vec3f(.03,.1,.116)*(.4+.3*pan.y);
  let valley=smoothstep(.33,.89,h+.56*dive);
  let prompt=1.-(1.-world.departure)*.74*(1.-smoothstep(.06,.27,abs(screen.x)))*(1.-smoothstep(.045,.168,abs(screen.y+.85)));
  let mood=mix(.98+.31*world.ending,.8+.17*side*screen.x+.11*edge,read);
  let margin=mix(.38,1.,smoothstep(.50,1.,abs(screen.y)));
  let unlit=1.-gallery*read*(1.-margin)*.52;
  var result=mix(center,color,window*valley*mood*prompt*unlit)+.009*grain;
  result+=vec3f(.017,.036,.041)*lace(px.xy/world.resolution)*valley*halo;
  result+=noise*(.016+.049*min(1.,length(result)));
  let passage=mix(-.48,1.68,smoothstep(.0,1.,world.departure));
  let alpha=smoothstep(passage-.20,passage+.20,h)*(1.-smoothstep(.65,1.,world.departure));
  return vec4f(result,alpha);
}
