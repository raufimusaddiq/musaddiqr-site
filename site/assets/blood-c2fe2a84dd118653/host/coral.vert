#version 300 es
precision highp float;
precision highp int;

layout(location=0) in vec4 root;
layout(location=1) in vec4 tip;
layout(location=2) in vec4 tint;
layout(location=3) in vec4 motion;
uniform vec2 uSize;
uniform vec4 uScene;
uniform float uScroll;
uniform vec3 uHand;
uniform float uShadow;
out vec3 vNormal;
out vec3 vWorld;
out vec3 vLocal;
out vec3 vSun;
out float vLength;
flat out vec4 vTint;

const float tau=6.28318530718;

// Sweep four rings around each branch. Vertex indices are shared by
// neighboring faces. The final ring closes the tip or turns into a lip.
void main() {
  float side=motion.x;
  float phase=uScene.x*tau;
  int ring=gl_VertexID/8;
  float a=float(gl_VertexID%8)*tau/8.;
  vec3 d=normalize(tip.xyz-root.xyz);
  vec3 e=normalize(cross(d,abs(d.z)<.94 ? vec3(0,0,1) : vec3(1,0,0)));
  vec3 radial=e*cos(a)+cross(e,d)*sin(a);
  float seed=motion.w;
  float t=ring==0 ? 0. : ring==1 ? .55 : 1.;
  float r=mix(root.w,tip.w,t);
  float noise=sin(3.*a+seed+t*3.);
  vec3 p=mix(root.xyz,tip.xyz,t);
  vec3 normal=radial+d*(root.w-tip.w)/max(.001,length(tip.xyz-root.xyz));
  float h=float(ring)/3.;
  if(tint.w==2.) {
    // A fluted rim curves inwards to an open, shadowed cavity.
    if(ring==1)r*=.90;
    if(ring==2)normal+=d*.88;
    if(ring==3){p-=d*r*.79;r*=.36;normal=d-radial*.64;}
    p+=radial*r*(1.+.065*noise);
    p.y+=.078*noise*r-.46*radial.z*r;
    p.x+=.26*r*sin(4.*t+seed);
  } else if(tint.w==3.) {
    float rim=ring==0 ? .01 : ring==1 ? .46 : ring==2 ? .96 : 1.;
    p=tip.xyz+radial*tip.w*rim*(1.+noise*.155);
    p.y+=tip.w*(.27*rim*rim-.38*rim*radial.z+.12*noise*rim);
    normal=vec3(0.,1.,.42)-radial*rim*.46;
    if(ring==3){p.y-=tip.w*.076;normal=radial;}
  } else if(tint.w==5.) {
    float elevation=(h-.48)*3.11;
    normal=radial*cos(elevation)+d*sin(elevation);
    p=tip.xyz+normal*tip.w*vec3(1.,.79,1.)*(1.+.131*noise);
  } else if(tint.w==6.) {
    // Inflated polyps above a narrow stalk.
    float bulb=ring==0 ? .35 : ring==1 ? .56 : ring==2 ? 1.23 : .07;
    p.x+=tip.w*.47*sin(t*3.8+motion.y);
    p+=radial*tip.w*bulb;
    if(ring==2)normal+=d*.3;
    if(ring==3){normal=d;p+=d*tip.w*1.35;}
  } else {
    bool bud=tint.w==1.;
    r*=tint.w==4. ? .84 : 1.28;
    if(ring==0)p-=d*r*.52;
    if(ring==1)p+=e*sin(seed)*r*.35;
    if(ring==2){normal+=d*.36;if(bud)r*=1.11;}
    if(ring==3){p+=d*r*1.04;r*=.02;normal=d;}
    p+=radial*r*(1.+.13*noise);
  }
  // Orthographic projection along the dominant refracted ray. The
  // two sides occupy separate halves of the same light-space depth map.
  float lightX=(side<0.)?.14:-.57;
  vSun=vec3(.5+.25*side+.5*(p.x-.12+side*lightX*p.y)/.78,
            .604+(p.z-.48*p.y)/.86,.82-p.y*1.21);
  if(uShadow>.5){
    gl_Position=vec4(vSun*2.-1.,1.);
    return;
  }
  vLocal=p;
  float scale=min(uSize.y,uSize.x*1.055);
  vec2 unit=scale/uSize;
  // The same displacement at every shared joint keeps branches connected.
  float flow=sin(3.*phase+5.1*p.y+7.*p.z+side)*.036+.014*cos(5.*phase+p.x*8.);
  float z=clamp(.5+2.85*p.z,0.,1.);
  float lift=clamp(p.y,0.,.52);
  p.x+=lift*flow;
  if(tint.w==6.)p.x+=.005*t*sin(phase*6.+motion.y);
  p.z+=.013*lift*sin(phase*2.+10.*p.x);
  float dive=smoothstep(.0,1.15,uScroll);
  vec2 corner=vec2(.5+side*.5,1.);
  vec2 screen=corner+vec2(-side*p.x,-p.y)*unit;
  vec2 away=(screen-uHand.xy)/unit;
  screen+=away*unit*exp(-dot(away,away)*39.)*uHand.z*lift*.92;
  screen+=vec2(side*.278,-.164)*unit*dive*(.7+.74*z);
  screen-=uScene.zw*unit*(.055+.116*z);
  screen=(screen-.5)*(1.+p.z*.38)+.5;
  vNormal=normalize(normal*vec3(-side,1,1));
  vWorld=vec3(screen.x,1.-screen.y,p.z);
  vLength=h;
  vTint=tint;
  gl_Position=vec4(screen*vec2(2.,-2.)+vec2(-1.,1.),-p.z*2.4,1.);
}
