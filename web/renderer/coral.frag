#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
uniform vec4 uScene;
uniform float uScroll;
uniform float uRise;
uniform vec3 uHand;
uniform sampler2D uWater;
uniform sampler2DShadow uSun;
in vec3 vNormal;
in vec3 vWorld;
in vec3 vLocal;
in vec3 vSun;
in float vLength;
flat in vec4 vTint;
out vec4 frag;

float hash(vec2 p){
  vec3 h=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
  h+=dot(h,h.yzx+33.33);
  return fract((h.x+h.y)*h.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float visibility(float cosine) {
  vec3 q=vSun;
  q.z-=.0022+.0039*(1.-cosine);
  vec2 texel=vec2(1./1024.,1./512.);
  float light=texture(uSun,q);
  light+=texture(uSun,q+vec3(texel*vec2(.52,-1.12),0.));
  light+=texture(uSun,q+vec3(texel*vec2(-1.12,-.52),0.));
  light+=texture(uSun,q+vec3(texel*vec2(-.52,1.12),0.));
  light+=texture(uSun,q+vec3(texel*vec2(1.12,.52),0.));
  return light*.2;
}

void main(){
  float phase=uScene.x*6.2831853;
  float kind=vTint.w, t=vLength;
  vec3 N=normalize(vNormal);
  vec2 p=vLocal.xy+vLocal.z*vec2(.41,-.57);
  float grit=noise(p*242.)-.5;
  float mottle=noise(p*69.)-.5;
  float small=1.-smoothstep(.002,.005,fwidth(p.x)+fwidth(p.y));
  vec2 cell=p*(kind==2.?154.:218.);
  cell.x+=.5*mod(floor(cell.y),2.);
  float pore=length(fract(cell)-.5);
  float hole=(1.-smoothstep(.035,.27,pore))*small;
  float lip=exp(-190.*(pore-.28)*(pore-.28))*small;
  N=normalize(N+vec3(.14*grit,.18*mottle+.08*(lip-hole),.028*grit));
  float sun=mix(.208+.14*sin(uScroll*.72),.758,uRise)+.031*sin(phase);
  vec3 L=normalize(vec3((sun-vWorld.x)*.90,.91,.44));
  float key=max(0.,dot(N,L));
  float light=visibility(key);
  float direct=(.18+.82*light)*(.06+.94*key);
  float rim=pow(max(0.,1.-abs(N.z)),2.8);
  float thin=kind==1. || kind==6. ? 1. : .35;
  float height=smoothstep(.00,.16,vWorld.y);
  float depth=smoothstep(-.17,.11,vLocal.z);
  float occ=(.41+.59*height)*(.43+.57*depth)*(.77+.23*t);
  vec3 base=vTint.rgb*(1.+.31*mottle+.19*grit);
  float bright=smoothstep(.37,.97,t);
  if(kind==2.){
    float inside=smoothstep(.675,.81,t);
    base*=1.-.67*hole+.21*lip;
    base+=vec3(.19,.19,.13)*smoothstep(.54,.68,t);
    base=mix(base,vec3(.14,.044,.008),inside);
    direct*=1.-inside;
    rim*=1.-inside;
  } else if(kind==3.) {
    float ribs=sin(80.*t+5.*mottle+vTint.g*38.);
    base*=.84+.18*ribs-.49*hole;
    base+=vec3(.33,.34,.13)*smoothstep(.55,.67,t);
    base*=1.-.72*smoothstep(.67,.98,t);
  } else if(kind==5.) {
    base*=.67+.47*grit+.54*mottle-.53*hole;
  } else {
    base*=1.-.49*hole+.22*lip;
    if(kind==1.)base=mix(base,vec3(1.,.91,.73),bright*.56);
    if(kind==6.)base=mix(base,vec3(1.,.79,.37),bright*.47);
  }
  float ca=sin(p.x*73.+p.y*32.+3.*phase+sin(p.y*51.+phase*2.)*1.9)
          +cos(p.y*71.-p.x*41.+phase*3.+sin(p.x*64.-phase)*1.4);
  // Disturbances in the actual height field change the refracted light
  // on the colony below, even after the finger has left the surface.
  vec2 rayUV=vec2(mix(vWorld.x,sun,.18),.23+.46*vWorld.y);
  float ripple=texture(uWater,rayUV).r-.502;
  float rays=exp(-11.*(ca+2.8*ripple)*(ca+2.8*ripple))*(.28+.72*light);
  vec3 ambient=vec3(.17,.26,.36)+vec3(.19,.17,.12)*height;
  vec3 hue=ambient+vec3(.94,.92,.86)*direct;
  vec3 col=base*hue;
  col+=base*thin*(.14+.65*rim)*(.42+.58*light);
  col+=vec3(.34,.78,.93)*(.18*rim+rays*.32)*(.21+.79*key);
  float glint=pow(max(0.,dot(N,normalize(L+vec3(0.,0.,1.)))),24.);
  col+=vec3(.9,.97,1.)*glint*.48*light;
  col=col*occ+vec3(.002,.081,.142)*(1.-occ);
  vec2 hand=vec2(vWorld.x,1.-vWorld.y)-uHand.xy;
  col+=base*uHand.z*exp(-dot(hand,hand)*49.)*.32;
  // Water absorbs reds first. Finer, more distant branches recede into
  // blue light while the upper-facing polyps retain their warmer colors.
  float distanceInWater=1.-smoothstep(-.16,.14,vLocal.z);
  float shaft=.5+.5*cos(28.*(vWorld.x-sun)/(.56-.35*vWorld.y)+phase*2.);
  col*=vec3(.95,.94,.91)*exp(-vec3(.69,.31,.13)*distanceInWater);
  col+=vec3(.013,.14,.19)*distanceInWater*(.66+.48*shaft);
  col+=vec3(.014,.086,.11)*rays;
  col=col/(.82+.28*col);
  col=mix(vec3(.001,.022,.039),col,.36+.64*smoothstep(.01,.142,vWorld.y));
  float fade=smoothstep(.24,.82,uScene.y)*(1.-smoothstep(.35,1.1,uScroll));
  frag=vec4(clamp(col,0.,1.)*fade,fade);
}
