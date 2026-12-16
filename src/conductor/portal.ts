// Terminal Decay GYROID (engine/gen.js), adapted to use beat time and the MEMORY macro.
export const portalFragment = `
uniform float beat, memory, amount, live, lid;
uniform sampler2D source;
varying vec2 coord;
float field(vec3 p){
  p.z -= beat * .46;
  float a = beat*.05 + memory*.22;
  p.xy *= mat2(cos(a),-sin(a),sin(a),cos(a));
  vec3 q = p * 4.92;
  float g = dot(sin(q),cos(q.yzx)) + .19*dot(sin(2.*q),cos(2.*q.yzx));
  return max((abs(g)-.12-memory*.24)/9.102, .43-length(p.xy));
}
void main(){
  vec2 uv = (coord-.5)*2.;
  if(abs(uv.y)+uv.x*uv.x*lid*.16>=1.-lid) {
    gl_FragColor=vec4(0.,0.,0.,1.);
    return;
  }
  float mask = 1.-smoothstep(amount*1.7-.12, amount*1.7,length(uv));
  if(mask<.001) discard;
  vec3 col;
  if(live>.5) col=texture2D(source,coord).rgb;
  else {
    vec3 ray = normalize(vec3(uv,-1.4));
    float d=.0;
    vec3 p=vec3(0.);
    for(int i=0;i<48;i++){
      p=ray*d;
      p.xy+=vec2(.13*sin(p.z+beat*.3),.09*cos(p.z+beat*.4));
      float h=field(p);
      if(h<.0015 || d>4.) break;
      d+=h;
    }
    vec2 e=vec2(.002,0.);
    vec3 n=normalize(vec3(field(p+e.xyy),field(p+e.yxy),field(p+e.yyx))-field(p));
    float rim=pow(1.-abs(dot(n,ray)),2.);
    col=(vec3(.85,.82,.78)*max(0.,dot(n,normalize(vec3(.4,.8,.2))))+vec3(1.,.04,.01)*rim)*exp(-d*.65);
  }
  gl_FragColor=vec4(col,mask);
  #include <colorspace_fragment>
}`;
