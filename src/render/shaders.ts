import { SURROUND } from './art/surround';

export const MAX_LIGHTS = 12;
export const MAX_BODIES = 32;
export const SHADOW_RES = 512;
/** Farthest distance the shadow rows can store, in tiles. */
export const SHADOW_REACH = 24;

/** Instance layouts, in attribute order after the shared corner. */
export const SPRITE_LAYOUT = [4, 4, 4, 4, 4, 4, 4, 4];
export const SPRITE_STRIDE = 32;
export const FX_LAYOUT = [4, 4, 4];
export const FX_STRIDE = 12;

/** Shapes the effects shader knows. */
export const FX = {
  dot: 0, flame: 1, strike: 2, held: 3, ring: 4, pip: 5, pipEmpty: 6, chip: 7, slash: 8, bracket: 9, step: 10,
  eyeOpen: 11, eyeShut: 12, skull: 13, tileGlow: 14, shadow: 15, leaf: 16, gloom: 17, warn: 18, pool: 19, streak: 20,
  target: 21, plinth: 22, want: 23, smoke: 24, rim: 25,
} as const;

const NOISE = `
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return vnoise(p)*.55 + vnoise(p*2.03+7.1)*.3 + vnoise(p*4.1+3.7)*.15; }
`;

/** Shared light evaluation. The gates come from the rules, so smooth light can never contradict them. */
const LIGHT = `
#define MAX_LIGHTS ${MAX_LIGHTS}
uniform int uLightN;
uniform vec4 uL0[MAX_LIGHTS]; // xy, height, radius
uniform vec4 uL1[MAX_LIGHTS]; // rgb, shape: 0 all round, 1 cone, 2 double cone, 3 beam. +8 = lantern
uniform vec4 uL2[MAX_LIGHTS]; // dir xy, cos outer, softness
uniform sampler2D uShadow;
uniform vec3 uAmbient;
uniform vec4 uFill;           // player xy, strength, radius
uniform int uTaps;

float occAt(int row, float x){
  float f = floor(x); float t = x - f; int a = int(f) & ${SHADOW_RES - 1}; int b = (a+1) & ${SHADOW_RES - 1};
  vec2 p = texelFetch(uShadow, ivec2(a,row), 0).rg, q = texelFetch(uShadow, ivec2(b,row), 0).rg;
  float da = (p.x + p.y/255.)*${SHADOW_REACH}., db = (q.x + q.y/255.)*${SHADOW_REACH}.;
  // Never blend across a silhouette edge: that would invent a depth between the two.
  return abs(da-db) > .5 ? (t < .5 ? da : db) : mix(da, db, t);
}
float shadowTerm(int row, vec2 d, float dist, float bias){
  float x = atan(d.y, d.x) * ${(SHADOW_RES / (Math.PI * 2)).toFixed(6)} - .5;
  float w0 = clamp(9./max(dist,.6), 2., 10.);
  float o = min(occAt(row, x), min(occAt(row, x-w0), occAt(row, x+w0)));
  if (o > dist - bias) return 1.;
#ifdef LOW
  return .5*(smoothstep(-.05,.05,occAt(row,x-1.)-dist+bias)+smoothstep(-.05,.05,occAt(row,x+1.)-dist+bias));
#endif
  float w = clamp(${((SHADOW_RES / (Math.PI * 2)) * 0.16).toFixed(4)}*(dist-o)/(max(o,.3)*dist), .8, 11.);
  float s = 0.;
  float n = float(uTaps);
  for (int k=0; k<uTaps; k++) {
    float off = (float(k)+.5)/n*2.-1.;
    s += smoothstep(-.05, .05, occAt(row, x + off*w) - dist + bias);
  }
  return s/n;
}
/** gp: ground point. n: surface normal, y down, z towards the eye. gate: x any light, y the lantern. */
vec3 lightAt(vec2 gp, float height, vec3 n, vec2 gate, float bias, float wrap, out vec3 scatter){
  vec3 sum = vec3(0.), hue = vec3(0.); float hw = 1e-4; scatter = vec3(0.);
  if (gate.x > .003) for (int i=0; i<uLightN; i++) {
    vec2 d = gp - uL0[i].xy; float dist = length(d); float r = uL0[i].w;
    if (dist > r) continue;
    float kind = uL1[i].w; bool lantern = kind > 7.; if (lantern) kind -= 8.;
    float g = lantern ? gate.y : gate.x;
    if (g < .003) continue;
    float fall = 1. - dist/r; float att = fall*fall*.62 + fall*.38;
    hue += uL1[i].rgb*(fall+.05); hw += fall+.05;
    float shape = 1.; vec2 u = d/max(dist,1e-3);
    if (kind > 2.5) {
      float along = dot(d, uL2[i].xy), side = abs(d.x*uL2[i].y - d.y*uL2[i].x);
      shape = smoothstep(.66, .3, side)*smoothstep(-.4, .3, along);
    } else if (kind > .5) {
      float c = dot(u, uL2[i].xy); if (kind > 1.5) c = abs(c);
      shape = max(smoothstep(uL2[i].z - uL2[i].w, uL2[i].z + uL2[i].w, c), smoothstep(.75, .2, dist)*.7);
    }
    if (shape < .004) continue;
    float s = shadowTerm(i, d, dist, bias);
    vec3 l = normalize(vec3(-d, uL0[i].z-height));
    float ndl = clamp((dot(n, l)+wrap)/(1.+wrap), 0., 1.);
    vec3 c = uL1[i].rgb*att*shape*s*g;
    sum += c*ndl; scatter += c*(lantern ? 1. : .55);
  }
  // Lit is lit: every tile the rules call lit keeps a floor of its nearest light's colour.
  hue /= hw;
  sum = max(sum, hue*.24*gate.x);
  float fill = smoothstep(uFill.w, 0., distance(gp, uFill.xy))*uFill.z;
  return sum + uAmbient*(1.+fill)*(.72+.28*n.z);
}
`;

/** Reads the mask so that it changes only near tile borders: soft to the eye, true to the rules. */
const MASK = `
vec4 maskAt(sampler2D m, vec2 p, vec2 dims, float s){
  vec2 q = p-.5; vec2 f = fract(q); f = smoothstep(.5-s, .5+s, f);
  return texture(m, (floor(q)+f+.5)/dims);
}`;

// Tilt about the horizontal axis, then project. pickTile inverts this at z = 0.
const VIEW = `
uniform vec4 uView, uCamera; // pixel scale and origin in clip space, then board centre, cos(tilt), sin(tilt) / distance
vec4 project(vec3 p){
  vec2 d = p.xy - uCamera.xy;
  // The overhead board, title and endings all use the same flat projection.
  if (uCamera.w == 0.) return vec4(d*uView.xy + uView.zw, 0., 1.);
  float c = uCamera.z, s = sqrt(max(0., 1.-c*c));
  float depth = d.y*s+p.z*c;
  float w = 1. - depth * uCamera.w / max(s, .001);
  vec2 q = vec2(d.x, d.y*c-p.z*s);
  return vec4(q*uView.xy + uView.zw*w, -.04*depth, w);
}
vec4 toClip(vec2 p){ return project(vec3(p,0.)); }
vec4 standee(vec2 p, float ground){
  vec4 pos = toClip(vec2(p.x, ground));
  pos.y += (p.y-ground)*uView.y*mix(1.,uCamera.z,.6);
  return pos;
}`;

export const SHADOW_VS = `
layout(location=0) in vec2 aCorner; out vec2 vUv;
void main(){ vUv = aCorner; gl_Position = vec4(aCorner*2.-1., 0., 1.); }`;

/** One row per light: distance to the first blocker for each angle. Walls by grid walk, bodies as discs. */
export const SHADOW_FS = `
#define MAX_BODIES ${MAX_BODIES}
in vec2 vUv; out vec4 o;
uniform sampler2D uGrid; uniform vec2 uBoard;
uniform vec4 uL0[${MAX_LIGHTS}];
uniform vec4 uBody[MAX_BODIES]; uniform int uBodyN;
void main(){
  int row = int(gl_FragCoord.y);
  vec2 p = uL0[row].xy; float reach = uL0[row].w + .5;
  float a = gl_FragCoord.x * ${((Math.PI * 2) / SHADOW_RES).toFixed(8)};
  vec2 d = vec2(cos(a), sin(a));
  d += vec2(equal(d, vec2(0.)))*1e-5;
  float best = ${SHADOW_REACH}.;
  ivec2 cell = ivec2(floor(p)); ivec2 st = ivec2(sign(d));
  vec2 inv = 1./abs(d);
  vec2 side = (vec2(st)*(vec2(cell)-p) + vec2(st)*.5 + .5)*inv;
  float t = 0.; ivec2 dims = ivec2(uBoard);
  for (int i=0; i<48; i++) {
    if (side.x < side.y) { t = side.x; side.x += inv.x; cell.x += st.x; }
    else { t = side.y; side.y += inv.y; cell.y += st.y; }
    if (t > reach || cell.x < 0 || cell.y < 0 || cell.x >= dims.x || cell.y >= dims.y) break;
    float g = texelFetch(uGrid, cell, 0).r;
    if (g > .75) { best = t; break; }
    if (g > .25) { // pillar: a drum, not a block
      vec2 q = vec2(cell)+.5-p; float b = dot(q,d), c = dot(q,q) - .16; float h = b*b - c;
      if (h > 0. && b > 0.) { best = b - sqrt(h); break; }
    }
  }
  for (int i=0; i<uBodyN; i++) {
    vec2 q = uBody[i].xy - p; float b = dot(q,d); float c = dot(q,q) - uBody[i].z*uBody[i].z;
    if (c < 0. || b < 0.) continue;
    float h = b*b - c; if (h > 0.) best = min(best, b - sqrt(h));
  }
  float v = clamp(best/${SHADOW_REACH}., 0., .9999); float hi = floor(v*255.)/255.;
  o = vec4(hi, (v-hi)*255., 0., 1.);
}`;

export const BOARD_VS = `
layout(location=0) in vec3 aWorld;
layout(location=1) in vec2 aPaint;
layout(location=2) in vec3 aNormal;
layout(location=3) in float aTone;
${VIEW}
out vec2 vW, vPaint; out float vHeight; flat out vec3 vNormal; flat out float vTone;
void main(){
  vW = aWorld.xy; vHeight = aWorld.z; vNormal = aNormal; vPaint = aPaint; vTone = aTone;
  gl_Position = project(aWorld);
}`;

export const BOARD_FS = `
in vec2 vW, vPaint; in float vHeight; flat in vec3 vNormal; flat in float vTone; out vec4 o;
uniform sampler2D uAlbedo, uMaterial, uMask, uReflect, uSurround; uniform float uGlow;
uniform vec3 uWaveC; uniform vec4 uWave; // the last brazier or the turning tide: centre, age 0..1, strength
float wave(vec2 p){ if (uWave.w <= 0.) return 0.; float d = distance(p, uWave.xy) - uWave.z*17.; return (exp(-d*d*.55)*1.5 + smoothstep(0., -5., d)*.4*(1.-uWave.z))*(1.-uWave.z)*uWave.w; }
const vec2 SUR = vec2(${SURROUND.w}., ${SURROUND.h}.);
 uniform vec2 uBoard, uTexel; uniform vec4 uScreen;
uniform float uTime, uHdr, uPredict, uContrast, uWater, uReveal, uDust, uTide; uniform vec3 uPit, uFog, uRim;
${NOISE}${LIGHT}${MASK}
float contour(float v, float width){ float w = max(fwidth(v), 1e-4)*width; return (1. - smoothstep(w*.4, w, abs(v-.5)))*step(1e-3, fwidth(v)); }
void main(){
  vec2 uv = vPaint/uBoard;
  float outside = max(max(-vW.x, vW.x-uBoard.x), max(-vW.y, vW.y-uBoard.y));
#ifdef LOW
#define BGN vnoise
#else
#define BGN fbm
#endif
  vec3 bg = uFog*uFog*(.05+.2*vnoise(vW*.5+vec2(uTime*.03, uTime*.017)))*exp(-max(outside,0.)*.16);
  if (outside > 0.) {
    float far = max(-vW.y, vW.y-uBoard.y);
    if (far > 0. && far < SUR.y) {
      vec2 q = vec2((vW.x-uBoard.x*.5)/SUR.x+.5, vW.y < 0. ? .5-far/SUR.y*.5 : .5+far/SUR.y*.5);
      vec3 a = texture(uSurround, q).rgb;
      // It takes its light from the board: the lantern below the windows, and little of that.
      float near = exp(-far*.34), hem = smoothstep(0., .35, far)*smoothstep(SUR.y, SUR.y*.55, far)*smoothstep(.5, .4, abs(q.x-.5));
      vec2 d = vW-uFill.xy; float warm = uFill.z*exp(-dot(d,d)*.035);
      bg += a*a*(uFog*(.36+.7*near) + uAmbient*.5 + vec3(.34,.17,.07)*warm*uGlow + uWaveC*1.3*wave(vW))*hem*uReveal;
    }
    o = vec4(bg*uHdr, 1.); return;
  }
  vec4 m = texture(uMaterial, uv); float cls = m.b;
  vec2 tile = floor(vPaint);
  bool isTop = cls > .75, isFace = !isTop && cls > .38, isPit = !isFace && !isTop && cls > .12, isFloor = cls < .12;
  float wet = m.g*uWater;
  vec2 uv2 = uv;
  if (isFloor && wet > .5) uv2 += (vec2(vnoise(vW*7.+uTime*.6), vnoise(vW*7.-uTime*.5))-.5)*.006*(wet-.5);
  vec3 alb = texture(uAlbedo, uv2).rgb;
#ifdef LOW
  vec3 n = vec3(0.,0.,1.); const float lx = 0.;
#else
  float lx = dot(texture(uAlbedo, uv+vec2(uTexel.x,0.)).rgb - texture(uAlbedo, uv-vec2(uTexel.x,0.)).rgb, vec3(.33));
  float ly = dot(texture(uAlbedo, uv+vec2(0.,uTexel.y)).rgb - texture(uAlbedo, uv-vec2(0.,uTexel.y)).rgb, vec3(.33));
  vec3 n = normalize(vec3(-lx*1.7, -ly*1.7, 1.));
#endif
  vec2 gp = vW; float bias = .06;
  if (isFace) { gp = vec2(vW.x, tile.y+1.12); n = normalize(vec3(-lx*2., .75, .7)); }
  if (isTop) bias = 1.6;
  // The north arcade reuses the painted windows. The sides of blocks and faceted columns are cut stone.
  if (vTone > 0.) {
    n = vNormal;
    gp = vW + n.xy*.12;
    bias = .48;
    isFace = true; isTop = isFloor = isPit = false;
    m.r = 0.;
    float grain = hash(floor(vec2(vW.x+vW.y, vHeight)*37.));
    alb = vec3(vTone)*mix(vec3(1.,.97,.91), vec3(1.,.78,.43), step(.73,vTone))*(.92+.14*grain);
  } else if (vNormal.z < .5) {
    n = normalize(vNormal + vec3(-lx*.7,0.,.08));
    gp = vW + n.xy*.12;
  }
  vec4 mask = maskAt(uMask, gp, uBoard, .26);
  vec4 edge = maskAt(uMask, vW, uBoard, .13);
  vec2 gate = mask.rg;
  vec3 scatter; vec3 li = lightAt(gp, vHeight, n, gate, bias, isFace ? .35 : .25, scatter);
  if (isTop) { li = uAmbient*.8 + (li-uAmbient)*.13; scatter = vec3(0.); }
  if (vTone > 0.) {
    float moon = max(0., dot(n, vec3(-.81,.18,.55)));
    float rim = smoothstep(.7,1., abs(n.x)) * smoothstep(.1,1.2,vHeight);
    li = (li + uRim*(.055 + moon*.44 + rim*.33))*smoothstep(-.72,.1,vHeight);
  }
  vec3 col = alb*alb*li;
  col += alb*alb*m.r*(isFace ? 2.6 : 5.)*(.8+.2*sin(uTime*1.3+vW.x*2.1+vW.y));
  col += alb*alb*uWaveC*wave(vW)*(isTop ? .3 : 1.);
  if (isPit) {
    float mist = BGN(vW*1.5+vec2(uTime*.07, -uTime*.05))*BGN(vW*3.1-uTime*.04);
    col = col*.5*smoothstep(-.8,0.,vHeight) + uPit*uPit*mist*2.6;
  }
  if (isFloor && wet > .02) {
    vec2 rip = vec2(vnoise(vW*5.+vec2(0.,uTime*.7)), vnoise(vW*5.+vec2(9.,-uTime*.6)))-.5;
    vec3 refl = texture(uReflect, gl_FragCoord.xy*uScreen.zw + rip*.012*vec2(1.,1.6)).rgb;
    col = mix(col, col*.72 + refl*.45, wet*.85);
    // Slow caustic net on the standing water.
    float ca = 1.-abs(vnoise(vW*3.2+uTime*.22)+vnoise(vW*4.1-uTime*.19)-1.); ca = pow(ca, 9.);
    col += (uRim*.02 + scatter*.10)*ca*smoothstep(.4, 1., wet);
  }
  // Dust hanging in the beam.
#ifdef LOW
  col += scatter*vnoise(vW*1.7+vec2(uTime*.10, -uTime*.06))*uDust;
#else
  if (dot(scatter, vec3(1.)) > .004) {
    float dust = fbm(vW*1.3+vec2(uTime*.10, -uTime*.06))*.7 + fbm(vW*3.4-vec2(uTime*.05, uTime*.08))*.5;
    col += scatter*dust*uDust;
  }
#endif
  // Engraved edge of the light, exactly where the rules put it.
  if (isFloor || isPit) {
    float line = contour(edge.r, mix(2.6, 4.6, uContrast));
    vec3 lc = mix(mix(vec3(1.,.72,.36), vec3(.4,1.,.9), uTide), vec3(1.), uContrast);
    col = mix(col, lc*mix(.34, 1.1, uContrast), line*mix(.42, .95, uContrast)*uReveal);
    if (uPredict > .01) {
      float gain = smoothstep(.4,.6,edge.b)*(1.-gate.x), lose = gate.x*(1.-smoothstep(.4,.6,edge.b));
      float d1 = step(.55, fract((vW.x+vW.y)*3.5 - uTime*.35));
      col += vec3(1.,.7,.34)*gain*(.045+.05*d1)*uPredict;
      col = mix(col, col*vec3(.42,.5,.72)+vec3(0.,.004,.012), lose*(.55+.3*d1)*uPredict);
      float dash = step(.42, fract((vW.x-vW.y)*2.5 + uTime*.6));
      col = mix(col, vec3(1.25,1.05,.72), contour(edge.b, 3.4)*dash*uPredict*.95);
    }
  }
  // Floor entry: the board condenses out of the dark, outwards from the player.
  if (uReveal < 1.) {
    float dr = distance(vW, uFill.xy) + vnoise(vW*2.)*2.2;
    float front = uReveal*26.; float seen = smoothstep(front, front-2.4, dr);
    col = col*seen + vec3(1.,.55,.2)*smoothstep(1.2,0.,abs(dr-front+1.))*.2*(1.-uReveal);
  }
  float rimFade = smoothstep(-.1, .8, min(min(vW.x, uBoard.x-vW.x), min(vW.y, uBoard.y-vW.y)));
  col = mix(bg, col, rimFade);
  o = vec4(col*uHdr, 1.);
}`;

export const SPRITE_VS = `
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aPos;   // foot xy, size
layout(location=2) in vec4 aUvA;
layout(location=3) in vec4 aUvB;
layout(location=4) in vec4 aForm;  // stone 0..1, flip, lean, squash
layout(location=5) in vec4 aTint;  // rgb, amount
layout(location=6) in vec4 aGate;  // gate (-1 = read the mask), glow, dissolve, alpha
layout(location=7) in vec4 aRim;   // rgb, lift
layout(location=8) in vec4 aMisc;  // foot offset, flat, seed, height scale
${VIEW} uniform float uMirror;
out vec2 vUvA, vUvB, vLocal, vGp, vWorld; flat out vec2 vFoot; flat out vec4 vForm, vTint, vGate, vRim, vMisc; flat out vec3 vCell;
void main(){
  float sy = aForm.w*aMisc.w, sx = 2. - aForm.w;
  float x = (aCorner.x-.5)*aPos.z*sx, y = (aCorner.y*aPos.w - aMisc.x)*sy;
  x -= y*aForm.z;
  vec2 p = vec2(aPos.x + x, uMirror > .5 ? aPos.y - (y - aRim.w)*.82 : aPos.y + y - aRim.w);
  float cx = aForm.y < 0. ? 1.-aCorner.x : aCorner.x;
  vUvA = aUvA.xy + vec2(cx, aCorner.y)*aUvA.zw; vUvB = aUvB.xy + vec2(cx, aCorner.y)*aUvB.zw;
  vLocal = vec2(x, y); vWorld = p; vFoot = aPos.xy;
  vGp = aMisc.y > .5 && aMisc.y < 1.5 ? p : aPos.xy + vec2(x*.3, -.3);
  vForm = aForm; vTint = aTint; vGate = aGate; vRim = aRim; vMisc = aMisc; vCell = vec3(aUvA.zw, aPos.z);
  // Standees keep a vertical silhouette even near the left and right edges.
  gl_Position = aMisc.y == 1. ? toClip(p) : standee(p, aPos.y);
}`;

export const SPRITE_FS = `
in vec2 vUvA, vUvB, vLocal, vGp, vWorld; flat in vec2 vFoot; flat in vec4 vForm, vTint, vGate, vRim, vMisc; flat in vec3 vCell;
out vec4 o;
uniform sampler2D uSprites, uGlow, uMask; uniform vec2 uBoard; uniform float uTime, uHdr, uReveal, uContrast, uMirror;
${NOISE}${LIGHT}
/** 1 where this sprite would hide someone standing behind it, beside it or (furniture) inside it. */
float hiding(){
  ivec2 own = ivec2(floor(vFoot)); bool prop = vMisc.y < 2.5; float k = 0.;
  int c = int(floor(vWorld.x)); int side = fract(vWorld.x) < .5 ? -1 : 1;
  for (int j=0; j<(prop ? 3 : 6); j++) {
    ivec2 t = ivec2(j > 2 ? c+side : c, own.y-j%3);
    if (t.x < 0 || t.y < 0 || t.x >= int(uBoard.x) || (t == own && !prop)) continue;
    float here = texelFetch(uMask, t, 0).a;
    if (here < .01) continue;
    vec2 q = (vWorld - vec2(t) - vec2(.5,.13))/vec2(prop ? .56 : .74,.78);
    k = max(k, here*smoothstep(1.05, .8, max(length(q), max(abs(q.x), abs(q.y))*.96)));
  }
  return k;
}
void main(){
  float up = -vLocal.y/ max(.6, vMisc.x);
  // Only figures in the middle of a change pay for noise.
  bool changing = (vForm.x > .001 && vForm.x < .999) || vGate.z > .001;
  float nz = changing ? fbm(vLocal*5.+vMisc.z) : .5;
  // Stone climbs from the feet along a ragged front.
  float f = vForm.x*1.5 - .25; float st = smoothstep(f+.05, f-.05, up*.8+nz*.35-.1);
  st = vForm.x <= .001 ? 0. : vForm.x >= .999 ? 1. : st;
  vec4 a = texture(uSprites, vUvA), b = texture(uSprites, vUvB);
  vec4 c = mix(a, b, st);
  vec3 glow = texture(uGlow, vUvA).rgb*(1.-st)*vGate.y;
  float alpha = c.a;
  if (alpha < .004) discard;
  // Coming out of the ground or going into it: nothing shows below the feet.
  if (vMisc.y > 3.5 && vWorld.y > vFoot.y + .05 + .04*sin(vWorld.x*19.)) discard;
  vec2 e = vCell.xy*.036/vCell.z;
  float lod = 2.4;
  float l = textureLod(uSprites, vUvA-vec2(e.x,0.), lod).a, r = textureLod(uSprites, vUvA+vec2(e.x,0.), lod).a;
  float t = textureLod(uSprites, vUvA-vec2(0.,e.y), lod).a, d = textureLod(uSprites, vUvA+vec2(0.,e.y), lod).a;
  bool flatOne = vMisc.y > .5 && vMisc.y < 1.5;
  vec3 n = flatOne ? vec3(0.,0.,1.) : normalize(vec3((r-l)*-1.1*sign(vForm.y), (d-t)*-1.1 + .16, .8));
  vec2 gp = vGp;
  vec4 mask = texture(uMask, gp/uBoard);
  vec2 gate = vGate.x < 0. ? smoothstep(vec2(.36), vec2(.64), mask.rg) : vec2(vGate.x, vGate.x*step(.3, mask.g)*mask.g);
  vec3 scatter; vec3 li = lightAt(gp, 0., n, gate, flatOne ? .06 : .6, .55, scatter);
  vec3 alb = c.rgb/alpha;
  vec3 col = alb*alb*(li + uAmbient*(flatOne ? .35 : 1.25));
  // Unlit figures keep a cold rim: a silhouette, never a hole.
  float edge = (1.-smoothstep(.3, .86, min(min(l,r),t)))*(flatOne ? 0. : 1.);
  col += vRim.rgb*edge*(.35+.65*smoothstep(-.1,.9,up));
  col = mix(col, vTint.rgb, vTint.a);
  glow *= glow;
  col = col*alpha + glow*2.1;
  float front = (vForm.x > .001 && vForm.x < .999) ? smoothstep(.16, 0., abs(up*.8+nz*.35-.1-f)) : 0.;
  col += vec3(1.,.72,.4)*front*alpha*.9;
  float dis = vGate.z;
  if (dis > .001) {
    float k = nz*.8 + (1.-up)*.25; float cut = smoothstep(dis-.03, dis+.03, k*1.05);
    col = col*cut + vec3(1.,.42,.12)*alpha*smoothstep(.09,0.,abs(k*1.05-dis-.04))*1.6*step(dis,.97); alpha *= cut;
  }
  float dr = distance(gp, uFill.xy) + 1.; float seen = smoothstep(uReveal*26., uReveal*26.-2.4, dr);
  float m = seen*vGate.w;
  // Thin to a line drawing: the shape is still there, and so is whoever it stood in front of.
  if (vMisc.y > 1.5 && uMirror < .5) { float h = hiding(); if (h > .003) { float line = smoothstep(.75, .35, min(min(l,r),min(t,d))); m *= mix(1., mix(.1, .5, line), h); } }
  o = vec4(col*uHdr*m, alpha*m);
}`;

export const FX_VS = `
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aPos;  // centre, half size
layout(location=2) in vec4 aCol;  // rgb, alpha; premultiplied by the shader
layout(location=3) in vec4 aArg;  // mode, rotation, a, b
${VIEW} uniform float uMirror;
out vec2 vP; flat out vec4 vCol, vArg; flat out vec2 vHalf;
void main(){
  vP = aCorner*2.-1.; vCol = aCol; vArg = aArg; vHalf = aPos.zw;
  vec2 q = vP*aPos.zw; float c = cos(aArg.y), s = sin(aArg.y);
  q = vec2(q.x*c - q.y*s, q.x*s + q.y*c);
  vec2 w = aPos.xy + q;
  // A flame, its reflection and its bearer must stay together even at the edges of the board.
  int m = int(aArg.x+.5);
  bool icon = m == ${FX.eyeOpen} || m == ${FX.eyeShut} || m == ${FX.skull} || m == ${FX.warn};
  bool mounted = uCamera.w > 0. && aArg.w > 0. && (icon || m == ${FX.pip} || m == ${FX.pipEmpty}
    || m == ${FX.flame} || m == ${FX.want} || m == ${FX.pool});
  if (uMirror > .5) w.y = aArg.w - (w.y - aArg.w)*(mounted ? .82 : 1.);
  gl_Position = mounted ? standee(w, aArg.w) : toClip(w);
  if (icon && mounted) {
    // Keep a tall keeper's warning inside the top of the board.
    vec4 top = toClip(vec2(w.x, 0.));
    gl_Position.y = min(gl_Position.y, top.y/top.w*gl_Position.w + q.y*uView.y);
  }
}`;

/** Opens the shader for marks and effects: glows, haze and flames. */
const FX_HEAD = `
in vec2 vP; flat in vec4 vCol, vArg; flat in vec2 vHalf; out vec4 o;
uniform float uTime, uHdr, uPx; // uPx: tiles per device pixel
${NOISE}
float aa(float d){ float w = max(fwidth(d), 1e-4); return smoothstep(w*.5, -w*.5, d); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.)); }
float box(vec2 p, vec2 b){ vec2 d=abs(p)-b; return length(max(d,0.))+min(max(d.x,d.y),0.); }
void main(){
  int m = int(vArg.x+.5); vec2 p = vP; vec3 c = vCol.rgb; float A = vCol.a; float a = 0.; float add = 0.;
  float r = length(p);
  vec3 ink = vec3(.05,.02,.03);
  if (m == 0) { a = pow(max(0.,1.-r), 1.8); add = 1.; }
  else if (m == 24) { a = pow(max(0.,1.-r), 1.4)*(.55+.45*vnoise(p*2.2+vArg.y*3.)); }
  else if (m == 1) { // flame. a: seed, b: ground line for reflections
    float h = (1.-p.y)*.5; float s = vArg.z;
    float sway = (vnoise(vec2(uTime*2.3+s*9., h*2.-uTime*1.9))-.5)*h*1.1;
    float wob = (vnoise(vec2(p.x*2.6+s*5., h*3.4-uTime*3.6))-.5)*.5*h;
    float x = p.x + sway + wob; float w = .62*sqrt(max(h,0.)+.02)*pow(max(1.-h,0.), .72)*1.55;
    float body = smoothstep(w, w*.35, abs(x)); float core = smoothstep(w*.55, 0., abs(x))*smoothstep(.85,.05,h);
    c = mix(vCol.rgb*vec3(1.,.42,.2), vCol.rgb, smoothstep(.15,.75,core)); c = mix(c, vec3(1.,.95,.78), core*core*.85);
    a = body*smoothstep(0.,.07,h); c *= 1.7; add = .55;
  }
`;
const FX_MARKS = `  else if (m == 2) { // struck next turn: inked claw marks inside a toothed frame
    vec2 q = p; float ap = max(abs(q.x),abs(q.y));
    float tooth = abs(fract((abs(q.x)>abs(q.y)?q.y:q.x)*3.+.5)-.5)*.34;
    float frame = ap - (.96); float inner = ap - (.80 + tooth*.42);
    float fr = aa(frame)*(1.-aa(inner));
    float cl = 1e3; for (int i=-1;i<=1;i++){ float k=float(i)*.36; float bend=.14*sin((q.y+1.)*1.9);
      cl = min(cl, seg(q+vec2(bend,0.), vec2(k+.28,-.55), vec2(k-.28,.55)) - .085*(1.-abs(q.y)*.9)); }
    float pulse = .72+.28*sin(uTime*5.5);
    float dark = max(aa(inner*1.-.0)*.0, max(aa(ap-.985)*(1.-aa(inner+.07)), aa(cl-.055)));
    float hot = max(fr, aa(cl));
    float wash = aa(frame)*.2;
    a = max(max(dark*.8, hot), wash); c = mix(ink, vCol.rgb*(.75+.45*pulse), hot);
    c = mix(vCol.rgb*.55, c, step(.001, max(dark,hot)));
  }
  else if (m == 3) { // wind-up held in stone: hollow, broken outline
    float ap = max(abs(p.x),abs(p.y)); float along = abs(p.x)>abs(p.y)?p.y:p.x;
    float dash = step(.32, abs(fract(along*2.5)-.5)*2.);
    float fr = aa(ap-.93)*(1.-aa(ap-.82))*dash, dk = aa(ap-.97)*(1.-aa(ap-.78))*dash;
    a = max(fr, dk*.75); c = mix(ink, vCol.rgb, fr);
  }
  else if (m == 4) { float w = vArg.z; a = smoothstep(w,0.,abs(r-(1.-w)))*step(r,1.); add = vArg.w; }
  else if (m == 5 || m == 6) { float d = abs(p.x)+abs(p.y); float in1 = aa(d-.62);
    a = aa(d-.98); c = mix(ink, m==5 ? vCol.rgb*(1.15-.35*(p.y*.5+.5)) : vec3(.23,.19,.22), in1); }
  else if (m == 7) { vec2 q=abs(p); float d = q.x*.8+q.y+.25*p.x*p.y; a = aa(d-.8); c *= .75-.4*p.y; }
  else if (m == 8) { // slash arc. a: progress
    float ang = atan(p.y,p.x); float t = vArg.z; float w = .30*(1.-t*.6);
    float head = mix(-1.5, 1.5, min(1., t*1.9)), tail = mix(-1.5, 1.5, clamp(t*1.9-.9, 0., 1.));
    float band = smoothstep(w,0.,abs(r-.74))*smoothstep(tail-.05,tail+.45,ang)*smoothstep(head+.05,head-.05,ang);
    a = band; add = .85; c *= 1.4; }
  else if (m == 9) { vec2 q=abs(p); float d = max(q.x,q.y); float corner = step(.52,min(q.x,q.y));
    float f1 = aa(d-.93)*(1.-aa(d-.82))*corner, f2 = aa(d-.985)*(1.-aa(d-.765))*step(.47,min(q.x,q.y));
    a = max(f1, f2*.7); c = mix(ink, c, f1); }
  else if (m == 10) { float d = r; a = aa(d-.95); c = mix(ink, c, aa(d-.62)); a *= mix(.75,1.,aa(d-.62)); }
  else if (m == 11 || m == 12 || m == 13 || m == 18) {
    float disc = aa(r-.97); float ring = aa(r-.97)*(1.-aa(r-.82)); a = disc*.94; c = mix(vec3(.05,.035,.06), vCol.rgb, ring);
    float g = 0.;
    if (m == 11) { float lens = max(length(p-vec2(0.,.42))-.74, length(p+vec2(0.,.42))-.74); g = aa(lens)*(1.-aa(r-.22)); g = max(g, aa(r-.09)); }
    else if (m == 12) { float arc = abs(length(p+vec2(0.,.5))-.68)-.085; g = aa(arc)*step(-.05,p.y);
      for(int i=-1;i<=1;i++){ float k=float(i)*.3; g = max(g, aa(seg(p, vec2(k,.18-abs(k)*.25), vec2(k*1.5,.46-abs(k)*.3))-.055)); } }
    else if (m == 13) { float s = min(length((p+vec2(0.,.12))*vec2(1.,1.08))-.44, box(p-vec2(0.,.34),vec2(.24,.17))-.03);
      float hole = min(length(p-vec2(-.18,-.08))-.125, length(p-vec2(.18,-.08))-.125);
      hole = min(hole, min(box(p-vec2(-.08,.42),vec2(.022,.11)), box(p-vec2(.08,.42),vec2(.022,.11)))); g = aa(s)*(1.-aa(hole)); }
    else { g = max(aa(seg(p,vec2(0.,-.5),vec2(0.,.12))-.12), aa(length(p-vec2(0.,.45))-.13)); }
    c = mix(c, vCol.rgb, g);
  }
  else if (m == 14) { float d = max(abs(p.x),abs(p.y)); a = aa(d-.97)*(.45+.55*smoothstep(.55,1.,d)); }
  else if (m == 15) { a = smoothstep(1.,.25,r); c = vec3(0.); }
  else if (m == 16) { float d = max(length(p-vec2(0.,.75))-1.05, length(p+vec2(0.,.75))-1.05); a = aa(d); c *= .8+.3*step(0.,p.y); }
  else if (m == 17) { // pool of darkness
    float ang = atan(p.y,p.x); float sw = fbm(vec2(ang*1.6+r*2.4-uTime*.35, r*3.-uTime*.3)); float edge = r + (sw-.5)*.36;
    a = smoothstep(1.,.35,edge)*.74; c = mix(vec3(.012,.006,.03), vCol.rgb, smoothstep(.55,.92,edge)*.30*step(edge,1.)); }
  else if (m == 19) { a = smoothstep(1.,0.,r)*smoothstep(1.,0.,r); add = 1.; }
  else if (m == 20) { a = pow(max(0.,1.-abs(p.y)),1.5)*smoothstep(1.,.0,abs(p.x)); add = .8; }
  else if (m == 21) { float ap=max(abs(p.x),abs(p.y)); float f = aa(ap-.9)*(1.-aa(ap-.8)); float cr = aa(abs(p.x)+abs(p.y)-.2);
    a = max(max(f, cr), aa(ap-.9)*.16); }
  else if (m == 22) { // rubble collar of a stone figure
    float ang = atan(p.y,p.x); float d = r - .78 - .12*vnoise(vec2(ang*3.+vArg.z*7., 1.)); float in1 = aa(d+.13);
    a = aa(d)*step(.0,.5); c = mix(ink, c*(.7+.35*vnoise(p*6.+vArg.z)), in1); }
  else if (m == 23) { // a flame that is not there yet
    float h = (1.-p.y)*.5; float w = .62*sqrt(max(h,0.)+.02)*pow(max(1.-h,0.), .72)*1.55; float d = abs(p.x)-w;
    a = aa(abs(d)-.09)*step(.02,h)*step(.35, fract(h*4.5-uTime*.4)); }
  else if (m == 25) { // frame, corners and teeth of a strike, over whatever stands on it. a: 1 = held
    vec2 q = abs(p); float ap = max(q.x,q.y), lo = min(q.x,q.y);
    float corner = max(ap-.97, max(.80-ap, .60-lo));
    float tooth = max(ap-.97, (.97-ap)*.62 + lo - .15);
    float s = vArg.z > .5 ? max(corner, .68-lo) : min(min(corner, tooth), max(ap-.97, .89-ap));
    a = max(aa(s), aa(s-.05)*.85); c = mix(ink, c*(vArg.z > .5 ? 1. : .85+.25*sin(uTime*5.5)), aa(s)); }
`;
const FX_TAIL = `  a *= A;
  o = vec4(c*a*uHdr, a*(1.-add));
}`;

export const FX_FS = FX_HEAD + FX_MARKS + FX_TAIL;
/** For full-screen scenes, which have no marks: a tenth of the code is a tenth of the wait for the compiler. */
export const FX_SOFT_FS = FX_HEAD + FX_TAIL;

export const POST_VS = SHADOW_VS;

export const DOWN_FS = `
in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uStep; uniform float uKnee, uHdr;
vec3 s(vec2 d){ return texture(uTex, vUv+d*uStep).rgb; }
void main(){
  vec3 c = s(vec2(0.))*.25 + (s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125
    + (s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,-2.))+s(vec2(0.,2.)))*.0625;
  if (uKnee > 0.) { c /= uHdr; float l = max(c.r, max(c.g, c.b)); c *= smoothstep(uKnee*.55, uKnee*1.6, l); c = min(c, vec3(4.))*uHdr; }
  o = vec4(c, 1.);
}`;

export const UP_FS = `
in vec2 vUv; out vec4 o; uniform sampler2D uTex, uBase; uniform vec2 uStep; uniform float uMix;
vec3 s(vec2 d){ return texture(uTex, vUv+d*uStep).rgb; }
void main(){
  vec3 c = (s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.0625
    + (s(vec2(-1.,0.))+s(vec2(1.,0.))+s(vec2(0.,-1.))+s(vec2(0.,1.)))*.125 + s(vec2(0.))*.25;
  o = vec4(texture(uBase, vUv).rgb + c*uMix, 1.);
}`;

export const FINAL_FS = `
in vec2 vUv; out vec4 o; uniform sampler2D uTex, uBloom; uniform float uHdr, uBloomAmt, uTime, uGrain, uVignette, uFade;
uniform vec3 uShadowTint, uLightTint, uFlash; uniform vec4 uRect;
${NOISE}
void main(){
  vec3 c = texture(uTex, vUv).rgb/uHdr + texture(uBloom, vUv).rgb/uHdr*uBloomAmt;
  c += uFlash*smoothstep(.22, .72, length((vUv-.5)*vec2(1.1,1.)));
  // Filmic shoulder that leaves the dark half of the range alone.
  c = max(c, vec3(0.)); c = c*(1.+c*.08)/(1.+c*.62);
  c = sqrt(c);
  float l = dot(c, vec3(.3,.55,.15));
  c = c*uLightTint + uShadowTint*(1.-l);
  c = min(c, vec3(1.)); c = mix(c, c*c*(3.-2.*c), .38);
  l = dot(c, vec3(.3,.55,.15)); c = mix(vec3(l), c, 1.16);
  vec2 q = (vUv-.5)*vec2(1.08,1.02); c *= 1. - uVignette*smoothstep(.28,.86,length(q));
  c += (hash(gl_FragCoord.xy + fract(uTime*7.)*311.)-.5)*uGrain;
  o = vec4(c*uFade, 1.);
}`;
