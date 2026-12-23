#version 300 es
precision highp float;
precision highp int;

// The three ridges in deep water never change shape; the camera only moves
// past them. Bake their relief and rock grain once. Channels are layers,
// x covers -.2 to 2.8 screens and y the lower 60% of the picture.
layout(location=0) out vec4 relief;
layout(location=1) out vec4 grain;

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
  float g=0.,a=.535;
  for(int i=0;i<4;i++){
    g+=a*n2(p);
    p=m*p+vec2(13.731,2.427);
    a*=.5;
  }
  return g;
}
void main(){
  vec2 at=gl_FragCoord.xy/vec2(4096.,256.);
  vec2 face=vec2(at.x*3.-.2,.4+.6*at.y);
  vec4 height=vec4(1.),rock=vec4(1.);
  for(int i=0;i<3;i++){
    float j=float(i);
    // Mostly one-dimensional noise keeps the faces steep and the tops
    // broken, so the silhouettes read as rock instead of cloud.
    float shape=fb(vec2(face.x*(5.2+.7*j),8.87*j+.98));
    float crag=abs(n2(vec2(face.x*27.,face.y*2.6+j*7.))-.5)+.5*abs(n2(vec2(face.x*71.,face.y*6.+j*3.))-.5);
    height[i]=.5+1.6*(.36*(shape-.47)-.15*(crag-.19)+.018*(n2(face*vec2(210.,64.)+j)-.5));
    rock[i]=.55*n2(vec2(face.x*58.+j*31.,face.y*13.))+.45*n2(vec2(face.x*150.,face.y*52.+j*9.));
  }
  relief=height;
  grain=rock;
}
