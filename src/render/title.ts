/** Title backdrop: the nave, the dead sun in its window, and one lit figure among statues that are not all asleep. */
import type { EnemyKind } from '../core/index';
import { paintCreature } from './art/atlas';
import { DEPTHS, HERO, HORIZON, SPAN, WINDOW, paintArcade, paintHero, paintNave, paintRose } from './art/title';
import { clamp01, inOut } from './easing';
import { Curtain, collect, type GL, type Program, QuadBatch, coverage, getContext, program, texture, uploadCanvas } from './gl';
import { NO_INSETS, computeLayout } from './layout';
import { Pace, Rest, SLOWEST, fadeIn } from './pace';
import { Particles } from './particles';
import { Post } from './post';
import { sheetScale } from './renderer';
import { FX, FX_SOFT_FS, FX_LAYOUT, FX_STRIDE, FX_VS } from './shaders';
import { paintAhead } from './sheet';
import type { Quality, TitleScene } from './types';

export const LAYER_VS = `
layout(location=0) in vec2 aCorner; uniform vec4 uRect; uniform vec4 uView; out vec2 vUv, vP;
void main(){ vUv = aCorner; vP = uRect.xy + aCorner*uRect.zw; gl_Position = vec4(vP*uView.xy + uView.zw, 0., 1.); }`;

const LAYER_FS = `
in vec2 vUv, vP; out vec4 o;
uniform sampler2D uA, uB, uC; uniform int uKind; uniform float uDepth, uStone, uTime, uHdr, uEye, uFlip; uniform vec4 uLamp; uniform vec3 uRose;
const float H = ${HORIZON};
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return vnoise(p)*.55 + vnoise(p*2.03+7.1)*.3 + vnoise(p*4.1+3.7)*.15; }
const vec3 COLD = vec3(.13,.19,.4), WARM = vec3(1.,.53,.2), FOG = vec3(.018,.026,.066);
vec3 shade(vec3 alb, vec3 pos, vec3 n, float wrap){
  vec3 l = vec3((uLamp.xy-vec2(0.,H))*uLamp.z, uLamp.z) - pos; float d = length(l); l /= d;
  float att = uLamp.w/(1.+d*d*7.);
  vec3 c = WARM*6.*att*clamp((dot(n,l)+wrap)/(1.+wrap),0.,1.);
  // The rose is a broad cold source far down the nave.
  vec3 r = vec3(0.,-1.1,4.4)-pos; float rd = length(r); r /= rd;
  c += COLD*1.7*clamp((dot(n,r)+.25)/1.25,0.,1.)/(1.+rd*rd*.09);
  return alb*alb*(c + COLD*.13);
}
vec3 fog(vec3 c, float d){ return mix(c, FOG, 1.-exp(-max(d-1.,0.)*.33)); }
void main(){
  vec2 uv = vUv;
  if (uKind == 3) { // figures
    if (uFlip > .5) uv.x = 1.-uv.x;
    vec4 f = texture(uA, uv), s = texture(uB, uv); vec3 e = texture(uC, uv).rgb;
    float n0 = fbm(uv*9.); float up = 1.-uv.y;
    float fr = uStone*1.5-.25; float st = uStone > .999 ? 1. : uStone < .001 ? 0. : smoothstep(fr+.06, fr-.06, up*.8+n0*.35-.1);
    vec4 c = mix(f, s, st); if (c.a < .004) discard;
    vec2 px = vec2(.016, 0.); float lod = 3.;
    float gx = textureLod(uA, uv+px, lod).a - textureLod(uA, uv-px, lod).a, gy = textureLod(uA, uv+px.yx, lod).a - textureLod(uA, uv-px.yx, lod).a;
    if (uFlip > .5) gx = -gx;
    vec3 n = normalize(vec3(-gx*1.5, -gy*1.5, -.75));
    vec3 pos = vec3((vP-vec2(0.,H))*uDepth, uDepth);
    vec3 col = shade(c.rgb/c.a, pos, n, .35);
    float edge = clamp(length(vec2(gx,gy))*1.1, 0., 1.);
    col += vec3(.10,.14,.24)*edge*.32*(.4+.6*clamp(-gy*2.+.4,0.,1.));
    float ember = (uStone>.001&&uStone<.999) ? smoothstep(.14,0.,abs(up*.8+n0*.35-.1-fr)) : 0.;
    col = fog(col, uDepth) + e*e*2.4*(1.-st)*uEye/c.a + vec3(1.,.6,.25)*ember*.35;
    o = vec4(col*c.a*uHdr, c.a); return;
  }
  if (uKind == 2) { // the rose
    vec2 q = uv*2.-1.; float r = length(q); vec3 g = texture(uA, uv).rgb; float a = texture(uA, uv).a;
    float pulse = .85+.15*sin(uTime*.35);
    float spill = exp(-r*r*2.2)*.28;
    o = vec4((g*g*(1.5*pulse) + vec3(.30,.42,.85)*spill*.5)*uHdr, a); return;
  }
  if (uKind == 4) { // air: rays from the rose, glow round the lamp, drifting dust
    vec2 q = vP-uRose.xy; float r = length(q); float a = atan(q.x, q.y);
    float rays = pow(vnoise(vec2(a*9.+uTime*.02, 1.))*.6+vnoise(vec2(a*23.-uTime*.035, 4.))*.4, 1.7);
    float m = smoothstep(uRose.z*.7, uRose.z*1.8, r)*exp(-r*1.75)*smoothstep(1.9,.25,abs(a));
    float dust = fbm(vP*vec2(5.,6.)+vec2(uTime*.03,-uTime*.02));
    vec3 c = vec3(.25,.36,.75)*rays*m*(.25+dust*.95)*.42;
    vec2 l = vP-uLamp.xy; float d = length(l); float br = .6+.7*fbm(vP*4.+vec2(-uTime*.05,uTime*.03));
    c += WARM*uLamp.w*(exp(-d*5.)*.15+exp(-d*17.)*.3)*br;
    o = vec4(c*uHdr, 0.); return;
  }
  vec4 t = texture(uA, uv); if (t.a < .004) discard;
  vec3 alb = t.rgb/t.a; vec3 pos, n; float d = uDepth;
  if (uKind == 1) {
    float k = (vP.y-H)/.46; bool flr = k > 1./4.4; d = flr ? 1./k : 4.4;
    pos = vec3((vP-vec2(0.,H))*d, d); n = flr ? vec3(0.,-1.,0.) : vec3(0.,0.,-1.);
    vec3 col = shade(alb, pos, n, flr ? .12 : .4);
    if (flr) { // the window lies along the wet floor
      float w = vnoise(vec2(pos.x*7., d*9.)); float x = vP.x*(1.+.25*(w-.5));
      col += vec3(.20,.29,.62)*exp(-pow(x/(.075+.10*k),2.))*(.12+.5*w*w)*smoothstep(1.35,.3,k)*(.4+alb.r);
      float lx = pos.x-uLamp.x*uLamp.z; col += WARM*uLamp.w*exp(-lx*lx*18.)*smoothstep(uLamp.z*.62,uLamp.z*.95,d)*exp(-abs(d-uLamp.z)*1.8)*.5*(.3+w);
      float under = smoothstep(.34,.03,length(vec2((pos.x-uLamp.x*uLamp.z+.2)*1.1, (d-uLamp.z)*1.6))); col *= 1.-under*.6;
    }
    o = vec4(fog(col, d)*uHdr, 1.); return;
  }
  pos = vec3((vP-vec2(0.,H))*d, d);
  vec2 e = vec2(.0016,0.); float lx = dot(texture(uA,uv+e).rgb-texture(uA,uv-e).rgb, vec3(.33)), ly = dot(texture(uA,uv+e.yx).rgb-texture(uA,uv-e.yx).rgb, vec3(.33));
  n = normalize(vec3(-lx*1.6,-ly*1.6,-.8));
  float side = sign(-vP.x); // inner faces turn towards the aisle
  n = normalize(n + vec3(side*.35, 0., 0.));
  o = vec4(fog(shade(alb, pos, n, .2), d)*uHdr, 1.)*t.a;
}`;

interface Statue { kind: EnemyKind; x: number; d: number; flip: boolean; pose: 'idle' | 'windup'; scale: number }

/** World positions: x at depth 1. Mirrored pairs so that any crop keeps company on both sides. */
const STATUES: readonly Statue[] = [
  { kind: 'cantor', x: -0.50, d: 2.9, flip: false, pose: 'idle', scale: 1 },
  { kind: 'husk', x: 0.31, d: 2.9, flip: true, pose: 'idle', scale: 1 },
  { kind: 'brute', x: -0.60, d: 2.05, flip: false, pose: 'idle', scale: 1 },
  { kind: 'cantor', x: 0.36, d: 2.1, flip: true, pose: 'windup', scale: 1 },
  { kind: 'husk', x: -0.46, d: 1.42, flip: false, pose: 'windup', scale: 1 },
  { kind: 'sexton', x: 1.02, d: 1.62, flip: false, pose: 'idle', scale: 1 },
  { kind: 'wraith', x: -0.98, d: 1.55, flip: false, pose: 'windup', scale: 1.05 },
];
/** Grid on which arcades are cut to what can be seen of them. */
const COLS = 50;
const ROWS = 28;
const TILE = 0.42;
const FLOOR = 0.46;
/** Milliseconds a frame for painting: the scene's own art first, then the game's. */
const JOB_MS = 10;
const AHEAD_MS = 3;
/** Height that stays put when the view zooms. */
const ANCHOR = 0.62;

/** The parts of an arcade that can be seen, as triangles over the unit square. */
interface Mesh { vao: WebGLVertexArrayObject; buf: WebGLBuffer; n: number }

interface Fig { a: WebGLTexture | null; b: WebGLTexture | null; e: WebGLTexture | null; w: number; foot: number }
interface Gpu {
  layer: Program; fx: Program; post: Post;
  tri: WebGLVertexArrayObject; buf: WebGLBuffer; batch: QuadBatch;
  arcades: { tex: WebGLTexture; mesh: Mesh }[]; nave: WebGLTexture | null; rose: WebGLTexture | null; hero: Fig | null; figs: Fig[];
  /** Painting still to be done, last first. */
  jobs: (() => void)[];
}

export function buildTitle(canvas: HTMLCanvasElement, opts: { reducedMotion?: boolean; quality?: Quality; from?: number } = {}): TitleScene {
  const gl: GL = getContext(canvas);
  const low = opts.quality === 'low';
  const calm = opts.reducedMotion ? 0 : 1;
  const motes = new Particles(low ? 60 : 160);
  const stone = STATUES.map(() => 1);
  let gpu: Gpu | null = null;
  let linked = (): boolean => false;
  const curtain = new Curtain(gl, canvas);
  /** The frame before this one was drawn too, so the time between them tells how long that took. */
  let drew = false;
  const rest = new Rest();
  let css = { w: 1, h: 1, dpr: 1 };
  let dirty = true;
  let last = -1;
  let time = opts.from ?? 0;
  let disposed = false;
  const view = new Float32Array(4);
  let pace = new Pace();
  /** Milliseconds since the first picture, by the clock on the wall. */
  let age = -1;

  function upload(c: HTMLCanvasElement, keep = false): WebGLTexture {
    const t = texture(gl, gl.LINEAR_MIPMAP_LINEAR);
    uploadCanvas(gl, t, c, true, true);
    if (!keep) c.width = c.height = 0;
    return t;
  }

  /** Everything is painted by small jobs, one or two a frame, and the scene fades in when they are done. */
  function build(): Gpu {
    const px = low ? 560 : 800;
    const cell = low ? 256 : 420;
    const tri = gl.createVertexArray()!;
    const buf = gl.createBuffer()!;
    gl.bindVertexArray(tri);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    const g: Gpu = {
      layer: program(gl, LAYER_VS, LAYER_FS), fx: program(gl, FX_VS, FX_SOFT_FS), post: new Post(gl, low), tri, buf,
      batch: new QuadBatch(gl, FX_STRIDE, FX_LAYOUT, 400),
      arcades: [], nave: null, rose: null, hero: null, figs: [], jobs: [],
    };
    // Most of an arcade is open, or stands behind a nearer one. Only the rest is worth its light.
    const covers: Uint8Array[] = [];
    const cut = (c: HTMLCanvasElement): Mesh => {
      const { some, all } = coverage(c, COLS, ROWS);
      const hidden = (x: number, y: number): boolean => covers.some((m) => {
        // The layers slide past each other by less than one cell.
        for (let k = Math.max(0, x - 1); k <= Math.min(COLS - 1, x + 1); k++) if (!m[y * COLS + k]) return false;
        return true;
      });
      const v: number[] = [];
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const from = x;
        while (x < COLS && some[y * COLS + x] && !hidden(x, y)) x++;
        if (x === from) continue;
        const [a, b, t, u] = [from / COLS, x / COLS, y / ROWS, (y + 1) / ROWS];
        v.push(a, t, b, t, a, u, a, u, b, t, b, u);
      }
      covers.push(all);
      const m = { vao: gl.createVertexArray()!, buf: gl.createBuffer()!, n: v.length / 2 };
      gl.bindVertexArray(m.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      return m;
    };
    // Painting and uploading are separate jobs: both are slow for large pictures.
    const picture = (paint: () => HTMLCanvasElement, done: (t: WebGLTexture) => void): (() => void)[] => {
      let c: HTMLCanvasElement;
      return [() => { c = paint(); }, () => done(upload(c))];
    };
    g.jobs.push(
      ...picture(() => paintNave(px), (t) => { g.nave = t; }),
      ...picture(() => paintRose(low ? 384 : 768), (t) => { g.rose = t; }),
      () => {
        const h = paintHero(low ? 420 : 900);
        g.hero = { w: HERO.units / 100, foot: HERO.foot / 100, a: null, b: null, e: null };
        g.jobs.push(() => { g.hero!.e = upload(h.emissive); }, () => { g.hero!.a = g.hero!.b = upload(h.albedo); });
      },
      ...DEPTHS.flatMap((d, i) => {
        let c: HTMLCanvasElement;
        let mesh: Mesh;
        return [() => { c = paintArcade(px, d, 31 + i * 7); }, () => { mesh = cut(c); }, () => { g.arcades[i] = { tex: upload(c), mesh }; }];
      }),
      ...STATUES.flatMap((s, i) => {
        let f: ReturnType<typeof paintCreature>;
        return [
          () => { f = paintCreature(s.kind, s.pose, cell); },
          () => {
            // Kept on the canvas: it is hardened next.
            const a = upload(f.albedo, true);
            g.figs[i] = { a, b: a, e: upload(f.emissive), w: f.w, foot: f.foot };
          },
          () => f.harden(),
          () => { g.figs[i]!.b = upload(f.albedo); },
        ];
      }),
      () => targets(g),
    );
    g.jobs.reverse();
    linked = collect(gl, [g.layer, g.fx, ...g.post.programs]);
    return g;
  }

  function targets(g: Gpu): void {
    if (!dirty) return;
    dirty = false;
    const k = (low ? 0.7 : Math.min(1, 1.5 / css.dpr)) * pace.scale;
    const w = Math.max(1, Math.round(css.w * css.dpr));
    const h = Math.max(1, Math.round(css.h * css.dpr));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    g.post.resize(canvas.width * k, canvas.height * k);
  }

  const quad = (g: Gpu): void => { gl.bindVertexArray(g.tri); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null); };

  function fx(g: Gpu, mode: number, x: number, y: number, hw: number, hh: number, r: number, gr: number, b: number, a: number, p0: number): void {
    const o = g.batch.next();
    if (o < 0) return;
    g.batch.data.set([x, y, hw, hh, r, gr, b, a, mode, 0, p0, 0], o);
  }

  function draw(g: Gpu, dt: number): void {
    const { post } = g;
    const aspect = css.w / css.h;
    const wide = clamp01((aspect - 0.7) / 0.7);
    // Landscape moves the whole nave into the right 60% and leaves the left to the menu. In portrait the menu covers
    // the lower half, so the figure grows until head and lantern clear it.
    const hd = 1.28 + (1 - wide) * 0.75;
    const hx = 0.31 * wide * Math.min(1, aspect / 1.78);
    const hs = (TILE * (0.93 + 0.21 * (1 - wide))) / hd;
    const hy = HORIZON + FLOOR / hd;
    const sway = Math.sin(time * 0.9) * 0.006 * calm;
    // Now and then the draught takes the flame, and for a breath the stones remember.
    const cycle = (time % 13) / 13;
    const gust = calm * inOut(clamp01((cycle - 0.62) / 0.05)) * (1 - inOut(clamp01((cycle - 0.8) / 0.07)));
    const flick = 1 + calm * (0.04 * Math.sin(time * 9.3) + 0.035 * Math.sin(time * 15.1 + 2)) - gust * 0.62;
    const lx = hx + (HERO.flameX + sway) * hs;
    const ly = hy + HERO.flameY * hs;
    const cam = Math.sin(time * 0.11) * 0.02 * calm;
    // Wide windows zoom in, because the painted layers end at SPAN.
    const zoom = Math.max(1.02, 0.575 * aspect);
    const pan = (0.2 * aspect * wide) / zoom;
    const sx = (2 * zoom) / aspect;
    const sy = -2 * zoom;
    const setView = (p: Program, d: number): void => {
      view[0] = sx;
      view[1] = sy;
      view[2] = (cam / d + pan) * sx;
      view[3] = 1 + 2 * ANCHOR * (zoom - 1);
      gl.uniform4fv(p.u('uView'), view);
    };
    post.into(post.main);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const L = g.layer;
    const hdr = post.scale;
    gl.useProgram(L.id);
    gl.uniform1i(L.u('uA'), 0);
    gl.uniform1i(L.u('uB'), 1);
    gl.uniform1i(L.u('uC'), 2);
    gl.uniform1f(L.u('uHdr'), hdr);
    gl.uniform1f(L.u('uTime'), time);
    gl.uniform4f(L.u('uLamp'), lx, ly, hd, flick);
    gl.uniform3f(L.u('uRose'), WINDOW.x, WINDOW.y, WINDOW.r);
    const plane = (kind: number, tex: WebGLTexture | null, d: number, mesh?: Mesh): void => {
      gl.uniform1i(L.u('uKind'), kind);
      gl.uniform1f(L.u('uDepth'), d);
      gl.uniform4f(L.u('uRect'), -SPAN.x, SPAN.y, SPAN.w, SPAN.h);
      setView(L, d);
      post.bind(0, tex);
      if (!mesh) { quad(g); return; }
      gl.bindVertexArray(mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
      gl.bindVertexArray(null);
    };
    // On from the start, though the nave is solid: some drivers compile a shader anew for each way of blending.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    plane(1, g.nave, 3);
    const R = WINDOW.r * 1.15;
    gl.uniform1i(L.u('uKind'), 2);
    gl.uniform4f(L.u('uRect'), WINDOW.x - R, WINDOW.y - R, R * 2, R * 2);
    setView(L, 4.4);
    post.bind(0, g.rose);
    quad(g);
    const figure = (f: Fig, x: number, d: number, scale: number, flip: boolean, st: number, eye: number, breath: number): void => {
      gl.uniform1i(L.u('uKind'), 3);
      gl.uniform1f(L.u('uDepth'), d);
      gl.uniform1f(L.u('uStone'), st);
      gl.uniform1f(L.u('uEye'), eye);
      gl.uniform1f(L.u('uFlip'), flip ? 1 : 0);
      const w = f.w * scale;
      const h = w * breath;
      gl.uniform4f(L.u('uRect'), x - w / 2, HORIZON + FLOOR / d - f.foot * scale * breath, w, h);
      setView(L, d);
      post.bind(0, f.a);
      post.bind(1, f.b);
      post.bind(2, f.e);
      quad(g);
    };
    let next = 0;
    let heroDone = false;
    const heroNow = (): void => {
      heroDone = true;
      figure(g.hero!, hx, hd, hs, false, 0, flick, 1 + 0.006 * Math.sin(time * 1.6) * calm);
    };
    for (let i = DEPTHS.length - 1; i >= -1; i--) {
      const near = i >= 0 ? DEPTHS[i]! : 0;
      for (; next < STATUES.length && STATUES[order[next]!]!.d > near; next++) {
        const k = order[next]!;
        const s = STATUES[k]!;
        if (!heroDone && s.d < hd) heroNow();
        const x = s.x / s.d;
        // The same rule as the game: enough light holds it, too little lets it breathe.
        const reach = Math.hypot(s.x - lx * hd, (s.d - hd) * 0.8);
        const lit = flick * 0.98 - reach * 0.52;
        const to = lit > 0.1 ? 1 : 0;
        stone[k]! += Math.sign(to - stone[k]!) * Math.min(Math.abs(to - stone[k]!), dt * 0.9);
        const st = stone[k]!;
        const blink = Math.sin(time * 0.8 + k * 2.3) > 0.985 ? 0.1 : 1;
        figure(g.figs[k]!, x, s.d, (TILE * s.scale) / s.d, s.flip, st, 1.5 * blink, 1 + (1 - st) * 0.012 * Math.sin(time * 2 + k) * calm);
      }
      if (!heroDone && near < hd) heroNow();
      if (i >= 0) plane(0, g.arcades[i]!.tex, near, g.arcades[i]!.mesh);
    }
    gl.uniform1i(L.u('uKind'), 4);
    gl.uniform4f(L.u('uRect'), -SPAN.x * 1.3, -0.1, SPAN.w * 1.3, 1.25);
    setView(L, 2);
    quad(g);
    // Flame and motes.
    gl.useProgram(g.fx.id);
    gl.uniform1f(g.fx.u('uTime'), time);
    gl.uniform1f(g.fx.u('uHdr'), hdr);
    gl.uniform1f(g.fx.u('uMirror'), 0);
    setView(g.fx, hd);
    fx(g, FX.flame, lx, ly - hs * 0.02, hs * 0.06, hs * 0.1 * (1 - gust * 0.5), 1, 0.62, 0.26, 1, 1.3);
    motes.draw(g.batch);
    g.batch.flush();
    gl.disable(gl.BLEND);
    if (Math.random() < dt * 5 * calm) motes.emit(lx, ly - hs * 0.05, { count: 1, life: 2.2, size: 0.0035, speed: 0.02, lift: 0.07, gravity: -0.02, drag: 0.2, color: [1.6, 0.62, 0.18] });
    if (Math.random() < dt * 9 * calm) motes.emit((Math.random() - 0.5) * (aspect / zoom) - pan, Math.random(), { count: 1, life: 6, size: 0.0022, speed: 0.012, drag: 0, color: [0.32, 0.4, 0.62], alpha: 0.8 });

    post.finish({
      bloom: 0.4, knee: 0.7, grain: 0.035, vignette: 0.5, fade: fadeIn(age, 900), time: opts.reducedMotion ? 0 : time,
      shadow: [0.012, 0.012, 0.036], light: [1.03, 1, 0.95],
    }, () => quad(g));
  }
  const order = STATUES.map((_, i) => i).sort((a, b) => STATUES[b]!.d - STATUES[a]!.d);

  const lost = (e: Event): void => { e.preventDefault(); gpu = null; };
  const restored = (): void => { if (!disposed) { gpu = build(); curtain.restored(); pace = new Pace(); dirty = true; } };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);
  gpu = build();

  return {
    frame(timeMs) {
      const gap = last < 0 ? 16 : Math.max(0, timeMs - last);
      const dt = Math.min(0.1, gap / 1000);
      last = timeMs;
      if (disposed || !gpu || gl.isContextLost()) return;
      if (gpu.jobs.length) {
        // Where frames come slowly anyway, more is done in each, but never enough to make a long task.
        const until = performance.now() + Math.max(JOB_MS, Math.min(4 * JOB_MS, dt * 250));
        do gpu.jobs.pop()!(); while (gpu.jobs.length && performance.now() < until);
        return;
      }
      // The driver compiles while we paint.
      if (!linked() || !curtain.ready()) { drew = false; return; }
      if (age < 0) age = (opts.from ?? 0) * 1000;
      else { age += Math.min(SLOWEST, gap); if (drew && pace.tell(gap)) dirty = true; }
      if (dirty) rest.stir();
      if (calm) time += dt;
      motes.update(dt);
      drew = !rest.skip(Math.min(SLOWEST, gap), !calm);
      if (drew) {
        targets(gpu);
        draw(gpu, dt);
        curtain.drawn();
      }
      // The player is reading the menu: a good time to paint the creatures of the first floor.
      const { tile } = computeLayout(css.w, css.h, css.dpr, NO_INSETS, 11, 9, { x: 5, y: 4 });
      paintAhead(sheetScale(low ? 'low' : 'high', tile, css.dpr), AHEAD_MS);
    },
    resize(w, h, dpr) { css = { w: Math.max(1, w), h: Math.max(1, h), dpr: Math.min(3, Math.max(0.5, dpr)) }; dirty = true; },
    dispose() {
      if (disposed) return;
      disposed = true;
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      if (!gpu) return;
      const g = gpu;
      gpu = null;
      g.post.dispose();
      for (const p of [g.layer, g.fx]) gl.deleteProgram(p.id);
      for (const { tex, mesh } of g.arcades) { gl.deleteTexture(tex); gl.deleteVertexArray(mesh.vao); gl.deleteBuffer(mesh.buf); }
      for (const t of [g.nave, g.rose, ...[g.hero, ...g.figs].flatMap((q) => (q ? [q.a, q.b, q.e] : []))]) gl.deleteTexture(t);
      g.batch.dispose();
      gl.deleteVertexArray(g.tri);
      gl.deleteBuffer(g.buf);
    },
  };
}
