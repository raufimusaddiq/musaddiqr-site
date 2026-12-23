#version 300 es
precision highp float;
precision highp int;

uniform vec2 uSize;
uniform float uScale;
uniform vec4 uScene;  // phase, departure, yaw, tilt
uniform float uDepth;
const float tau=6.2831853;
// Blood ABI 2: 80 bytes per instance. Locations match renderer/webgl.js.
layout(location=0) in vec4 aRect;
layout(location=1) in vec4 aClip;
layout(location=2) in uvec2 aKindFlags;
layout(location=3) in uvec2 aRadii;
layout(location=4) in uvec2 aExtra;
layout(location=5) in uvec2 aFill;
layout(location=6) in uvec2 aSecond;
layout(location=7) in uvec2 aShadow;
out vec2 vUV;
out vec3 vCoord;
out vec2 vInfo;
flat out uint vKind;
flat out vec4 vInk;
flat out vec4 vRect;
flat out vec4 vClip;
flat out uvec2 vRadii;
flat out uvec2 vSecond;
flat out vec2 vLight;
mat2 rot(float a) {
  float c=cos(a), s=sin(a);
  return mat2(c,s,-s,c);
}

// Project the same 3D wing grid and five tapered tendrils as the WGSL pass.
void wing(vec2 uv) {
  uint columns=aSecond.x, rows=aSecond.y;
  uint layer=aExtra.x/(columns*rows);
  uint cell=aExtra.x%(columns*rows);
  float u=2.0*(float(cell/rows)+uv.x)/float(columns)-1.0;
  float v=(float(cell%rows)+uv.y)/float(rows);
  float t=tau*uScene.x+.045*96.72262;
  float id=(vKind==11u)?float(layer+1u):0.;
  vec3 p;
  if (id>0.) {
    float i=id-3.;
    float x=.044*i*(1.-v)+.29*v*sin(v*5.+t*4.+i*.34);
    p=vec3(x+u*(.017-.014*v),-.22-1.65*v+.012*i,.14*cos(v*7.+t*4.));
  } else {
    float a=abs(u),beat=t*6.+6.*a-2.*v;
    float chord=pow(max(.001,1.-a),1.22),d=abs(a-.13)*19.;
    float snout=.57-.43*a+.19*exp(-d*d);
    float swim=.25*a*sin(beat)+.06*sin(13.*a+t*4.)*v;
    p=vec3(u*1.15,snout-v*(1.08*chord+.035)+swim,
           .48*a*sin(beat-1.2)+.23*chord*sin(v*3.14));
  }
  mat2 bank=rot(-.18+.15*sin(3.*t)+.15*uScene.z);
  vec2 yz=rot(.27*cos(t*2.)+uScene.w*.5)*p.yz;
  vec2 projected=bank*vec2(p.x,yz.x)/(1.-yz.y*.36);
  float aspect=uSize.x/uSize.y;
  vec2 metric=max(vec2(aspect,1./aspect),vec2(1.));
  float departure=smoothstep(0.,1.,uScene.y);
  vec2 center=vec2(.06*uScene.z,.13+.028*sin(t*2.)-.11*uScene.w+departure*.18);
  float size=mix(.65,.635,smoothstep(1.,1.5,aspect));
  vec2 pos=center+projected*size*(1.+.25*departure)/metric;
  vInfo=vec2(t,id);
  vCoord=p;
  vUV=vec2(u,v);
  vLight=vec2(.208+.031*sin(tau*uScene.x+.24*uDepth)+.145*sin(.82*uDepth),smoothstep(.02,1.24,uDepth));
  if (vKind==10u) {
    vec2 at=vec2(.5,.42)+uScene.zw*.02325;
    vec3 light=normalize(vec3((vLight.x-at.x)*min(aspect,1.95),.74+.34*at.y,.77+.095*vLight.y));
    float phi=float(layer)*2.39996;
    vec2 jitter=vec2(cos(phi),sin(phi))*sqrt((float(layer)+.5)/5.)*.057;
    pos=pos*1.036+(-light.xy*.135+jitter)/metric;
  }
  gl_Position=vec4(pos,0.,1.);
}

// The loop is a translucent, twisted strip. Its two arcs cross at
// different depths. Match the parametric surface in web/src/soundloop.blood.
vec3 loopPoint(float a, float v, float t, vec2 pose) {
  float x=sin(a);
  float twist=2.*a+.75*sin(2.*t)+.45*cos(a+t);
  float u=v*(.044+.19*x*x);
  vec3 p=vec3(x+u*cos(a)*.26,.445*sin(2.*a)+u*cos(twist),.28*cos(a)+u*sin(twist));
  p.xz=rot(-pose.x)*p.xz;
  p.yz=rot(pose.y)*p.yz;
  return p;
}
float scramble(float x) {
  float p=fract(x*.1031);
  p*=p+33.33;
  return fract(p*(p+p));
}
void loopShape(vec2 uv) {
  float t=uintBitsToFloat(aExtra.x);
  float i=float(aShadow.x);
  vec2 pose=uintBitsToFloat(aSecond);
  vec2 center=aRect.xy+aRect.zw*.5;
  float r=min(aRect.z,aRect.w)*.5;
  vec2 pt;
  vInfo=vec2(t,r*uScale);
  if(vKind==19u) {
    vUV=(uv-.5)*vec2(2.85,1.68);
    pt=vUV;
  } else if(vKind==20u) {
    float a=tau*(floor(i*.25)+uv.x)/192.;
    float v=(mod(i,4.)+uv.y)*.5-1.;
    vCoord=loopPoint(a,v,t,pose);
    vUV=vec2(a,v);
    pt=vCoord.xy/(1.-.21*vCoord.z);
  } else {
    float seed=scramble(i+8.88);
    float f=scramble(i+73.3);
    float speed=f>.71?2.:-1.;
    float a=tau*fract(i*.618034)+t*speed;
    float v=(seed-.5)*2.11;
    vec3 p=loopPoint(a,v,t,pose);
    float dust=scramble(i+193.);
    float twinkle=.5+.5*cos(a*5.+i*7.+t*3.);
    float scatter=.014+.221*dust*dust*dust;
    p+=scatter*vec3(cos(i*4.3+t),sin(i*9.2+t),sin(i*3.3+t));
    if(i<4.) {
      p=loopPoint(i*1.571+t*speed,1.,t,pose);
      twinkle=1.;
    }
    float radius=max(2.1/vInfo.y,.009+.016*twinkle*f);
    if(i<4.)radius=.067;
    pt=p.xy/(1.-.21*p.z)+(uv*2.-1.)*radius;
    vUV=uv*2.-1.;
    vCoord=vec3(twinkle,step(i,3.),dust);
  }
  vec2 pos=center+r*pt*vec2(1.,-1.);
  gl_Position=vec4(pos/uSize*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}

void main() {
  vKind=aKindFlags.x;
  vRect=aRect; vClip=aClip;
  vRadii=aRadii; vSecond=aSecond;
  vUV=vec2(0.); vCoord=vec3(0.); vLight=vec2(0.); vInfo=vec2(0.);
  vInk=vec4(unpackHalf2x16(aFill.x),unpackHalf2x16(aFill.y));
  int corners[6]=int[6](0,1,2,2,1,3);
  int c=corners[gl_VertexID];
  vec2 uv=vec2(c%2,c/2);
  if(vKind>=19u && vKind<=21u){loopShape(uv);return;}
  if(vKind>=10u && vKind<=12u){wing(uv);return;}
  if(vKind==5u || vKind==7u || vKind==9u){gl_Position=vec4(2.,2.,0.,1.);return;}
  vInfo=vKind==14u ? unpackHalf2x16(aExtra.x) : uintBitsToFloat(aExtra);
  if(vKind==13u && aShadow.x==1u)vCoord.z=1.;
  vec2 pos;
  if(vKind==17u) {
    float angle=(vInfo.x+uv.x)*vInfo.y;
    float width=unpackHalf2x16(aRadii.x).x;
    float offset=(uv.y-.5)*(width+2./uScale);
    pos=aClip.xy+(aClip.zw+offset)*vec2(cos(angle),sin(angle));
    vUV=vec2(offset,width);
  } else {
    float margin=vKind==15u?aRect.w*1.24:.85/uScale;
    pos=aRect.xy+uv*aRect.zw+margin*(2.*uv-1.);
    if(vKind==16u) {
      pos.x+=vInfo.x*uv.y*uSize.x+(uv.x-.5)*uv.y*aRect.z*1.6;
      vUV=uv;
    } else {vUV=(pos-aRect.xy)/max(aRect.zw,vec2(.001));}
  }
  gl_Position=vec4(pos/uSize*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}
