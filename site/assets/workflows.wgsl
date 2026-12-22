@group(0) @binding(4) var<uniform> world:State;
// Parts are batched by grid: round solids use the 65 by 17 vertex grid
// (64 by 16 quads), rounded boxes/ink a 33 by 15 grid (eight arcs per
// corner, twelve bevel steps), and lettering a flat four-vertex card.
// The basis carries the parent assembly's orientation and scale; the
// part's half extents and corner radius are local.
//
// material.w selects the shape:
//   <0 lettering tile (-1 - label index), drawn as a flat quad
//    0 rounded box   1 ellipsoid   2 torus   3 bell
//    4 rounded box with a pearl finish   5 flat ink (lines and glyphs)
struct Part {
  right: vec4f, up: vec4f, front: vec4f,
  origin: vec4f, material: vec4f
}
struct Camera { width:f32, height:f32, time:f32, parallax:f32, rect:vec4f,pixel:vec4f }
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

fn shape(vertex:u32, instance:u32)->Surface {
  let part=parts[instance];
  let kind=part.material.w;
  let size=vec3f(part.right.w,part.up.w,part.front.w);
  let base=mat3x3f(part.right.xyz,part.up.xyz,part.front.xyz);
  let r=part.origin.w;
  var p:vec3f;
  var n=vec3f(0.,0.,1.);
  if(kind<0.){
    // Lettering cards are exact flat quads.
    p=vec3f(select(-size.x,size.x,(vertex&1u)!=0u),select(size.y,-size.y,(vertex&2u)!=0u),size.z);
  }else if(kind>=1. && kind<=3.){
    let i=vertex%65u;
    let j=vertex/65u;
    let u=f32(i)/64.;
    let v=f32(j)/16.;
    let unit=circle(2.*pi*u);
    if(kind==1.){
      let meridian=circle((v-.5)*pi);
      let d=vec3f(unit*meridian.x,meridian.y);
      n=normalize(d/size);
      p=d*size;
    }else if(kind==2.){
      let section=circle(2.*pi*v);
      n=vec3f(unit*section.x,section.y);
      p=vec3f(unit*size.x,0.)+r*n;
    }else{
      // A bell profile turned around the vertical axis, with a flared lip.
      // The normal is the profile's tangent rotated a quarter turn.
      let a=v*pi*.5;
      let width=sin(a)*.56+.24*pow(v,8.);
      let slope=.56*pi*.5*cos(a)+1.92*pow(v,7.);
      let y=.76-1.38*(1.-cos(a));
      p=vec3f(unit.x*width,y,unit.y*width);
      n=normalize(vec3f(unit.x*sin(a)*1.38*pi*.5,slope,unit.y*sin(a)*1.38*pi*.5));
    }
  }else{
    // Rounded boxes and ink. Four corner arcs of eight samples each; the
    // bevel radius is separate from the outline radius so a thin ticket
    // keeps round corners without inflating the whole surface.
    let i=vertex%33u;
    let j=vertex/33u;
    let sector=i%32u;
    let corner=f32(sector/8u);
    let axis=sign(circle((corner+.5)*pi*.5));
    let edge=circle((corner+f32(sector%8u)/7.)*pi*.5);
    let bevel=min(r,size.z*.88);
    let angle=(clamp(f32(j),1.,13.)-7.)*pi/12.;
    n=vec3f(edge*cos(angle),sin(angle));
    let xy=axis*(size.xy-r)+edge*(r-bevel);
    p=vec3f(xy,sign(angle)*(size.z-bevel))+bevel*n;
    if(j==0u || j==14u){p=vec3f(0.,0.,sign(angle)*size.z);}
  }
  let pos=part.origin.xyz+base*p;
  let projected=pos.xy/(1.-pos.z*view.parallax);
  let clip=vec4f(projected*2./vec2f(view.width,view.height),.5-pos.z*.08,1.);
  return Surface(clip,base*n,pos,vec2f(.5)+p.xy/size.xy*vec2f(.5,-.5),part.material);
}

// Sheared orthographic light projection; each view has a local shadow atlas.
// The caster and receiver share the same direction, scale and depth convention.
fn localSun()->vec3f{
  return incoming(view.rect.xy+.5*view.rect.zw);
}
fn shadowClip(p:vec3f)->vec4f{
  let l=localSun();
  let plane=p.xy-l.xy/l.z*p.z;
  return vec4f(2.*plane/vec2f(view.width+5.4,view.height+5.8),.5-p.z*.08,1.);
}
@vertex fn occluder(@builtin(vertex_index) v:u32,@builtin(instance_index) id:u32)->@builtin(position) vec4f{
  let point=shape(v,id);
  return shadowClip(point.point);
}
@vertex fn model(@builtin(vertex_index) v:u32,@builtin(instance_index) id:u32)->Surface{
  return shape(v,id);
}
@group(0) @binding(5) var depthMap:texture_depth_2d;
@group(0) @binding(6) var compareDepth:sampler_comparison;

fn litAt(pos:vec3f,bias:f32,blur:f32)->f32{
  let clip=shadowClip(pos);
  let p=clip.xy*vec2f(.5,-.5)+.5;
  let step=blur/vec2f(textureDimensions(depthMap));
  var amount=0.;
  for(var x=-1;x<=1;x++){
    for(var y=-1;y<=1;y++){
      amount+=textureSampleCompareLevel(depthMap,compareDepth,p+vec2f(f32(x),f32(y))*step,clip.z-bias);
    }
  }
  return amount/9.;
}
@vertex fn shadowPlane(@builtin(vertex_index) vid:u32)->@builtin(position) vec4f{
  return vec4f(array(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[vid],.99,1.);
}
@fragment fn penumbra(@builtin(position) loc:vec4f)->@location(0) vec4f{
  let uv=loc.xy*view.pixel.xy;
  let point=(uv-.5)*vec2f(view.width,-view.height);
  let fade=smoothstep(0.,.12,min(uv.y,1.-uv.y))*smoothstep(0.,.062,min(uv.x,1.-uv.x));
  var dark=0.;
  // Forward scatter softens the silhouettes as they recede into the water.
  for(var i=0;i<12;i++){
    let r=sqrt((f32(i)+.5)/12.);
    let random=circle(f32(i)*2.39996)*r;
    let behind=vec3f(point+random*vec2f(.17,.21),-.64-.40*r);
    let p=shadowClip(behind);
    dark+=1.-textureSampleCompareLevel(depthMap,compareDepth,p.xy*vec2f(.5,-.5)+.5,p.z);
  }
  return vec4f(.001,.02,.047,dark*fade*(.30/12.));
}

@fragment fn finish(s:Surface)->@location(0) vec4f{
  let kind=s.material.w;
  let tint=s.material.rgb;
  let tileSize=vec2f(256.,96.)/vec2f(textureDimensions(lettering));
  let du=dpdx(s.uv)*tileSize;
  let dv=dpdy(s.uv)*tileSize;
  let screen=view.rect.xy+s.position.xy*view.pixel.xy*view.rect.zw;
  let beam=sunPool(screen);
  let caustic=lace(screen);
  let deep=opticalDepth();
  // Lettering and tiny status indicators must stay legible in every pose.
  if(kind<0.){
    let index=-kind-1.;
    let tile=vec2f(index-floor(index/8.)*8.,floor(index/8.));
    let coverage=textureSampleGrad(lettering,ink,(tile+s.uv)*tileSize,du,dv).a;
    if(coverage<.04){discard;}
    return vec4f(tint,coverage);
  }
  if(kind==5.){return vec4f(tint,1.);}
  let n=normalize(s.normal);
  let l=localSun();
  let eye=vec3f(0.,0.,1.);
  let halfV=normalize(l+eye);
  let nl=dot(n,l);
  let facing=max(0.,nl);
  let vis=litAt(s.point+n*.012,.00072+.00145*(1.-facing),1.17);
  let rim=pow(1.-clamp(abs(n.z),0.,1.),2.6);
  let gloss=pow(max(0.,dot(n,halfV)),42.);
  let strip=pow(max(0.,1.-abs(reflect(-eye,n).y-.72)),19.);
  let light=vec3f(.84,1.,1.07);
  let pool=.52+.48*beam;
  let mask=smoothstep(.035,.32,max(tint.r,max(tint.g,tint.b)));
  let flash=caustic*pool*vis*smoothstep(.0,.59,nl);
  let wrap=max(0.,.45+.55*nl);
  let sky=.5+.5*n.y;
  let cool=vec3f(.18,.41,.55);
  let fill=vec3f(.265,.35,.43)+vec3f(.085,.118,.129)*sky;
  let direct=light*(.49+.29*pool)*wrap;
  var color=tint*(fill+vis*direct)+vec3f(.008,.037,.055)*(1.-sky);
  color+=light*(.012+.158*mask)*flash;
  let reflection=(.13+.48*pool)*gloss+.20*strip*(.24+.76*facing);
  color+=light*reflection*vis*(.64+.29*mask);
  color+=rim*(cool*(.22+.72*sky)+.14*vis);
  color+=vec3f(.021,.11,.15)*pow(max(0.,-n.y),2.)*(1.-vis*.65);
  color*=mix(vec3f(1.),vec3f(.92,.99,1.04),deep);
  color+=vec3f(.003,.01,.019)*deep;
  let scatter=clamp(.48+s.point.y/view.height,.0,1.);
  color*=mix(vec3f(.81,.89,.958),vec3f(1.065,1.055,1.045),scatter);
  let excess=max(vec3f(0.),color-.805);
  color=min(color,vec3f(.805))+excess/(1.+4.85*excess);
  return vec4f(color,1.);
}
