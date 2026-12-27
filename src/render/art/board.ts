/** Paints the still parts of a floor: slabs, walls, pits, water. */
import type { Floor, Stratum, Tile } from '../../core/index';
import { hash2, noise2, rng } from '../noise';
import { PALETTES, type StratumPalette } from '../palette';
import { type Ctx, INK, circle, crack, darker, lighter, makeCanvas, mix } from './ink';
import { CHECK, type Room, inlay, lay, litter, roomFace, roomOf } from './rooms';

/** Visible height of a wall's front, as a share of the tile. */
export const FACE = 0.52;

/** Material channels, read by the board shader. */
export const MAT = { floor: 0, pit: 64, face: 128, top: 255 } as const;

export interface BoardArt { albedo: HTMLCanvasElement; material: HTMLCanvasElement }

const SOLID = (t: Tile | undefined): boolean => t === undefined || t === 'wall';

interface Job {
  a: Ctx; m: Ctx; s: number; p: StratumPalette; st: Stratum; room: Room; seed: number;
  at(x: number, y: number): Tile | undefined;
}

/** Paints in small steps: ask for the next until it is done. The last step returns the finished pictures. */
export function* paintBoard(floor: Floor, tilePx: number): Generator<undefined, BoardArt, undefined> {
  const { width: w, height: h } = floor;
  const a = makeCanvas(w * tilePx, h * tilePx);
  const m = makeCanvas(w * tilePx, h * tilePx);
  const p = PALETTES[floor.stratum];
  m.ctx.fillStyle = 'rgb(0,0,0)';
  m.ctx.fillRect(0, 0, m.canvas.width, m.canvas.height);
  const job: Job = {
    a: a.ctx, m: m.ctx, s: tilePx, p, st: floor.stratum, room: roomOf(floor), seed: floor.index * 977 + w * 31 + h,
    at: (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? undefined : floor.tiles[y * w + x]),
  };
  const { room } = job;
  const wet = p.water > 0;
  const open = (t: Tile | undefined): boolean => t !== 'wall' && t !== 'pit';
  // Later passes paint over earlier ones, so each goes over the whole board, a row a step.
  const passes: ((x: number, y: number, t: Tile) => void)[] = [
    (x, y, t) => { if (open(t)) paintFloor(job, x, y); },
    (x, y, t) => { if (open(t)) decorate(job, x, y, t); },
    (x, y, t) => { if (t === 'pit') paintPit(job, x, y); else if (t !== 'wall') occlusion(job, x, y); },
    (x, y, t) => { if (t === 'wall') paintWall(job, x, y); },
    (x, y, t) => { if (t !== 'wall') wallDressing(job, x, y); },
  ];
  for (const [i, pass] of passes.entries()) {
    if (i === 1) {
      if (room.inlay !== 'none') {
        const walk = new Path2D();
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (open(job.at(x, y))) walk.rect(x * 100, y * 100, 100, 100);
        a.ctx.save();
        a.ctx.setTransform(tilePx / 100, 0, 0, tilePx / 100, 0, 0);
        a.ctx.clip(walk);
        inlay(a.ctx, room, w, h);
        a.ctx.restore();
        yield;
      }
      if (wet) { paintWater(job, w, h); yield; }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) pass(x, y, job.at(x, y)!);
      yield;
    }
  }
  return { albedo: a.canvas, material: m.canvas };
}

/** Work in tile-local units of 100. */
function local(j: Job, x: number, y: number, fn: (c: Ctx, m: Ctx) => void): void {
  const k = j.s / 100;
  for (const c of [j.a, j.m]) {
    c.save();
    c.setTransform(k, 0, 0, k, x * j.s, y * j.s);
  }
  fn(j.a, j.m);
  j.a.restore();
  j.m.restore();
}

function clipTile(c: Ctx): void {
  c.beginPath();
  c.rect(0, 0, 100, 100);
  c.clip();
}

function slab(c: Ctx, r: () => number, x: number, y: number, w: number, h: number, color: string, ink: string): void {
  const g = 2.6;
  const j = (): number => (r() - 0.5) * 2.4;
  const chip = r() < 0.35 ? 5 + r() * 9 : 1.5;
  const pts: [number, number][] = [
    [x + g + chip, y + g + j() * 0.4], [x + w - g - 2, y + g + j() * 0.4], [x + w - g, y + g + 2],
    [x + w - g + j() * 0.4, y + h - g - 2], [x + w - g - 2, y + h - g], [x + g + 2, y + h - g + j() * 0.4],
    [x + g + j() * 0.4, y + h - g - 3], [x + g, y + g + chip * 0.8],
  ];
  c.beginPath();
  pts.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
  c.closePath();
  const grad = c.createLinearGradient(x, y, x + w * 0.3, y + h);
  grad.addColorStop(0, lighter(color, 0.07));
  grad.addColorStop(1, darker(color, 0.13));
  c.fillStyle = grad;
  c.fill();
  c.strokeStyle = ink;
  c.lineWidth = 1.7;
  c.stroke();
  // Worn top edge.
  c.strokeStyle = 'rgba(255,246,224,0.17)';
  c.lineWidth = 1.8;
  c.beginPath();
  c.moveTo(x + g + 2.5, y + h - g - 5);
  c.lineTo(x + g + 2.5, y + g + chip + 1);
  c.lineTo(x + g + chip + 2, y + g + 2.6);
  c.lineTo(x + w - g - 5, y + g + 2.6);
  c.stroke();
}

function paintFloor(j: Job, x: number, y: number): void {
  const r = rng(Math.floor(hash2(x, y, j.seed) * 1e9));
  local(j, x, y, (c) => {
    c.save();
    clipTile(c);
    c.fillStyle = j.p.grout;
    c.fillRect(0, 0, 100, 100);
    // A quiet checker lets the eye count tiles in the dark.
    const check = (x + y) % 2 ? 0 : CHECK[j.room.laying];
    const tone = (): string => {
      const base = mix(j.p.floor[Math.floor(r() * j.p.floor.length)]!, j.room.tint, j.room.lean);
      return darker(base, check + r() * 0.09 + (noise2(x * 0.45, y * 0.45, j.seed) - 0.5) * 0.22 + 0.06);
    };
    lay(j.room.laying, c, r, x, y, (sx, sy, w, h, shade = 0) => slab(c, r, sx, sy, w, h, darker(tone(), shade), INK));
    // Pitting and stains, in ink.
    for (let i = 0; i < 26; i++) {
      c.fillStyle = r() < 0.6 ? `rgba(16,11,16,${0.12 + r() * 0.22})` : `rgba(255,246,226,${0.05 + r() * 0.1})`;
      const q = 0.6 + r() * 1.7;
      c.fillRect(r() * 98, r() * 98, q * 1.6, q);
    }
    if (r() < 0.34) {
      c.strokeStyle = 'rgba(16,10,14,0.72)';
      c.lineWidth = 1.7;
      c.stroke(new Path2D(crack(r, r() * 100, r() < 0.5 ? 2 : 98, r() * 6.28, 40 + r() * 50, 9)));
    }
    if (r() < 0.4) {
      c.strokeStyle = 'rgba(16,10,14,0.2)';
      c.lineWidth = 1.1;
      const hx = r() * 60;
      const hy = 30 + r() * 60;
      c.beginPath();
      for (let i = 0; i < 7; i++) { c.moveTo(hx + i * 5, hy); c.lineTo(hx + i * 5 + 13, hy - 17 - r() * 6); }
      c.stroke();
    }
    c.restore();
  });
}

/** Cistern: standing water collects in a noise field that runs across tiles. Drawn small and scaled up smooth. */
function paintWater(j: Job, w: number, h: number): void {
  const n = 12;
  const tint = makeCanvas(w * n, h * n);
  const gloss = makeCanvas(w * n, h * n);
  const a = tint.ctx.createImageData(w * n, h * n);
  const g = gloss.ctx.createImageData(w * n, h * n);
  for (let iy = 0, i = 0; iy < h * n; iy++) {
    for (let ix = 0; ix < w * n; ix++, i += 4) {
      const x = (ix + 0.5) / n;
      const y = (iy + 0.5) / n;
      const t = j.at(Math.floor(x), Math.floor(y));
      const dry = t === 'wall' || t === 'pit';
      const v = noise2(x * 0.8, y * 0.8, j.seed + 5) * 0.75 + noise2(x * 2.3, y * 2.3, j.seed + 9) * 0.25;
      const wet = dry ? 0 : Math.max(0, Math.min(1, (v - 0.46) / 0.1));
      a.data[i] = 14; a.data[i + 1] = 50; a.data[i + 2] = 60; a.data[i + 3] = wet * 165;
      g.data[i + 1] = dry ? 0 : 46 + wet * 209;
      g.data[i + 3] = 255;
    }
  }
  tint.ctx.putImageData(a, 0, 0);
  gloss.ctx.putImageData(g, 0, 0);
  for (const [c, src] of [[j.a, tint], [j.m, gloss]] as const) {
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(src.canvas, 0, 0, w * j.s, h * j.s);
  }
}

function decorate(j: Job, x: number, y: number, t: Tile): void {
  if (t !== 'floor') return;
  const r = rng(Math.floor(hash2(x, y, j.seed + 77) * 1e9));
  const roll = r();
  if (hash2(x, y, j.seed + 91) < j.room.mess) local(j, x, y, (c) => { clipTile(c); litter(j.room.litter, c, r, j.room); });
  local(j, x, y, (c, m) => {
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (j.st === 'cloister') {
      if (roll < 0.05 && j.room.inlay === 'none') {
        // Inlaid rose.
        c.save();
        c.translate(50, 50);
        c.strokeStyle = 'rgba(28,20,24,0.55)';
        c.lineWidth = 2;
        c.stroke(new Path2D(circle(0, 0, 36) + circle(0, 0, 10)));
        for (let i = 0; i < 8; i++) {
          c.rotate(Math.PI / 4);
          c.fillStyle = i % 2 ? 'rgba(140,58,46,0.45)' : 'rgba(62,76,96,0.45)';
          const petal = new Path2D('M0,-11C12,-18 12,-30 0,-35C-12,-30 -12,-18 0,-11Z');
          c.fill(petal);
          c.stroke(petal);
        }
        c.restore();
      } else if (roll < 0.42) {
        moss(c, r, j.p.accent, 9 + r() * 10);
      }
    } else if (j.st === 'cistern') {
      if (roll < 0.1) {
        // Drain grate.
        c.fillStyle = '#0c1416';
        c.strokeStyle = '#0a0f12';
        c.lineWidth = 2.5;
        const g = new Path2D(circle(50, 50, 21));
        c.fill(g);
        c.stroke(g);
        c.strokeStyle = '#5e6c66';
        c.lineWidth = 4;
        c.stroke(new Path2D('M36,37V63M45,31V69M55,31V69M64,37V63M31,50H69'));
        m.fillStyle = 'rgb(0,20,0)';
        m.fill(g);
      } else if (roll < 0.3) {
        moss(c, r, '#3c7a63', 8 + r() * 9);
      }
    } else if (roll < 0.26) {
      // Veins of black gold that still hold some heat.
      const d = crack(r, r() * 100, r() * 100, r() * 6.28, 70 + r() * 50, 12);
      c.strokeStyle = 'rgba(20,8,8,0.9)';
      c.lineWidth = 5;
      c.save();
      clipTile(c);
      c.stroke(new Path2D(d));
      c.strokeStyle = '#e0a040';
      c.lineWidth = 2;
      c.stroke(new Path2D(d));
      c.restore();
      m.save();
      clipTile(m);
      m.globalCompositeOperation = 'lighter';
      m.strokeStyle = 'rgb(105,0,0)';
      m.lineWidth = 2;
      m.stroke(new Path2D(d));
      m.restore();
    }
  });
}

function moss(c: Ctx, r: () => number, color: string, n: number): void {
  const edge = Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const u = r() * 90 + 5;
    const v = r() * r() * 30 + 2;
    const [px, py] = edge === 0 ? [u, v] : edge === 1 ? [100 - v, u] : edge === 2 ? [u, 100 - v] : [v, u];
    c.fillStyle = mix(color, '#1a2416', r() * 0.6);
    c.globalAlpha = 0.8;
    c.fill(new Path2D(circle(px, py, 1.6 + r() * 3.2)));
  }
  c.globalAlpha = 1;
}

function paintPit(j: Job, x: number, y: number): void {
  const open = (dx: number, dy: number): boolean => j.at(x + dx, y + dy) === 'pit';
  const r = rng(Math.floor(hash2(x, y, j.seed + 13) * 1e9));
  local(j, x, y, (c, m) => {
    const deep = j.st === 'undersun' ? '#1a0508' : j.st === 'cistern' ? '#031417' : '#05060e';
    c.fillStyle = deep;
    c.fillRect(-0.3, -0.3, 100.6, 100.6);
    m.fillStyle = `rgb(0,0,${MAT.pit})`;
    m.fillRect(-0.3, -0.3, 100.6, 100.6);
    if (!open(0, -1)) {
      // The far side of the shaft: broken masonry sinking into the dark.
      const face = j.p.wallFace;
      const rows = 3;
      for (let i = 0; i < rows; i++) {
        const yy = i * 15;
        c.fillStyle = mix(darker(face, 0.42), deep, i / rows);
        c.fillRect(0, yy, 100, 15.4);
        c.strokeStyle = `rgba(8,5,10,${0.85 - i * 0.15})`;
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(0, yy + 15);
        c.lineTo(100, yy + 15);
        for (let k = 0; k < 4; k++) {
          const bx = ((i % 2) * 14 + k * 29 + r() * 5) % 100;
          c.moveTo(bx, yy);
          c.lineTo(bx, yy + 15);
        }
        c.stroke();
      }
      const g = c.createLinearGradient(0, 18, 0, 62);
      g.addColorStop(0, `${deep}00`);
      g.addColorStop(0.7, deep);
      c.fillStyle = g;
      c.fillRect(0, 18, 100, 46);
    }
    // A pale broken lip all the way round: readable without light.
    const lip = lighter(j.p.floor[0]!, 0.16);
    const jag = (len: number): number[] => Array.from({ length: 9 }, (_, i) => (i === 0 || i === 8 ? 3 : 2 + r() * len));
    const edge = (rot: number): void => {
      c.save();
      c.translate(50, 50);
      c.rotate(rot);
      c.translate(-50, -50);
      const js = jag(6);
      c.beginPath();
      c.moveTo(-0.5, -0.5);
      js.forEach((v, i) => c.lineTo(i * 12.6 - 0.4, v + 1.6));
      c.lineTo(100.5, -0.5);
      c.closePath();
      c.fillStyle = lip;
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 2.4;
      c.beginPath();
      js.forEach((v, i) => (i ? c.lineTo(i * 12.6 - 0.4, v + 2.4) : c.moveTo(-0.4, v + 2.4)));
      c.stroke();
      c.restore();
    };
    if (!open(0, -1)) edge(0);
    if (!open(1, 0)) edge(Math.PI / 2);
    if (!open(0, 1)) edge(Math.PI);
    if (!open(-1, 0)) edge(-Math.PI / 2);
  });
}

/** Contact shadow where walls and pillars meet the floor. */
function occlusion(j: Job, x: number, y: number): void {
  local(j, x, y, (c) => {
    const band = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number, a: number): void => {
      const g = c.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, `rgba(8,5,14,${a})`);
      g.addColorStop(1, 'rgba(8,5,14,0)');
      c.fillStyle = g;
      c.fillRect(rx, ry, rw, rh);
    };
    if (SOLID(j.at(x, y - 1))) band(0, 0, 0, 38, 0, 0, 100, 38, 0.62);
    if (SOLID(j.at(x - 1, y))) band(0, 0, 20, 0, 0, 0, 20, 100, 0.45);
    if (SOLID(j.at(x + 1, y))) band(100, 0, 80, 0, 80, 0, 20, 100, 0.45);
  });
}

function paintWall(j: Job, x: number, y: number): void {
  const below = j.at(x, y + 1);
  const hasFace = below !== undefined && below !== 'wall';
  const r = rng(Math.floor(hash2(x, y, j.seed + 3) * 1e9));
  const faceTop = 100 * (1 - FACE);
  local(j, x, y, (c, m) => {
    m.fillStyle = `rgb(0,0,${MAT.top})`;
    m.fillRect(-0.3, -0.3, 100.6, 100.6);
    // Masonry seen from above.
    c.save();
    clipTile(c);
    c.fillStyle = j.p.wallTop;
    c.fillRect(0, 0, 100, 100);
    c.strokeStyle = 'rgba(0,0,0,0.5)';
    c.lineWidth = 1.8;
    const off = hash2(y, 0, j.seed) * 50;
    c.beginPath();
    for (let i = 0; i <= 3; i++) {
      c.moveTo(0, i * 33.3);
      c.lineTo(100, i * 33.3);
      const bx = (off + i * 41 + x * 17) % 100;
      c.moveTo(bx, i * 33.3);
      c.lineTo(bx, i * 33.3 + 33.3);
    }
    c.stroke();
    for (let i = 0; i < 9; i++) {
      c.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.04})`;
      c.fillRect(r() * 90, r() * 90, 4 + r() * 12, 2 + r() * 3);
    }
    c.restore();
    if (hasFace) {
      c.save();
      c.beginPath();
      c.rect(-0.3, faceTop, 100.6, 100 - faceTop + 0.3);
      c.clip();
      m.fillStyle = `rgb(0,0,${MAT.face})`;
      m.fillRect(-0.3, faceTop, 100.6, 100 - faceTop + 0.3);
      if (roomFace(j.room, c, m, MAT.face, r, x, faceTop, j.p.wallFace)) { /* the room's own */ }
      else if (j.st === 'cloister' || j.room.face === 'windows' || j.room.face === 'niches') faceCloister(j, c, m, r, x, y, faceTop);
      else if (j.st === 'cistern') faceCistern(j, c, m, r, x, y, faceTop);
      else faceUndersun(j, c, m, r, x, y, faceTop);
      c.restore();
    }
    // Pale coping stones trace the walkable outline, so walls read against floor at a glance.
    const cope = lighter(j.p.wallFace, 0.1);
    const strip = (px: number, py: number, w: number, h: number): void => {
      c.fillStyle = cope;
      c.fillRect(px, py, w, h);
      c.strokeStyle = INK;
      c.lineWidth = 2.2;
      c.strokeRect(px, py, w, h);
      const n = 2;
      c.beginPath();
      for (let i = 1; i <= n; i++) {
        const t = (i - 0.5 + (r() - 0.5) * 0.4) / n;
        if (w > h) { c.moveTo(px + w * t, py); c.lineTo(px + w * t, py + h); }
        else { c.moveTo(px, py + h * t); c.lineTo(px + w, py + h * t); }
      }
      c.stroke();
    };
    const openAt = (dx: number, dy: number): boolean => { const t = j.at(x + dx, y + dy); return t !== undefined && t !== 'wall'; };
    const end = hasFace ? faceTop : 100;
    if (openAt(0, -1)) strip(0, 0, 100, 8);
    if (openAt(-1, 0)) strip(0, 0, 8, end);
    if (openAt(1, 0)) strip(92, 0, 8, end);
    if (hasFace) strip(0, faceTop - 8, 100, 9);
    // Corners where only the diagonal is open.
    if (!openAt(-1, 0) && !openAt(0, -1) && openAt(-1, -1)) strip(0, 0, 8, 8);
    if (!openAt(1, 0) && !openAt(0, -1) && openAt(1, -1)) strip(92, 0, 8, 8);
    if (!openAt(-1, 0) && !hasFace && openAt(-1, 1)) strip(0, 92 - 100 * FACE, 8, 8 + 100 * FACE);
    if (!openAt(1, 0) && !hasFace && openAt(1, 1)) strip(92, 92 - 100 * FACE, 8, 8 + 100 * FACE);
  });
}

function masonry(c: Ctx, r: () => number, base: string, top: number, rowH: number, brick: number): void {
  for (let y = top, i = 0; y < 100; y += rowH, i++) {
    for (let x = -brick * (i % 2 ? 0.5 : 0) - 1; x < 100; x += brick) {
      c.fillStyle = darker(base, 0.05 + r() * 0.2 + ((y - top) / (100 - top)) * 0.2);
      c.fillRect(x, y, brick, rowH);
      c.strokeStyle = 'rgba(16,10,14,0.75)';
      c.lineWidth = 1.7;
      c.strokeRect(x, y, brick, rowH);
      c.fillStyle = 'rgba(255,246,224,0.12)';
      c.fillRect(x + 2, y + 1.6, brick - 4, 1.6);
    }
  }
}

function faceCloister(j: Job, c: Ctx, m: Ctx, r: () => number, x: number, y: number, top: number): void {
  masonry(c, r, j.p.wallFace, top, 13, 34);
  const kind = hash2(x, y, j.seed + 41);
  if (x % 2 === 0 || j.room.face === 'windows') {
    // Lancet niche; a few still hold moonlit glass.
    const d = `M32,102V${top + 24}Q34,${top + 9} 50,${top + 4}Q66,${top + 9} 68,${top + 24}V102Z`;
    const p = new Path2D(d);
    const win = kind < (j.room.face === 'windows' ? 1 : j.room.face === 'niches' ? 0.12 : 0.45);
    c.fillStyle = win ? '#43618f' : '#17131c';
    c.fill(p);
    c.save();
    c.clip(p);
    if (win) {
      const cols = j.st === 'cloister' ? ['#6f9ad0', '#3c5a94', '#8fb0d8', '#7a4258'] : [lighter(j.room.cloth, 0.2), j.room.cloth, j.room.trim, lighter(j.room.cloth, 0.4)];
      for (let i = 0; i < 12; i++) {
        c.fillStyle = cols[Math.floor(r() * 4)]!;
        c.fillRect(30 + (i % 3) * 13.4, top + Math.floor(i / 3) * 13, 13, 13);
      }
      c.strokeStyle = INK;
      c.lineWidth = 2;
      c.stroke(new Path2D(`M43.4,${top}V100M56.8,${top}V100M30,${top + 26}H70M30,${top + 39}H70M30,${top + 13}H70`));
      m.save();
      m.clip(p);
      m.fillStyle = `rgb(95,0,${MAT.face})`;
      m.fillRect(30, top, 40, 60);
      m.restore();
    } else {
      // A saint, long faceless.
      c.fillStyle = darker(j.p.wallFace, 0.25);
      const s = new Path2D(`M40,102C40,${top + 30} 44,${top + 26} 46,${top + 24}A5.5,6 0 1 1 55,${top + 24}C57,${top + 26} 60,${top + 30} 60,102Z`);
      c.fill(s);
      c.strokeStyle = INK;
      c.lineWidth = 1.8;
      c.stroke(s);
      c.stroke(new Path2D(`M47,${top + 34}Q50,${top + 40} 53,${top + 34}M46,96L48,${top + 38}M54,96L52,${top + 38}`));
    }
    c.restore();
    c.strokeStyle = INK;
    c.lineWidth = 6.5;
    c.stroke(p);
    c.strokeStyle = lighter(j.p.wallFace, 0.2);
    c.lineWidth = 3;
    c.stroke(p);
  }
}

function faceCistern(j: Job, c: Ctx, m: Ctx, r: () => number, x: number, y: number, top: number): void {
  masonry(c, r, j.p.wallFace, top, 10.4, 22);
  const kind = hash2(x, y, j.seed + 41);
  if (kind < 0.3) {
    // Culvert mouth, weeping.
    const p = new Path2D(`M30,102V${top + 26}A20,18 0 0 1 70,${top + 26}V102Z`);
    c.fillStyle = '#071214';
    c.fill(p);
    c.strokeStyle = INK;
    c.lineWidth = 8;
    c.stroke(p);
    c.strokeStyle = lighter(j.p.wallFace, 0.12);
    c.lineWidth = 4.5;
    c.setLineDash([9, 2]);
    c.stroke(p);
    c.setLineDash([]);
    c.strokeStyle = '#5c6f6a';
    c.lineWidth = 3;
    c.stroke(new Path2D(`M40,${top + 14}V100M50,${top + 10}V100M60,${top + 14}V100`));
    m.fillStyle = `rgb(0,190,${MAT.face})`;
    m.fillRect(34, 88, 32, 12);
  } else if (kind < 0.6) {
    // Hanging chain.
    c.lineWidth = 2.2;
    for (let i = 0; i < 6; i++) {
      c.strokeStyle = i % 2 ? '#8b9690' : '#5c6a66';
      c.stroke(new Path2D(`M${24 + kind * 60},${top + 4 + i * 6.4}a3,4 0 1 0 0.1,0Z`));
    }
  }
  // Tide line and slime.
  const g = c.createLinearGradient(0, 72, 0, 100);
  g.addColorStop(0, 'rgba(20,70,64,0)');
  g.addColorStop(1, 'rgba(14,56,54,0.85)');
  c.fillStyle = g;
  c.fillRect(0, 72, 100, 28);
  c.fillStyle = 'rgba(58,136,112,0.55)';
  for (let i = 0; i < 5; i++) c.fillRect(r() * 96, top + r() * 10, 1.6 + r() * 1.6, 10 + r() * 24);
}

function faceUndersun(j: Job, c: Ctx, m: Ctx, r: () => number, x: number, y: number, top: number): void {
  c.fillStyle = darker(j.p.wallFace, 0.62);
  c.fillRect(0, top, 100, 60);
  const skulls = hash2(x, y, j.seed + 41) < (j.room.face === 'skulls' ? 0.95 : j.room.face === 'ribs' ? 0.08 : 0.5);
  if (skulls) {
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 4; i++) {
        const sx = 13 + i * 25 + (row % 2 ? 5 : 0) + r() * 3;
        const sy = top + 14 + row * 24;
        const p = new Path2D(`M${sx - 10},${sy}C${sx - 11},${sy - 14} ${sx + 11},${sy - 14} ${sx + 10},${sy}C${sx + 10},${sy + 5} ${sx + 6},${sy + 5} ${sx + 6},${sy + 11}H${sx - 6}C${sx - 6},${sy + 5} ${sx - 10},${sy + 5} ${sx - 10},${sy}Z`);
        c.fillStyle = darker(j.p.wallFace, r() * 0.25 + row * 0.12);
        c.fill(p);
        c.strokeStyle = INK;
        c.lineWidth = 2;
        c.stroke(p);
        c.fillStyle = '#120a0e';
        c.fill(new Path2D(circle(sx - 4, sy, 2.9) + circle(sx + 4, sy, 2.9) + `M${sx - 1.6},${sy + 6}h3.2l-1.6,-3Z`));
      }
    }
  } else {
    // Ribs curling out of the wall.
    for (let i = 0; i < 5; i++) {
      const rx = 10 + i * 20;
      const d = `M${rx - 7},102C${rx - 9},${top + 24} ${rx},${top + 8} ${rx + 4},${top}`;
      c.strokeStyle = INK;
      c.lineWidth = 11;
      c.stroke(new Path2D(d));
      c.strokeStyle = darker(j.p.wallFace, 0.06 + r() * 0.12);
      c.lineWidth = 7;
      c.stroke(new Path2D(d));
    }
    m.fillStyle = `rgb(60,0,${MAT.face})`;
    c.fillStyle = '#b03a1c';
    for (let i = 0; i < 4; i++) { c.fillRect(17 + i * 20, 84, 2.5, 14); m.fillRect(17 + i * 20, 84, 2.5, 14); }
  }
  c.fillStyle = darker(j.p.accent, 0.15);
  c.fillRect(0, 93, 100, 4);
  c.strokeStyle = INK;
  c.lineWidth = 1.6;
  c.strokeRect(-2, 93, 104, 4);
}

/** Growth spilling from walls on to the floor. */
function wallDressing(j: Job, x: number, y: number): void {
  if (j.st === 'undersun' || j.at(x, y - 1) !== 'wall') return;
  const h = hash2(x, y, j.seed + 200);
  if (h > 0.34) return;
  const r = rng(Math.floor(h * 1e9));
  local(j, x, y - 1, (c) => {
    c.lineCap = 'round';
    const strands = 3 + Math.floor(r() * 3);
    for (let i = 0; i < strands; i++) {
      let px = 14 + r() * 72;
      let py = 100 * (1 - FACE) - 6;
      const len = 30 + r() * 42;
      const col = j.st === 'cloister' ? '#4a6138' : '#2f6e60';
      c.strokeStyle = darker(col, 0.5);
      c.lineWidth = 1.8;
      c.beginPath();
      c.moveTo(px, py);
      const leaves: [number, number][] = [];
      for (let l = 0; l < len; l += 6) { px += (r() - 0.5) * 6; py += 6; c.lineTo(px, py); leaves.push([px, py]); }
      c.stroke();
      for (const [lx, ly] of leaves) {
        const side = r() < 0.5 ? -1 : 1;
        c.fillStyle = mix(col, r() < 0.5 ? '#8a9a52' : '#1e2c1c', r() * 0.5);
        c.fill(new Path2D(`M${lx},${ly}q${side * 3},-5 ${side * 8},-2q${-side * 2},6 ${-side * 8},2Z`));
      }
    }
  });
}
