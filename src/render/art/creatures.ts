/**
 * Creature drawings. Every kind has an idle and a wind-up pose, faces right, and stands on (0,0).
 * One tile is 100 units. Silhouette first: each must be told apart at 48 px as a flat shape.
 */
import type { EnemyKind } from '../../core/index';
import { NEWCOMERS } from './newcomers';
import { type Ink, circle, darker, ellipse, hem, lighter } from './ink';

export type Pose = 'idle' | 'windup';
export type Draw = (k: Ink, wind: boolean) => void;

/** Three hooked fingers opening along +x. */
export function claw(k: Ink, x: number, y: number, rot: number, s: number, color: string, nail = '#e8d9b8'): void {
  k.at(x, y, rot, s, () => {
    for (const a of [-0.55, 0, 0.55]) {
      k.c.save();
      k.c.rotate(a);
      k.limb('M0,0Q8,-3 13,0', 3.6, color);
      k.fill('M11,-2.6Q19,-3 23,4Q16,2 11,2.6Z', nail, { ink: 1.8, shade: 0 });
      k.c.restore();
    }
    k.fill(circle(0, 0, 5.5), color, { ink: 2.2, shade: 0.3 });
  });
}

function eyes(k: Ink, x: number, y: number, gap: number, r: number, color: string, slant = 0.25): void {
  for (const s of [-1, 1]) {
    k.at(x + s * gap, y, s * slant, 1, () => {
      k.glow(ellipse(0, 0, r * 1.35, r * 0.85), color, 7);
      k.glow(ellipse(0, 0, r * 0.6, r * 0.45), '#fff3cf', 0);
    });
  }
}

const husk: Draw = (k, wind) => {
  const robe = '#6b4146';
  const wax = '#cfa972';
  const skin = '#a88660';
  const ember = '#ff7a2a';
  if (wind) {
    k.limb('M-14,-62C-30,-74 -38,-92 -34,-112', 7, skin);
    claw(k, -33, -114, -1.9, 1.1, skin);
  } else {
    k.limb('M-15,-58C-30,-46 -34,-28 -28,-12', 6.5, skin);
    claw(k, -28, -10, 1.7, 0.85, skin);
  }
  k.fill(`M-22,-70C-34,-46 -34,-20 -32,-2${hem(-32, 30, -1, 7, 9, 3)}C30,-24 30,-46 20,-68Z`, robe, { hatch: 7 });
  k.line('M-12,-56C-18,-36 -18,-20 -20,-4M4,-52C6,-34 6,-18 4,-3M16,-50C20,-34 20,-20 21,-6', 1.8);
  k.fill('M-9,-44L2,-34L15,-46L13,-39L2,-27L-10,-38Z', '#a5803f', { ink: 1.8, shade: 0 });
  const hx = wind ? -3 : 7;
  const hy = wind ? -6 : 4;
  k.at(hx, hy, wind ? -0.16 : 0.2, 1, () => {
    // Melted hood: a candle that forgot it was a person.
    k.fill('M-27,-60C-34,-80 -28,-104 -10,-114C-8,-122 6,-124 9,-114C24,-106 32,-88 27,-70C25,-62 26,-54 22,-52C19,-52 20,-60 16,-62C12,-60 13,-46 8,-46C4,-46 6,-58 0,-60C-6,-58 -4,-50 -9,-50C-13,-50 -12,-60 -16,-60C-20,-58 -18,-44 -23,-44C-28,-44 -25,-54 -27,-60Z', wax, { to: '#7d5a3c', y0: -118, y1: -48 });
    k.line('M0,-118Q-2,-126 4,-131', 3);
    k.line('M-16,-104Q-24,-90 -21,-74M-6,-110Q-11,-104 -12,-98', 1.6, darker(wax, 0.5));
    k.hollow(wind ? 'M-9,-94C-2,-102 18,-100 21,-86C23,-72 14,-58 6,-58C-6,-60 -15,-82 -9,-94Z' : 'M-8,-92C0,-98 18,-96 21,-84C22,-74 14,-66 6,-66C-4,-66 -14,-82 -8,-92Z');
    eyes(k, 6.5, wind ? -86 : -82, 7, wind ? 4.6 : 3.8, ember);
    if (wind) k.glow('M0,-73Q6,-77 13,-73Q11,-62 6,-62Q1,-63 0,-73Z', '#c8401a', 5);
  });
  if (wind) {
    k.limb('M15,-60C32,-72 40,-90 36,-112', 7, skin);
    claw(k, 36, -114, -1.25, 1.15, skin);
  } else {
    k.limb('M16,-54C32,-46 40,-34 36,-18', 6.5, skin);
    claw(k, 36, -15, 1.4, 0.95, skin);
  }
};

const lurcher: Draw = (k, wind) => {
  const hide = '#54505f';
  const pale = '#8d8596';
  const eye = '#ff4b38';
  const leg = (d: string, w = 7): void => k.limb(d, w, pale);
  if (wind) {
    // Coiled on its haunches, jaws wide.
    leg('M-34,-40C-54,-48 -58,-22 -44,-2');
    leg('M-22,-36C-36,-30 -28,-12 -16,-2');
    k.fill('M-50,-34C-52,-62 -30,-82 -6,-92C12,-98 26,-88 22,-72C16,-54 -6,-30 -28,-24C-40,-22 -49,-24 -50,-34Z', hide, { hatch: 7, y0: -92 });
    for (const [x, y, a] of [[-46, -52, -1], [-38, -66, -0.8], [-25, -78, -0.5], [-11, -88, -0.3]] as const) {
      k.at(x, y, a, 1, () => k.fill('M-6,3L0,-19L6,3Z', '#c9bba6', { ink: 2.4, shade: 0.3 }));
    }
    leg('M8,-72C26,-60 44,-66 48,-88', 7.5);
    claw(k, 48, -90, -1.3, 1.25, pale);
    leg('M0,-66C14,-46 30,-40 38,-48', 7);
    claw(k, 40, -49, -0.4, 1.15, pale);
    k.at(18, -92, -0.55, 1, () => {
      k.hollow('M0,-6L36,-14L34,16L2,10Z', '#2a0a10');
      k.fill('M-14,-12C-8,-26 14,-24 24,-20L42,-20C46,-14 40,-9 30,-8L4,-4C-8,0 -16,-4 -14,-12Z', pale, { ink: 3, y0: -26, y1: 0 });
      k.fill('M-10,2C2,4 14,14 34,18C36,24 24,26 12,20C0,16 -10,10 -10,2Z', pale, { ink: 3, y0: 0, y1: 26 });
      k.fill('M12,-7L15,1L18,-8ZM22,-8L25,0L28,-9ZM32,-9L34,-2L37,-10ZM16,14L19,6L22,16ZM26,17L28,9L31,18Z', '#f0e6cc', { ink: 1.2, shade: 0 });
      eyes(k, 6, -15, 3.6, 3.2, eye, 0.1);
    });
  } else {
    leg('M-40,-34C-64,-54 -66,-22 -58,-2');
    leg('M18,-36C6,-60 0,-22 6,-2');
    k.line('M-48,-32Q-70,-44 -72,-62', 5.5);
    k.line('M-48,-32Q-70,-44 -72,-62', 2.4, pale);
    k.fill('M-50,-32C-48,-52 -26,-58 -6,-54C14,-58 34,-54 38,-42C38,-30 22,-24 6,-24C-10,-14 -44,-14 -50,-32Z', hide, { hatch: 7, y0: -58, y1: -14 });
    for (const [x, y, a] of [[-40, -46, -0.6], [-26, -53, -0.35], [-11, -54, -0.1], [5, -55, 0.1], [19, -54, 0.3]] as const) {
      k.at(x, y, a, 1, () => k.fill('M-6,3L0,-17L6,3Z', '#c9bba6', { ink: 2.4, shade: 0.3 }));
    }
    k.line('M-30,-22Q-26,-34 -30,-44M-20,-20Q-15,-32 -19,-44M-10,-21Q-5,-32 -8,-43', 1.8);
    leg('M-34,-28C-44,-44 -34,-14 -36,-1');
    leg('M28,-38C46,-62 50,-24 44,-2', 7.5);
    claw(k, 45, -2, 0.3, 0.8, pale);
    claw(k, -35, -1, 0.3, 0.75, pale);
    k.at(42, -42, 0.3, 1, () => {
      k.fill('M-16,-8C-10,-22 8,-20 16,-14L36,-6C39,0 32,4 24,4C12,8 -6,10 -13,4C-17,0 -18,-4 -16,-8Z', pale, { ink: 3, y0: -22, y1: 8 });
      k.line('M34,0L12,1', 1.8);
      k.fill('M30,0L28,6L25,1ZM22,1L20,7L17,1Z', '#f0e6cc', { ink: 1.1, shade: 0 });
      eyes(k, 6, -9, 4, 3, eye, 0.1);
    });
  }
};

const moth: Draw = (k, wind) => {
  const wing = '#b89c74';
  const under = '#7b5e56';
  const fur = '#d8c9a4';
  const spot = (x: number, y: number, r: number): void => {
    k.fill(circle(x, y, r), '#3a2230', { ink: 2.2, shade: 0 });
    k.glow(circle(x, y, r * 0.55), '#ffc65c', 5, 0.95);
    k.fill(circle(x, y, r * 0.25), '#1b0f18', { ink: 0, shade: 0 });
  };
  for (const s of [-1, 1]) {
    k.at(0, wind ? -74 : -66, 0, 1, () => {
      k.save();
      k.scale(s, 1);
      if (wind) {
        k.fill('M4,4C18,14 32,30 22,44C12,46 4,26 2,10Z', under, { y0: 0, y1: 46 });
        k.fill('M4,2C8,-28 22,-62 50,-70C54,-52 58,-42 52,-30C58,-20 46,0 32,8C20,12 8,10 4,2Z', wing, { to: under, y0: -70, y1: 10, hatch: 8 });
        k.line('M6,0C16,-20 28,-44 48,-66M8,3C20,-6 38,-18 53,-29', 1.8);
        spot(34, -32, 10);
      } else {
        k.fill('M4,6C20,8 42,22 38,44C32,54 14,40 4,14Z', under, { y0: 4, y1: 52 });
        k.fill('M4,2C14,-22 38,-42 62,-38C62,-26 68,-14 60,-4C62,8 46,16 32,16C20,16 8,12 4,2Z', wing, { to: under, y0: -42, y1: 16, hatch: 8 });
        k.line('M7,0C20,-14 40,-28 60,-36M8,4C24,2 44,2 60,-3', 1.8);
        spot(39, -12, 10);
        spot(24, 28, 5.5);
      }
      k.restore();
    });
  }
  const y = wind ? -8 : 0;
  k.at(0, y, 0, 1, () => {
    k.fill('M-8,-60C-11,-44 -8,-26 0,-14C8,-26 11,-44 8,-60Z', under, { y0: -62, y1: -14 });
    k.line('M-8,-46H8M-8,-38H8M-6,-30H6M-4,-23H4', 1.8);
    k.fill('M-13,-62C-17,-76 -8,-84 0,-84C8,-84 17,-76 13,-62C8,-54 -8,-54 -13,-62Z', fur, { y0: -86, y1: -54 });
    k.line('M-6,-84C-12,-98 -22,-102 -28,-100M6,-84C12,-98 22,-102 28,-100', 2.6);
    k.line('M-12,-93L-10,-101M-17,-97L-16,-106M-22,-100L-23,-108M12,-93L10,-101M17,-97L16,-106M22,-100L23,-108', 1.8);
    eyes(k, 0, -73, 7, 3.6, '#ffd98a', 0.4);
    if (wind) k.glowLine('M0,-66C-1,-50 10,-46 6,-30', 2.6, '#ffb347', 5);
  });
};

const cantor: Draw = (k, wind) => {
  const robe = '#7a2f3a';
  const brass = '#b98d46';
  const skin = '#cdbb9c';
  // Organ pipes grown out of the back, fanned like a halo.
  const pipes = [-0.62, -0.38, -0.14, 0.14, 0.38, 0.62];
  pipes.forEach((a, i) => {
    const len = 70 - Math.abs(i - 2.5) * 11 + (wind ? 6 : 0);
    k.at(-2, -66, a * (wind ? 1.25 : 1), 1, () => {
      k.fill(`M-5.4,0V${-len}L0,${-len - 7}L5.4,${-len}V0Z`, i % 2 ? darker(brass, 0.18) : brass, { y0: -len, y1: 0, ink: 2.6 });
      k.hollow(`M-3.4,${-len + 14}Q0,${-len + 5} 3.4,${-len + 14}L2.4,${-len + 18}H-2.4Z`);
      if (wind) k.glow(ellipse(0, -len - 7, 3.4, 5), '#ffcf70', 7, 0.8);
    });
  });
  k.fill(`M-12,-78C-20,-50 -26,-24 -28,-1${hem(-28, 28, 0, 6, 6, 9)}C26,-24 20,-50 12,-78Z`, robe, { hatch: 7, y0: -80 });
  k.line('M-6,-60C-9,-40 -11,-20 -12,-3M7,-60C10,-40 11,-20 12,-3', 1.8);
  k.fill('M-5,-62H5L7,-2H-7Z', '#d4bd8d', { ink: 2, y0: -62, y1: 0, shade: 0.4 });
  k.fill('M-2,-46H2V-38H8V-34H2V-18H-2V-34H-8V-38H-2Z', '#7b2030', { ink: 1.2, shade: 0 });
  // Pleated ruff.
  k.fill('M-23,-76L-17,-84L-12,-78L-6,-86L0,-79L6,-86L12,-78L17,-84L23,-76L17,-68L11,-73L6,-66L0,-72L-6,-66L-11,-73L-17,-68Z', '#d9cdb4', { ink: 2.4, y0: -86, y1: -66, shade: 0.3 });
  if (wind) {
    k.fill('M-13,-106C-13,-120 13,-120 13,-106C14,-92 10,-70 0,-68C-10,-70 -14,-92 -13,-106Z', skin, { y0: -118, y1: -68 });
    k.hollow('M-8,-98C-8,-103 8,-103 8,-98C9,-84 6,-73 0,-72C-6,-73 -9,-84 -8,-98Z', '#2a070c');
    k.glow('M-5,-95C-5,-98 5,-98 5,-95C6,-85 4,-77 0,-76C-4,-77 -6,-85 -5,-95Z', '#ff9a3c', 9);
    eyes(k, 0, -108, 6, 2.5, '#ff7038', -0.5);
    k.limb('M-14,-64C-30,-66 -40,-80 -44,-94', 7, robe);
    k.limb('M14,-64C30,-66 40,-80 44,-94', 7, robe);
    claw(k, -45, -96, -2, 0.8, skin);
    claw(k, 45, -96, -1.1, 0.8, skin);
  } else {
    k.fill('M-11,-100C-11,-112 11,-112 11,-100C12,-88 8,-78 0,-77C-8,-78 -12,-88 -11,-100Z', skin, { y0: -112, y1: -76 });
    k.hollow('M-3,-88C-3,-91 3,-91 3,-88C4,-84 2,-81 0,-81C-2,-81 -4,-84 -3,-88Z', '#2a070c');
    eyes(k, 0, -98, 5, 2.4, '#ff7038', -0.4);
    k.limb('M-14,-62C-24,-52 -20,-40 -8,-38', 7.5, robe);
    k.limb('M14,-62C24,-52 20,-40 8,-38', 7.5, robe);
    k.fill('M0,-34L-18,-40V-54L0,-47L18,-54V-40Z', '#e2d3ac', { ink: 2.4, y0: -54, y1: -34, shade: 0.3 });
    k.line('M-14,-48L-4,-44M-14,-44L-4,-40M14,-48L4,-44M14,-44L4,-40M0,-47V-34', 1.3);
  }
};

const brute: Draw = (k, wind) => {
  const flesh = '#7a5a50';
  const iron = '#6b6f78';
  const bronze = '#8c7a45';
  const cloth = '#4a3a3a';
  const fist = (x: number, y: number, r: number): void => {
    k.fill(`M${x - r},${y}C${x - r},${y - r * 1.2} ${x + r},${y - r * 1.2} ${x + r},${y}C${x + r},${y + r} ${x - r},${y + r} ${x - r},${y}Z`, iron, { y0: y - r, y1: y + r });
    k.line(`M${x - r * 0.45},${y - r * 0.75}V${y + r * 0.2}M${x + r * 0.05},${y - r * 0.85}V${y + r * 0.2}M${x + r * 0.5},${y - r * 0.7}V${y + r * 0.2}`, 2);
  };
  k.fill('M-30,-34L-38,-1H-10L-4,-26L6,-26L12,-1H40L30,-36Z', cloth, { y0: -40 });
  if (wind) {
    k.limb('M-38,-74C-60,-88 -58,-108 -34,-120', 19, flesh);
    k.limb('M38,-74C60,-88 58,-108 34,-120', 19, flesh);
  } else {
    k.limb('M-44,-72C-64,-58 -64,-36 -56,-20', 19, flesh);
  }
  k.fill('M-54,-66C-56,-92 -34,-100 0,-100C34,-100 56,-92 54,-66C50,-40 38,-24 0,-22C-38,-24 -50,-40 -54,-66Z', flesh, { hatch: 8, y0: -100, y1: -20 });
  k.line('M-28,-54Q-14,-44 0,-52Q14,-44 28,-54M0,-52V-28M-18,-38Q-9,-34 0,-38Q9,-34 18,-38', 2);
  // Chains of the bell it was made to carry.
  k.line('M-48,-84C-26,-62 -10,-46 10,-26M48,-84C26,-62 10,-46 -10,-26', 7);
  k.line('M-48,-84C-26,-62 -10,-46 10,-26M48,-84C26,-62 10,-46 -10,-26', 3.2, '#9aa0a6');
  k.at(wind ? 0 : 7, wind ? -4 : 2, wind ? 0 : 0.08, 1, () => {
    k.fill('M-5,-121C-5,-129 5,-129 5,-121L4,-116H-4Z', bronze, { ink: 2.6, y0: -128, y1: -114 });
    k.fill('M-25,-64C-20,-74 -21,-92 -18,-104C-14,-120 14,-120 18,-104C21,-92 20,-74 25,-64C16,-56 -16,-56 -25,-64Z', bronze, { to: '#4d4429', y0: -118, y1: -58 });
    k.line('M-20,-80Q0,-74 20,-80M-18,-102Q0,-97 18,-102', 2);
    k.hollow('M-13,-93H13L10,-84H-10Z');
    eyes(k, 0, -88.5, 6, wind ? 3.6 : 2.8, '#ff5a28', 0.15);
    k.line('M14,-110L9,-99L13,-93', 1.8);
  });
  if (wind) {
    fist(-24, -124, 17);
    fist(24, -124, 17);
  } else {
    k.limb('M44,-72C66,-58 68,-36 58,-20', 19, flesh);
    fist(-56, -16, 17);
    fist(58, -16, 18);
  }
};

const eclipse: Draw = (k, wind) => {
  const veil = '#3a2c56';
  const cy = -82;
  const R = wind ? 37 : 33;
  // Tatters trailing beneath the disc.
  for (const [x, l, w, sway] of [[-22, 58, 11, -8], [-9, 74, 13, 4], [7, 70, 13, -5], [21, 54, 11, 8]] as const) {
    k.fill(`M${x - w / 2},${cy + 18}C${x - w},${cy + l * 0.55} ${x + sway - 6},${cy + l * 0.8} ${x + sway},${cy + l}C${x + sway + 3},${cy + l * 0.75} ${x + w},${cy + l * 0.5} ${x + w / 2},${cy + 18}Z`, veil, { ink: 2.8, y0: cy, y1: -8 });
  }
  const rays = 14;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2;
    const len = (i % 2 ? 11 : 19) + (wind ? 9 : 0);
    k.at(0, cy, a, 1, () => k.glow(`M${R + 1},-3.4L${R + len},0L${R + 1},3.4Z`, i % 2 ? '#7a58d8' : '#b18cff', 5, 0.85));
  }
  k.glowLine(circle(0, cy, R + 1), 5, '#c9a8ff', 9);
  k.hollow(circle(0, cy, R - 1), '#07040c');
  k.line(circle(0, cy, R - 2), 2.2);
  // A face just under the surface.
  k.line(`M-13,${cy - 4}Q-7,${cy - 10} -2,${cy - 4}M13,${cy - 4}Q7,${cy - 10} 2,${cy - 4}M-9,${cy + 13}Q0,${cy + (wind ? 24 : 9)} 9,${cy + 13}`, 1.8, '#5c4590');
  if (wind) {
    k.glow(`M-15,${cy}C-7,${cy - 12} 7,${cy - 12} 15,${cy}C7,${cy + 12} -7,${cy + 12} -15,${cy}Z`, '#efe2ff', 9);
    k.hollow(ellipse(0, cy, 3, 9));
  } else {
    eyes(k, 0, cy + 1, 7.5, 2.8, '#d8bcff', 0);
  }
  const hand = (s: number): void => {
    k.limb(wind ? `M${s * 22},${cy + 20}C${s * 46},${cy + 24} ${s * 52},${cy} ${s * 50},${cy - 16}` : `M${s * 20},${cy + 24}C${s * 36},${cy + 38} ${s * 42},${cy + 32} ${s * 44},${cy + 22}`, 4.6, '#8a76b8');
    claw(k, s * (wind ? 50 : 45), cy + (wind ? -18 : 19), s > 0 ? -1.2 : -1.9, 0.75, '#8a76b8', '#d8ccf0');
  };
  hand(-1);
  hand(1);
};

const snuffer: Draw = (k, wind) => {
  const coat = '#3f5a52';
  const skin = '#8fa07c';
  const brass = '#c09a4e';
  const pole = (): void => {
    k.at(wind ? 4 : 24, wind ? -40 : -34, wind ? 0.8 : 0.16, wind ? 0.9 : 1, () => {
      k.limb('M0,40V-74', 4, '#6d4b30');
      k.line('M0,-74C0,-90 20,-94 22,-80', 6.5);
      k.line('M0,-74C0,-90 20,-94 22,-80', 3, brass);
      k.fill('M22,-82L36,-56C30,-50 14,-50 8,-56Z', brass, { ink: 3, y0: -82, y1: -52 });
      k.hollow(ellipse(22, -55, 11, 3.4));
    });
  };
  pole();
  k.fill('M-15,-14L-20,-1H-4L-2,-14ZM5,-14L6,-1H21L15,-14Z', '#2d2a2c', { ink: 2.8, y0: -14 });
  k.fill('M-18,-46C-28,-30 -28,-14 -24,-8C-10,-3 12,-3 23,-8C26,-20 22,-36 14,-46Z', coat, { hatch: 7, y0: -50, y1: -4 });
  k.line('M0,-42L1,-6M-5,-32L-5,-31M-5,-22L-5,-21', 2.4);
  k.at(wind ? 4 : 0, 0, wind ? 0.12 : -0.05, 1, () => {
    k.fill('M-19,-52C-20,-68 18,-70 20,-54C24,-50 34,-46 34,-41C28,-37 20,-38 16,-36C6,-30 -14,-32 -19,-52Z', skin, { y0: -66, y1: -36 });
    k.line('M4,-37Q12,-36 17,-39', 2);
    eyes(k, 9, -48, 5.5, 3.8, '#b8ff6a', 0.2);
    // The hat is a candle snuffer too large for it.
    k.fill('M-32,-61C-18,-54 20,-54 32,-63C20,-76 8,-106 2,-130C-8,-104 -18,-74 -32,-58Z', brass, { to: '#6b5128', y0: -130, y1: -52 });
    k.line('M-24,-66C-12,-59 12,-59 24,-68M-13,-86Q0,-81 11,-87', 2);
    k.line('M2,-130C4,-140 14,-140 13,-133', 3.4);
  });
  k.limb(wind ? 'M10,-38C16,-42 18,-46 20,-52' : 'M10,-36C18,-34 22,-36 25,-40', 6, coat);
  k.fill(circle(wind ? 21 : 26, wind ? -55 : -42, 5.5), skin, { ink: 2.4 });
  k.limb(wind ? 'M-10,-38C-4,-30 2,-28 6,-36' : 'M-14,-38C-10,-26 6,-24 20,-26', 6, coat);
  k.fill(circle(wind ? 7 : 22, wind ? -38 : -27, 5.5), skin, { ink: 2.4 });
};

const wraith: Draw = (k, wind) => {
  const veil = '#6fa3a0';
  const bone = '#d2e0cf';
  k.save();
  if (wind) k.translate(-4, -8);
  k.fill('M-6,-112C-28,-106 -34,-84 -28,-62C-24,-44 -42,-32 -58,-30C-46,-24 -34,-24 -26,-26C-38,-14 -54,-10 -66,-12C-50,-2 -26,-2 -10,-12C8,-22 26,-40 28,-64C32,-88 18,-116 -6,-112Z', veil, { to: '#24474c', alpha: 0.93, y0: -112, y1: -4, hatch: 9 });
  k.line('M-20,-88C-22,-62 -14,-46 -34,-20M-2,-62C-2,-44 -10,-28 -30,-12M14,-66C12,-46 2,-30 -12,-20', 1.8, '#1b3438');
  k.at(wind ? 6 : 2, wind ? 2 : 0, wind ? 0.12 : -0.08, 1, () => {
    k.hollow('M-10,-102C2,-108 18,-102 20,-86C20,-74 12,-64 4,-62C-8,-66 -18,-90 -10,-102Z', '#0a1618');
    k.fill('M-5,-96C2,-101 15,-98 16,-86C16,-79 13,-77 12,-70C8,-66 2,-67 0,-71C-1,-78 -8,-86 -5,-96Z', bone, { ink: 2.2, y0: -100, y1: -64, shade: 0.3 });
    k.hollow(ellipse(1, -86, 3.6, 4.4) + ellipse(11, -86, 3.3, 4.2));
    k.glow(circle(1, -86, 2.2) + circle(11, -86, 2.2), '#8dffe0', 8);
    k.line('M2,-71V-67M6,-71V-66M10,-71V-67', 1.5);
    if (wind) { k.hollow('M1,-74H11L10,-61H3Z', '#0a1618'); k.glow('M3,-72H9L8,-64H4Z', '#5fe8c8', 6, 0.7); }
    // Crown of thorns.
    k.line('M-12,-101Q3,-113 20,-98', 5);
    k.line('M-12,-101Q3,-113 20,-98', 2, '#8c7a5c');
    k.line('M-9,-104L-15,-113M-2,-108L-4,-119M6,-109L9,-120M13,-105L20,-114M18,-100L27,-105', 2.8);
  });
  const arm = (d: string, x: number, y: number, r: number): void => {
    k.line(d, 7);
    k.line(d, 3.2, bone);
    claw(k, x, y, r, 1, bone, '#f2fff2');
  };
  if (wind) {
    arm('M18,-66C34,-72 42,-88 40,-104', 40, -106, -1.2);
    arm('M8,-56C26,-52 42,-56 52,-66', 54, -67, -0.4);
  } else {
    arm('M18,-62C30,-58 38,-50 42,-40', 43, -38, 1.1);
    arm('M4,-52C14,-42 20,-34 22,-24', 22, -22, 1.4);
  }
  k.restore();
};

/* ---------- Bosses: drawn on a larger cell, still in tile units ---------- */

const sexton: Draw = (k, wind) => {
  const coat = '#4b4438';
  const lining = '#6e2f2a';
  const skin = '#9aa088';
  const hat = '#2c2726';
  const steel = '#9ba1a0';
  const spade = (): void => {
    k.limb('M0,64V-78', 6.5, '#6b4a30');
    k.fill('M-15,-78H15V-81H-15Z', '#6b4a30', { ink: 3, y0: -82, y1: -76 });
    k.fill('M-21,64C-22,92 -13,112 0,122C13,112 22,92 21,64Z', steel, { to: '#4f5454', y0: 60, y1: 122 });
    k.line('M0,68V108M-14,70V88', 2.2);
  };
  if (wind) {
    k.at(6, -170, 1.95, 1, spade);
    k.limb('M-46,-118C-60,-146 -46,-166 -26,-176', 15, coat);
    k.limb('M44,-118C62,-140 58,-162 40,-168', 15, coat);
  } else {
    k.limb('M-46,-116C-70,-94 -66,-70 -50,-56', 15, coat);
  }
  k.fill('M-34,-46L-36,-1H-8L-6,-40H8L10,-1H38L34,-46Z', '#2a2524', { y0: -46 });
  k.fill('M-38,-6C-48,-6 -50,2 -46,4H-8V-6ZM10,-6V4H50C52,-2 46,-6 38,-6Z', '#1c1818', { ink: 3 });
  // Great-coat, caked with grave earth, hung with the bells of the dead.
  k.fill(`M-46,-130C-60,-92 -58,-48 -56,-14${hem(-56, 56, -14, 9, 12, 21)}C60,-50 60,-92 44,-130C20,-142 -22,-142 -46,-130Z`, coat, { hatch: 9, y0: -140 });
  k.fill('M-10,-124L-24,-18L0,-26L22,-18L10,-124Z', lining, { ink: 3, y0: -124, y1: -14 });
  // An open ribcage holding stolen candlelight.
  k.hollow('M-15,-112C-22,-94 -20,-72 -10,-62H10C20,-72 22,-94 15,-112Z', '#1a0b08');
  k.glow('M0,-98C8,-88 9,-80 0,-72C-9,-80 -8,-88 0,-98Z', wind ? '#ffd070' : '#ff8a34', 14);
  for (let i = 0; i < 4; i++) {
    const y = -106 + i * 11;
    k.line(`M-19,${y}Q0,${y + 9} 19,${y}`, 5.5);
    k.line(`M-19,${y}Q0,${y + 9} 19,${y}`, 2.8, '#cbbf9f');
  }
  k.line('M-46,-94C-40,-60 -44,-40 -42,-24M46,-94C42,-60 44,-40 44,-24', 2.4);
  for (const [x, y] of [[-40, -46], [40, -50], [-34, -28], [35, -30]] as const) {
    k.line(`M${x},${y - 16}V${y}`, 2);
    k.fill(`M${x - 7},${y + 10}C${x - 5},${y + 4} ${x - 5},${y - 4} ${x},${y - 5}C${x + 5},${y - 4} ${x + 5},${y + 4} ${x + 7},${y + 10}Z`, '#b28f46', { ink: 2.4, y0: y - 6, y1: y + 10 });
  }
  // Candle stubs burning on the shoulders.
  for (const [x, y, h] of [[-44, -128, 13], [-32, -134, 19], [32, -134, 17], [43, -127, 11]] as const) {
    k.fill(`M${x - 5},${y + 6}V${y - h}H${x + 5}V${y + 6}Z`, '#dccba0', { ink: 2.2, y0: y - h, y1: y + 6 });
    k.glow(`M${x},${y - h - 14}C${x + 5},${y - h - 6} ${x + 4},${y - h} ${x},${y - h}C${x - 4},${y - h} ${x - 5},${y - h - 6} ${x},${y - h - 14}Z`, '#ffb04a', 8);
  }
  k.at(0, wind ? -4 : 2, wind ? -0.08 : 0.05, 1, () => {
    k.fill('M-17,-160C-20,-140 -14,-120 2,-112C16,-120 21,-142 17,-160Z', skin, { y0: -164, y1: -112 });
    k.fill('M-8,-134C-14,-112 -8,-98 2,-90C10,-98 15,-114 10,-134Q1,-126 -8,-134Z', '#c9c4b0', { ink: 2.8, y0: -134, y1: -90 });
    k.line('M-3,-122Q-4,-108 0,-98M5,-122Q6,-110 3,-100', 1.6);
    k.hollow('M-12,-149C-10,-155 -2,-153 -1,-147C-3,-142 -10,-142 -12,-149ZM14,-149C12,-155 4,-153 3,-147C5,-142 12,-142 14,-149Z');
    k.glow(circle(-6, -148, 2.6) + circle(8, -148, 2.6), '#ff9a40', 8);
    k.fill('M-52,-158C-30,-150 32,-150 54,-160C44,-168 28,-166 22,-168C20,-188 14,-198 0,-197C-14,-198 -20,-188 -22,-168C-30,-166 -44,-166 -52,-158Z', hat, { y0: -198, y1: -150 });
    k.fill('M-22,-168C-10,-163 12,-163 22,-168L21,-176C10,-171 -10,-171 -21,-176Z', lining, { ink: 2, shade: 0.2 });
  });
  if (!wind) {
    k.at(66, -76, -0.08, 0.92, spade);
    k.limb('M46,-116C66,-104 72,-92 66,-78', 15, coat);
    k.fill(circle(66, -74, 10), skin, { ink: 3 });
    k.fill(circle(-49, -52, 9), skin, { ink: 3 });
  } else {
    k.fill(circle(-22, -178, 10), skin, { ink: 3 });
    k.fill(circle(37, -170, 10), skin, { ink: 3 });
  }
};

function saint(gold: boolean): Draw {
  return (k, wind) => {
    const robe = gold ? '#c9b07a' : '#8d95ab';
    const under = gold ? '#7b3a34' : '#39456b';
    const metal = gold ? '#e0b354' : '#b9c4d6';
    const skin = gold ? '#d9c3a0' : '#b8bcc4';
    const light = gold ? '#ffc65a' : '#a9c8ff';
    const hy = -158;
    // Halo: A keeps a whole sun, B a broken moon.
    if (gold) {
      for (let i = 0; i < 16; i++) k.at(0, hy, (i / 16) * Math.PI * 2, 1, () => k.fill(`M${30},-4L${i % 2 ? 40 : 48},0L30,4Z`, metal, { ink: 2, shade: 0 }));
      k.fill(circle(0, hy, 32), metal, { y0: hy - 32, y1: hy + 32, ink: 3 });
      k.glowLine(circle(0, hy, 26), 2.6, light, 9);
    } else {
      k.fill(`M-14,${hy - 38}C-46,${hy - 26} -50,${hy + 20} -20,${hy + 34}C-34,${hy + 10} -34,${hy - 20} -14,${hy - 38}ZM16,${hy - 36}C30,${hy - 32} 42,${hy - 14} 42,${hy + 2}L31,${hy + 3}C32,${hy - 12} 26,${hy - 26} 16,${hy - 36}ZM41,${hy + 12}C38,${hy + 24} 30,${hy + 32} 20,${hy + 36}C27,${hy + 26} 30,${hy + 18} 31,${hy + 10}Z`, metal, { y0: hy - 38, y1: hy + 36, ink: 3 });
      k.glowLine(`M-20,${hy - 28}C-38,${hy - 12} -38,${hy + 12} -24,${hy + 28}`, 2.6, light, 9);
    }
    if (wind && !gold) {
      // Shards of the broken halo hang ready to fall.
      for (const [x, y, a] of [[-66, -150, -0.5], [-52, -186, -0.25], [52, -186, 0.25], [66, -150, 0.5], [0, -208, 0]] as const) {
        k.at(x, y, a, 1, () => k.glow('M0,22L-6,-4L0,-17L6,-4Z', light, 9, 0.95));
      }
    }
    k.fill(`M-24,-124C-38,-80 -46,-40 -48,-2${hem(-48, 48, 0, 8, 7, gold ? 5 : 8)}C44,-40 38,-80 24,-124Z`, under, { hatch: 8, y0: -126 });
    k.fill('M-26,-128C-42,-86 -44,-50 -40,-26C-30,-34 -20,-34 -10,-24L-4,-108L4,-108L10,-24C20,-34 30,-34 40,-26C44,-50 42,-86 26,-128C10,-134 -10,-134 -26,-128Z', robe, { y0: -132, y1: -20 });
    k.line('M-22,-104C-30,-76 -30,-56 -28,-38M22,-104C30,-76 30,-56 28,-38M-14,-98C-18,-72 -18,-54 -17,-34M14,-98C18,-72 18,-54 17,-34', 1.8);
    k.fill('M-5,-106H5L6,-6H-6Z', metal, { ink: 2.4, y0: -106, y1: -6, shade: 0.3 });
    for (let i = 0; i < 5; i++) k.fill(`M0,${-94 + i * 18}l4.5,6l-4.5,6l-4.5,-6Z`, i % 2 ? under : '#8a2f35', { ink: 1.4, shade: 0 });
    if (gold) {
      if (wind) {
        // Sword lifted for judgement.
        k.at(30, -156, 0.5, 1, () => {
          k.fill('M-5,0L-6,-66L0,-80L6,-66L5,0Z', '#e8e2d0', { ink: 3, y0: -80, y1: 0, shade: 0.3 });
          k.glowLine('M0,-4V-70', 2.6, light, 10);
          k.fill('M-17,0H17V7H-17ZM-4,7H4V24H-4Z', metal, { ink: 2.6, y0: 0, y1: 24 });
        });
        k.limb('M22,-118C42,-122 42,-134 28,-142', 13, robe);
        k.fill(circle(25, -143, 7), skin, { ink: 2.6 });
        k.limb('M-22,-118C-40,-108 -44,-94 -52,-86', 13, robe);
        k.fill(circle(-53, -84, 7), skin, { ink: 2.6 });
      } else {
        k.at(0, -88, Math.PI, 1, () => {
          k.fill('M-5,0L-6,-66L0,-80L6,-66L5,0Z', '#e8e2d0', { ink: 3, y0: -80, y1: 0, shade: 0.3 });
          k.fill('M-17,0H17V7H-17ZM-4,7H4V24H-4Z', metal, { ink: 2.6, y0: 0, y1: 24 });
        });
        k.limb('M-24,-118C-40,-104 -28,-94 -8,-100', 13, robe);
        k.limb('M24,-118C40,-104 28,-94 8,-100', 13, robe);
        k.fill('M-9,-106C-4,-110 4,-110 9,-106L7,-92H-7Z', skin, { ink: 2.6, y0: -110, y1: -92 });
      }
    } else if (wind) {
      k.limb('M-22,-118C-42,-122 -58,-132 -66,-116', 13, robe);
      k.limb('M22,-118C42,-122 58,-132 66,-116', 13, robe);
      claw(k, -67, -112, 1.9, 1, skin, skin);
      claw(k, 67, -112, 1.2, 1, skin, skin);
    } else {
      k.limb('M-22,-118C-38,-104 -42,-90 -48,-76', 13, robe);
      k.limb('M22,-118C38,-104 42,-90 48,-76', 13, robe);
      claw(k, -49, -72, 1.9, 0.9, skin, skin);
      claw(k, 49, -72, 1.2, 0.9, skin, skin);
    }
    // Veiled head, bound eyes, tears of light.
    k.fill('M-20,-128C-26,-152 -20,-182 0,-183C20,-182 26,-152 20,-128C10,-122 -10,-122 -20,-128Z', gold ? '#efe3c4' : '#566186', { y0: -184, y1: -122 });
    k.fill('M-12,-160C-12,-174 12,-174 12,-160C12,-146 8,-132 0,-131C-8,-132 -12,-146 -12,-160Z', skin, { ink: 2.6, y0: -172, y1: -130 });
    k.fill('M-13,-160H13L12.5,-151H-12.5Z', gold ? '#7b3a34' : '#20263c', { ink: 2, shade: 0 });
    k.line('M-4,-139Q0,-141 4,-139M0,-150V-144', 1.8);
    k.glowLine('M-6,-151V-139M6,-151V-141', 2.2, light, 7);
    if (wind) k.glow(ellipse(-6, -155.5, 3.2, 2) + ellipse(6, -155.5, 3.2, 2), '#fff4d0', 9);
  };
}

const drownedSun: Draw = (k, wind) => {
  const gold = '#c08a34';
  const deep = '#3c1c1c';
  const cy = -112;
  // Weed-hung chains and drowned hands lift it off the ground.
  for (const [x, s] of [[-58, -1], [-30, -1], [0, 1], [30, 1], [58, 1]] as const) {
    k.limb(`M${x * 0.7},${cy + 50}C${x},-52 ${x * 1.25 + s * 8},-34 ${x * 1.2},-8`, 9, deep);
    claw(k, x * 1.2, -7, 1.57, 1.05, '#7b5a48');
  }
  const rays = 16;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + 0.1;
    const long = i % 2 === 0;
    k.at(0, cy, a, 1, () => {
      const L = (long ? 124 : 98) + (wind ? 10 : 0);
      if (long) k.fill(`M62,-13C80,-20 92,6 ${L},-3C96,14 80,14 62,13Z`, gold, { to: '#6b3a1e', ink: 3.4, y0: -14, y1: 14 });
      else k.fill(`M62,-9L${L},0L62,9Z`, darker(gold, 0.35), { ink: 3, y0: -10, y1: 10 });
    });
  }
  k.fill(circle(0, cy, 74), gold, { to: '#4a2320', y0: cy - 74, y1: cy + 74, hatch: 10, ink: 4.5 });
  k.line(circle(0, cy, 63), 2.4);
  // Verdigris and water running out of the metal.
  for (const [x, l] of [[-50, 26], [-34, 40], [-12, 30], [18, 44], [40, 30], [54, 22]] as const) {
    const y = cy + Math.sqrt(74 * 74 - x * x) - 12;
    k.fill(`M${x - 5},${y - 10}C${x - 5},${y + l * 0.6} ${x - 3},${y + l} ${x},${y + l}C${x + 3},${y + l} ${x + 5},${y + l * 0.6} ${x + 5},${y - 10}Z`, '#3d5a54', { ink: 2.4, y0: y - 10, y1: y + l });
  }
  // The face: a sun from an old map, asleep under water.
  k.line(`M-48,${cy - 22}Q-30,${cy - 40} -11,${cy - 24}M48,${cy - 22}Q30,${cy - 40} 11,${cy - 24}`, 4.4);
  k.fill(`M-8,${cy - 22}C-7,${cy} -14,${cy + 12} -11,${cy + 17}Q0,${cy + 24} 11,${cy + 17}C14,${cy + 12} 7,${cy} 8,${cy - 22}Z`, lighter(gold, 0.12), { ink: 3, y0: cy - 22, y1: cy + 22 });
  const eye = (x: number): void => {
    if (wind) {
      k.hollow(`M${x - 18},${cy - 6}C${x - 8},${cy - 21} ${x + 8},${cy - 21} ${x + 18},${cy - 6}C${x + 8},${cy + 8} ${x - 8},${cy + 8} ${x - 18},${cy - 6}Z`, '#1c0505');
      k.glow(`M${x - 15},${cy - 6}C${x - 7},${cy - 18} ${x + 7},${cy - 18} ${x + 15},${cy - 6}C${x + 7},${cy + 5} ${x - 7},${cy + 5} ${x - 15},${cy - 6}Z`, '#ff4a20', 14);
      k.glow(circle(x, cy - 6, 5), '#fff0b8', 8);
    } else {
      k.line(`M${x - 17},${cy - 7}Q${x},${cy + 7} ${x + 17},${cy - 7}`, 4.4);
      k.line(`M${x - 12},${cy - 1}l-4,7M${x - 4},${cy + 2}l-1,8M${x + 4},${cy + 2}l1,8M${x + 12},${cy - 1}l4,7`, 2.4);
      k.glowLine(`M${x - 14},${cy - 6}Q${x},${cy + 5} ${x + 14},${cy - 6}`, 2, '#ff6a28', 9, 0.9);
    }
  };
  eye(-29);
  eye(29);
  if (wind) {
    k.hollow(`M-13,${cy + 32}C-6,${cy + 24} 6,${cy + 24} 13,${cy + 32}C24,${cy + 46} 20,${cy + 64} 0,${cy + 65}C-20,${cy + 64} -24,${cy + 46} -13,${cy + 32}Z`, '#1c0505');
    k.glow(`M-9,${cy + 35}C-4,${cy + 29} 4,${cy + 29} 9,${cy + 35}C18,${cy + 46} 15,${cy + 59} 0,${cy + 60}C-15,${cy + 59} -18,${cy + 46} -9,${cy + 35}Z`, '#ff5a24', 14);
  } else {
    k.fill(`M-24,${cy + 34}C-12,${cy + 27} -4,${cy + 31} 0,${cy + 33}C4,${cy + 31} 12,${cy + 27} 24,${cy + 34}C12,${cy + 46} -12,${cy + 46} -24,${cy + 34}Z`, darker(gold, 0.25), { ink: 3, y0: cy + 26, y1: cy + 46 });
    k.line(`M-24,${cy + 34}Q0,${cy + 39} 24,${cy + 34}`, 2.6);
  }
  // Cracks where the light is getting out.
  k.glowLine(`M-66,${cy - 30}L-52,${cy - 36}L-46,${cy - 52}L-34,${cy - 58}M62,${cy + 24}L50,${cy + 26}L44,${cy + 40}M4,${cy - 72}L8,${cy - 56}L2,${cy - 46}`, 2.8, '#ffb040', 10);
};

export const CREATURES: Record<EnemyKind, Draw> = {
  husk, lurcher, moth, cantor, brute, eclipse, snuffer, wraith,
  sexton, saintA: saint(true), saintB: saint(false), drownedSun,
  ...NEWCOMERS,
};

export const isBoss = (kind: EnemyKind): boolean =>
  kind === 'sexton' || kind === 'saintA' || kind === 'saintB' || kind === 'drownedSun';
