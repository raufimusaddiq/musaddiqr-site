#version 300 es
precision highp float;
precision highp int;

// Every cell of the water's noise needs four random corners. Bake them, so
// the water reads one texel where it used to compute four hashes.
out vec4 corners;
float hash(vec2 p) {
  p=mod(p+64.,256.)-64.;
  vec3 p3=fract(p.xyx*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
void main(){
  vec2 i=floor(gl_FragCoord.xy);
  corners=vec4(hash(i),hash(i+vec2(1,0)),hash(i+vec2(0,1)),hash(i+vec2(1,1)));
}
