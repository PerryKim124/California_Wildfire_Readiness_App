// The landing page's fire. A small GPU fluid simulation (WebGL2): heat is injected where the
// flame is, rises by buoyancy, swirls, and cools into smoke. The same pass that colors the
// flame also lights the ridgelines and contour lines around it. Sparks are points moved on
// the CPU. `createFlame2D` is a lighter particle flame for browsers without WebGL2.
//
// Coordinates passed in are CSS pixels from the canvas's top-left corner.

export type Rect = { x: number; y: number; w: number; h: number };
export type FlameInput = { x: number; y: number; vx: number; vy: number; /** 0 = barely lit, 1 = burning, up to ~1.6 when moving fast. */ power: number };
export interface FlameRenderer {
  resize(width: number, height: number): void;
  /** Areas holding text: the fire dims behind them so words always stay readable. */
  setTextAreas(rects: Rect[]): void;
  /** Line art to light up near the flame, drawn white on transparent at canvas size. */
  setLines(source: HTMLCanvasElement): void;
  burst(x: number, y: number, count: number): void;
  frame(dt: number, input: FlameInput): void;
  /** 0 is full quality; higher is cheaper. */
  setQuality(level: number): void;
  dispose(): void;
}
export const LOWEST_QUALITY = 3;

const QUALITY = [
  { heat: 420, flow: 150, solve: 14, scale: 1.25, sparks: 170 },
  { heat: 320, flow: 120, solve: 11, scale: 1, sparks: 120 },
  { heat: 230, flow: 90, solve: 8, scale: 0.75, sparks: 70 },
  { heat: 160, flow: 64, solve: 6, scale: 0.5, sparks: 40 },
];

// ---- sparks, shared by both renderers ----
type Spark = { x: number; y: number; vx: number; vy: number; life: number; span: number; size: number; seed: number };
class Sparks {
  list: Spark[] = [];
  max = 120;
  private ambient = 0;
  add(x: number, y: number, vx: number, vy: number, span: number, size: number) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({ x, y, vx, vy, life: 0, span, size, seed: Math.random() * 100 });
  }
  burst(x: number, y: number, count: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, s = 60 + Math.random() * 330;
      this.add(x, y, Math.cos(a) * s, Math.sin(a) * s - 130, 0.8 + Math.random() * 1.7, 1.5 + Math.random() * 3);
    }
  }
  step(dt: number, time: number, input: FlameInput, w: number, h: number) {
    const speed = Math.hypot(input.vx, input.vy);
    // Fast movement throws sparks; a still flame lets one go now and then.
    const rate = 5 * input.power + Math.min(70, speed * 0.05);
    for (let n = rate * dt; n > 0; n--) if (Math.random() < n) {
      this.add(input.x + (Math.random() - 0.5) * 26, input.y - Math.random() * 40, -input.vx * 0.12 + (Math.random() - 0.5) * 90, -80 - Math.random() * 170 - Math.abs(input.vy) * 0.05, 0.9 + Math.random() * 1.8, 1.2 + Math.random() * 2.4);
    }
    // A few embers always drift up from the ridgeline.
    this.ambient += dt * 2.4;
    if (this.ambient > 1) { this.ambient = 0; this.add(Math.random() * w, h * (0.7 + Math.random() * 0.3), 12, -26 - Math.random() * 34, 5 + Math.random() * 5, 0.9 + Math.random() * 1.6); }
    this.list = this.list.filter((p) => {
      p.life += dt;
      p.vx += (Math.sin(time * 1.7 + p.seed + p.y * 0.012) * 70 + 8) * dt;
      p.vy += -36 * dt;
      const drag = Math.exp(-1.1 * dt);
      p.vx *= drag; p.vy *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt;
      return p.life < p.span && p.y > -20;
    });
  }
  static glow(p: Spark, time: number) { const t = p.life / p.span; return Math.min(1, p.life * 9) * (1 - t) * (0.75 + 0.25 * Math.sin(time * 5 + p.seed)); }
}

// ---- shaders ----
const VERT = `#version 300 es
out vec2 uv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;
const HEAD = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 uv; out vec4 o; uniform float aspect,dt,time;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+17.; a*=.5; } return s; }
float capsule(vec2 p,vec2 a,vec2 b){ vec2 d=b-a; float t=clamp(dot(p-a,d)/max(dot(d,d),1e-6),0.,1.); return length(p-a-d*t); }
`;
// Velocity: carried by itself, lifted by heat, stirred by noise and vorticity, pushed by the pointer.
const FLOW = HEAD + `uniform sampler2D vel,dye; uniform vec2 texel,pa,pb,push; uniform float power;
void main(){
  vec2 at=uv-dt*texture(vel,uv).xy/vec2(aspect,1.);
  vec2 v=texture(vel,at).xy*exp(-1.1*dt);
  float heat=texture(dye,uv).r;
  float l=texture(vel,uv-vec2(texel.x,0)).y,r=texture(vel,uv+vec2(texel.x,0)).y,b=texture(vel,uv-vec2(0,texel.y)).x,t=texture(vel,uv+vec2(0,texel.y)).x;
  float w=(r-l-t+b);
  vec2 p=uv*vec2(aspect,1.);
  float n1=noise(p*9.+vec2(0,-time*2.6)),n2=noise(p*21.+vec2(7.,-time*4.4));
  v.y+=dt*heat*2.9;
  v.x+=dt*heat*((n1-.5)*5.4+(n2-.5)*4.2);
  v+=dt*vec2(b-t,r-l)*sign(w)*.0+dt*w*vec2((n2-.5),(n1-.5))*3.;
  v.x+=dt*.03;
  float d=capsule(p,pa,pb); v+=push*exp(-d*d*900.)*min(1.,dt*11.);
  float edge=smoothstep(0.,.02,uv.x)*smoothstep(0.,.02,1.-uv.x)*smoothstep(0.,.02,uv.y);
  o=vec4(clamp(v,-3.,3.)*edge,0,1);
}`;
const DIVERGE = HEAD + `uniform sampler2D vel; uniform vec2 texel;
void main(){ float l=texture(vel,uv-vec2(texel.x,0)).x,r=texture(vel,uv+vec2(texel.x,0)).x,b=texture(vel,uv-vec2(0,texel.y)).y,t=texture(vel,uv+vec2(0,texel.y)).y; o=vec4(.5*(r-l+t-b),0,0,1); }`;
const PRESSURE = HEAD + `uniform sampler2D prs,div; uniform vec2 texel;
void main(){ float l=texture(prs,uv-vec2(texel.x,0)).x,r=texture(prs,uv+vec2(texel.x,0)).x,b=texture(prs,uv-vec2(0,texel.y)).x,t=texture(prs,uv+vec2(0,texel.y)).x; o=vec4((l+r+b+t-texture(div,uv).x)*.25,0,0,1); }`;
const PROJECT = HEAD + `uniform sampler2D vel,prs; uniform vec2 texel;
void main(){ float l=texture(prs,uv-vec2(texel.x,0)).x,r=texture(prs,uv+vec2(texel.x,0)).x,b=texture(prs,uv-vec2(0,texel.y)).x,t=texture(prs,uv+vec2(0,texel.y)).x; o=vec4(texture(vel,uv).xy-.5*vec2(r-l,t-b),0,1); }`;
// Dye: r = heat, g = smoke. Heat cools unevenly, which tears the flame into tongues.
const HEAT = HEAD + `uniform sampler2D vel,dye; uniform vec2 pa,pb; uniform float power;
void main(){
  vec2 at=uv-dt*texture(vel,uv).xy/vec2(aspect,1.);
  vec4 c=texture(dye,at); vec2 p=uv*vec2(aspect,1.);
  float n=fbm(p*vec2(15.,8.)+vec2(0,-time*2.3));
  float cooled=max(0.,c.r*exp(-.72*dt)-dt*(.2+3.*n*n*(1.25-min(c.r,1.))));
  float smoke=c.g*exp(-.62*dt)+(c.r-cooled)*.20;
  float d=capsule(p,pa,pb);
  float r=.020+.013*min(power,1.6);
  float src=exp(-d*d/(r*r))*(.42+1.05*noise(p*vec2(44.,26.)+vec2(0,-time*9.)));
  cooled=max(cooled,min(1.08,src*(.62+.5*power)));
  o=vec4(cooled,min(smoke,1.2),0,1);
}`;
const SHOW = HEAD + `uniform sampler2D dye,lines; uniform vec2 flame,px; uniform float power; uniform vec4 areas[4];
vec3 ramp(float h){
  vec3 c=mix(vec3(.10,.008,.004),vec3(.557,.122,.071),smoothstep(.03,.22,h));
  c=mix(c,vec3(.89,.27,.10),smoothstep(.17,.40,h)); c=mix(c,vec3(1.,.54,.18),smoothstep(.34,.62,h));
  c=mix(c,vec3(1.,.82,.44),smoothstep(.56,.86,h)); return mix(c,vec3(1.,.97,.86),smoothstep(.84,1.15,h)); }
void main(){
  vec2 p=uv*vec2(aspect,1.);
  vec2 warp=(vec2(noise(p*46.+vec2(0,-time*5.)),noise(p*46.+vec2(31.,-time*5.)))-.5)*.0085;
  vec4 c=texture(dye,uv+warp*vec2(1./aspect,1.));
  float h=c.r, a=smoothstep(.035,.34,h);
  vec3 fire=ramp(h)*a*(.86+.3*h);
  vec2 q=p-(flame+vec2(0.,.06)); float d2=dot(q,q);
  float flick=.88+.12*noise(vec2(time*7.,3.));
  float near=exp(-d2*15.)*flick*min(power,1.3), wide=exp(-d2*3.1)*flick*min(power,1.3);
  vec3 light=vec3(1.,.42,.13)*near*.17+vec3(.62,.16,.06)*wide*.16;
  vec4 art=texture(lines,uv);
  light+=vec3(1.,.56,.22)*art.a*(near*1.25+wide*.62);
  float s=c.g*(1.-a); vec3 smoke=mix(vec3(.10,.095,.09),vec3(.62,.27,.12),clamp(near*1.5,0.,1.))*s*.52;
  // Behind text the fire is held to a deep ember glow, so letters keep their contrast.
  float cover=0.; for(int i=0;i<4;i++){ vec4 r=areas[i]; if(r.z<=0.) continue; vec2 e=abs(uv/px-r.xy)-r.zw; float m=length(max(e,0.))+min(max(e.x,e.y),0.); cover=max(cover,1.-smoothstep(0.,46.,m)); }
  vec3 col=fire+light+smoke;
  float lum=dot(col,vec3(.2126,.7152,.0722));
  vec3 held=mix(col,vec3(.36,.075,.03)*min(1.,lum*2.4),.55); float hl=dot(held,vec3(.2126,.7152,.0722)); held*=min(1.,.26/max(hl,1e-4));
  col=mix(col,held,cover); a*=mix(1.,.75,cover);
  o=vec4(col,clamp(a*.94+s*.42,0.,1.));
}`;
const SPARK_V = `#version 300 es
layout(location=0) in vec4 p; out float g; uniform vec2 size; uniform float ratio;
void main(){ g=p.w; gl_Position=vec4(p.x/size.x*2.-1.,1.-p.y/size.y*2.,0,1); gl_PointSize=p.z*ratio*5.; }`;
const SPARK_F = `#version 300 es
precision highp float; in float g; out vec4 o;
void main(){ float d=length(gl_PointCoord-.5)*2.; float core=smoothstep(.34,.0,d),halo=exp(-d*d*5.)*(1.-smoothstep(.8,1.,d)); o=vec4((vec3(1.,.9,.62)*core+vec3(1.,.42,.12)*halo*.62)*g,0.); }`;

type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number };
type Pair = { read: Target; write: Target; swap(): void };

/** The WebGL2 flame, or null when the browser or GPU can't run it. */
export function createFlameGL(canvas: HTMLCanvasElement): FlameRenderer | null {
  const context = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
  if (!context || !(context.getExtension("EXT_color_buffer_float") || context.getExtension("EXT_color_buffer_half_float"))) return null;
  const gl = context;

  type Program = { id: WebGLProgram; at: (name: string) => WebGLUniformLocation | null };
  const shaders: WebGLShader[] = [];
  const build = (vert: string, frag: string): Program => {
    const id = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(id, s); shaders.push(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    }
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(id) ?? "link");
    const cache = new Map<string, WebGLUniformLocation | null>();
    return { id, at: (n) => { if (!cache.has(n)) cache.set(n, gl.getUniformLocation(id, n)); return cache.get(n)!; } };
  };
  let P: Record<"flow" | "diverge" | "pressure" | "project" | "heat" | "show" | "spark", Program>;
  try {
    P = { flow: build(VERT, FLOW), diverge: build(VERT, DIVERGE), pressure: build(VERT, PRESSURE), project: build(VERT, PROJECT), heat: build(VERT, HEAT), show: build(VERT, SHOW), spark: build(SPARK_V, SPARK_F) };
  } catch (e) { console.warn("Fire: using the simple flame.", e); return null; }

  const empty = gl.createVertexArray(), sparkVao = gl.createVertexArray(), sparkBuffer = gl.createBuffer();
  gl.bindVertexArray(sparkVao); gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuffer); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  const lines = gl.createTexture();
  const smooth = () => { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); };
  gl.bindTexture(gl.TEXTURE_2D, lines); smooth();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));

  const target = (w: number, h: number): Target => {
    const tex = gl.createTexture()!, fbo = gl.createFramebuffer()!;
    gl.bindTexture(gl.TEXTURE_2D, tex); smooth();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex, fbo, w, h };
  };
  const pair = (w: number, h: number): Pair => ({ read: target(w, h), write: target(w, h), swap() { [this.read, this.write] = [this.write, this.read]; } });
  let vel: Pair, prs: Pair, dye: Pair, div: Target, made: Target[] = [];
  let level = 0, W = 1, H = 1, time = Math.random() * 40;
  let areas: Rect[] = [];
  let last: [number, number] | null = null;
  const sparks = new Sparks();

  const free = () => { for (const t of made) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); } made = []; };
  const allocate = () => {
    free();
    const q = QUALITY[level], aspect = Math.min(3, Math.max(0.4, W / H)), size = (h: number): [number, number] => [Math.round(h * aspect), h];
    vel = pair(...size(q.flow)); prs = pair(...size(q.flow)); dye = pair(...size(q.heat)); div = target(...size(q.flow));
    made = [vel.read, vel.write, prs.read, prs.write, dye.read, dye.write, div];
    const scale = Math.min(window.devicePixelRatio || 1, q.scale);
    canvas.width = Math.max(1, Math.round(W * scale)); canvas.height = Math.max(1, Math.round(H * scale));
    sparks.max = q.sparks;
  };

  const use = (p: Program, out: Target | null, dt: number) => {
    gl.useProgram(p.id);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out?.fbo ?? null);
    gl.viewport(0, 0, out?.w ?? canvas.width, out?.h ?? canvas.height);
    gl.uniform1f(p.at("aspect"), W / H); gl.uniform1f(p.at("dt"), dt); gl.uniform1f(p.at("time"), time);
    if (out) gl.uniform2f(p.at("texel"), 1 / vel.read.w, 1 / vel.read.h);
  };
  const bind = (p: Program, name: string, unit: number, tex: WebGLTexture) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(p.at(name), unit); };
  const draw = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  return {
    resize(width, height) { if (width === W && height === H && made.length) return; W = Math.max(1, width); H = Math.max(1, height); last = null; allocate(); },
    setQuality(next) { level = Math.min(LOWEST_QUALITY, Math.max(0, next)); if (W > 1) allocate(); },
    setTextAreas(rects) { areas = rects.slice(0, 4); },
    setLines(source) { gl.bindTexture(gl.TEXTURE_2D, lines); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); },
    burst(x, y, count) { sparks.burst(x, y, count); },
    frame(elapsed, input) {
      if (!made.length || gl.isContextLost()) return;
      const dt = Math.min(elapsed, 1 / 30);
      time += dt;
      const here: [number, number] = [input.x / H, 1 - input.y / H], from = last ?? here;
      last = here;
      gl.disable(gl.BLEND); gl.bindVertexArray(empty);

      use(P.flow, vel.write, dt); bind(P.flow, "vel", 0, vel.read.tex); bind(P.flow, "dye", 1, dye.read.tex);
      gl.uniform2f(P.flow.at("pa"), ...from); gl.uniform2f(P.flow.at("pb"), ...here);
      gl.uniform2f(P.flow.at("push"), Math.max(-1.4, Math.min(1.4, input.vx / H * 0.45)), Math.max(-1.4, Math.min(1.4, -input.vy / H * 0.45)));
      gl.uniform1f(P.flow.at("power"), input.power); draw(); vel.swap();

      use(P.diverge, div, dt); bind(P.diverge, "vel", 0, vel.read.tex); draw();
      for (let i = 0; i < QUALITY[level].solve; i++) { use(P.pressure, prs.write, dt); bind(P.pressure, "prs", 0, prs.read.tex); bind(P.pressure, "div", 1, div.tex); draw(); prs.swap(); }
      use(P.project, vel.write, dt); bind(P.project, "vel", 0, vel.read.tex); bind(P.project, "prs", 1, prs.read.tex); draw(); vel.swap();

      use(P.heat, dye.write, dt); bind(P.heat, "vel", 0, vel.read.tex); bind(P.heat, "dye", 1, dye.read.tex);
      gl.uniform2f(P.heat.at("pa"), ...from); gl.uniform2f(P.heat.at("pb"), ...here); gl.uniform1f(P.heat.at("power"), input.power); draw(); dye.swap();

      use(P.show, null, dt); bind(P.show, "dye", 0, dye.read.tex); bind(P.show, "lines", 1, lines);
      gl.uniform2f(P.show.at("flame"), ...here); gl.uniform1f(P.show.at("power"), input.power); gl.uniform2f(P.show.at("px"), 1 / W, 1 / H);
      const flat = new Float32Array(16);
      areas.forEach((r, i) => flat.set([r.x + r.w / 2, H - r.y - r.h / 2, r.w / 2, r.h / 2], i * 4));
      gl.uniform4fv(P.show.at("areas"), flat); draw();

      sparks.step(dt, time, input, W, H);
      if (sparks.list.length) {
        const data = new Float32Array(sparks.list.length * 4);
        sparks.list.forEach((p, i) => data.set([p.x, p.y, p.size, Sparks.glow(p, time)], i * 4));
        gl.useProgram(P.spark.id); gl.bindVertexArray(sparkVao); gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
        gl.uniform2f(P.spark.at("size"), W, H); gl.uniform1f(P.spark.at("ratio"), canvas.width / W);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.POINTS, 0, sparks.list.length);
      }
    },
    dispose() {
      free();
      for (const p of Object.values(P)) gl.deleteProgram(p.id);
      shaders.forEach((s) => gl.deleteShader(s));
      gl.deleteTexture(lines); gl.deleteBuffer(sparkBuffer); gl.deleteVertexArray(empty); gl.deleteVertexArray(sparkVao);
    },
  };
}

/** Lightweight fallback: soft glowing particles on a 2D canvas. */
export function createFlame2D(canvas: HTMLCanvasElement): FlameRenderer | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  let W = 1, H = 1, time = 0, count = 70, areas: Rect[] = [], art: HTMLCanvasElement | null = null;
  const sparks = new Sparks();
  sparks.max = 60;
  const puffs: { x: number; y: number; vx: number; vy: number; life: number; span: number; r: number }[] = [];
  const stops: [number, string][] = [[0, "255,236,190"], [0.3, "255,170,70"], [0.6, "227,82,45"], [1, "142,31,18"]];
  // One soft sprite per color, so each frame only copies images.
  const sprites = stops.map(([, rgb]) => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d")!, f = g.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, `rgba(${rgb},.55)`); f.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = f; g.fillRect(0, 0, 64, 64); return c; });
  return {
    resize(w, h) { W = w; H = h; canvas.width = w; canvas.height = h; },
    setQuality(level) { count = [70, 55, 40, 28][level] ?? 28; },
    setTextAreas(rects) { areas = rects; },
    setLines(source) { art = source; },
    burst(x, y, n) { sparks.burst(x, y, Math.min(n, 24)); },
    frame(elapsed, input) {
      const dt = Math.min(elapsed, 1 / 20);
      time += dt;
      ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H);
      const glow = ctx.createRadialGradient(input.x, input.y - 40, 0, input.x, input.y - 40, 380);
      if (art) { // light the line art: draw it, then keep only what's near the flame
        ctx.drawImage(art, 0, 0, W, H);
        glow.addColorStop(0, "rgba(255,150,70,.9)"); glow.addColorStop(1, "rgba(255,120,50,0)");
        ctx.globalCompositeOperation = "source-in"; ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
      }
      ctx.globalCompositeOperation = "lighter";
      while (puffs.length < count * Math.min(1.2, input.power + 0.2)) puffs.push({ x: input.x + (Math.random() - 0.5) * 34, y: input.y, vx: (Math.random() - 0.5) * 46 + input.vx * 0.1, vy: -110 - Math.random() * 130, life: Math.random() * 0.2, span: 0.5 + Math.random() * 0.55, r: 26 + Math.random() * 24 });
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i];
        p.life += dt; p.x += (p.vx + Math.sin(time * 9 + p.y * 0.04) * 34) * dt; p.y += p.vy * dt;
        const k = p.life / p.span;
        if (k >= 1) { puffs.splice(i, 1); continue; }
        const r = p.r * (1 - k * 0.72);
        ctx.globalAlpha = 1 - k;
        ctx.drawImage(sprites[Math.min(3, Math.floor(k * 4))], p.x - r, p.y - r, r * 2, r * 2);
      }
      sparks.step(dt, time, input, W, H);
      ctx.fillStyle = "#ffb45e";
      for (const p of sparks.list) { ctx.globalAlpha = Sparks.glow(p, time); ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.7, 0, 7); ctx.fill(); }
      // Keep text readable: thin the fire behind it.
      ctx.globalCompositeOperation = "destination-out"; ctx.globalAlpha = 0.68;
      for (const a of areas) ctx.fillRect(a.x, a.y, a.w, a.h);
      ctx.globalAlpha = 1;
    },
    dispose() { puffs.length = 0; },
  };
}
