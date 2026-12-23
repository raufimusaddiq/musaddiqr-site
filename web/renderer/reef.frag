#version 300 es
precision highp float;
precision highp int;

uniform vec2 uSize;
uniform float uScale;
uniform vec4 uScene;  // phase, departure, yaw, tilt
uniform float uDepth;
uniform sampler2D uAtlas;
const float tau=6.2831853;
in vec2 vUV;
in vec3 vCoord;
in vec2 vInfo;
flat in uint vKind;
flat in vec4 vInk;
flat in vec4 vRect;
flat in vec4 vClip;
flat in uvec2 vRadii;
flat in uvec2 vSecond;
flat in vec2 vLight;
out vec4 frag;


float cover(float d){return clamp(.5-d*uScale,0.,1.);}
float pow5(float v){float q=v*v;return q*q*v;}
float pow12(float v){float q=v*v;float s=q*q;return s*s*s;}

// Blood packs premultiplied linear half floats. The default WebGL framebuffer
// expects sRGB, while the WebGPU attachment does this conversion on write.
vec4 srgb(vec3 linearRGB,float alpha) {
  vec3 rgb=max(linearRGB,vec3(0.));
  vec3 encoded=mix(12.92*rgb,1.055*pow(rgb,vec3(1./2.4))-.055,greaterThan(rgb,vec3(.0031308)));
  return vec4(min(vec3(alpha),encoded),alpha);
}
vec4 inkAt(float mask) {
  float a=vInk.a*mask;
  return srgb(vInk.rgb*a*mask,a);
}

float lace(vec2 uv){
  float t=uScene.x*tau;
  vec2 q=(uv+uScene.zw*.02325)*vec2(uSize.x/uSize.y,1.);
  float a=24.*q.x+17.*q.y+2.1*sin(q.y*14.+2.*t)+3.*t;
  float b=42.*q.y-13.*q.x+1.63*sin(22.*q.x-2.*t)-t*3.;
  float track=sin(a+1.27*cos(b))+cos(b+.75*sin(a))+sin(21.*q.x+29.*q.y+1.37*cos(b)+4.*t);
  return .42*exp(-2.1*track*track)+.58*exp(-65.*track*track);
}

vec4 manta(vec2 screen){
  float a=abs(vUV.x),v=vUV.y,t=vInfo.x;
  vec3 normal=normalize(cross(dFdx(vCoord),dFdy(vCoord)));
  float spot=length((vec2(a,v)-vec2(.46,.42))*vec2(1.,.52));
  vec2 duv=fwidth(vUV);
  float irisAA=1.-smoothstep(1.,3.14,fwidth(spot)*120.);
  float ribAA=1.-smoothstep(1.,3.14,duv.x*132.);
  vec3 pearl=vec3(1.,.97,.83), coral=vec3(1.,.25,.16);
  vec3 edge=mix(pearl,vec3(1.,.79,.37),smoothstep(.2,.9,a));
  float alpha=1.-uScene.y;
  vec3 color;
  if(vInfo.y>.5) {
    float spark=.55+.45*cos(t*5.-v*16.+vInfo.y*.65);
    color=mix(mix(edge,coral,smoothstep(.48,.84,v)),vec3(1.),spark*.65);
    alpha*=(1.-v)*(.54+.46*spark);
  } else {
    float shell=sin(a*34.-v*9.+2.*sin(4.*a+v*6.)+2.*t);
    float veins=pow12(max(0.,shell));
    vec2 at=screen+uScene.zw*.02325;
    vec3 light=normalize(vec3((vLight.x-at.x)*min(uSize.x/uSize.y,1.95),.74+.34*at.y,.77+.095*vLight.y));
    float lit=abs(dot(normal,light));
    float hue=.47+.31*sin(11.*a-5.*v+2.*t)+.22*cos(v*12.+t);
    float rim=pow(abs(1.-min(v,1.-v)*2.),9.);
    color=mix(vec3(.98,.28,.27),edge,hue)*(.66+.4*abs(normal.z))+veins*.21+pow5(lit)*.42;
    color=mix(color,pearl,exp(-a*7.)*.93);
    float iris=.5+.5*cos(spot*120.-t*4.)*irisAA;
    vec3 eye=mix(vec3(.09,.028,.18),vec3(.16,.98,.99),iris);
    color=mix(color,eye,1.-smoothstep(.114,.165,spot));
    float heat=smoothstep(.60,.91,a)*.92+smoothstep(.82,1.,v)*.38;
    color=mix(color,coral*(.87+.35*veins),min(1.,heat)*(.53+.31*rim));
    color+=pearl*rim*.74+pow12(max(0.,cos(a*132.+sin(17.*v))))*.18*v*ribAA;
    color*=mix(vec3(.82,.88,.973),vec3(1.025,1.,1.),lit);
    if(lit>.68) {
      float y=max(0.,at.y+.39*vLight.y);
      float d=(at.x-vLight.x-.23*y)/(.255+.54*y);
      color+=vec3(.10,.119,.111)*lace(screen)*exp(-1.1025*d*d)*(1.-smoothstep(.03,.32,1.-lit));
    }
  }
  float dissolve=.48-.24*a+.07*sin(v*9.+5.*vUV.x);
  alpha*=clamp(min(v,1.-v)/max(duv.y,.00001)+.28,0.,1.)*(1.-smoothstep(dissolve,dissolve+.24,uScene.y));
  return vec4(clamp(color,0.,1.)*alpha,alpha);
}

// A silver belly, gill bars, fins, and eyes in local body space. The
// tail undulates faster than the torso, reversing with the school.
vec4 fish() {
  vec2 p=(vUV-.5)*vec2(-vInfo.x,.4);
  float t=vInfo.y;
  p.y+=.035*sin(t*2.6-5.*p.x)*(1.-smoothstep(-.35,.2,p.x));
  float yellow=step(0.,vInfo.x);
  vec2 b=(p-vec2(.086,.0))/vec2(.375,.117+.048*yellow);
  float body=(length(b)-1.)*.14;
  float tail=max(max(.026-abs(p.y)-.23*(p.x+.461),abs(p.y)-.028+.58*(p.x+.236)),-p.x-.46);
  float fin=max(abs(p.x-.023+p.y*.59)*.56+abs(p.y)-.198,p.y+.079);
  float mask=cover(min(body,min(fin,tail))*vRect.z);
  float sun=sqrt(max(.0,1.-dot(b,b)));
  vec3 col=mix(vec3(.99,.24,.063),vec3(1.,.74,.06),yellow);
  float stripe=1.-smoothstep(.083,.18,abs(b.x+b.y*.22+.42));
  col=mix(col,vec3(.99,.96,.83),stripe*.86+smoothstep(.05,1.,b.y)*.43);
  col=mix(col,vec3(.035,.064,.11),yellow*(1.-smoothstep(.08,.23,abs(b.x+.17*b.y-.51))));
  col*=.52+.48*sun-.25*b.y;
  col+=vec3(.95,.96,.87)*.34*pow(max(0.,sun-.3*b.y),11.);
  float eye=length(p-vec2(.33,-.023));
  col=mix(col,vec3(1.,.88,.51),cover((eye-.039)*vRect.z));
  col=mix(col,vec3(.018,.035,.061),cover((eye-.027)*vRect.z));
  if(vCoord.z>.5)col=vec3(.012,.071,.113);
  else col=mix(col,vec3(.018,.27,.36),.14);
  float alpha=mask*vInk.a;
  return vec4(clamp(col,0.,1.)*alpha,alpha);
}

float scramble2(vec2 p){
  vec3 h=fract(p.xyx*vec3(.1031,.103,.0973));
  h+=dot(h,h.yzx+33.33);
  return fract((h.x+h.y)*h.z);
}
// Analytically filter the fine gold windings so a small projection of
// the mesh reads as light sliding across silk instead of moiré.
vec4 soundloop() {
  vec3 gold=vec3(1.,.803,.396), pearl=vec3(1.,.986,.84);
  if(vKind==19u) {
    float rad=length(vUV);
    float aa=max(fwidth(rad),.001);
    float haze=exp(-dot(vUV*vec2(.92,1.74),vUV*vec2(.92,1.74))*2.);
    float ring=1.-smoothstep(0.,aa*1.4,abs(rad-.693));
    float dial=1.-smoothstep(0.,aa*1.1,abs(rad-.718));
    float angle=atan(vUV.y,vUV.x);
    float marks=pow(max(0.,cos(angle*112.)),6.);
    float grain=scramble2(floor(vUV*165.));
    float dust=smoothstep(.997,1.,grain)*.34;
    float shine=smoothstep(.3,1.,sin(angle*3.-vInfo.x*2.));
    float fade=1.-smoothstep(.71,.84,abs(vUV.y));
    float alpha=(.137*ring+.24*dial*marks+dust)*(.32+.68*shine)*fade;
    return vec4(gold*alpha+vec3(.050,.068,.081)*haze,alpha+.078*haze)*vInk.a;
  }
  if(vKind==21u) {
    float d=dot(vUV,vUV);
    float flare=exp(-abs(vUV.x*vUV.y)*320.)*max(0.,1.-sqrt(d));
    float a=exp(-d*15.)+.24*exp(-d*3.);
    a=mix(a*(.56+.51*vCoord.x)*(1.-.46*vCoord.z),flare+.54*exp(-d*8.),vCoord.y);
    return vec4(mix(gold,pearl,vCoord.x)*min(a,1.),min(a,1.))*vInk.a;
  }
  vec3 N=normalize(cross(dFdx(vCoord),dFdy(vCoord)));
  float a=vUV.x, v=vUV.y;
  float light=abs(dot(N,normalize(vec3(-.33,.61,.82))));
  float gloss=pow(light,6.);
  float facing=abs(N.z);
  float energy=pow(max(0.,cos(3.*a-4.*vInfo.x+.35*v)),10.);
  float width=clamp(vInfo.y/7.4,10.,29.);
  float yarn=(v+.024*sin(4.*a+3.*vInfo.x))*.5*floor(width);
  float aa=max(fwidth(yarn),.001);
  float strand=1.-smoothstep(.05,.05+aa*.66,abs(fract(yarn+.5)-.5));
  strand=mix(strand,.31,smoothstep(.46,1.,aa));
  float edge=1.-smoothstep(.002,.002+max(fwidth(v)*1.65,.036),1.-abs(v));
  float spark=pow(max(0.,sin(16.*a+v*2.-vInfo.x*14.)),14.);
  float angle=clamp(.24+.52*gloss+.32*energy+.4*edge+.57*(1.-facing),0.,1.);
  float opacity=.087+.14*light+strand*(.52+.36*gloss+.37*energy)+.93*edge+.53*(1.-facing);
  vec3 col=mix(gold,pearl,angle);
  col+=vec3(.11,.132,.19)*(spark+gloss);
  opacity=clamp(opacity,0.,1.)*vInk.a;
  return vec4(clamp(col,0.,1.)*opacity,opacity);
}

void main() {
  vec2 pos=vec2(gl_FragCoord.x/uScale,uSize.y-gl_FragCoord.y/uScale);
  uint k=vKind;
  if(k>=19u && k<=21u){frag=soundloop();return;}
  if(k==10u) {
    float a=smoothstep(0.,.15,min(vUV.y,1.-vUV.y))*.123*(1.-uScene.y);
    frag=vec4(0.,0.,0.,a);return;
  }
  if(k==11u || k==12u){frag=manta(pos/uSize);return;}
  if(k==13u){frag=fish();return;}
  if(k==22u){
    vec2 p=vUV*2.-1.;
    float r=length(p);
    float aa=max(.013,2./(vRect.z*uScale));
    float edge=1.-smoothstep(.0,aa*1.22,abs(r-.87));
    float glint=1.-smoothstep(.03,.19+aa,length(p+vec2(.34,.49)));
    float a=vInk.a*min(1.,edge*(.32+.27*abs(p.y))+glint*.94+.07*max(0.,1.-r));
    frag=vec4(mix(vec3(.32,.78,.93),vec3(.92,1.,1.),glint)*a,a);
    return;
  }
  if(k==16u){
    float fade=1.-vUV.y, x=2.*vUV.x-1.;
    float a=fade*fade*max(0.,1.-x*x)*vInk.a;
    frag=srgb(vInk.rgb*a*fade*fade*max(0.,1.-x*x),a);return;
  }
  if(k==17u){frag=inkAt(cover(abs(vUV.x)-vUV.y*.5));return;}
  if(k==14u){
    vec4 rgb=vec4(unpackHalf2x16(vSecond.x),unpackHalf2x16(vSecond.y));
    float d=abs(length(vUV-.5)-.5)*min(vRect.z,vRect.w);
    float mask=cover(d-vInfo.x*.5);
    frag=srgb(rgb.rgb*rgb.a*mask*mask,rgb.a*mask);return;
  }
  if(k==15u){
    float u=2.*length(vUV-.5);
    float core=cover((u-1.)*vRect.w*.5);
    frag=inkAt(max(core,.21*exp(-.32*u*u)));return;
  }
  if(vClip.z>0. && (any(lessThan(pos,vClip.xy))||any(greaterThanEqual(pos,vClip.xy+vClip.zw)))) discard;
  if(k==25u){
    // A braided cable, lit as a cylinder. A pulse runs along it.
    vec2 ext=uintBitsToFloat(vSecond);
    vec2 at=pos-vRect.xy-vRect.zw*.5;
    float r=ext.y,v=clamp(-at.y/r,-1.,1.),body=cover(abs(at.y)-r);
    float around=asin(v),q=at.x/r;
    float braid=sin(q*1.3+around*3.)*sin(q*1.3-around*3.)*smoothstep(3.,8.,r*uScale);
    float key=max(0.,.83*v+.55*sqrt(1.-v*v)+.1*braid);
    float run=fract(at.x/(2.*ext.x)*.8-vInfo.x*.45)*7.-1.;
    vec3 col=vInk.rgb*(.10+.85*key)*(1.+.3*braid)+vec3(.5,.9,.9)*pow(key,18.)*.4;
    col+=vInk.rgb*exp(-2.*run*run)*.8*sqrt(1.-v*v);
    float s=(at.y/r-1.7)*.62;
    float a=body+.5*exp(-s*s)*(1.-body);
    float ends=cover(abs(at.x)-ext.x);
    frag=vec4(srgb(col,1.).rgb*body,a)*ends;
    return;
  }
  if(k==24u){
    frag=texture(uAtlas,vInfo+clamp(vUV,0.,1.)*uintBitsToFloat(vSecond));
    return;
  }
  float radius=unpackHalf2x16(vRadii.x).x;
  float d;
  if(k==8u) {
    vec2 delta=uintBitsToFloat(vSecond)-vInfo;
    vec2 start=pos-vInfo;
    d=length(start-delta*clamp(dot(start,delta)/max(.00001,dot(delta,delta)),0.,1.))-radius;
  } else {
    vec2 size=vRect.zw*.5;
    vec2 q=abs(pos-vRect.xy-size)-size+radius;
    d=length(max(q,vec2(0.)))+min(max(q.x,q.y),0.)-radius;
  }
  frag=inkAt(cover(d));
}
