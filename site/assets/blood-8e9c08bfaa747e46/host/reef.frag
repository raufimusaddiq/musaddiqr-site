#version 300 es
precision highp float;
precision highp int;

uniform vec2 uSize;
uniform float uScale;
uniform vec4 uScene;  // phase, departure, yaw, tilt
uniform float uDepth;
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

uniform sampler2D uOrange;
uniform sampler2D uYellow;
uniform int uFishReady;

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

vec4 fish() {
  float side=vInfo.x;
  vec2 uv=vec2(.5-(vUV.x-.5)*side,vUV.y);
  uv.y+=.075*sin(vInfo.y*2.6)*(1.-smoothstep(0.,.4,uv.x));
  if(uFishReady!=0) {
    vec4 col=side>0.?texture(uYellow,uv):texture(uOrange,uv);
    float light=.90+.10*cos(uv.x*7.+vInfo.y);
    return vec4(col.rgb*light,col.a)*vInk.a;
  }
  vec2 p=(uv-.5)*vec2(1.,.4);
  float belly=length(vec2((p.x-.1)*.44,p.y))-.16;
  float tail=max(abs(p.y)-max(.0,(-p.x-.13)*.49),-p.x-.48);
  return inkAt(cover(min(belly,tail)*vRect.z));
}

float hash(vec2 p) {
  vec3 p3=fract(p.xyx*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float n2(vec2 p) {
  vec2 i=floor(p);
  vec2 f=fract(p);
  vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);
}
float fb(vec2 p) {
  mat2 m=mat2(1.62,1.23,-1.23,1.62);
  vec2 s=p;
  float g=0.;
  float a=.535;
  for(int i=0;i<4;i++){
    g+=a*n2(s);
    s=m*s+vec2(13.731,2.427);
    a*=.5;
  }
  return g;
}
float sat(float x) {return clamp(x,0.,1.);}
float pulse(float x) {return exp(-x*x);}
float waves(vec2 p,float t) {
  vec2 q=p+vec2(1.46*fb(p*.67+vec2(.6*cos(t),.4*sin(t))),1.42*fb(p*.82-vec2(.45*sin(t),.6*cos(t))));
  float h=fb(q+vec2(.14*cos(2.*t),.15*sin(t*2.)));
  return .30*h+.34*pulse((h-.54)*8.)+.56*pulse((h-.54)*28.);
}
vec4 water(vec2 uv,float phase,vec2 gaze,float aspect) {
  float waveTime=phase*tau;
  float sun=.208+.031*sin(waveTime);
  vec2 ray=uv+gaze*.02325;
  float pool=(ray.x-sun-.23*ray.y)/(.255+ray.y*.54);
  float light=pulse(pool*1.05);
  float shaft=(ray.x-sun)/(.4+ray.y*.86);
  float caustic=n2(vec2(shaft*6.2,2.46+.56*sin(waveTime*2.)))+.53*n2(vec2(shaft*21.3+sin(waveTime),5.+.65*cos(waveTime)))+.21*n2(vec2(shaft*64.6,1.87+.52*sin(waveTime)));
  float beam=(.20+.80*pow(sat(caustic*.86),3.1))*light*exp(-ray.y*2.3);
  float rip=ray.y+.022*(fb(ray*vec2(17.,45.)+sin(waveTime))-.4);
  vec2 pos=vec2((ray.x-sun)*aspect*.86,.52)/max(.042,.32-rip);
  float wave=waves(pos*2.64,waveTime);
  vec3 aqua=vec3(.018,.71,.7);
  vec3 color=mix(vec3(.006,.036,.099),vec3(.012,.29,.48),exp(-ray.y*2.7));
  color+=aqua*(.21+.69*light)*exp(-3.68*ray.y);
  color+=vec3(.28,.83,.84)*beam*1.18;
  color+=vec3(.47,.79,.96)*pulse((ray.x-sun)*5.1)*exp(-ray.y*9.);
  vec3 sparkle=vec3(.65,.96,1.)*wave*1.85*(.28+.72*light);
  color=mix(color,color*(.28+.39*wave)+sparkle*.85,1.-smoothstep(.015,.247,rip));
  color+=vec3(.16,.76,.83)*.26*beam;
  float nav=1.-smoothstep(.05,.19,uv.y);
  float text=smoothstep(.057,.255,uv.y)*(1.-smoothstep(.14,.46,abs(uv.x-.5)));
  color*=(1.-.78*nav)*(1.-.70*text);
  float a=(1.-smoothstep(.44,.68,uv.x))*(1.-smoothstep(.12,.223,uv.y));
  vec3 lit=clamp(color,vec3(0.),vec3(1.));
  return vec4(lit*a,a);
}

void main() {
  vec2 pos=vec2(gl_FragCoord.x/uScale,uSize.y-gl_FragCoord.y/uScale);
  uint k=vKind;
  if(k==10u) {
    float a=smoothstep(0.,.15,min(vUV.y,1.-vUV.y))*.123*(1.-uScene.y);
    frag=vec4(0.,0.,0.,a);return;
  }
  if(k==11u || k==12u){frag=manta(pos/uSize);return;}
  if(k==18u){frag=water(pos/uSize,vInfo.x,uintBitsToFloat(vSecond),uSize.x/uSize.y);return;}
  if(k==13u){frag=fish();return;}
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
