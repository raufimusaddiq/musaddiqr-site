// Geometry is instanced on a shared 64 by 16 grid. Bases contain the
// orientation and size of the parent assembly; dimensions are local.
struct Part {
  right: vec4f, up: vec4f, front: vec4f,
  origin: vec4f, material: vec4f
}
struct Camera { width:f32, height:f32, time:f32, parallax:f32 }
@group(0) @binding(0) var<uniform> view:Camera;
@group(0) @binding(1) var<storage,read> parts:array<Part>;
@group(0) @binding(2) var lettering:texture_2d<f32>;
@group(0) @binding(3) var ink:sampler;

struct Surface {
  @builtin(position) position:vec4f,
  @location(0) normal:vec3f,
  @location(1) point:vec3f,
  @location(2) uv:vec2f,
  @location(3) @interpolate(flat) material:vec4f
}
const pi=3.14159265;
fn circle(theta:f32)->vec2f{ return vec2f(cos(theta),sin(theta)); }

@vertex fn model(@builtin(vertex_index) vertex:u32, @builtin(instance_index) instance:u32)->Surface {
  let part=parts[instance];
  let kind=part.material.w;
  let size=vec3f(part.right.w,part.up.w,part.front.w);
  let base=mat3x3f(part.right.xyz,part.up.xyz,part.front.xyz);
  let r=part.origin.w;
  let i=vertex%65u;
  let j=vertex/65u;
  let u=f32(i)/64.;
  let v=f32(j)/16.;
  let unit=circle(2.*pi*u);
  var p:vec3f;
  var n:vec3f;
  if(kind==1.) {
    let meridian=circle((v-.5)*pi);
    let d=vec3f(unit*meridian.x,meridian.y);
    n=normalize(d/size);
    p=d*size;
  }else if(kind==2.){
    let section=circle(2.*pi*v);
    n=vec3f(unit*section.x,section.y);
    p=vec3f(unit*size.x,0.)+r*n;
  }else if(kind==3.){
    // Turn a bell profile around the vertical axis, with a flared lip.
    let a=v*pi*.5;
    let width=sin(a)*.56+.24*pow(v,8.);
    let slope=.56*pi*.5*cos(a)+1.92*pow(v,7.);
    let y=.76-1.38*(1.-cos(a));
    p=vec3f(unit.x*width,y,unit.y*width);
    n=normalize(vec3f(unit.x*sin(a)*2.17,slope,unit.y*sin(a)*2.17));
  }else{
    // A separate radius for the outline and edge bevel keeps a thin
    // ticket round at the corners without inflating the entire surface.
    let sector=i%64u;
    let corner=f32(sector/16u);
    let axis=sign(circle((corner+.5)*pi*.5));
    let edge=circle((corner+f32(sector%16u)/15.)*pi*.5);
    let bevel=min(r,size.z*.88);
    let angle=(clamp(f32(j),1.,15.)-8.)*pi/14.;
    n=vec3f(edge*cos(angle),sin(angle));
    let xy=axis*(size.xy-r)+edge*(r-bevel);
    p=vec3f(xy,sign(angle)*(size.z-bevel))+bevel*n;
    if(j==0u || j==16u){p=vec3f(0.,0.,sign(angle)*size.z);}
  }
  let pos=part.origin.xyz+base*p;
  let projected=pos.xy/(1.-pos.z*view.parallax);
  let clip=vec4f(projected*2./vec2f(view.width,view.height),.5-pos.z*.08,1.);
  return Surface(clip,base*n,p,vec2f(.5)+p.xy/size.xy*vec2f(.5,-.5),part.material);
}

@fragment fn finish(s:Surface)->@location(0) vec4f{
  let kind=s.material.w;
  let tint=s.material.rgb;
  let tileSize=vec2f(256.,96.)/vec2f(textureDimensions(lettering));
  let du=dpdx(s.uv)*tileSize;
  let dv=dpdy(s.uv)*tileSize;
  if(kind<0.){
    let index=-kind-1.;
    let tile=vec2f(index-floor(index/8.)*8.,floor(index/8.));
    let coverage=textureSampleGrad(lettering,ink,(tile+s.uv)*tileSize,du,dv).a;
    if(coverage<.04){discard;}
    return vec4f(tint,coverage);
  }
  let n=normalize(s.normal);
  let light=normalize(vec3f(-.52,.78,.74));
  let refl=reflect(vec3f(0.,0.,-1.),n);
  let fresnel=pow(max(0.,1.-abs(n.z)),2.6);
  let strip=pow(max(0.,1.-abs(refl.y+.28*refl.x-.53)),26.);
  let shine=pow(max(0.,dot(refl,light)),34.);
  let t=view.time;
  let ripple=s.point.x*3.6+s.point.y*4.8+sin(s.point.x*4.+t)+t;
  let film=.52+.48*cos(vec3f(1.2,3.6,5.4)+ripple+refl.x*3.);
  let bands=smoothstep(.82,1.,cos(ripple*3.+refl.y*4.));
  let pearly=select(.09,.38,kind==4.||kind==2.||kind==3.);
  let base=tint*(.64+.44*dot(n,light)+.07*sin(ripple));
  let bevel=film*(pearly+.27*fresnel)*(.32+.68*bands);
  let color=base+bevel+fresnel*vec3f(.16,.36,.46)+.59*strip+.74*shine;
  if(kind==5.){return vec4f(tint,1.);}
  return vec4f(color,1.);
}
