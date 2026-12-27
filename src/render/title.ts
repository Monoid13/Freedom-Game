/** Title backdrop: the nave, the dead sun in its window, and one lit figure among statues that are not all asleep. */
import type { EnemyKind } from '../core/index';
import { paintCreature } from './art/atlas';
import { DEPTHS, HERO, HORIZON, SPAN, WINDOW, paintArcade, paintHero, paintNave, paintRose } from './art/title';
import { clamp01, inOut } from './easing';
import { type GL, type Program, QuadBatch, type Target, type TargetFormat, freeTarget, getContext, pickHdr, program, target, texture, uploadCanvas } from './gl';
import { NO_INSETS, computeLayout } from './layout';
import { Particles } from './particles';
import { sheetScale } from './renderer';
import { DOWN_FS, FINAL_FS, FX, FX_FS, FX_LAYOUT, FX_STRIDE, FX_VS, POST_VS, UP_FS } from './shaders';
import { paintAhead } from './sheet';
import type { Quality, TitleScene } from './types';

const LAYER_VS = `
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
const TILE = 0.42;
const FLOOR = 0.46;
/** Milliseconds a frame for painting: the scene's own art first, then the game's. */
const JOB_MS = 6;
const AHEAD_MS = 3;
/** Height that stays put when the view zooms. */
const ANCHOR = 0.62;

interface Fig { a: WebGLTexture | null; b: WebGLTexture | null; e: WebGLTexture | null; w: number; foot: number }
interface Gpu {
  layer: Program; down: Program; up: Program; final: Program; fx: Program;
  tri: WebGLVertexArrayObject; buf: WebGLBuffer; batch: QuadBatch;
  arcades: WebGLTexture[]; nave: WebGLTexture | null; rose: WebGLTexture | null; hero: Fig | null; figs: Fig[];
  /** Painting still to be done, last first. */
  jobs: (() => void)[];
  hdr: TargetFormat; main: Target | null; mips: Target[]; ups: Target[];
}

export function buildTitle(canvas: HTMLCanvasElement, opts: { reducedMotion?: boolean; quality?: Quality } = {}): TitleScene {
  const gl: GL = getContext(canvas);
  const low = opts.quality === 'low';
  const calm = opts.reducedMotion ? 0.2 : 1;
  const motes = new Particles(low ? 60 : 160);
  const stone = STATUES.map(() => 1);
  let gpu: Gpu | null = null;
  let css = { w: 1, h: 1, dpr: 1 };
  let dirty = true;
  let last = -1;
  let time = 0;
  let disposed = false;
  const view = new Float32Array(4);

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
      layer: program(gl, LAYER_VS, LAYER_FS), down: program(gl, POST_VS, DOWN_FS), up: program(gl, POST_VS, UP_FS),
      final: program(gl, POST_VS, FINAL_FS), fx: program(gl, FX_VS, FX_FS), tri, buf,
      batch: new QuadBatch(gl, FX_STRIDE, FX_LAYOUT, 400),
      arcades: [], nave: null, rose: null, hero: null, figs: [], jobs: [],
      hdr: pickHdr(gl), main: null, mips: [], ups: [],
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
      ...DEPTHS.flatMap((d, i) => picture(() => paintArcade(px, d, 31 + i * 7), (t) => { g.arcades[i] = t; })),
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
    for (const p of [g.layer, g.down, g.up, g.final, g.fx]) p.finish();
    g.jobs.reverse();
    return g;
  }

  function targets(g: Gpu): void {
    if (!dirty) return;
    dirty = false;
    const k = low ? 0.7 : Math.min(1, 1.5 / css.dpr);
    canvas.width = Math.max(1, Math.round(css.w * css.dpr));
    canvas.height = Math.max(1, Math.round(css.h * css.dpr));
    for (const t of [g.main, ...g.mips, ...g.ups]) freeTarget(gl, t);
    g.mips = [];
    g.ups = [];
    g.main = target(gl, canvas.width * k, canvas.height * k, g.hdr);
    let { w, h } = g.main;
    for (let i = 0; i < (low ? 3 : 5) && Math.min(w, h) > 8; i++) {
      w = Math.ceil(w / 2);
      h = Math.ceil(h / 2);
      g.mips.push(target(gl, w, h, g.hdr));
      g.ups.push(target(gl, w, h, g.hdr));
    }
  }

  const bind = (unit: number, t: WebGLTexture | null): void => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
  const into = (t: Target | null): void => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height);
  };
  const quad = (g: Gpu): void => { gl.bindVertexArray(g.tri); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null); };

  function fx(g: Gpu, mode: number, x: number, y: number, hw: number, hh: number, r: number, gr: number, b: number, a: number, p0: number): void {
    const o = g.batch.next();
    if (o < 0) return;
    g.batch.data.set([x, y, hw, hh, r, gr, b, a, mode, 0, p0, 0], o);
  }

  function draw(g: Gpu, dt: number): void {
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
    into(g.main);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const L = g.layer;
    const hdr = g.hdr.hdr ? 1 : 0.45;
    gl.useProgram(L.id);
    gl.uniform1i(L.u('uA'), 0);
    gl.uniform1i(L.u('uB'), 1);
    gl.uniform1i(L.u('uC'), 2);
    gl.uniform1f(L.u('uHdr'), hdr);
    gl.uniform1f(L.u('uTime'), time);
    gl.uniform4f(L.u('uLamp'), lx, ly, hd, flick);
    gl.uniform3f(L.u('uRose'), WINDOW.x, WINDOW.y, WINDOW.r);
    const plane = (kind: number, tex: WebGLTexture | null, d: number): void => {
      gl.uniform1i(L.u('uKind'), kind);
      gl.uniform1f(L.u('uDepth'), d);
      gl.uniform4f(L.u('uRect'), -SPAN.x, SPAN.y, SPAN.w, SPAN.h);
      setView(L, d);
      bind(0, tex);
      quad(g);
    };
    plane(1, g.nave, 3);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const R = WINDOW.r * 1.15;
    gl.uniform1i(L.u('uKind'), 2);
    gl.uniform4f(L.u('uRect'), WINDOW.x - R, WINDOW.y - R, R * 2, R * 2);
    setView(L, 4.4);
    bind(0, g.rose);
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
      bind(0, f.a);
      bind(1, f.b);
      bind(2, f.e);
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
      if (i >= 0) plane(0, g.arcades[i]!, near);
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

    let src = g.main!;
    gl.useProgram(g.down.id);
    gl.uniform1i(g.down.u('uTex'), 0);
    gl.uniform1f(g.down.u('uHdr'), hdr);
    g.mips.forEach((m, i) => {
      into(m);
      bind(0, src.tex);
      gl.uniform2f(g.down.u('uStep'), 1 / src.w, 1 / src.h);
      gl.uniform1f(g.down.u('uKnee'), i ? 0 : 0.7);
      quad(g);
      src = m;
    });
    gl.useProgram(g.up.id);
    gl.uniform1i(g.up.u('uTex'), 0);
    gl.uniform1i(g.up.u('uBase'), 1);
    gl.uniform1f(g.up.u('uMix'), 0.9);
    for (let i = g.mips.length - 2; i >= 0; i--) {
      into(g.ups[i]!);
      bind(0, src.tex);
      bind(1, g.mips[i]!.tex);
      gl.uniform2f(g.up.u('uStep'), 1 / src.w, 1 / src.h);
      quad(g);
      src = g.ups[i]!;
    }
    into(null);
    const f = g.final;
    gl.useProgram(f.id);
    bind(0, g.main!.tex);
    bind(1, src.tex);
    gl.uniform1i(f.u('uTex'), 0);
    gl.uniform1i(f.u('uBloom'), 1);
    gl.uniform1f(f.u('uHdr'), hdr);
    gl.uniform1f(f.u('uBloomAmt'), 0.4);
    gl.uniform1f(f.u('uTime'), opts.reducedMotion ? 0 : time);
    gl.uniform1f(f.u('uGrain'), 0.035);
    gl.uniform1f(f.u('uVignette'), 0.5);
    gl.uniform1f(f.u('uFade'), inOut(clamp01(time / 1.2)));
    gl.uniform3f(f.u('uFlash'), 0, 0, 0);
    gl.uniform3f(f.u('uShadowTint'), 0.012, 0.012, 0.036);
    gl.uniform3f(f.u('uLightTint'), 1.03, 1, 0.95);
    quad(g);
  }
  const order = STATUES.map((_, i) => i).sort((a, b) => STATUES[b]!.d - STATUES[a]!.d);

  const lost = (e: Event): void => { e.preventDefault(); gpu = null; };
  const restored = (): void => { if (!disposed) { gpu = build(); dirty = true; } };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);
  gpu = build();

  return {
    frame(timeMs) {
      const dt = last < 0 ? 0.016 : Math.min(0.1, Math.max(0, (timeMs - last) / 1000));
      last = timeMs;
      if (disposed || !gpu || gl.isContextLost()) return;
      if (gpu.jobs.length) {
        const until = performance.now() + JOB_MS;
        do gpu.jobs.pop()!(); while (gpu.jobs.length && performance.now() < until);
        return;
      }
      time += dt;
      motes.update(dt);
      targets(gpu);
      draw(gpu, dt);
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
      for (const t of [g.main, ...g.mips, ...g.ups]) freeTarget(gl, t);
      for (const p of [g.layer, g.down, g.up, g.final, g.fx]) gl.deleteProgram(p.id);
      for (const t of [...g.arcades, g.nave, g.rose, ...[g.hero, ...g.figs].flatMap((q) => (q ? [q.a, q.b, q.e] : []))]) gl.deleteTexture(t);
      g.batch.dispose();
      gl.deleteVertexArray(g.tri);
      gl.deleteBuffer(g.buf);
    },
  };
}
