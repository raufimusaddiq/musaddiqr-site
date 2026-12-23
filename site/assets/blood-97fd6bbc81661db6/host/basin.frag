#version 300 es
precision highp float;
precision highp int;

uniform vec2 uSize;
uniform vec2 uBuffer;
uniform vec4 uScene;
uniform float uScroll;
uniform float uMode;
uniform sampler2D uWater;
out vec4 frag;

const float tau=6.283185307;
float sat(float x){return clamp(x,0.,1.);}
float pulse(float x){return exp(-x*x);}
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
float waves(vec2 p,float t) {
  vec2 q=p+vec2(1.46*fb(p*.67+vec2(.6*cos(t),.4*sin(t))),1.42*fb(p*.82-vec2(.45*sin(t),.6*cos(t))));
  float h=fb(q+vec2(.14*cos(2.*t),.15*sin(t*2.)));
  return .30*h+.34*pulse((h-.54)*8.)+.56*pulse((h-.54)*28.);
}

// Contour levels cut through a slowly evolving volcanic height field.
// Light follows the contour normal. The thin vein is filtered in screen space.
vec3 caldera(vec2 uv,float time,float grain){
  vec2 p=vec2(uv.x-.5,.5-uv.y)*2.;
  float portrait=1.-smoothstep(.65,1.18,uSize.x/uSize.y);
  vec2 q=p*vec2(1.0+.08*portrait,.97);
  q-=vec2(uScene.z,-uScene.w)*.126;
  q/=1.+.48*smoothstep(.0,.85,uScene.y);
  float a=sin(time)*.19;
  q=mat2(cos(a),sin(a),-sin(a),cos(a))*q;
  vec2 c=q;
  for(int i=1;i<5;i++){
    float f=float(i);
    c+=vec2(sin(c.y*f*3.1+time+f),cos(c.x*f*3.6-time+f*.7))*.182/f;
  }
  float mass=length(q)+.085*sin(3.8*q.x+1.2*q.y+time)-.15*q.x*q.y;
  float detail=length(c)+.08*cos(c.x*5.-3.*c.y+time)+.035*sin(8.*c.y+time*2.);
  float h=mix(mass,detail,.245)+.018*sin(8.8*q.y+4.*q.x-2.*time);
  float z=h*8.3+.15*sin(11.*h+time)+sin(time);
  vec2 slope=vec2(dFdx(z),dFdy(z));
  float aa=clamp(length(slope)*.58,.004,.11);
  float key=.5+.5*dot(normalize(slope+.00001),normalize(vec2(.53,.84)));
  float f=fract(z);
  float n=(floor(z)-sin(time))/8.3;
  float vein=pulse((n-.92+.039*cos(time))*11.);
  float thickness=.055+.074*key;
  float bevel=1.-smoothstep(.006,.018+aa,abs(f-thickness));
  vec3 jade=vec3(.106,.66,.636);
  vec3 gold=vec3(1.,.756,.41);
  vec3 edge=mix(jade,gold,sat(vein*1.32));
  vec3 stone=mix(vec3(.017,.106,.142),jade,clamp(.10+.13*sin(.73*floor(z)-time)+.74*(n-.51),.06,.82));
  vec3 side=mix(vec3(.004,.028,.042),edge,.025+.72*key*key*key)*(.56+.34*f/thickness);
  vec3 face=stone*(.56+.40*key+.14*grain)*(1.-.9*exp(-max(0.,1.-f)*4.4));
  vec3 lit=mix(side,face,smoothstep(thickness-aa,thickness+aa,f));
  lit+=mix(edge,vec3(.8,1.,.95),.29)*bevel*(.13+.37*key);
  lit+=gold*vein*(bevel*(.64+.29*key)+.24*exp(-abs(f-thickness)*11.));
  vec3 heart=vec3(.012,.048,.073)+vec3(.013,.056,.065)*(.62+.34*q.y);
  float exposure=smoothstep(.50,.88,h)*smoothstep(.44,.82,length(p*vec2(.93,1.12)));
  exposure*=1.-.73*(1.-smoothstep(.06,.30,abs(p.x)))*(1.-smoothstep(.045,.17,abs(abs(p.y)-.85)));
  return mix(heart,lit,exposure)+grain*.013;
}

// Diverging light rays pass through the evolving height field. The normal
// tilts the reflected ray; the Laplacian concentrates light on wave crests.
vec3 ocean(vec2 uv,float t,float grain){
  float aspect=uSize.x/uSize.y;
  float travel=uScroll;
  float depth=smoothstep(.05,1.22,travel);
  float cover=max(depth,min(uMode,1.));
  vec2 gaze=uScene.zw;
  // Beyond the reef use the same distant light pool without calculating
  // near-surface optics or the individual volcanic ridges.
  float deep=smoothstep(.45,1.18,travel);
  float dist=uv.x-.29-.21*sin(travel*.74)+gaze.x*.045;
  float glow=pulse(dist*2.53)*exp(-uv.y*2.4);
  vec3 abyss=vec3(.006,.033,.067)+vec3(.008,.088,.117)*glow+grain*.009;
  if(uMode>.5)return abyss*.68+vec3(.002,.014,.022);
  if(deep>=1.)return abyss;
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
  float sun=.208+.031*sin(t)+.14*sin(travel*.72);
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
      float edge=smoothstep(.06,.53,abs(x-.5));
      float ridge=.74+.101*j-edge*(.41+.08*z)-depth*.12;
      if(uv.y<ridge-.17) continue;
      vec2 p=vec2(x*(6.+.8*j),7.8*j+.88);
      float height=ridge-.29*(fb(p)-.49)-.081*(n2(17.*p)-.46);
      float d=uv.y+gaze.y*(.016+.105*z)-height+.036*(n2(uv*vec2(163,72)+j)-.5);
      if(d>0.){
        float rock=fb(uv*vec2(36,24)+j*31.);
        vec3 stone=mix(vec3(.004,.025,.052),vec3(.008,.26,.39),(.10+.64*exp(-10.*d))*(1.-.78*z));
        vec3 waterLight=vec3(.011,.23,.34)*(.13+.45*pool)*exp(-2.8*y);
        float fog=(.27+.43*pool)*(1.-z*.91);
        col=mix(stone*(.53+.87*rock)*(.58+.73*pool),waterLight+.56*col,fog);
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
  col*=(1.-.70*type*(1.-depth))*(1.-.78*nav*(1.-depth))*(1.-.3*smoothstep(.8,1.,uv.y));
  col=mix(col,col*.47+vec3(.005,.03,.049),depth);
  return mix(col+grain*(.009+.014*min(1.,length(col))),abyss,deep);
}

void main(){
  vec2 uv=vec2(gl_FragCoord.x/uBuffer.x,1.-gl_FragCoord.y/uBuffer.y);
  float time=uScene.x*tau;
  float grain=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))-.5;
  float dive=smoothstep(0.,.94,uScene.y);
  vec3 col=vec3(0.);
  if(dive<1.)col=caldera(uv,time,grain);
  if(dive>0.)col=mix(col,ocean(uv,time,grain),dive);
  frag=vec4(clamp(col,0.,1.),1.);
}
