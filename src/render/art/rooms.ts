/** What makes one floor of a stratum look unlike the next: its paving, its inlay, its walls and what was left lying. */
import type { Floor, Stratum } from '../../core/index';
import type { RGB } from '../palette';
import { type Ctx, INK, circle, darker, lighter, mix } from './ink';

/** How the stones are laid. */
export type Laying = 'flags' | 'cheque' | 'brick' | 'boards' | 'cobble' | 'hex' | 'plates';
/** A large figure let into the floor, across many tiles. */
export type Inlay = 'aisle' | 'transept' | 'border' | 'rose' | 'sun' | 'rings' | 'star' | 'none';
export type Litter = 'leaves' | 'books' | 'candles' | 'bones' | 'glass' | 'chains' | 'petals' | 'rubble' | 'reeds';
export type Face = 'stone' | 'shelves' | 'windows' | 'drapes' | 'niches' | 'pipes' | 'skulls' | 'ribs' | 'gilt';

export interface Room {
  laying: Laying;
  /** Floor stones lean towards this colour by `lean`. */
  tint: string;
  lean: number;
  inlay: Inlay;
  /** The inlay's stone or cloth, and its trim. */
  cloth: string;
  trim: string;
  litter: Litter;
  /** Share of floor tiles that hold some. */
  mess: number;
  face: Face;
  /** Multiplies the cold light of the stratum. Each room's mean stays close to 1, so none is harder to read. */
  air: RGB;
}

const room = (laying: Laying, tint: string, lean: number, inlay: Inlay, cloth: string, trim: string, litter: Litter, mess: number, face: Face, air: RGB): Room =>
  ({ laying, tint, lean, inlay, cloth, trim, litter, mess, face, air });

const ROOMS: Record<string, Room> = {
  'The Broken Nave': room('flags', '#8d8776', 0, 'aisle', '#3f4468', '#c79a4a', 'rubble', 0.16, 'stone', [1, 1, 1]),
  'Ivy Cloister': room('cobble', '#83906a', 0.4, 'border', '#4d6338', '#8a9a52', 'leaves', 0.34, 'stone', [0.88, 1.16, 0.86]),
  'The Chapter House': room('cheque', '#8a8a92', 0.3, 'star', '#33415f', '#b9b4a4', 'candles', 0.12, 'niches', [1, 1, 1.05]),
  'Candle Walk': room('brick', '#a0714e', 0.5, 'transept', '#54482a', '#d0a860', 'candles', 0.3, 'niches', [1.18, 1, 0.86]),
  'The Bell Court': room('plates', '#7b8794', 0.4, 'rings', '#4a5a70', '#a8b4bc', 'leaves', 0.12, 'windows', [0.92, 1.02, 1.12]),
  'Two Aisles': room('flags', '#a08c78', 0.35, 'transept', '#38476b', '#b8a878', 'rubble', 0.14, 'drapes', [1.08, 0.98, 1]),
  'The Reading Room': room('boards', '#a87c52', 0.62, 'none', '#3f5248', '#b08850', 'books', 0.24, 'shelves', [1.14, 1, 0.88]),
  'The Lady Chapel': room('cheque', '#a894a0', 0.35, 'rose', '#654680', '#d8c0b0', 'petals', 0.3, 'windows', [1.1, 0.94, 1.08]),
  "The Sexton's Garden": room('cobble', '#77705a', 0.45, 'none', '#4d4030', '#8a7a58', 'bones', 0.2, 'stone', [0.92, 1.1, 0.95]),
  'The Scriptorium': room('plates', '#94805e', 0.45, 'border', '#3a4a5e', '#c0a068', 'books', 0.34, 'shelves', [1.08, 1.02, 0.92]),
  'The Herb Garden': room('brick', '#8a8462', 0.4, 'rings', '#56703a', '#a8a468', 'leaves', 0.26, 'stone', [0.96, 1.12, 0.88]),
  'The Long Refectory': room('flags', '#a2805c', 0.4, 'aisle', '#46583a', '#c8a060', 'candles', 0.16, 'drapes', [1.12, 0.99, 0.9]),

  'The Sluice': room('plates', '#7a8a8e', 0.4, 'none', '#3f5a60', '#8aa8a4', 'rubble', 0.2, 'pipes', [0.9, 1, 1.08]),
  'Flooded Crypt': room('flags', '#8a8c8a', 0, 'border', '#2c565a', '#7fa89c', 'bones', 0.16, 'niches', [1, 1, 1]),
  'The Causeway': room('brick', '#8c8470', 0.45, 'transept', '#6e6650', '#b0a684', 'reeds', 0.24, 'stone', [1.15, 1.02, 0.86]),
  'Chain Hall': room('plates', '#6e7480', 0.5, 'star', '#3a4450', '#9aa6ac', 'chains', 0.3, 'pipes', [1.05, 0.92, 1.12]),
  'The Three Wells': room('cobble', '#7f9088', 0.35, 'rings', '#2f6a68', '#a0c4b4', 'reeds', 0.18, 'stone', [0.85, 1.06, 1]),
  'The Overflow': room('flags', '#6f8a72', 0.4, 'none', '#3c6a50', '#88a880', 'reeds', 0.32, 'pipes', [0.9, 1.14, 0.84]),
  'Drowned Stair': room('brick', '#6d8494', 0.45, 'aisle', '#2f4a66', '#8fb0c0', 'glass', 0.16, 'windows', [0.9, 0.96, 1.16]),
  'The Weir': room('boards', '#7e7a66', 0.55, 'none', '#4a4636', '#8c8468', 'chains', 0.14, 'pipes', [1.08, 1.04, 0.9]),
  'The Low Quay': room('boards', '#6c7c78', 0.5, 'transept', '#3a4e54', '#98a898', 'chains', 0.2, 'stone', [0.94, 1.04, 1.04]),
  'The Undertow': room('cobble', '#64808c', 0.45, 'aisle', '#22506a', '#86b4c4', 'reeds', 0.24, 'windows', [0.84, 1, 1.18]),
  'The Four Cisterns': room('hex', '#84907c', 0.4, 'star', '#2e6458', '#a4c0a0', 'rubble', 0.14, 'pipes', [0.94, 1.08, 0.94]),
  'The Chapel of the Twins': room('cheque', '#8e9aa0', 0.35, 'star', '#2f5a68', '#c0d0c8', 'glass', 0.16, 'windows', [1, 1, 1.05]),

  'Ossuary': room('cobble', '#8a7c6c', 0.45, 'none', '#5a4a3c', '#b8a484', 'bones', 0.34, 'skulls', [1.08, 1, 0.92]),
  'The Gilded Rib': room('hex', '#8a6a4a', 0.35, 'aisle', '#4a3468', '#e0aa48', 'rubble', 0.12, 'gilt', [1.12, 1, 0.86]),
  'The Black Transept': room('cheque', '#4a4654', 0.4, 'transept', '#2a1a2a', '#9a8450', 'candles', 0.18, 'drapes', [0.92, 0.95, 1.14]),
  'Corona': room('hex', '#7c6070', 0.3, 'sun', '#6e5a24', '#e8bc50', 'rubble', 0.1, 'ribs', [1.14, 0.96, 0.92]),
  'Hall of the Swallowed': room('flags', '#7a5a60', 0.45, 'border', '#3a2a52', '#a08a5a', 'bones', 0.2, 'ribs', [1.16, 0.9, 0.95]),
  'The Cracked Dome': room('plates', '#6a7088', 0.4, 'rings', '#39406a', '#a8a0c0', 'glass', 0.26, 'windows', [0.88, 1, 1.18]),
  'The Last Choir': room('boards', '#805c50', 0.6, 'rose', '#34495e', '#c8a464', 'books', 0.2, 'drapes', [1.1, 0.96, 0.96]),
  'Procession of Bone': room('brick', '#93877a', 0.45, 'aisle', '#4a3048', '#c8b494', 'petals', 0.22, 'skulls', [1.02, 1, 1.02]),
  'The Marrow Gallery': room('brick', '#a08c78', 0.4, 'transept', '#4e2e44', '#d0b890', 'bones', 0.28, 'ribs', [1.08, 0.97, 0.96]),
  'The Hollow Crown': room('hex', '#75683e', 0.35, 'star', '#4a3a6a', '#e4b850', 'glass', 0.12, 'gilt', [1.06, 1, 0.94]),
  'The Reliquary Vault': room('cheque', '#6a5a78', 0.4, 'border', '#3c2c50', '#c09a60', 'candles', 0.24, 'niches', [1, 0.94, 1.12]),

  'The Turning Lamp': room('plates', '#8a8272', 0.4, 'sun', '#4a5a78', '#d0ac58', 'rubble', 0.1, 'windows', [1, 1.01, 1]),
  'The Drowned Choir': room('cheque', '#6f9090', 0.45, 'rings', '#1f6464', '#9fd0c0', 'reeds', 0.28, 'niches', [0.88, 1.06, 1.02]),
  'The Field of Candles': room('flags', '#7c6470', 0.4, 'border', '#3e3560', '#d8a860', 'candles', 0.42, 'skulls', [1.06, 0.97, 1.02]),
  'The Drowned Sun': room('hex', '#74505a', 0.25, 'sun', '#6a5a2a', '#f0b050', 'bones', 0.12, 'gilt', [1.1, 0.96, 0.92]),
};

const PLAIN: Record<Stratum, Room> = {
  cloister: ROOMS['The Broken Nave']!, cistern: ROOMS['Flooded Crypt']!, undersun: ROOMS['Corona']!,
};
/** Every named floor has its own room; one we have never heard of gets the stratum's plainest. */
export const roomOf = (f: Pick<Floor, 'name' | 'stratum'>): Room => ROOMS[f.name] ?? PLAIN[f.stratum];
export const roomNames = (): string[] => Object.keys(ROOMS);

type Slab = (x: number, y: number, w: number, h: number, shade?: number) => void;

/** Small stones need a stronger checker to stay countable. */
export const CHECK: Record<Laying, number> = { flags: 0.13, plates: 0.13, hex: 0.13, cheque: 0.15, brick: 0.1, cobble: 0.2, boards: 0.2 };

/** Lay one tile, in units of 100. `cut` is where an irregular joint falls. */
export function lay(kind: Laying, c: Ctx, r: () => number, x: number, y: number, slab: Slab): void {
  courses(kind, c, r, x, y, slab);
  if (kind === 'flags' || kind === 'plates' || kind === 'hex') return;
  // Small stones hide the grid that every rule is counted in: draw it over them.
  c.strokeStyle = 'rgba(10,7,12,0.85)';
  c.lineWidth = 6.5;
  c.strokeRect(0, 0, 100, 100);
}

function courses(kind: Laying, c: Ctx, r: () => number, x: number, y: number, slab: Slab): void {
  const cut = 38 + r() * 24;
  switch (kind) {
    case 'cheque': {
      // Two by two, dark against pale, so the pattern runs on over tile edges.
      for (let i = 0; i < 4; i++) slab((i % 2) * 50, (i >> 1) * 50, 50, 50, (i % 2) ^ (i >> 1) ? 0.27 : 0);
      break;
    }
    case 'brick':
      // Basket weave: three on end, three on edge.
      for (let i = 0; i < 3; i++) if ((x + y) % 2) slab(i * 33.33, 0, 33.33, 100); else slab(0, i * 33.33, 100, 33.33);
      break;
    case 'boards':
      for (let i = 0; i < 4; i++) {
        const at = ((x * 37 + i * 53) % 71) + 14;
        if ((x + i) % 2) { slab(-6, i * 25, at + 6, 25); slab(at, i * 25, 106 - at, 25); } else slab(-6, i * 25, 112, 25);
      }
      break;
    case 'cobble':
      for (let row = 0; row < 3; row++) {
        let at = -8 - r() * 14;
        while (at < 100) { const w = 26 + r() * 22; slab(at, row * 33.33, w, 33.33); at += w; }
      }
      break;
    case 'plates': {
      slab(0, 0, 100, 100);
      c.strokeStyle = 'rgba(16,11,16,0.4)';
      c.lineWidth = 1.6;
      c.strokeRect(13, 13, 74, 74);
      c.fillStyle = 'rgba(16,11,16,0.5)';
      for (const [px, py] of [[9, 9], [91, 9], [9, 91], [91, 91]] as const) c.fill(new Path2D(circle(px, py, 2.6)));
      break;
    }
    case 'hex':
      slab(0, 0, 100, 100);
      if (r() < 0.75) {
        c.strokeStyle = 'rgba(15,8,12,0.65)';
        c.lineWidth = 1.7;
        c.stroke(new Path2D('M50,3L50,28L74,42L97,42M74,42L74,70L50,84L26,70L26,42L50,28M26,42L3,42M50,84L50,97'));
      }
      break;
    case 'flags': {
      const k = r();
      if (k < 0.36) slab(0, 0, 100, 100);
      else if (k < 0.58) { slab(0, 0, 100, cut); slab(0, cut, 100, 100 - cut); }
      else if (k < 0.78) { slab(0, 0, cut, 100); slab(cut, 0, 100 - cut, 100); }
      else { slab(0, 0, 100, 50); slab(0, 50, cut, 50); slab(cut, 50, 100 - cut, 50); }
    }
  }
}

/** The figure in the floor, in units of 100 a tile over the whole board. The caller clips to where one can walk. */
export function inlay(c: Ctx, m: Room, w: number, h: number): void {
  const cx = w * 50;
  const cy = h * 50;
  const R = Math.min(w, h) * 50 - 135;
  const ring = (r: number, fill: string, a: number, line = 2.4): void => {
    const p = new Path2D(circle(cx, cy, r));
    c.globalAlpha = a * 0.72;
    c.fillStyle = fill;
    c.fill(p);
    c.globalAlpha = 0.6;
    c.strokeStyle = INK;
    c.lineWidth = line;
    c.stroke(p);
  };
  const band = (x: number, y: number, bw: number, bh: number): void => {
    // Cloth or coloured stone with a trim down both long sides, worn through in the middle.
    c.globalAlpha = 0.62;
    c.fillStyle = m.cloth;
    c.fillRect(x, y, bw, bh);
    c.globalAlpha = 0.6;
    const long = bw > bh;
    for (const at of [5, 13]) {
      c.strokeStyle = m.trim;
      c.lineWidth = at === 5 ? 3.4 : 1.4;
      c.beginPath();
      for (const s of [at, (long ? bh : bw) - at]) {
        if (long) { c.moveTo(x, y + s); c.lineTo(x + bw, y + s); } else { c.moveTo(x + s, y); c.lineTo(x + s, y + bh); }
      }
      c.stroke();
    }
    c.fillStyle = m.trim;
    c.globalAlpha = 0.32;
    for (let k = 50; k < (long ? bw : bh); k += 100) {
      const px = long ? x + k : x + bw / 2;
      const py = long ? y + bh / 2 : y + k;
      c.fill(new Path2D(`M${px},${py - 17}L${px + 11},${py}L${px},${py + 17}L${px - 11},${py}Z`));
    }
  };
  const rays = (n: number, r0: number, r1: number, width: number, fill: (i: number) => string, a: number): void => {
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const d = (Math.PI / n) * width;
      const at = (q: number, rr: number): string => `${cx + Math.sin(q) * rr},${cy - Math.cos(q) * rr}`;
      const p = new Path2D(`M${at(t - d, r0)}L${at(t, r1)}L${at(t + d, r0)}Z`);
      c.globalAlpha = a;
      c.fillStyle = fill(i);
      c.fill(p);
      c.globalAlpha = 0.5;
      c.strokeStyle = INK;
      c.lineWidth = 2;
      c.stroke(p);
    }
  };
  c.save();
  c.lineJoin = 'round';
  switch (m.inlay) {
    case 'aisle': band(cx - 50, 0, 100, h * 100); break;
    case 'transept': band(0, cy - 50, w * 100, 100); break;
    case 'border':
      c.globalAlpha = 0.5;
      c.fillStyle = m.cloth;
      c.fill(new Path2D(`M100,100H${w * 100 - 100}V${h * 100 - 100}H100ZM160,160V${h * 100 - 160}H${w * 100 - 160}V160Z`), 'evenodd');
      c.globalAlpha = 0.55;
      c.strokeStyle = m.trim;
      c.lineWidth = 3;
      c.strokeRect(152, 152, w * 100 - 304, h * 100 - 304);
      break;
    case 'rings':
      for (let i = 4; i > 0; i--) ring((R * i) / 4, i % 2 ? m.trim : m.cloth, i % 2 ? 0.22 : 0.42);
      break;
    case 'star':
      ring(R, m.cloth, 0.4);
      rays(8, R * 0.3, R * 0.94, 0.62, (i) => (i % 2 ? m.cloth : m.trim), 0.4);
      ring(R * 0.24, m.cloth, 0.6);
      break;
    case 'rose':
      ring(R, m.cloth, 0.34);
      for (let i = 0; i < 10; i++) {
        const t = (i / 10) * Math.PI * 2;
        const p = new Path2D(circle(cx + Math.sin(t) * R * 0.66, cy - Math.cos(t) * R * 0.66, R * 0.24));
        c.globalAlpha = 0.24;
        c.fillStyle = i % 2 ? m.trim : m.cloth;
        c.fill(p);
        c.globalAlpha = 0.55;
        c.strokeStyle = INK;
        c.lineWidth = 2.2;
        c.stroke(p);
      }
      ring(R * 0.36, m.trim, 0.3);
      ring(R * 0.2, m.cloth, 0.5);
      break;
    case 'sun':
      rays(16, R * 0.62, R * 1.02, 0.85, (i) => (i % 2 ? m.cloth : m.trim), 0.42);
      ring(R * 0.62, m.cloth, 0.42);
      ring(R * 0.5, m.trim, 0.26);
      ring(R * 0.4, '#120a10', 0.6);
      break;
    case 'none':
  }
  c.restore();
}

/** Things nobody came back for. Drawn flat, dull and near a tile's edge, so that none passes for something to pick up. */
export function litter(kind: Litter, c: Ctx, r: () => number, m: Room): void {
  const edge = (): [number, number] => {
    const u = 14 + r() * 72;
    const v = 12 + r() * 14;
    return ([[u, v], [100 - v, u], [u, 100 - v], [v, u]] as const)[Math.floor(r() * 4)]! as [number, number];
  };
  const shape = (d: string, fill: string, ink = 1.6): void => {
    const p = new Path2D(d);
    c.fillStyle = fill;
    c.fill(p);
    c.strokeStyle = INK;
    c.lineWidth = ink;
    c.stroke(p);
  };
  const [x, y] = edge();
  c.save();
  c.translate(x, y);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  switch (kind) {
    case 'leaves':
      for (let i = 0; i < 7; i++) {
        c.save();
        c.translate((r() - 0.5) * 60, (r() - 0.5) * 34);
        c.rotate(r() * 6.28);
        shape('M-6,0Q0,-5 7,0Q0,5 -6,0Z', mix('#7c6a34', '#5c6a3a', r()), 1);
        c.restore();
      }
      break;
    case 'petals':
      for (let i = 0; i < 9; i++) { c.globalAlpha = 0.75; c.fillStyle = mix(m.cloth, '#d8b8b0', 0.25 + r() * 0.4); c.fill(new Path2D(circle((r() - 0.5) * 66, (r() - 0.5) * 36, 1.8 + r() * 1.8))); }
      break;
    case 'books':
      c.rotate((r() - 0.5) * 2);
      if (r() < 0.5) {
        shape('M-17,-9Q-8,-13 0,-9Q8,-13 17,-9V9Q8,5 0,9Q-8,5 -17,9Z', '#b3a688');
        c.lineWidth = 1;
        c.stroke(new Path2D('M0,-9V9M-13,-5H-4M-13,-1H-4M-13,3H-5M4,-5H13M4,-1H13'));
      } else {
        shape('M-14,-10H12V9H-14Z', darker(m.cloth, 0.1));
        shape('M12,-10H15V9H12Z', '#b3a688', 1.2);
        c.strokeStyle = m.trim;
        c.lineWidth = 1.4;
        c.strokeRect(-10, -6, 18, 11);
      }
      break;
    case 'candles':
      c.fillStyle = 'rgba(205,190,155,0.3)';
      c.fill(new Path2D(circle(0, 5, 11)));
      for (let i = 0; i < 3; i++) { const h = 6 + r() * 12; const cx = i * 7 - 9; shape(`M${cx},6V${6 - h}H${cx + 5}V6Z`, '#b8ab8c', 1.4); }
      break;
    case 'bones':
      c.rotate(r() * 6.28);
      for (let i = 0; i < 2; i++) { c.rotate(0.9); shape('M-17,-2C-21,-7 -26,-3 -22,0C-26,3 -21,7 -17,3L15,3C19,7 24,3 20,0C24,-3 19,-7 15,-2Z', '#a4947a', 2); }
      break;
    case 'glass':
      for (let i = 0; i < 6; i++) {
        c.save();
        c.translate((r() - 0.5) * 50, (r() - 0.5) * 30);
        c.rotate(r() * 6.28);
        c.globalAlpha = 0.7;
        shape(`M-6,3L${r() * 5},-6L6,4Z`, mix(m.cloth, '#8fb0c8', r() * 0.6), 1.1);
        c.restore();
      }
      break;
    case 'chains': {
      c.rotate(r() * 6.28);
      const bend = (r() - 0.5) * 24;
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        c.strokeStyle = i % 2 ? '#77827e' : '#4e5a58';
        c.lineWidth = 2;
        c.beginPath();
        c.ellipse(t * 62 - 31, Math.sin(t * Math.PI) * bend, i % 2 ? 5 : 4, i % 2 ? 2.2 : 3.4, 0, 0, 7);
        c.stroke();
      }
      break;
    }
    case 'rubble':
      for (let i = 0; i < 5; i++) {
        const q = 3 + r() * 6;
        const rx = (r() - 0.5) * 48;
        const ry = (r() - 0.5) * 26;
        shape(`M${rx - q},${ry + q * 0.6}L${rx - q * 0.6},${ry - q * 0.6}L${rx + q * 0.5},${ry - q * 0.8}L${rx + q},${ry + q * 0.5}Z`, darker('#857d70', r() * 0.25), 1.5);
      }
      break;
    case 'reeds':
      for (let i = 0; i < 7; i++) {
        const rx = (r() - 0.5) * 40;
        c.strokeStyle = mix('#4f7a5a', '#8a9060', r() * 0.6);
        c.lineWidth = 1.8;
        c.beginPath();
        c.moveTo(rx, 9);
        c.quadraticCurveTo(rx + (r() - 0.5) * 8, -4, rx + (r() - 0.5) * 24, -10 - r() * 14);
        c.stroke();
      }
  }
  c.restore();
}

/** Wall fronts that belong to a room and not to its stratum. Returns false when the stratum should paint its own. */
export function roomFace(m: Room, c: Ctx, glow: Ctx, matFace: number, r: () => number, x: number, top: number, stone: string): boolean {
  const box = (px: number, py: number, w: number, h: number, fill: string, ink = 1.6): void => {
    c.fillStyle = fill;
    c.fillRect(px, py, w, h);
    c.strokeStyle = INK;
    c.lineWidth = ink;
    c.strokeRect(px, py, w, h);
  };
  switch (m.face) {
    case 'shelves': {
      box(-1, top, 102, 60, '#2b1a14');
      const spines = ['#6e2f2a', '#3a4d6a', '#7a6034', '#43563a', '#5a3a52', '#8a7a5c'];
      for (let row = 0; row < 2; row++) {
        const foot = top + 23 + row * 23;
        let at = 4;
        while (at < 94) {
          const w = 4 + r() * 5;
          const h = 12 + r() * 6;
          if (r() < 0.84) {
            box(at, foot - h, Math.min(w, 96 - at), h, darker(spines[Math.floor(r() * spines.length)]!, r() * 0.25), 1.2);
            c.fillStyle = 'rgba(230,200,130,0.5)';
            c.fillRect(at + 1, foot - h + 3, Math.max(1, w - 2), 1.2);
          }
          at += w + 0.4;
        }
        box(-1, foot, 102, 4, '#7a5232');
      }
      box(-2, top, 6, 60, '#7a5232');
      box(96, top, 6, 60, '#7a5232');
      return true;
    }
    case 'drapes': {
      box(-1, top, 102, 60, darker(stone, 0.4));
      const n = 6;
      for (let i = 0; i < n; i++) {
        const px = (i * 100) / n;
        const g = c.createLinearGradient(px, 0, px + 100 / n, 0);
        g.addColorStop(0, darker(m.cloth, 0.4));
        g.addColorStop(0.45, lighter(m.cloth, 0.1));
        g.addColorStop(1, darker(m.cloth, 0.5));
        c.fillStyle = g;
        const foot = 92 + (x % 2 && i > 2 ? -10 + i * 1.5 : 2 * Math.sin(i * 2 + x));
        const p = new Path2D(`M${px},${top}H${px + 100 / n}V${foot}Q${px + 50 / n},${foot + 5} ${px},${foot}Z`);
        c.fill(p);
        c.strokeStyle = INK;
        c.lineWidth = 1.5;
        c.stroke(p);
      }
      c.strokeStyle = m.trim;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(0, top + 5);
      c.lineTo(100, top + 5);
      c.stroke();
      return true;
    }
    case 'gilt': {
      box(-1, top, 102, 60, darker(stone, 0.5));
      for (let i = 0; i < 2; i++) {
        const px = 25 + i * 50;
        const arch = new Path2D(`M${px - 19},102V${top + 24}A19,18 0 0 1 ${px + 19},${top + 24}V102Z`);
        c.fillStyle = '#1c0e12';
        c.fill(arch);
        c.strokeStyle = INK;
        c.lineWidth = 7;
        c.stroke(arch);
        c.strokeStyle = darker(m.trim, 0.12);
        c.lineWidth = 3.6;
        c.stroke(arch);
        c.fillStyle = darker(m.trim, 0.25);
        c.fill(new Path2D(circle(px, top + 28, 6)));
        c.stroke(new Path2D(`M${px},${top + 36}V98`));
        glow.fillStyle = `rgb(45,0,${matFace})`;
        glow.fill(new Path2D(circle(px, top + 28, 5)));
      }
      return true;
    }
    case 'pipes': {
      if (x % 3 === 2) return false;
      box(-1, top, 102, 60, darker(stone, 0.3));
      for (const [i, w] of [13, 8, 11].entries()) {
        const py = top + 8 + i * 15;
        const g = c.createLinearGradient(0, py, 0, py + w);
        g.addColorStop(0, '#8a9690');
        g.addColorStop(0.4, '#5c6a68');
        g.addColorStop(1, '#26302f');
        c.fillStyle = g;
        c.fillRect(-1, py, 102, w);
        c.strokeStyle = INK;
        c.lineWidth = 1.8;
        c.strokeRect(-3, py, 106, w);
        box(((x * 41 + i * 37) % 80) + 4, py - 2.5, 9, w + 5, i % 2 ? '#7a5a3c' : '#6f7c78', 1.8);
      }
      return true;
    }
    default: return false;
  }
}
