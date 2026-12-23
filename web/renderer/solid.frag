#version 300 es
precision highp float;
precision highp int;

// The objects in the agents section. Each one is ray marched into its own
// part of an atlas (see `sculpt` in webgl.js), so its bevels, shadows and
// silhouette come from real depth and scrolling only moves the result.
uniform vec2 uSize;     // screen, in points
uniform float uScale;   // atlas pixels to a point
uniform vec4 uScene;    // phase, departure, yaw, tilt
uniform float uDepth;
uniform int uSamples;
uniform int uModel;
uniform vec2 uOrigin;   // atlas pixel of the top left corner
uniform vec4 uRect;     // on screen, in points
uniform vec4 uInfo;     // seconds or a slab's radius, active, a slab's half size
uniform uvec2 uInk;
out vec4 frag;
const float BODY=1., GLASS=2., WHITE=3., BRASS=4., DARK=5., ACCENT=6., LAMP=7., TONE=8., PAPER=9.;
int id;
float clock, on, px;
vec3 ink;
vec3 slab;            // half width, half height, corner radius

float sat(float x){return clamp(x,0.,1.);}
mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float hash(vec3 p){
  p=fract(p*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yxz+33.33);
  return fract((p.x+p.y)*p.z);
}
float noise(vec3 p){
  vec3 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float seg(vec2 p,vec2 a,vec2 b){
  vec2 d=b-a;p-=a;
  return length(p-d*sat(dot(p,d)/dot(d,d)));
}
float rod(vec3 p,vec3 a,vec3 b,float r){
  vec3 d=b-a;p-=a;
  return length(p-d*sat(dot(p,d)/dot(d,d)))-r;
}
float block(vec3 p,vec3 b,float r){
  vec3 q=abs(p)-b+r;
  return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;
}
// A flat rounded shape pushed out along z, with a beveled rim.
float plate(vec2 d2,float z,float half_,float bevel){
  vec2 q=vec2(d2.x,abs(z)-half_)+bevel;
  return length(max(q,0.))+min(max(q.x,q.y),0.)-bevel;
}
float disc(vec3 p,float r,float h,float bevel){return plate(vec2(length(p.xy)-r),p.z,h,bevel);}
float smin(float a,float b,float k){
  float h=max(k-abs(a-b),0.)/k;
  return min(a,b)-h*h*k*.25;
}
vec2 add(vec2 a,float d,float m){return d<a.x?vec2(d,m):a;}

vec2 monitor(vec3 p){
  vec3 q=p-vec3(0.,.015,0.);
  float shell=block(q,vec3(.47,.315,.075),.055);
  float inset=block(q-vec3(0.,.02,.085),vec3(.415,.25,.045),.03);
  vec2 d=vec2(max(shell,-inset),BODY);
  d=add(d,block(q-vec3(0.,.02,.03),vec3(.42,.255,.012),.01),GLASS);
  d=add(d,block(p-vec3(0.,-.35,-.02),vec3(.065,.07,.03),.015),DARK);
  d=add(d,block(p-vec3(0.,-.425,.02),vec3(.22,.022,.13),.02),BODY);
  return add(d,length(q-vec3(.41,-.268,.074))-.011,LAMP);
}
vec2 envelope(vec3 p){
  // The flap is a raised sheet, so its edge catches light and casts a shadow.
  float v=p.y+.055-.80*abs(p.x);
  float flap=smoothstep(-.012,.012,v*.78)*.026;
  float seams=.010*(1.-smoothstep(.0,.016,abs(p.y+.29-.72*(.43-abs(p.x)))*.81))*step(v,0.);
  vec2 d=vec2(block(p,vec3(.44,.295,.055),.045),PAPER);
  if(p.z>0.)d.x=(d.x-flap*smoothstep(.0,.04,.27-p.y)+seams)*.8;
  float wax=disc(p-vec3(0.,-.06,.082),.068+.006*sin(atan(p.y+.06,p.x)*7.),.018,.014);
  wax=max(wax,-disc(p-vec3(0.,-.06,.105),.041,.014,.006));
  d=add(d,wax,ACCENT);
  if(on>.5){
    vec3 q=p-vec3(.37,.32,.13);
    float b=block(q,vec3(.225,.135,.045),.045);
    b=smin(b,rod(q,vec3(-.10,-.10,0.),vec3(-.17,-.19,-.01),.017),.04);
    d=add(d,b,WHITE);
    for(int i=0;i<3;i++){
      float k=float(i);
      float lift=.018*sat(sin(clock*4.-k*.8));
      d=add(d,length(q-vec3(.105*(k-1.),lift,.05))-.026,DARK);
    }
  }
  return d;
}
vec2 folder(vec3 p){
  vec2 d=vec2(block(p-vec3(0.,.0,-.05),vec3(.46,.29,.022),.02),BODY);
  d=add(d,block(p-vec3(-.25,.29,-.05),vec3(.2,.075,.022),.02),BODY);
  d=add(d,block(p-vec3(.015,.035,-.012),vec3(.41,.275,.009),.007),WHITE);
  d=add(d,block(p-vec3(-.01,.015,.014),vec3(.41,.265,.009),.007),WHITE);
  vec3 q=p-vec3(0.,-.29,.05);
  q.yz=turn(-.13)*q.yz;
  return add(d,block(q-vec3(0.,.235,0.),vec3(.47,.235,.022),.02),BODY);
}
vec2 branch(vec3 p,float z,float s,float m){
  vec3 a=vec3(-.13,.23,z)*s,b=vec3(-.13,-.23,z)*s,c=vec3(.16,.11,z)*s;
  vec2 d=vec2(rod(p,a,b,.026*s),m);
  d=add(d,rod(p,vec3(-.13,-.09,z)*s,c,.026*s),m);
  float n=min(length(p-a),min(length(p-b),length(p-c)))-.068*s;
  return add(d,n,m);
}
vec2 request(vec3 p){
  vec2 d=vec2(block(p,vec3(.46,.325,.035),.03),PAPER);
  d=add(d,block(p-vec3(0.,.265,.02),vec3(.46,.06,.03),.025),TONE);
  vec2 b=branch(p-vec3(-.25,-.045,0.),.045,.82,TONE);
  return add(d,b.x,b.y);
}
vec2 gate(vec3 p){
  vec2 d=vec2(block(p-vec3(0.,-.38,0.),vec3(.46,.04,.12),.025),DARK);
  d=add(d,block(p-vec3(-.31,-.12,0.),vec3(.085,.26,.085),.03),BODY);
  d=add(d,block(p-vec3(-.31,-.03,.083),vec3(.052,.075,.01),.008),GLASS);
  d=add(d,block(p-vec3(.38,-.22,-.02),vec3(.032,.15,.032),.012),BODY);
  d=add(d,length(p-vec3(-.31,.185,0.))-.052,LAMP);
  vec3 q=p-vec3(-.31,.045,.115);
  q.xy=turn(-1.05*on)*q.xy;
  d=add(d,block(q-vec3(.335,0.,0.),vec3(.395,.052,.024),.018),ACCENT);
  return add(d,disc(q,.062,.035,.012),BRASS);
}
vec2 bell(vec3 p){
  vec3 q=p-vec3(0.,.36,0.);
  q.xy=turn(on*.16*sin(clock*14.))*q.xy;
  float swing=on*.09*sin(clock*14.-.9);
  q.y+=.36;
  float r=length(q.xz);
  // Dome, waist and flared lip, hollow underneath.
  float dome=length(vec2(r,max(q.y-.08,0.)))-.215;
  dome=max(dome,-q.y-.2);
  float y=sat((.1-q.y)/.32);
  float skirt=(r-.215-.15*y*y*y)*.85;
  skirt=max(skirt,max(q.y-.08,-q.y-.22));
  float body=smin(dome,skirt,.03);
  body=max(body,-max(r-.17-.12*y*y*y,q.y+.02));
  float lip=length(vec2(r-.345,q.y+.215))-.034;
  vec2 d=vec2(smin(body,lip,.05)*.9,BODY);
  d=add(d,length(vec2(r-.232,q.y+.035))-.011,BRASS);
  d=add(d,length(vec2(length(q.xy-vec2(0.,.345))-.045,q.z))-.017,BRASS);
  return add(d,length(q-vec3(swing,-.27,0.))-.068,WHITE);
}
vec2 cloud(vec3 p){
  float d=length((p-vec3(-.03,.06,0.))*vec3(1.,1.,1.25))-.27;
  d=smin(d,length((p-vec3(-.28,-.08,0.))*vec3(1.,1.,1.2))-.185,.12);
  d=smin(d,length((p-vec3(.26,-.05,0.))*vec3(1.,1.,1.2))-.215,.12);
  d=smin(d,block(p-vec3(0.,-.17,0.),vec3(.36,.10,.13),.095),.08);
  d=max(d,p.z-.19);
  vec2 r=vec2(d*.85,WHITE);
  float z=.20;
  r=add(r,rod(p,vec3(0.,-.15,z),vec3(0.,.14,z),.036),TONE);
  r=add(r,rod(p,vec3(-.11,.04,z),vec3(0.,.15,z),.036),TONE);
  return add(r,rod(p,vec3(.11,.04,z),vec3(0.,.15,z),.036),TONE);
}
// A machined coin: beveled ring, recessed dish and a raised symbol.
vec2 coin(vec3 p){
  float ring=max(disc(p,.47,.085,.035),-disc(p-vec3(0.,0.,.09),.385,.055,.02));
  vec2 d=vec2(ring,BODY);
  d=add(d,disc(p-vec3(0.,0.,.01),.39,.03,.004),DARK);
  float z=.052;
  if(id==8){
    d=add(d,length((p-vec3(0.,.115,z))*vec3(1.,1.,1.5))-.115,TONE);
    vec3 q=p-vec3(0.,-.145,z);
    d=add(d,max(length(q*vec3(1.,1.35,2.))-.225,-q.y-.09)*.7,TONE);
  } else if(id==9){
    d=add(d,rod(p,vec3(-.18,.0,z),vec3(-.055,-.13,z),.043),TONE);
    d=add(d,rod(p,vec3(-.055,-.13,z),vec3(.2,.15,z),.043),TONE);
  } else if(id==10){
    d=add(d,rod(p,vec3(0.,.2,z),vec3(0.,-.03,z),.048),TONE);
    d=add(d,length(p-vec3(0.,-.18,z))-.055,TONE);
  } else if(id==11){
    float a=atan(p.x,p.y),k=6.2831853/12.;
    float n=floor(a/k+.5);
    vec3 q=p;q.xy=turn(n*k)*q.xy;
    float major=mod(n,3.)==0.?1.:0.;
    d=add(d,block(q-vec3(0.,.31,.045),vec3(.011+.006*major,.03+.014*major,.012),.005),WHITE);
    float t=clock*2.;
    vec2 m=vec2(sin(t),cos(t)),h=vec2(sin(1.+t/12.),cos(1.+t/12.));
    d=add(d,rod(p,vec3(-h*.04,.066),vec3(h*.17,.066),.021),WHITE);
    d=add(d,rod(p,vec3(-m*.06,.095),vec3(m*.265,.095),.015),BRASS);
    d=add(d,disc(p-vec3(0.,0.,.09),.034,.03,.012),ACCENT);
  } else {
    vec2 b=branch(p,z,1.,TONE);
    d=add(d,b.x,b.y);
  }
  return d;
}
vec2 map(vec3 p){
  if(id==20){
    vec2 q=abs(p.xy)-slab.xy+slab.z;
    float plan=length(max(q,0.))+min(max(q.x,q.y),0.)-slab.z;
    return vec2(plate(vec2(plan,0.),p.z,.16,.05),BODY);
  }
  if(id<2)return monitor(p);
  if(id==2)return envelope(p);
  if(id==3)return folder(p);
  if(id==4)return request(p);
  if(id==5)return gate(p);
  if(id==6)return bell(p);
  if(id==7)return cloud(p);
  return coin(p);
}

vec3 normal(vec3 p){
  vec2 e=vec2(1.,-1.)*max(.0012,px*.4);
  return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);
}
float shadow(vec3 p,vec3 l,float k,int steps){
  float t=.02,s=1.;
  for(int i=0;i<steps;i++){
    float d=map(p+l*t).x;
    s=min(s,.5+.5*k*d/t);
    if(s<0.)break;
    t+=clamp(d,.022,.14);
    if(t>.95)break;
  }
  s=max(s,0.);
  return s*s*(3.-2.*s);
}
float occlusion(vec3 p,vec3 n){
  float o=0.,k=1.;
  for(int i=0;i<4;i++){
    float h=.012+.045*float(i);
    o+=(h-map(p+n*h).x)*k;
    k*=.72;
  }
  return sat(1.-2.6*o);
}

// What a glossy surface reflects: bright water above, dark water below and
// a pair of soft light shafts.
vec3 surroundings(vec3 r){
  float up=r.y*.5+.5;
  vec3 c=mix(vec3(.004,.030,.050),vec3(.10,.44,.50),smoothstep(.25,1.,up));
  float strip=1.-smoothstep(.0,.10,abs(r.x+.32+.2*r.y))+.5*(1.-smoothstep(.0,.07,abs(r.x-.12+.2*r.y)));
  return c+vec3(.75,1.,.97)*strip*smoothstep(.0,.65,r.y);
}
float line(float d,float w){return 1.-smoothstep(w-px*.8,w+px*.8,d);}
vec3 screen(vec2 p){
  vec2 q=p-vec2(0.,.035);
  float g=1e3;
  if(id==0){
    g=min(seg(q,vec2(-.115,.075),vec2(-.03,0.)),seg(q,vec2(-.03,0.),vec2(-.115,-.075)));
    if(fract(clock*.9)<.62)g=min(g,seg(q,vec2(.03,-.078),vec2(.135,-.078)));
  } else if(id==1){
    g=min(seg(q,vec2(-.095,.075),vec2(-.18,0.)),seg(q,vec2(-.18,0.),vec2(-.095,-.075)));
    g=min(g,min(seg(q,vec2(.095,.075),vec2(.18,0.)),seg(q,vec2(.18,0.),vec2(.095,-.075))));
    g=min(g,seg(q,vec2(.035,.105),vec2(-.035,-.105)));
  } else {
    // The reader on the gate post.
    vec2 r=p-vec2(-.31,-.03);
    return ink*line(abs(length(r)-.026),.007)*1.6+vec3(.004,.012,.022);
  }
  vec3 c=vec3(.0025,.008,.018)+ink*.035*sat(1.-length(q)*2.2);
  // Two faint lines of earlier output, then the glyph and its glow.
  float row=floor((q.y+.4)/.052);
  float len=.10+.22*hash(vec3(row,float(id),3.));
  float text=line(abs(fract((q.y+.4)/.052)-.5)*.052,.007)*step(-.34,q.x)*step(q.x,-.34+len);
  c+=ink*text*.10*smoothstep(.12,.17,abs(q.y));
  c+=ink*(1.5*line(g,.021)+.24*exp(-g*17.));
  float dots=line(length(p-vec2(-.355,.225)),.0155);
  c=mix(c,vec3(1.,.28,.15),dots);
  c=mix(c,vec3(1.,.49,.12),line(length(p-vec2(-.30,.225)),.0155));
  c=mix(c,vec3(.21,.85,.60),line(length(p-vec2(-.245,.225)),.0155));
  float fine=1.-smoothstep(.004,.010,px);
  return c*(1.-.16*fine*(.5+.5*sin(p.y*520.)));
}

vec3 shade(vec3 p,vec3 v,vec3 l,float m,mat3 view){
  vec3 n=normal(p);
  vec3 base=ink,emit=vec3(0.);
  float rough=.42,metal=0.,coat=.5;
  float fine=1.-smoothstep(.006,.022,px);
  bool textured=m!=GLASS&&m!=LAMP&&m!=TONE;
  float grain=textured&&fine>0.?(noise(p*74.)-.5)*fine:0.;
  float cloudy=textured?noise(p*9.+3.7)-.5:0.;
  if(m==BODY){
    // Anodized metal: brushed along x, slightly worn where the bevel turns.
    float brush=(noise(vec3(p.x*7.,p.y*150.,p.z*150.))-.5)*(1.-smoothstep(.004,.012,px));
    float bevel=1.-max(abs(n.x),max(abs(n.y),abs(n.z)));
    base=ink*(1.+.16*cloudy+.22*brush+.10*grain)+vec3(.10,.13,.12)*smoothstep(.12,.36,bevel);
    n=normalize(n+vec3(.02*grain,.075*brush,.03*brush));
    rough=.34+.16*cloudy+.12*brush;metal=.55;coat=.7;
  } else if(m==GLASS){
    emit=screen(p.xy);base=vec3(.004);rough=.12;coat=.55;
  } else if(m==WHITE){
    base=(id==7?mix(vec3(.80,.88,.86),ink,.65):vec3(.80,.88,.86))*(1.+.05*cloudy+.05*grain);rough=.48;
  } else if(m==PAPER){
    float fiber=(noise(vec3(p.x*46.,p.y*130.,3.))+noise(vec3(p.x*150.,p.y*38.,9.))-1.)*fine;
    base=(id==4?vec3(.78,.87,.86):ink)*(1.+.10*fiber+.09*cloudy);
    n=normalize(n+vec3(.055*fiber,.04*fiber,0.));rough=.74;coat=.16;
    if(id==4){
      // P, R and three lines of a diff.
      vec2 q=p.xy-vec2(.055,.055);
      float g=seg(q,vec2(-.05,-.065),vec2(-.05,.065));
      if(q.x>-.05)g=min(g,abs(length(max(abs(q-vec2(-.015,.03))-vec2(.02,.0),0.))-.035));
      vec2 r=q-vec2(.145,0.);
      g=min(g,seg(r,vec2(-.05,-.065),vec2(-.05,.065)));
      if(r.x>-.05)g=min(g,abs(length(max(abs(r-vec2(-.015,.03))-vec2(.02,.0),0.))-.035));
      g=min(g,seg(r,vec2(-.015,-.005),vec2(.04,-.065)));
      float front=step(0.,p.z);
      base=mix(base,vec3(.005,.022,.045),line(g,.0135)*front);
      base=mix(base,vec3(.03,.42,.27),line(seg(p.xy,vec2(.0,-.10),vec2(.33,-.10)),.013)*front);
      base=mix(base,vec3(.80,.17,.10),line(seg(p.xy,vec2(.0,-.165),vec2(.20,-.165)),.013)*front);
      base=mix(base,vec3(.28,.40,.44),line(seg(p.xy,vec2(.0,-.23),vec2(.28,-.23)),.013)*front);
    }
  } else if(m==BRASS){
    base=vec3(.95,.49,.13)*(1.+.12*cloudy);rough=.27;metal=.85;coat=.6;
  } else if(m==DARK){
    base=vec3(.006,.024,.042)*(1.+.5*grain);rough=.55;coat=.3;
    if(id>=8){
      // Fine turning marks around the dish.
      float rings=sin(length(p.xy)*230.)*(1.-smoothstep(.003,.009,px));
      n=normalize(n+vec3(normalize(p.xy+1e-4)*.05*rings,0.));rough=.38;
    }
  } else if(m==ACCENT){
    base=vec3(1.,.23,.13);rough=.40;
    if(id==5){
      vec2 q=p.xy-vec2(-.31,.045);q=turn(-1.05*on)*q;
      float s=(q.x+q.y*.8)/.15,w=max(px/.15,.01);
      float f=abs(fract(s)-.5)*2.;
      base=mix(base,vec3(.85,.90,.88),smoothstep(.5-w,.5+w,f));
    }
    base*=1.+.10*cloudy+.10*grain;
  } else if(m==LAMP){
    vec3 c=id==5?(on>.5?vec3(.13,.95,.58):vec3(1.,.20,.09)):ink;
    base=c;emit=c*(.8+.35*sin(clock*3.));rough=.2;
  } else {
    // The raised symbol on a coin is lit a little from inside.
    vec3 c=id==4?vec3(.025,.20,.42):id==7?vec3(.012,.12,.23):ink;
    base=c;emit=c*(id>=8?.22:.02);rough=.36;coat=.6;
  }
  float nl=dot(n,l),nv=max(dot(n,v),.02);
  float light=nl>0.?shadow(p+n*.006,l,9.,14):0.;
  float ao=occlusion(p,n);
  vec3 h=normalize(l+v);
  float nh=sat(dot(n,h)),a=rough*rough;
  float q=nh*nh*(a*a-1.)+1.;
  float spec=min(a*a/(3.14159*q*q)*.25/max(.12,nv*.6+.2),7.);
  float fres=pow(1.-nv,5.);
  vec3 f0=mix(vec3(.045),base,metal);
  vec3 key=vec3(.92,1.10,1.04)*1.55*sat(nl)*light;
  vec3 wn=transpose(view)*n;
  float up=wn.y*.5+.5;
  vec3 fill=mix(vec3(.030,.095,.135),vec3(.25,.50,.52),up)*ao;
  // Light that has passed the water surface moves across every face.
  float t=uScene.x*6.2831853;
  vec2 w=p.xy*7.+vec2(p.z*4.,uRect.x*.01);
  float web=sin(w.x+2.*t+1.3*sin(w.y*1.3+t))+sin(w.y*1.4-3.*t+1.2*sin(w.x*.9-t));
  key*=1.+.42*exp(-3.*web*web)*sat(up*1.3);
  vec3 col=base*(1.-.62*metal)*(key+fill);
  col+=f0*spec*key*.9;
  vec3 mirror=surroundings(transpose(view)*reflect(-v,n));
  col+=mirror*mix(f0,vec3(1.),fres)*coat*(1.-.55*rough)*mix(.35,1.,ao)*(.35+.65*light);
  col+=vec3(.10,.55,.58)*pow(1.-nv,3.)*.30*ao*up;
  col+=emit;
  return col;
}

vec4 trace(vec2 q,mat3 view,vec3 l){
  vec3 eye=vec3(0.,0.,4.2);
  vec3 rv=normalize(vec3(q,0.)-eye);
  vec3 ro=view*eye,rd=view*rv;
  float reach=id==20?.34:.62;
  float t=(eye.z-reach)/-rv.z,end=(eye.z+reach)/-rv.z;
  float near=1e3,at=t,m=0.;
  for(int i=0;i<44;i++){
    vec2 d=map(ro+rd*t);
    if(d.x<near){near=d.x;at=t;m=d.y;}
    if(d.x<.0009||t>end)break;
    t+=d.x*.94;
  }
  float cover=near<.0012?1.:sat(1.-near/px);
  vec4 c=vec4(0.);
  if(cover>0.)c=vec4(shade(ro+rd*at,-rd,l,m,view),1.)*cover;
  if(cover<1.){
    // The object's own shadow falls on the water haze just behind it.
    vec3 back=eye+rv*((eye.z+.30)/-rv.z);
    float s=1.-shadow(view*back,l,3.4,9);
    c.a+=(1.-cover)*.62*s;
  }
  return c;
}

void main(){
  vec2 local=(gl_FragCoord.xy-uOrigin)/uScale;
  id=uModel;
  ink=unpackHalf2x16(uInk.x).xyx;
  ink.z=unpackHalf2x16(uInk.y).x;
  clock=uInfo.x;on=uInfo.y;
  vec2 center=uRect.xy+uRect.zw*.5,ext=uInfo.zw;
  float unit=id==20?2.*ext.y:uRect.z/1.5;
  px=1./(unit*uScale);
  float travel=uDepth/.24;
  slab=vec3(ext/unit,uInfo.x/unit);  float flat_=id==20?.28:1.;
  // Objects turn towards the middle of the screen and follow the pointer.
  float yaw=((.5-center.x/uSize.x)*.85+uScene.z*.42)*flat_;
  float pitch=(.20+.03*sin(clock*1.1+center.x)-uScene.w*.30)*(id==20?.45:1.);
  float cy=cos(yaw),sy=sin(yaw),cx=cos(pitch),sx=sin(pitch);
  // Rows are the model's axes, so this takes the view into model space.
  mat3 view=transpose(mat3(cy,0.,-sy, 0.,1.,0., sy,0.,cy))*mat3(1.,0.,0., 0.,cx,-sx, 0.,sx,cx);
  float sun=.30+.17*sin(.82*travel);
  vec3 l=view*normalize(vec3((sun-center.x/uSize.x)*.95,.92,.78));
  vec4 sum=vec4(0.);
  for(int i=0;i<4;i++){
    if(i>=uSamples)break;
    vec2 j=uSamples<2?vec2(0.):uSamples<3?(float(i)-.5)*vec2(.5,.5):
      vec2(i==0?-.125:i==1?.375:i==2?-.375:.125,i==0?-.375:i==1?-.125:i==2?.125:.375);
    vec2 q=(local+j/uScale-uRect.zw*.5)/unit;q.y=-q.y;
    sum+=trace(q,view,l);
  }
  sum/=float(max(1,min(uSamples,4)));
  // Fade the cast shadow out before the edge of the quad.
  vec2 rim=min(local,uRect.zw-local);
  sum*=smoothstep(0.,.08*min(uRect.z,uRect.w),min(rim.x,rim.y));
  vec3 o=max(sum.rgb/max(sum.a,.0001),vec3(0.));
  o=o/(1.+.22*o);
  vec3 e=mix(12.92*o,1.055*pow(max(o,vec3(.0001)),vec3(1./2.4))-.055,greaterThan(o,vec3(.0031308)));
  frag=vec4(min(e,vec3(1.)),1.)*sum.a;
}
