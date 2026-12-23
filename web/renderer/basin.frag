#version 300 es
precision highp float;
precision highp int;

uniform vec2 uSize;
uniform vec2 uBuffer;
uniform vec4 uScene;
uniform float uScroll;
uniform float uMode;
uniform float uTravel;
uniform float uScale;
uniform float uGrain;
uniform float uRise;
uniform vec3 uBeam;
uniform sampler2D uWater;
uniform sampler2D uRelief;
uniform sampler2D uRock;
uniform sampler2D uNoise;
out vec4 frag;

const float tau=6.283185307;
float sat(float x){return clamp(x,0.,1.);}
// How much of a pixel a height d covers. Derivatives are unreliable next to
// a skipped layer, so the width stays between half a pixel and four.
float edge(float d,float slope){
  float px=1./uBuffer.y;
  float w=clamp(slope,px,8.*px)*.6;
  return smoothstep(-w,w,d);
}
float pulse(float x){return exp(-x*x);}
float hash(vec2 p) {
  vec3 p3=fract(p.xyx*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float n2(vec2 p) {
  vec2 i=floor(p);
  vec2 f=p-i;
  vec2 u=f*f*(3.-2.*f);
  vec4 c=texelFetch(uNoise,ivec2(i)&255,0); // see noise.frag
  vec2 m=mix(c.xz,c.yw,u.x);
  return mix(m.x,m.y,u.y);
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
float waves(vec2 p,float t) {
  vec2 q=p+vec2(1.46*fb(p*.67+vec2(.6*cos(t),.4*sin(t))),1.42*fb(p*.82-vec2(.45*sin(t),.6*cos(t))));
  float h=fb(q+vec2(.14*cos(2.*t),.15*sin(t*2.)));
  return .30*h+.34*pulse((h-.54)*8.)+.56*pulse((h-.54)*28.);
}

// Caldera: the original two height fields, evaluated in their respective
// coordinate systems. The outer ridges stay distinct on tall screens.
mat2 turn(float a) {
  return mat2(cos(a),sin(a),-sin(a),cos(a));
}
vec3 caldera(vec2 uv,float clock,float grain) {
  float aspect=uSize.x/uSize.y;
  vec2 metric=max(vec2(1.),vec2(aspect,1./aspect));
  vec2 screen=(uv-.5)*vec2(2.,-2.);
  screen+=vec2(.078,-.072)*uScene.zw;
  screen/=1.024+.012*sin(clock)+.61*smoothstep(0.,1.,uScene.y);
  // The original scene was rendered at phase .065. Let the light and
  // current breathe around that pose.
  float t=.065*tau+.032*sin(clock-.065*tau);
  vec2 q=turn(.23*sin(t))*(screen*metric)*.82;
  for(int i=1;i<5;++i) {
    float f=float(i);
    q+=vec2(sin(3.1*q.y*f+t+f),cos(3.6*q.x*f-t+f*.7))*.19/f;
  }
  float alt=length(q)+.08*cos(5.*q.x-3.*q.y+t)+.035*sin(8.*q.y+2.*t);
  vec2 p=turn(.22*sin(t))*screen;
  float basin=length(p*vec2(.96,1.03))+.085*sin(3.8*p.x+1.2*p.y+t)-.15*p.x*p.y;
  float h=mix(alt,basin,.73)+.028*sin(5.*alt+t)+.022*sin(8.8*p.y+4.*p.x-2.*t);
  float z=8.*h+sin(t)+.18*sin(11.7*h+t);
  vec2 g=vec2(dFdx(z),-dFdy(z));
  float aa=clamp(.6*length(g),.003,.08);
  float key=.5+.5*dot(normalize(g+.0001),normalize(vec2(.28*min(aspect,1.95),.886)));
  float n=floor(z), s=fract(z), halo=key*key*key;
  float depth=(n-sin(t))*.125;
  float vein=pulse((depth-.93+.037*cos(t))*11.);
  vec3 stone=mix(vec3(.027,.144,.195),vec3(.112,.69,.665),
    clamp(.08+.13*sin(.73*n-t)+.76*(depth-.51),.06,.83));
  vec3 gold=vec3(1.,.738,.356);
  vec3 edge=mix(vec3(.112,.69,.665),gold,sat(vein*1.31));
  float width=.061+.075*key;
  float bevel=1.-smoothstep(0.,.018+aa,abs(s-width));
  vec3 cliff=mix(vec3(.004,.038,.047),edge,.035+.72*halo);
  float textureGrain=hash(floor(uv*uSize*uScale*.54))-.5;
  vec3 land=stone*(.58+.4*key+textureGrain*.105)*(1.-.86*exp(-(1.-s)*4.4));
  vec3 lit=mix(cliff*(.55+.35*s/width),land,smoothstep(width-aa,width+aa,s));
  lit+=mix(edge,vec3(.82,1.,.95),.32)*bevel*(.16+.43*halo);
  lit+=gold*vein*(bevel*(.64+.29*key)+exp(-abs(s-width)*11.)*.27);
  // The foot of each cliff is where s wraps. Cover that step like an edge:
  // half of the pixel belongs to the shelf below, half to the next lip.
  float lipAA=clamp(length(g),.003,.16);
  float up=smoothstep(1.-lipAA,1.,s), down=1.-smoothstep(0.,lipAA,s);
  if(up>0.) {
    float nextVein=pulse((depth+.125-.93+.037*cos(t))*11.);
    vec3 nextEdge=mix(vec3(.112,.69,.665),gold,sat(nextVein*1.31));
    vec3 foot=mix(vec3(.004,.038,.047),nextEdge,.035+.72*halo)*.55+gold*nextVein*exp(-width*11.)*.27;
    lit=mix(lit,foot,.5*up);
  }
  lit=mix(lit,stone*(.58+.4*key)*.14,.5*down);
  float portrait=1.-smoothstep(.65,1.2,aspect);
  vec2 threshold=mix(vec2(1.1,1.),vec2(.69,1.28),portrait);
  float windowLight=mix(.09,1.,smoothstep(.39,.91,length(screen*threshold)));
  float prompt=1.-.74*(1.-smoothstep(.06,.27,abs(screen.x)))*(1.-smoothstep(.045,.168,abs(screen.y+.85)));
  float valley=smoothstep(.33,.89,h);
  vec3 center=vec3(.009,.047,.077)+vec3(.03,.1,.116)*(.4+.3*screen.y);
  vec3 col=mix(center,lit,windowLight*valley*.98*prompt)+textureGrain*.009;
  return col+grain*(.016+.049*min(1.,length(col)));
}

// Below the reef: the same sun, further away and coloured by the project in
// view. Its shafts, the water around them and the ridge rims share one hue.
vec3 deepWater(vec2 uv,float t,float grain){
  float aspect=uSize.x/uSize.y;
  vec2 gaze=uScene.zw;
  float travel=uTravel;
  vec2 ray=uv+gaze*.026;
  float sun=mix(.30+.17*sin(.82*travel),.758,uRise)+.031*sin(t);
  float y=ray.y+.17;
  float focus=(ray.x-sun-.23*y)/(.255+.54*y);
  float pool=pulse(1.05*focus);
  float s=(ray.x-sun)/(.4+.86*y);
  // Two broad octaves: wide, soft-edged shafts instead of hard streaks.
  float flicker=.68*n2(vec2(4.1*s,2.46+.56*sin(2.*t)))+.32*n2(vec2(10.7*s+sin(t),5.+.65*cos(t)));
  float shafts=(.22+.78*smoothstep(.24,.80,flicker))*pool*exp(-y*1.9);
  vec3 water=mix(vec3(.006,.036,.099),vec3(.012,.29,.48),exp(-y*2.7));
  // Lean the scattered light towards the beam, or gold over aqua turns green.
  water+=mix(vec3(.018,.71,.70),uBeam*.62,.72)*(.20+.42*pool)*exp(-3.1*y);
  water+=mix(vec3(.28,.83,.84),uBeam,.72)*shafts*.42;
  vec3 col=water*.45+uBeam*(.13*pool+.56*shafts)*exp(-1.6*y);
  col+=uBeam*(.14*shafts+.12*pool*exp(-2.0*y))+vec3(.002,.034,.062)*(.6+.4*pool);
  // Three ridges, nearest first. Stop at the first one that covers the pixel.
  // Tall screens see a narrower stretch of rock instead of a squeezed one.
  float lens=clamp(aspect,.42,1.);
  vec3 solid=vec3(0.);
  float open=1.;
  if(uv.y>.40){
    for(int i=0;i<3;i++){
      float j=2.-float(i),z=.34*j;
      float x=uv.x+gaze.x*(.03+.10*z)+travel*(.045+.075*z);
      float wall=smoothstep(.10,.55,abs(uv.x-.5+.06*sin(travel*.78+j*1.57)));
      float ridge=.93+.075*j-wall*(.33-.06*z);
      if(uv.y<ridge-.20)continue;
      // See ridges.frag for the rock itself.
      int layer=2-i;
      vec2 face=vec2(((x-.5)*lens+.7)/3.,(uv.y-.4)/.6);
      float d=uv.y+gaze.y*(.016+.09*z)-ridge+(textureLod(uRelief,face,0.)[layer]-.5)/1.6;
      float near=edge(d,fwidth(d));
      if(near>0.){
        d=max(d,0.);
        float rock=textureLod(uRock,face,0.)[layer];
        vec3 body=mix(vec3(.010,.115,.180),vec3(.003,.020,.042),pow(z,.6))*(.62+.5*rock)*(.55+.6*pool);
        float rim=(.05+.26*pool)*exp(-d*38.)*(.4+rock);
        body+=mix(vec3(.01,.17,.26),uBeam,.55)*(rim+.075*(.4+rock)*exp(-d*3.2)*(.35+.65*pool));
        solid+=body*near*open;
        open*=1.-near;
        if(open<.004)break;
      }
    }
  }
  col=col*open+solid;
  // Keep a calm band behind the copy; the surface and the floor stay lit.
  float calm=smoothstep(.08,.34,uv.y)*(1.-smoothstep(.62,.96,uv.y));
  col*=1.-.42*calm;
  // Roll the brightest water off gently; no hard hot spot at the surface.
  col=col/(1.+.55*col);
  return col+grain*(.012+.022*min(1.,length(col)));
}
// Diverging light rays pass through the evolving height field. The normal
// tilts the reflected ray; the Laplacian concentrates light on wave crests.
vec3 ocean(vec2 uv,float t,float grain){
  float aspect=uSize.x/uSize.y;
  float travel=uScroll;
  float depth=smoothstep(.05,1.22,travel);
  float cover=max(depth,min(uMode,1.));
  vec2 gaze=uScene.zw;
  // Beyond the reef, skip the near-surface optics and use the deep water.
  float deep=smoothstep(.45,1.18,travel);
  float dist=uv.x-.29-.21*sin(travel*.74)+gaze.x*.045;
  float glow=pulse(dist*2.53)*exp(-uv.y*2.4);
  vec3 abyss=vec3(.006,.033,.067)+vec3(.008,.088,.117)*glow+grain*.009;
  if(uMode>.5)return abyss*.68+vec3(.002,.014,.022);
  if(deep>=1.)return deepWater(uv,t,grain);
  vec2 delta=vec2(1./128.,1./32.);
  vec2 st=vec2(uv.x,uv.y/.24);
  float mid=.5,caustic=0.;
  vec2 tilt=vec2(0.);
  if (uv.y<.243 && travel<.5) {
    mid=texture(uWater,st).r;
    float l=texture(uWater,st-vec2(delta.x,0)).r;
    float r=texture(uWater,st+vec2(delta.x,0)).r;
    float a=texture(uWater,st-vec2(0,delta.y)).r;
    float b=texture(uWater,st+vec2(0,delta.y)).r;
    float activeWater=(1.-cover)*(1.-smoothstep(.11,.243,uv.y));
    float falloff=activeWater*(1.-smoothstep(.36,.5,travel));
    tilt=vec2(r-l,b-a)*falloff;
    caustic=clamp(4.*mid-l-r-a-b,-.38,.38)*falloff;
  }
  vec2 ray=uv+gaze*.026+tilt*.081;
  float sun=mix(.208+.14*sin(travel*.72),.758,uRise)+.031*sin(t);
  float y=ray.y+.39*depth;
  float focus=(ray.x-sun-.23*y)/(.255+.54*y);
  float pool=pulse(1.05*focus);
  float s=(ray.x-sun)/(.4+.86*y);
  float flicker=n2(vec2(6.2*s,2.46+.56*sin(2.*t)))+.53*n2(vec2(21.3*s+sin(t),5.+.65*cos(t)))+.21*n2(vec2(64.6*s,1.87+.52*sin(t)));
  float shafts=(.2+.8*pow(sat(.86*flicker),3.1))*pool*exp(-y*2.3);
  vec3 col=mix(vec3(.006,.036,.099),vec3(.012,.29,.48),exp(-y*2.7));
  col+=vec3(.018,.71,.70)*(.21+.69*pool)*exp(-3.68*y);
  col+=vec3(.28,.83,.84)*shafts*1.18+vec3(.47,.79,.96)*pulse(5.1*(ray.x-sun))*exp(-y*9.);
  if(y<.26 && cover<.99){
    float rip=y+.022*(fb(ray*vec2(17.,45.)+sin(t))-.4)+.024*(mid-.5);
    vec2 pos=vec2((ray.x-sun)*aspect*.86,.52)/max(.042,.32-rip);
    float crest=waves(pos*2.64,t);
    float shine=pow(max(0.,dot(normalize(vec3(-tilt*3.,1.)),normalize(vec3(-.22,.16,1.)))),36.);
    vec3 highlight=vec3(.65,.96,1.)*max(0.,crest*1.58+caustic*.88+.31*shine)*(.28+.72*pool);
    col=mix(col,col*(.28+.39*crest)+highlight,1.-smoothstep(.015,.247,rip));
  }
  col+=vec3(.03,.17,.28)*pulse((ray.y-.69+depth*.12)*4.3)*(.29+.71*pool);
  // Layered volcanic ridges, each with a different depth and parallax.
  if(uv.y>.25){
    for(int i=0;i<4;i++){
      float j=float(i),z=.25*j;
      float x=uv.x+gaze.x*(.025+.105*z)+.035*sin(.74*travel+j);
      float side=smoothstep(.06,.53,abs(x-.5));
      float ridge=.74+.101*j-side*(.41+.08*z)-depth*.12;
      if(uv.y<ridge-.17) continue;
      vec2 p=vec2(x*(6.+.8*j),7.8*j+.88);
      float height=ridge-.29*(fb(p)-.49)-.081*(n2(17.*p)-.46);
      float d=uv.y+gaze.y*(.016+.105*z)-height+.036*(n2(uv*vec2(163,72)+j)-.5);
      float near=edge(d,fwidth(d));
      if(near>0.){
        d=max(d,0.);
        float rock=fb(uv*vec2(36,24)+j*31.);
        vec3 stone=mix(vec3(.004,.025,.052),vec3(.008,.26,.39),(.10+.64*exp(-10.*d))*(1.-.78*z));
        vec3 waterLight=vec3(.011,.23,.34)*(.13+.45*pool)*exp(-2.8*y);
        float fog=(.27+.43*pool)*(1.-z*.91);
        col=mix(col,mix(stone*(.53+.87*rock)*(.58+.73*pool),waterLight+.56*col,fog),near);
      }
    }
  }
  float scatter=pow(sat(.82*flicker),2.7)*pool*exp(-2.25*y)*smoothstep(.04,.24,y);
  col+=vec3(.08,.31,.41)*scatter;
  float floorH=.80+.043*sin((uv.x+.03*sin(t))*5.44+travel*.35)+.055*(uv.x-.48)+.28*cover;
  float under=uv.y+gaze.y*.062-floorH;
  if(under>0.){
    vec2 q=vec2((uv.x-.3)*aspect*1.5,.63)/(under+.11);
    vec3 sand=mix(vec3(.007,.06,.103),vec3(.037,.43,.56),.83*pulse((uv.x-.44)*3.2));
    col=mix(col,sand*(.58+.89*waves(q*1.6,t)),smoothstep(.0,.085,under)*(.71+.24*pool));
  }
  // Light blocked by the reef overhangs falls onto the sand below.
  vec2 local=vec2(min(uv.x,1.-uv.x)*aspect,1.-uv.y)/min(1.,aspect*1.15);
  float shade=1.-smoothstep(.16,.39,length((local-vec2(.075,.03))*vec2(1.,1.42)));
  col*=1.-.76*shade*(1.-smoothstep(.02,.62,travel));
  float type=smoothstep(.057,.255,uv.y)*(1.-smoothstep(.63,.95,uv.y))*(1.-smoothstep(.14,.46,abs(uv.x-.5)));
  float nav=1.-smoothstep(.05,.19,uv.y);
  col*=(1.-.70*type*(1.-depth))*(1.-.78*nav*(1.-depth)*(1.-.8*uRise))*(1.-.3*smoothstep(.8,1.,uv.y));
  // Contact sits closer to the sun. Hold the glare behind the address.
  col=mix(col,col*.94/(1.+.34*dot(col,vec3(.3,.5,.2))),uRise);
  col=mix(col,col*.47+vec3(.005,.03,.049),depth);
  return mix(col+grain*(.009+.014*min(1.,length(col))),deep>0.?deepWater(uv,t,grain):abyss,deep);
}

void main(){
  vec2 uv=vec2(gl_FragCoord.x/uBuffer.x,1.-gl_FragCoord.y/uBuffer.y);
  float time=uScene.x*tau;
  float grain=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))-.5;
  grain*=uGrain;
  float dive=smoothstep(0.,.94,uScene.y);
  vec3 col=vec3(0.);
  if(dive<1.)col=caldera(uv,time,grain);
  if(dive>0.)col=mix(col,ocean(uv,time,grain),dive);
  frag=vec4(clamp(col,0.,1.),1.);
}
