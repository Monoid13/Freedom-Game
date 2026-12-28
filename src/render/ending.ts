/** The two endings, seen from the meadow under the tower: a morning that never moves on, and the first evening. */
import type { EnemyKind } from '../core/index';
import { paintCreature } from './art/atlas';
import { FOLK, SEATED, TOWER, paintFar, paintFolk, paintMeadow, paintSeated, paintSteps, paintTower } from './art/endings';
import { HERO, SPAN, paintHero } from './art/title';
import { clamp01, inOut } from './easing';
import { Curtain, collect, type GL, type Program, QuadBatch, getContext, program, texture, uploadCanvas } from './gl';
import { Pace, Rest, SLOWEST, fadeIn } from './pace';
import { Particles } from './particles';
import { Post } from './post';
import { FX, FX_SOFT_FS, FX_LAYOUT, FX_STRIDE, FX_VS } from './shaders';
import type { Quality, TitleScene } from './types';

export type EndingKind = 'dawn' | 'dusk';

const VS = `
layout(location=0) in vec2 aCorner; uniform vec4 uRect, uView; uniform float uShear; out vec2 vUv, vP;
void main(){ vUv = aCorner; vP = uRect.xy + aCorner*uRect.zw; vP.x += uShear*aCorner.y; gl_Position = vec4(vP*uView.xy + uView.zw, 0., 1.); }`;

const FS = `
in vec2 vUv, vP; out vec4 o;
uniform sampler2D uA, uB; uniform int uKind; uniform float uDusk, uTime, uHdr, uNight, uHaze, uGlow, uFlip, uRim, uDim; uniform vec2 uSun;
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return vnoise(p)*.5 + vnoise(p*2.03+7.1)*.27 + vnoise(p*4.1+3.7)*.15 + vnoise(p*8.3+1.3)*.08; }
vec3 stars(vec2 p, float size, float keep){
  vec2 g = floor(p/size), f = fract(p/size)-.5; float h = hash(g); if (h > keep) return vec3(0.);
  vec2 c = (vec2(hash(g+7.), hash(g+19.))-.5)*.7; float d = length(f-c)*size;
  float b = pow(hash(g+3.), 3.)*1.5+.25; float tw = .75+.25*sin(uTime*(1.+h*30.)+h*90.);
  return mix(vec3(.65,.78,1.), vec3(1.,.86,.66), hash(g+31.))*b*tw*exp(-d*d*900000.);
}
vec3 dawnSky(vec2 p){
  float h = clamp((.62-p.y)/.66, 0., 1.); vec2 q = p-uSun; float r = length(q);
  vec3 c = mix(vec3(1.,.70,.38), vec3(.86,.55,.44), smoothstep(0.,.28,h)); c = mix(c, vec3(.30,.42,.66), smoothstep(.2,.95,h));
  c = c*c*1.1; c += vec3(1.,.62,.22)*exp(-r*3.4)*.5;
  // Clouds lie in long bands and take their colour from below.
  float n = fbm(vec2(p.x*1.6+uTime*.0025, p.y*7.)); float n2 = fbm(vec2(p.x*1.6+uTime*.0025, p.y*7.+.35));
  float m = smoothstep(.47,.72,n)*smoothstep(.02,.3,h+.08);
  c = mix(c, mix(vec3(.62,.34,.28), vec3(1.25,.88,.55), clamp(.45+(n-n2)*5.,0.,1.)), m*.72);
  float a = atan(q.x, q.y); float ray = pow(vnoise(vec2(a*7., 2.))*.6+vnoise(vec2(a*19., 5.))*.4, 1.6);
  c += vec3(1.,.7,.34)*ray*exp(-r*2.4)*.42*smoothstep(.05,.2,r);
  // The sun, back in its place. It has a dark thread round it, where the chain was.
  float disc = smoothstep(.082,.079,r); c = mix(c, vec3(3.1,2.5,1.5), disc); c = mix(c, vec3(1.5,.72,.2), smoothstep(.006,.002,abs(r-.094))*.7);
  return c;
}
vec3 duskSky(vec2 p){
  float h = clamp((.66-p.y)/.7, 0., 1.); float gone = uNight;
  vec3 low = mix(vec3(1.1,.42,.12), vec3(.42,.13,.09), gone), mid = mix(vec3(.42,.15,.26), vec3(.075,.062,.17), gone), top = mix(vec3(.07,.08,.24), vec3(.010,.014,.052), gone);
  float west = exp(-pow((p.x-uSun.x)*1.15, 2.));
  vec3 c = mix(low*(.35+.65*west), mid, smoothstep(0.,mix(.36,.2,gone),h)); c = mix(c, top, smoothstep(.12,.72,h));
  float n = fbm(vec2(p.x*1.5-uTime*.003, p.y*9.+4.)); float m = smoothstep(.5,.74,n)*smoothstep(.75,.1,h);
  c = mix(c, mix(vec3(.02,.018,.05), low*.75*west+vec3(.03,.02,.05), smoothstep(.45,.0,h)), m*.6);
  float up = smoothstep(.12,.5,h)*(1.-m*.85)*gone;
  // The river of stars, leaning over the tower.
  float s = p.x*.62+p.y*.9-.62; float band = exp(-s*s*22.); float dust = fbm(vec2(p.x*4.+1., p.y*4.));
  c += (vec3(.105,.105,.20)+vec3(.09,.05,.05)*dust)*band*smoothstep(.28,.75,dust)*up;
  c += (stars(p,.026,.42)*1.1 + stars(p+3.1,.0115,.16+.5*band)*.7 + stars(p+8.7,.062,.38)*2.2)*up;
  return c;
}
void main(){
  // At dawn uNight runs from 0 to 1 while the sun comes back: first the sky, then the ground, from the tower towards us.
  float rise = uDusk > .5 ? 1. : smoothstep(0., .5, uNight);
  float come = uDusk > .5 ? 1. : smoothstep(0., .45, uNight*2.1-.25-distance(vP, uSun));
  if (uKind == 0) {
    vec3 c = uDusk > .5 ? duskSky(vP) : dawnSky(vP);
    if (rise < 1.) c *= mix(vec3(.05,.06,.12) + smoothstep(.12, .07, distance(vP, uSun))*.5, vec3(1.), smoothstep(-.35, .25, rise*2.2-.4-distance(vP, uSun)));
    o = vec4(c*uHdr, 1.); return;
  }
  if (uKind == 4) { // air between the hill and us
    vec2 q = vP-uSun; float r = length(q);
    if (uDusk > .5) { float n = fbm(vec2(vP.x*2.2+uTime*.012, vP.y*9.)); float m = exp(-pow((vP.y-.70)*13.,2.))*smoothstep(.3,.8,n); o = vec4(vec3(.085,.085,.17)*m*uHdr, m*.35); return; }
    float a = atan(q.x, q.y); float ray = pow(vnoise(vec2(a*8.+uTime*.012, 3.))*.6+vnoise(vec2(a*21.-uTime*.02, 9.))*.4, 1.8);
    float m = ray*exp(-r*2.1)*smoothstep(1.5,.2,abs(a))*smoothstep(.1,.32,r); o = vec4(vec3(1.,.66,.3)*m*(.42+.5*rise*(1.-uNight))*rise*smoothstep(1.04, .9, vP.y)*uHdr, 0.); return;
  }
  vec2 uv = vUv; if (uFlip > .5) uv.x = 1.-uv.x;
  if (uKind == 3) { // a long shadow
    float s = textureLod(uA, vec2(uv.x, 1.-uv.y), 1.5+vUv.y*3.).a; o = vec4(vec3(0.), s*mix(.62,.12,vUv.y)*smoothstep(1.1, .95, vP.y)*come); return;
  }
  if (uKind == 5) { vec4 w = texture(uA, uv); float fl = .85+.15*sin(uTime*1.3+vP.x*160.); o = vec4(w.rgb*w.rgb*2.6*fl*uGlow*uHdr, 0.); return; }
  if (uKind == 1) uv.y = (min(vP.y, 1.02)-(${SPAN.y}))/${SPAN.h.toFixed(3)};
  vec4 t = texture(uA, uv); if (t.a < .004) discard; vec3 alb = t.rgb/t.a; alb *= alb;
  float lod = uKind == 2 ? 2.4 : 2.; vec2 e = uKind == 2 ? vec2(.013,0.) : vec2(.0022,0.);
  vec2 g = vec2(textureLod(uA, uv+e, lod).a-textureLod(uA, uv-e, lod).a, textureLod(uA, uv+e.yx, lod).a-textureLod(uA, uv-e.yx, lod).a); if (uFlip > .5) g.x = -g.x;
  vec2 to = uSun-vP; float r = length(to); to /= max(r, 1e-3);
  float edge = clamp(dot(-g, to)*1.6, 0., 1.);
  vec3 c;
  if (uDusk > .5) {
    vec3 amb = mix(vec3(.26,.17,.27), vec3(.085,.10,.215), uNight); c = alb*amb; c += mix(vec3(.9,.36,.16), vec3(.16,.19,.36), uNight*.85)*edge*uRim*(.35+.65*t.a)*.7;
    c = mix(c, mix(vec3(.34,.14,.15), vec3(.035,.038,.095), uNight), uHaze);
  } else {
    // Light comes from behind: faces are in cool shade, edges burn.
    c = alb*(vec3(.44,.40,.50) + vec3(1.,.62,.28)*exp(-r*1.5)*.62); c += vec3(1.5,.92,.42)*edge*uRim*(.3+alb.g);
    if (uKind == 1) c += alb*vec3(1.1,.72,.3)*smoothstep(.66,.95,vP.y)*exp(-abs(vP.x-uSun.x)*1.5)*.75;
    c = mix(c, vec3(.95,.60,.36), uHaze);
  }
  if (uKind == 2) { vec4 l = texture(uB, uv); c += l.rgb*l.rgb*2.4*uGlow/t.a; }
  c *= uDim*mix(vec3(.05,.06,.10), vec3(1.), come); if (uKind == 1) c = mix(c, vec3(.012,.010,.016), smoothstep(.9, 1.08, vP.y)); // below the picture: dark ground for text
  o = vec4(c*t.a*uHdr, t.a);
}`;

interface Fig { t: WebGLTexture | null; e: WebGLTexture | null; w: number; foot: number }
interface Placed { fig: string; x: number; y: number; s: number; flip?: boolean }

/** Dawn: they stand where the light found them, and people have got used to it. Far to near. */
const YARD: readonly Placed[] = [
  { fig: 'husk', x: -0.33, y: 0.715, s: 0.055 }, { fig: 'cantor', x: 0.02, y: 0.71, s: 0.055, flip: true }, { fig: 'wraith', x: 0.72, y: 0.72, s: 0.055, flip: true },
  { fig: 'folk0', x: -0.298, y: 0.717, s: 0.048 }, { fig: 'brute', x: -0.62, y: 0.752, s: 0.085 }, { fig: 'husk', x: 0.24, y: 0.745, s: 0.075, flip: true },
  { fig: 'folk2', x: 0.196, y: 0.75, s: 0.068 }, { fig: 'folk3', x: -0.542, y: 0.757, s: 0.07, flip: true }, { fig: 'lurcher', x: 0.86, y: 0.775, s: 0.1, flip: true },
  { fig: 'saintA', x: -0.17, y: 0.79, s: 0.125 }, { fig: 'folk4', x: -0.092, y: 0.797, s: 0.088 }, { fig: 'folk1', x: 0.79, y: 0.79, s: 0.084, flip: true },
  { fig: 'cantor', x: 0.98, y: 0.86, s: 0.15, flip: true }, { fig: 'husk', x: -0.42, y: 0.9, s: 0.175 }, { fig: 'folk1', x: -0.53, y: 0.905, s: 0.145 },
];
/** Dusk: everyone goes home. They walk to the left along the hill and round again. */
const PARADE: readonly { fig: string; at: number; s: number; y: number }[] = [
  { fig: 'sexton', at: 0.02, s: 0.115, y: 0.002 }, { fig: 'husk', at: 0.17, s: 0.082, y: 0 }, { fig: 'saintA', at: 0.31, s: 0.105, y: 0.004 }, { fig: 'saintB', at: 0.52, s: 0.105, y: 0.004 },
  { fig: 'lurcher', at: 0.66, s: 0.085, y: 0.006 }, { fig: 'cantor', at: 0.79, s: 0.08, y: 0 }, { fig: 'brute', at: 0.93, s: 0.09, y: 0.003 }, { fig: 'husk', at: 1.05, s: 0.076, y: 0.005 },
  { fig: 'wraith', at: 1.16, s: 0.08, y: -0.004 },
];
const LAP = 2.5;
const JOB_MS = 10;
const HERO_AT = { dawn: { x: 0.64, y: 0.955, s: 0.23 }, dusk: { x: 0.56, y: 0.925, s: 0.24 } } as const;
const SUN = { dawn: { x: TOWER.x + 0.005, y: 0.155 }, dusk: { x: 0.02, y: 0.7 } } as const;

interface Gpu {
  layer: Program; fx: Program; post: Post; tri: WebGLVertexArrayObject; buf: WebGLBuffer; batch: QuadBatch;
  far: WebGLTexture | null; windows: WebGLTexture | null; tower: WebGLTexture | null; meadow: WebGLTexture | null; steps: WebGLTexture | null;
  figs: Map<string, Fig>; jobs: (() => void)[]; made: WebGLTexture[];
}

export function buildEnding(canvas: HTMLCanvasElement, kind: EndingKind, opts: { reducedMotion?: boolean; quality?: Quality; from?: number } = {}): TitleScene {
  const gl: GL = getContext(canvas);
  const low = opts.quality === 'low';
  const calm = opts.reducedMotion ? 0 : 1;
  const dusk = kind === 'dusk';
  const motes = new Particles(low ? 40 : 110);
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
  let pace = new Pace();
  /** Milliseconds since the first picture, by the clock on the wall. */
  let age = -1;

  function build(): Gpu {
    const px = low ? 560 : 820;
    const tri = gl.createVertexArray()!;
    const buf = gl.createBuffer()!;
    gl.bindVertexArray(tri);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    const g: Gpu = {
      layer: program(gl, VS, FS), fx: program(gl, FX_VS, FX_SOFT_FS), post: new Post(gl, low), tri, buf, batch: new QuadBatch(gl, FX_STRIDE, FX_LAYOUT, 160),
      far: null, windows: null, tower: null, meadow: null, steps: null, figs: new Map(), jobs: [], made: [],
    };
    const upload = (c: HTMLCanvasElement): WebGLTexture => {
      const t = texture(gl, gl.LINEAR_MIPMAP_LINEAR);
      uploadCanvas(gl, t, c, true, true);
      c.width = c.height = 0;
      g.made.push(t);
      return t;
    };
    // Painting and uploading take turns, one or two jobs a frame.
    const later = <T>(paint: () => T, done: (v: T) => void): (() => void)[] => { let v: T; return [() => { v = paint(); }, () => done(v)]; };
    g.jobs.push(
      ...later(() => paintFar(px), (f) => { g.far = upload(f.albedo); g.windows = upload(f.windows); }),
      ...later(() => paintTower(px), (c) => { g.tower = upload(c); }),
      ...later(() => paintMeadow(px), (c) => { g.meadow = upload(c); }),
    );
    if (dusk) {
      g.jobs.push(
        ...later(() => paintSteps(px), (c) => { g.steps = upload(c); }),
        ...later(() => paintSeated(low ? 420 : 800), (c) => { g.figs.set('hero', { t: upload(c), e: null, w: SEATED.units / 100, foot: SEATED.foot / 100 }); }),
      );
    } else g.jobs.push(...later(() => paintHero(low ? 420 : 800), (h) => { h.emissive.width = 0; g.figs.set('hero', { t: upload(h.albedo), e: null, w: HERO.units / 100, foot: HERO.foot / 100 }); }));
    for (const name of new Set((dusk ? PARADE : YARD).map((p) => p.fig))) {
      if (name.startsWith('folk')) {
        g.jobs.push(...later(() => paintFolk(Number(name[4]) % FOLK, low ? 160 : 260), (c) => { g.figs.set(name, { t: upload(c), e: null, w: 1.3, foot: 1.12 }); }));
        continue;
      }
      g.jobs.push(...later(() => {
        const f = paintCreature(name as EnemyKind, 'idle', low ? 200 : 340);
        if (!dusk) f.harden();
        return f;
      }, (f) => { g.figs.set(name, { t: upload(f.albedo), e: dusk ? upload(f.emissive) : null, w: f.w, foot: f.foot }); }));
    }
    g.jobs.push(() => targets(g));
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

  function draw(g: Gpu, dt: number): void {
    const { post, layer: L } = g;
    const quad = (): void => { gl.bindVertexArray(g.tri); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null); };
    const aspect = css.w / css.h;
    const wide = clamp01((aspect - 0.62) / 0.75);
    // Landscape shows the whole meadow, tower and lamplighter on the right. Portrait looks at those two only, and keeps
    // them in the upper 38%, so that the words can stand below on dark ground.
    const zoom = Math.max(1, 0.45 * aspect) * wide + (aspect / 1.18) * (1 - wide);
    const pan = -0.52 * (1 - wide);
    const drift = Math.sin(time * 0.07) * 0.012 * calm;
    const sx = (2 * zoom) / aspect;
    const night = !calm ? 1 : dusk ? inOut(clamp01((time - 2.6) / 16)) : inOut(clamp01((time - 0.2) / 3.2));
    const setView = (p: Program, depth: number): void => { gl.uniform4f(p.u('uView'), sx, -2 * zoom, (pan + drift * depth) * sx, 1 + (zoom > 1 ? 1.24 * (zoom - 1) : 0)); };
    post.into(post.main);
    // On from the start, though the sky is solid: some drivers compile a shader anew for each way of blending.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(L.id);
    const u1 = (n: string, v: number): void => gl.uniform1f(L.u(n), v);
    gl.uniform1i(L.u('uA'), 0);
    gl.uniform1i(L.u('uB'), 1);
    gl.uniform2f(L.u('uSun'), SUN[kind].x, SUN[kind].y);
    u1('uDusk', dusk ? 1 : 0);
    u1('uTime', time * (calm || 0.0001));
    u1('uHdr', post.scale);
    u1('uNight', night);
    u1('uShear', 0);
    u1('uFlip', 0);
    u1('uGlow', 0);
    u1('uDim', 1);
    u1('uRim', 0.4);
    const rect = (x: number, y: number, w: number, h: number): void => gl.uniform4f(L.u('uRect'), x, y, w, h);
    const mode = (k: number): void => gl.uniform1i(L.u('uKind'), k);
    const plane = (tex: WebGLTexture | null, k: number, haze: number, depth: number, h: number = SPAN.h): void => {
      mode(k);
      u1('uHaze', haze);
      rect(-SPAN.x, SPAN.y, SPAN.w, h);
      setView(L, depth);
      post.bind(0, tex);
      quad();
    };
    mode(0);
    rect(-2.2, -0.6, 4.4, 1.6);
    setView(L, 0.1);
    quad();
    plane(g.far, 1, dusk ? 0.42 : 0.4, 0.35);
    if (dusk) { u1('uGlow', night); plane(g.windows, 5, 0, 0.35); u1('uGlow', 0); }
    u1('uRim', 0.8);
    plane(g.tower, 1, dusk ? 0.12 : 0.08, 0.6);
    const figure = (f: Fig, x: number, y: number, s: number, flip: boolean, breath: number, glow: number): void => {
      mode(2);
      u1('uFlip', flip ? 1 : 0);
      u1('uGlow', glow);
      post.bind(0, f.t);
      post.bind(1, f.e);
      rect(x - (f.w * s) / 2, y - f.foot * s * breath, f.w * s, f.w * s * breath);
      setView(L, 1);
      quad();
      u1('uFlip', 0);
      u1('uGlow', 0);
    };
    /** Shadows fall towards us, away from the sun, and grow long. */
    const shadow = (f: Fig, x: number, y: number, s: number, flip: boolean): void => {
      const len = f.foot * s * 1.5;
      mode(3);
      u1('uFlip', flip ? 1 : 0);
      u1('uShear', (x - SUN.dawn.x) * 0.85 * (len / 0.3));
      post.bind(0, f.t);
      // The picture hangs mirrored from the feet: the part below them is cut off.
      const under = (f.w - f.foot) * s * 1.5;
      rect(x - (f.w * s) / 2 - ((x - SUN.dawn.x) * 0.85 * (len / 0.3) * under) / (len + under), y - under, f.w * s, len + under);
      setView(L, 1);
      quad();
      u1('uShear', 0);
      u1('uFlip', 0);
    };
    if (dusk) {
      plane(g.meadow, 1, 0.1, 1, 4);
      for (const p of PARADE) {
        const f = g.figs.get(p.fig)!;
        const x = 1.25 - ((p.at + time * 0.011 * calm) % LAP);
        const step = time * 2.6 + p.at * 40;
        // They pass between the tower and the crest of the hill.
        const y = 0.722 + p.y - 0.05 * Math.exp(-(((x - TOWER.x) / 0.42) ** 2)) + Math.abs(Math.sin(step)) * 0.0022 * calm;
        u1('uRim', 1.3);
        u1('uHaze', 0.05);
        figure(f, x, y, p.s, true, 1, 1.1);
      }
    } else {
      plane(g.meadow, 1, 0.05, 1, 4);
      for (const p of YARD) shadow(g.figs.get(p.fig)!, p.x, p.y, p.s, p.flip ?? false);
      u1('uRim', 0.95);
      for (const p of YARD) {
        const f = g.figs.get(p.fig)!;
        u1('uHaze', Math.max(0, 0.17 - (p.y - 0.7) * 0.9));
        figure(f, p.x, p.y, p.s, p.flip ?? false, p.fig.startsWith('folk') ? 1 + 0.01 * Math.sin(time * 1.7 + p.x * 20) * calm : 1, 0);
      }
    }
    mode(4);
    rect(-1.4, -0.1, 2.8, 1.3);
    setView(L, 0.8);
    quad();
    u1('uHaze', 0);
    const hero = g.figs.get('hero')!;
    const at = HERO_AT[kind];
    if (dusk) { u1('uRim', 0.6); plane(g.steps, 1, 0, 1); } else shadow(hero, at.x, at.y, at.s, true);
    u1('uRim', dusk ? 1.1 : 0.9);
    u1('uDim', dusk ? 1.5 : 1);
    figure(hero, at.x, at.y, at.s, !dusk, 1 + 0.005 * Math.sin(time * 1.5) * calm, 0);
    // Seeds in the morning air; at night the last sparks, and then fireflies.
    gl.useProgram(g.fx.id);
    gl.uniform1f(g.fx.u('uTime'), time);
    gl.uniform1f(g.fx.u('uHdr'), post.scale);
    gl.uniform1f(g.fx.u('uMirror'), 0);
    setView(g.fx, 1);
    // The lamp by the step has nothing left to do, and goes out.
    const lamp = dusk && calm ? 1 - clamp01((time - 1.7) / 0.7) : 0;
    if (lamp > 0) {
      const o = g.batch.next();
      const q = lamp * (0.85 + 0.15 * Math.sin(time * 19) * Math.sin(time * 7));
      const x = HERO_AT.dusk.x + 0.66 * HERO_AT.dusk.s;
      const y = HERO_AT.dusk.y - 0.13 * HERO_AT.dusk.s;
      if (o >= 0) g.batch.data.set([x, y - 0.004, 0.011, 0.02 * (0.4 + 0.6 * q), 1.5, 0.85, 0.32, Math.min(1, q * 1.6), FX.flame, 0, 1.3, 0], o);
      const p = g.batch.next();
      if (p >= 0) g.batch.data.set([x, y, 0.15, 0.13, 1, 0.55, 0.2, 0.5 * q, FX.pool, 0, 0, 0], p);
    } else if (dusk && calm && time < 3.4 && Math.random() < dt * 24) motes.emit(HERO_AT.dusk.x + 0.66 * HERO_AT.dusk.s, HERO_AT.dusk.y - 0.17 * HERO_AT.dusk.s, { count: 1, life: 2.4, size: 0.007, speed: 0.004, lift: 0.045, gravity: -0.005, drag: 0.4, color: [0.3, 0.3, 0.36], alpha: 0.35, grow: 0.012 });
    motes.draw(g.batch);
    g.batch.flush();
    gl.disable(gl.BLEND);
    if (Math.random() < dt * (dusk ? 3 * night : 9) * calm) {
      motes.emit((Math.random() - 0.5) * 2 - pan, 0.7 + Math.random() * 0.3, dusk
        ? { count: 1, life: 5, size: 0.0032, speed: 0.02, drag: 0, color: [0.75, 0.9, 0.3], alpha: 0.9 }
        : { count: 1, life: 8, size: 0.0026, speed: 0.016, lift: 0.014, drag: 0, color: [1.3, 0.95, 0.5], alpha: 0.8 });
    }
    post.finish({
      bloom: dusk ? 0.42 : 0.34, knee: dusk ? 0.55 : 0.95, grain: 0.028, vignette: 0.38, fade: fadeIn(age, 1400), time: calm ? time : 0,
      shadow: dusk ? [0.006, 0.01, 0.034] : [0.03, 0.016, 0.02], light: dusk ? [0.99, 1, 1.04] : [1.03, 1, 0.95],
    }, quad);
  }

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
      for (const t of g.made) gl.deleteTexture(t);
      g.batch.dispose();
      gl.deleteVertexArray(g.tri);
      gl.deleteBuffer(g.buf);
    },
  };
}
