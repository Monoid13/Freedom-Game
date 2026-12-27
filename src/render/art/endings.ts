/** Painted layers for the two endings: the same hill, village and tower, once in an endless morning and once at night. */
import { noise2, rng } from '../noise';
import { type Ctx, INK, Ink, circle, crack, darker, lighter, makeCanvas, mix } from './ink';
import { SPAN } from './title';

/** Where the tower stands, and where the sun hangs or has gone down. */
export const TOWER = { x: 0.4, top: 0.235, foot: 0.655 } as const;
const STONE = '#a39a92';

function layer(px: number, paint: (c: Ctx) => void): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(px * SPAN.w, px * SPAN.h, true);
  ctx.setTransform(px, 0, 0, px, SPAN.x * px, -SPAN.y * px);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  paint(ctx);
  return canvas;
}

const ridge = (base: number, amp: number, seed: number, x: number): number =>
  base + (noise2(x * 2.1 + 9, seed, seed) - 0.5) * amp + (noise2(x * 7 + 3, seed + 5, seed) - 0.5) * amp * 0.3;

function hill(c: Ctx, y: (x: number) => number, fill: string, ink: number): void {
  c.beginPath();
  c.moveTo(-1.4, 1.3);
  for (let x = -1.4; x <= 1.4; x += 0.01) c.lineTo(x, y(x));
  c.lineTo(1.4, 1.3);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  c.strokeStyle = INK;
  c.lineWidth = ink;
  c.stroke();
}

/** Two far ridges, their woods, and the village. Lit windows go to a second canvas. */
export function paintFar(px: number): { albedo: HTMLCanvasElement; windows: HTMLCanvasElement } {
  const lit: [number, number, number][] = [];
  const albedo = layer(px, (c) => {
    const r = rng(41);
    const y0 = (x: number): number => ridge(0.565, 0.11, 3, x);
    hill(c, y0, '#8f97a8', 0.0018);
    for (let i = 0; i < 150; i++) {
      const x = r() * 2.7 - 1.35;
      const h = 0.008 + r() * 0.014;
      c.fillStyle = darker('#7f8a94', r() * 0.2);
      c.beginPath();
      c.ellipse(x, y0(x) - h * 0.3, h * 0.55, h, 0, 0, 7);
      c.fill();
    }
    const y1 = (x: number): number => ridge(0.632, 0.07, 11, x);
    hill(c, y1, '#8d9276', 0.0026);
    // Fields, stitched on.
    c.save();
    c.clip();
    for (let i = 0; i < 26; i++) {
      const x = r() * 2.7 - 1.35;
      const y = y1(x) + 0.012 + r() * 0.05;
      c.fillStyle = mix('#a39a62', '#6f8058', r());
      c.globalAlpha = 0.7;
      c.beginPath();
      c.ellipse(x, y, 0.05 + r() * 0.08, 0.006 + r() * 0.008, (r() - 0.5) * 0.3, 0, 7);
      c.fill();
    }
    c.globalAlpha = 1;
    c.restore();
    // Houses lean together at the foot of the hill.
    const homes: [number, number][] = [];
    for (let i = 0; i < 30; i++) {
      const x = i < 20 ? -0.75 + r() * 0.85 : 0.68 + r() * 0.5;
      homes.push([x, y1(x) + 0.006 + r() * 0.03]);
    }
    homes.sort((a, b) => a[1] - b[1]);
    for (const [x, y] of homes) {
      const w = 0.02 + r() * 0.016;
      const h = 0.017 + r() * 0.01;
      c.lineWidth = 0.0022;
      c.strokeStyle = INK;
      c.fillStyle = darker('#cbbfa4', r() * 0.25);
      c.fillRect(x - w, y - h, w * 2, h);
      c.strokeRect(x - w, y - h, w * 2, h);
      c.fillStyle = mix('#8a4b38', '#6a5848', r());
      const roof = new Path2D(`M${x - w * 1.2},${y - h}L${x - w * 0.6},${y - h - 0.018}H${x + w * 0.6}L${x + w * 1.2},${y - h}Z`);
      c.fill(roof);
      c.stroke(roof);
      c.fillStyle = darker(STONE, 0.3);
      c.fillRect(x + w * 0.3, y - h - 0.026, 0.006, 0.014);
      for (const wx of [-0.5, 0.35]) {
        c.fillStyle = '#2a2430';
        c.fillRect(x + wx * w, y - h * 0.72, 0.006, 0.007);
        if (r() < 0.6) lit.push([x + wx * w, y - h * 0.72, r()]);
      }
    }
  });
  const windows = layer(px, (c) => {
    for (const [x, y, q] of lit) {
      c.fillStyle = q < 0.7 ? '#ffb65a' : '#ffd890';
      c.fillRect(x, y, 0.006, 0.007);
    }
  });
  return { albedo, windows };
}

/** The cathedral from outside: a sound tower and a nave with its back broken. */
export function paintTower(px: number): HTMLCanvasElement {
  return layer(px, (c) => {
    const r = rng(19);
    const { x: tx, top, foot } = TOWER;
    const put = (d: string, fill: string, ink = 0.0028): Path2D => {
      const p = new Path2D(d);
      c.fillStyle = fill;
      c.fill(p);
      c.strokeStyle = INK;
      c.lineWidth = ink;
      c.stroke(p);
      return p;
    };
    const courses = (p: Path2D, x0: number, x1: number, y0: number, y1: number): void => {
      c.save();
      c.clip(p);
      c.strokeStyle = 'rgba(20,14,22,0.35)';
      c.lineWidth = 0.0011;
      c.beginPath();
      for (let y = y0, i = 0; y < y1; y += 0.0085, i++) {
        c.moveTo(x0, y);
        c.lineTo(x1, y);
        for (let x = x0 + (i % 2) * 0.008; x < x1; x += 0.017) { c.moveTo(x, y); c.lineTo(x, y + 0.0085); }
      }
      c.stroke();
      for (let i = 0; i < 90; i++) {
        c.fillStyle = r() < 0.6 ? `rgba(14,9,20,${0.05 + r() * 0.14})` : `rgba(255,248,232,${0.04 + r() * 0.1})`;
        c.fillRect(x0 + r() * (x1 - x0), y0 + r() * (y1 - y0), 0.004 + r() * 0.016, 0.003 + r() * 0.01);
      }
      c.strokeStyle = 'rgba(16,10,18,0.8)';
      c.save();
      c.translate(x0 + r() * (x1 - x0), y0 + 0.02);
      c.scale(1 / 1500, 1 / 1500);
      c.lineWidth = 2.6;
      c.stroke(new Path2D(crack(r, 0, 0, 1.4, 160, 12)));
      c.restore();
      c.restore();
    };
    // The nave runs off to the right; its roof has fallen in and only the ribs are left.
    const nx = tx + 0.07;
    const eave = 0.52;
    for (let i = 0; i < 6; i++) {
      const rx = nx + 0.035 + i * 0.055;
      if (i === 3) continue;
      const rib = new Path2D(`M${rx},${eave + 0.01}Q${rx + 0.004},${eave - 0.075} ${rx + 0.03},${eave - 0.095}`);
      c.strokeStyle = INK;
      c.lineWidth = 0.011;
      c.stroke(rib);
      c.strokeStyle = darker(STONE, 0.2);
      c.lineWidth = 0.0062;
      c.stroke(rib);
    }
    const nave = put(`M${nx},${foot + 0.05}V${eave - 0.04}L${nx + 0.05},${eave - 0.02}L${nx + 0.09},${eave}H${nx + 0.19}L${nx + 0.21},${eave + 0.03}L${nx + 0.26},${eave + 0.02}L${nx + 0.29},${eave + 0.045}L${nx + 0.34},${eave + 0.075}L${nx + 0.36},${foot + 0.05}Z`, darker(STONE, 0.1));
    courses(nave, nx, nx + 0.37, eave - 0.05, foot + 0.05);
    for (let i = 0; i < 5; i++) {
      const wx = nx + 0.043 + i * 0.062;
      put(`M${wx - 0.012},${foot - 0.02}V${eave + 0.055}Q${wx - 0.011},${eave + 0.032} ${wx},${eave + 0.026}Q${wx + 0.011},${eave + 0.032} ${wx + 0.012},${eave + 0.055}V${foot - 0.02}Z`, '#241d2c', 0.003);
      put(`M${wx + 0.024},${foot + 0.05}V${eave + 0.05}L${wx + 0.031},${eave + 0.03}L${wx + 0.038},${eave + 0.05}V${foot + 0.05}Z`, STONE, 0.0022);
    }
    // Tower: three stages and a spire.
    const half = 0.062;
    const body = put(`M${tx - half - 0.008},${foot + 0.05}L${tx - half},0.55V${top + 0.1}H${tx + half}V0.55L${tx + half + 0.008},${foot + 0.05}Z`, STONE);
    courses(body, tx - half - 0.01, tx + half + 0.01, top + 0.1, foot + 0.05);
    for (const s of [-1, 1]) {
      const bx = tx + s * half;
      const buttress = put(`M${bx - 0.012},${foot + 0.05}V${top + 0.13}L${bx},${top + 0.105}L${bx + 0.012},${top + 0.13}V${foot + 0.05}Z`, lighter(STONE, 0.08));
      courses(buttress, bx - 0.013, bx + 0.013, top + 0.1, foot + 0.05);
      put(`M${bx - 0.009},${top + 0.108}L${bx},${top + 0.045}L${bx + 0.009},${top + 0.108}Z`, darker('#6a6470', 0.05));
    }
    const spire = put(`M${tx - half * 0.86},${top + 0.102}L${tx},${top - 0.115}L${tx + half * 0.86},${top + 0.102}Z`, '#6e6876');
    c.save();
    c.clip(spire);
    c.strokeStyle = 'rgba(16,11,20,0.6)';
    c.lineWidth = 0.0016;
    c.beginPath();
    for (let y = top - 0.1; y < top + 0.1; y += 0.011) { c.moveTo(tx - 0.1, y); c.quadraticCurveTo(tx, y + 0.008, tx + 0.1, y); }
    c.moveTo(tx, top - 0.12);
    c.lineTo(tx - 0.012, top + 0.11);
    c.stroke();
    c.restore();
    put(`M${tx - 0.0022},${top - 0.112}V${top - 0.152}H${tx + 0.0022}V${top - 0.112}ZM${tx - 0.012},${top - 0.139}H${tx + 0.012}V${top - 0.135}H${tx - 0.012}Z`, '#8a7440', 0.0016);
    for (const y of [top + 0.1, 0.45, 0.55]) put(`M${tx - half - 0.01},${y}H${tx + half + 0.01}V${y + 0.01}H${tx - half - 0.01}Z`, lighter(STONE, 0.14), 0.0024);
    // Belfry: one can look right through it.
    for (const s of [-1, 1]) {
      const bx = tx + s * 0.026;
      const d = `M${bx - 0.015},0.44V${top + 0.15}Q${bx - 0.014},${top + 0.125} ${bx},${top + 0.118}Q${bx + 0.014},${top + 0.125} ${bx + 0.015},${top + 0.15}V0.44Z`;
      c.save();
      c.globalCompositeOperation = 'destination-out';
      c.fill(new Path2D(d));
      c.restore();
      c.strokeStyle = INK;
      c.lineWidth = 0.0036;
      c.stroke(new Path2D(d));
      c.lineWidth = 0.002;
      c.stroke(new Path2D(`M${bx},${top + 0.12}V0.44`));
    }
    put(circle(tx, 0.505, 0.028), darker(STONE, 0.18), 0.003);
    put(circle(tx, 0.505, 0.02), '#2a2234', 0.0024);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283;
      put(circle(tx + Math.cos(a) * 0.0125, 0.505 + Math.sin(a) * 0.0125, 0.0045), i % 2 ? '#6b4560' : '#46628f', 0.0012);
    }
    put(`M${tx - 0.02},${foot + 0.05}V0.625Q${tx - 0.018},0.6 ${tx},0.592Q${tx + 0.018},0.6 ${tx + 0.02},0.625V${foot + 0.05}Z`, '#1c1622', 0.004);
    // Green has begun to climb it.
    for (let i = 0; i < 260; i++) {
      const s = r() < 0.5 ? -1 : 1;
      const y = foot + 0.04 - r() * r() * 0.24;
      c.fillStyle = mix('#5d7a42', '#8a9a52', r());
      c.beginPath();
      c.ellipse(tx + s * (half - r() * 0.03), y, 0.0036, 0.0024, r() * 3, 0, 7);
      c.fill();
    }
  });
}

/** Meadow down to the viewer's feet, with the path that leads to the door. */
export function paintMeadow(px: number): HTMLCanvasElement {
  return layer(px, (c) => {
    const r = rng(63);
    const y0 = (x: number): number => 0.7 + (noise2(x * 1.5, 2, 7) - 0.5) * 0.05 - 0.05 * Math.exp(-(((x - TOWER.x) / 0.42) ** 2));
    hill(c, y0, '#7c8a52', 0.0032);
    c.save();
    c.clip();
    for (let i = 0; i < 700; i++) {
      const y = 0.66 + r() * 0.46;
      const k = (y - 0.6) * 2.2;
      c.fillStyle = mix('#66794a', r() < 0.4 ? '#a3a45c' : '#546a40', r());
      c.globalAlpha = 0.35;
      c.beginPath();
      c.ellipse(r() * 2.7 - 1.35, y, (0.03 + r() * 0.08) * k, (0.004 + r() * 0.008) * k, (r() - 0.5) * 0.15, 0, 7);
      c.fill();
    }
    c.globalAlpha = 1;
    // The path widens towards us.
    const { x } = TOWER;
    const path = new Path2D(`M${x - 0.014},0.655C${x - 0.09},0.72 ${x + 0.05},0.76 ${x - 0.08},0.83C${x - 0.2},0.9 ${x - 0.26},0.98 ${x - 0.36},1.12H${x + 0.1}C${x + 0.06},1 ${x + 0.02},0.92 ${x + 0.06},0.84C${x + 0.13},0.76 ${x - 0.03},0.72 ${x + 0.014},0.655Z`);
    c.fillStyle = '#b5a584';
    c.fill(path);
    c.strokeStyle = 'rgba(20,14,20,0.5)';
    c.lineWidth = 0.002;
    c.stroke(path);
    c.save();
    c.clip(path);
    for (let i = 0; i < 260; i++) {
      const y = 0.67 + r() * r() * 0.44;
      const k = (y - 0.6) * 2;
      c.fillStyle = darker('#a59678', r() * 0.35);
      c.beginPath();
      c.ellipse(x - 0.16 + (r() - 0.5) * 0.62, y, 0.016 * k, 0.006 * k, 0, 0, 7);
      c.fill();
      c.lineWidth = 0.0012;
      c.stroke();
    }
    c.restore();
    c.restore();
    // Grass in tufts, larger as it comes near. Flowers in the light.
    for (let i = 0; i < 1500; i++) {
      const y = 0.69 + (i / 1500) * 0.4;
      const gx = r() * 2.6 - 1.3;
      if (y < y0(gx) + 0.004 || c.isPointInPath(path, (gx + SPAN.x) * px, (y - SPAN.y) * px)) continue;
      const k = (y - 0.6) * 2.4;
      c.strokeStyle = mix('#4f6338', '#b0ac62', r());
      c.lineWidth = 0.0026 * k;
      c.beginPath();
      for (let b = 0; b < 4; b++) { const bx = gx + (b - 1.5) * 0.005 * k; c.moveTo(bx, y); c.quadraticCurveTo(bx, y - 0.014 * k, bx + (r() - 0.5) * 0.016 * k, y - (0.016 + r() * 0.02) * k); }
      c.stroke();
      if (r() < 0.13) {
        c.fillStyle = ['#e8d8a0', '#d88a6a', '#d8c8e0', '#e0a848'][Math.floor(r() * 4)]!;
        c.fill(new Path2D(circle(gx, y - 0.028 * k, 0.0046 * k)));
      }
    }
  });
}

/** Three worn steps at the foot of the tower, seen from behind the one who sits on them. */
export function paintSteps(px: number): HTMLCanvasElement {
  return layer(px, (c) => {
    const r = rng(88);
    for (let i = 0; i < 4; i++) {
      const y = 0.9 + i * 0.055;
      const w = 0.27 + i * 0.075;
      const x = 0.52;
      const g = c.createLinearGradient(0, y, 0, y + 0.06);
      g.addColorStop(0, lighter(STONE, 0.05));
      g.addColorStop(0.32, STONE);
      g.addColorStop(0.36, darker(STONE, 0.45));
      g.addColorStop(1, darker(STONE, 0.6));
      const p = new Path2D(`M${x - w},${y + 0.004}Q${x},${y - 0.008} ${x + w},${y + 0.004}L${x + w + 0.012},${y + 0.02}V${y + 0.075}H${x - w - 0.012}V${y + 0.02}Z`);
      c.fillStyle = g;
      c.fill(p);
      c.strokeStyle = INK;
      c.lineWidth = 0.004;
      c.stroke(p);
      c.save();
      c.clip(p);
      c.lineWidth = 0.002;
      c.strokeStyle = 'rgba(16,10,18,0.6)';
      c.beginPath();
      for (let k = 0; k < 5; k++) { const jx = x - w + ((k + 0.3 + r() * 0.5) * w * 2) / 5; c.moveTo(jx, y); c.lineTo(jx + 0.006, y + 0.08); }
      c.stroke();
      c.restore();
    }
  });
}

/** Someone from the village, for whom a statue is just the thing to lean on. */
export const FOLK = 5;
export function paintFolk(which: number, px: number): HTMLCanvasElement {
  const a = makeCanvas(px, px, true);
  const s = px / 130;
  a.ctx.setTransform(s, 0, 0, s, px / 2, 112 * s);
  const k = new Ink(a.ctx, makeCanvas(1, 1).ctx);
  const coat = ['#5a7090', '#9a5a48', '#6f7f52', '#c09a58', '#7a5a78'][which % 5]!;
  const skin = ['#d8ac84', '#a87850', '#e0bc98', '#8a5c40', '#c89468'][which % 5]!;
  const lean = which === 1 ? 0.16 : which === 3 ? -0.14 : 0;
  k.save();
  k.rotate(lean);
  k.fill('M-9,-24L-11,0H-3L-1,-24ZM2,-24L3,0H11L10,-24Z', '#3c3440', { ink: 2.2, y0: -24 });
  if (which === 2) k.fill('M-15,-62C-20,-40 -20,-20 -18,-10H18C20,-20 20,-40 15,-62Z', coat, { to: darker(coat, 0.4), hatch: 4, y0: -62 });
  else k.fill('M-14,-62C-17,-46 -16,-28 -14,-20H14C16,-28 17,-46 14,-62Z', coat, { to: darker(coat, 0.35), hatch: 3, y0: -62 });
  k.fill(circle(0, -73, 11), skin, { ink: 2.2, y0: -84, y1: -62 });
  if (which % 2) k.fill('M-18,-78Q0,-86 18,-78Q14,-84 9,-84C8,-94 -8,-94 -9,-84Q-14,-84 -18,-78Z', '#b89a5c', { ink: 2, y0: -94, y1: -77 });
  else k.fill('M-12,-72C-14,-90 14,-90 12,-72C8,-81 -8,-81 -12,-72Z', ['#4a3428', '#6a5a50', '#2c2430'][which >> 1]!, { ink: 2, y0: -88, y1: -70 });
  if (which === 0) { k.limb('M11,-56C22,-62 27,-72 34,-82', 6, coat); k.limb('M-12,-56C-18,-44 -16,-36 -8,-34', 6, coat); }
  else if (which === 3) k.limb('M11,-56C18,-50 20,-40 14,-32', 6, coat);
  else k.limb('M-12,-56C-20,-48 -18,-38 -4,-38', 6, coat);
  k.restore();
  return a.canvas;
}

/** The lamplighter sitting down at last, hood back, looking up. The lamp beside them is cold. */
export const SEATED = { units: 200, foot: 150 } as const;
export function paintSeated(px: number): HTMLCanvasElement {
  const a = makeCanvas(px, px, true);
  const s = px / SEATED.units;
  a.ctx.setTransform(s, 0, 0, s, px / 2, SEATED.foot * s);
  const k = new Ink(a.ctx, makeCanvas(1, 1).ctx);
  const cloak = '#b5602c';
  const deep = '#6a2f1a';
  // Cloak pooled over the step.
  k.fill('M-26,-58C-40,-34 -52,-14 -68,-2C-54,4 -40,0 -30,5C-16,0 -4,7 8,3C22,7 34,0 50,3C44,-14 34,-38 25,-58Z', cloak, { to: deep, hatch: 6, y0: -66 });
  k.line('M-18,-50C-24,-30 -34,-14 -46,-4M-6,-52C-8,-32 -12,-14 -16,-2M10,-52C12,-32 16,-14 20,-2M20,-48C26,-30 32,-14 38,-4', 1.8);
  k.fill('M-28,-54C-32,-78 -18,-94 0,-95C18,-94 31,-78 27,-54C14,-44 -14,-44 -28,-54Z', cloak, { to: deep, y0: -96, y1: -44 });
  // Hood lying on the shoulders.
  k.fill('M-22,-86C-12,-74 12,-74 22,-86C20,-98 -20,-98 -22,-86Z', darker(cloak, 0.12), { to: deep, y0: -98, y1: -74 });
  k.line('M-14,-84C-6,-79 6,-79 14,-84', 1.7);
  // Back of the head, tipped to the sky.
  k.fill('M-13,-100C-17,-120 -6,-129 3,-128C15,-127 19,-114 14,-100C9,-91 -8,-91 -13,-100Z', '#4a342a', { to: '#2c1e1c', y0: -128, y1: -92 });
  k.line('M-8,-122C-12,-114 -11,-104 -9,-97M2,-126C1,-114 1,-104 2,-94M11,-119C13,-110 12,-103 10,-97', 1.4);
  k.fill('M14,-113C19,-114 20,-106 14,-105Z', '#d8ac84', { ink: 1.8, y0: -114, y1: -104 });
  // The lamp.
  k.line('M58,-32C56,-46 76,-46 74,-32', 2.4);
  k.fill('M54,-24L66,-34L78,-24Z', '#8a7040', { ink: 2.2, y0: -34, y1: -23 });
  k.fill('M56,-23H76L74,-3H58Z', '#2a2c3a', { ink: 2.2, y0: -23, y1: -3, shade: 0.2 });
  k.line('M66,-23V-3M61,-23L61.5,-3M71,-23L70.5,-3', 1.2);
  k.fill('M53,-3H79V3H53Z', '#8a7040', { ink: 2, y0: -4, y1: 4 });
  return a.canvas;
}
