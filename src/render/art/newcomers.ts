/** Two keepers' things that walk by themselves: a reliquary that shines when it is looked at, and a mirror. */
import { type Draw, claw } from './creatures';
import { type Ink, circle, darker, ellipse, hem, lighter } from './ink';

/** A burst of flat rays round (0,0), long and short in turn. */
function burst(k: Ink, n: number, r0: number, long: number, short: number, color: string): void {
  for (let i = 0; i < n; i++) {
    const r1 = i % 2 ? short : long;
    k.at(0, 0, (i / n) * Math.PI * 2, 1, () => k.fill(`M-4.6,${-r0}L0,${-r1}L4.6,${-r0}Z`, i % 2 ? darker(color, 0.2) : color, { ink: 2.4, shade: 0.2, y0: -r1, y1: -r0 }));
  }
}

/** A chest on clawed feet with a sun of rays on its lid. The glass in the middle is what shines. */
const monstrance: Draw = (k, wind) => {
  const gold = '#c2943f';
  const wood = '#6e3a34';
  const iron = '#7d7a84';
  const foot = (x: number, s: number): void => {
    k.limb(`M${x},-20C${x + s * 12},-18 ${x + s * 12},-8 ${x + s * 7},-3`, 7, gold);
    claw(k, x + s * 8, -4, s > 0 ? 0.35 : 2.8, 0.7, gold);
  };
  foot(-20, -1);
  foot(20, 1);
  k.at(wind ? -9 : 0, wind ? -82 : -80, wind ? -0.34 : 0, 1, () => {
    k.fill('M-6,30V4H6V30Z', gold, { ink: 2.6, y0: 0, y1: 30 });
    burst(k, 16, 12, wind ? 40 : 35, wind ? 29 : 25, gold);
    k.fill(circle(0, 0, 17), gold, { ink: 3, y0: -17, y1: 17 });
    k.fill(circle(0, 0, 11), '#e9dcb4', { ink: 2.4, y0: -11, y1: 11, shade: 0.2 });
    k.glow(circle(0, 0, wind ? 8.5 : 5), wind ? '#ff8a3a' : '#ffbe62', wind ? 10 : 6, wind ? 1 : 0.8);
    k.fill('M-1.8,-8H1.8V-1.8H7V1.8H1.8V8H-1.8V1.8H-7V-1.8H-1.8Z', '#4a2418', { ink: 0, shade: 0 });
  });
  const box = (y: number): void => {
    k.fill(`M-34,${y}H34L31,-13H-31Z`, wood, { y0: y, y1: -12, hatch: 8 });
    k.fill(`M-34,${y}H34L33.2,${y + 7}H-33.2Z`, gold, { ink: 2.4, y0: y, y1: y + 7 });
    k.fill('M-31.6,-20H31.6L31,-12H-31Z', gold, { ink: 2.4, y0: -20, y1: -12 });
    for (const x of [-22, 22]) k.fill(`M${x - 4},${y + 2}H${x + 4}V-14H${x - 4}Z`, iron, { ink: 2, y0: y, y1: -14 });
  };
  if (wind) {
    // The lid is thrown back and the chest is all mouth.
    k.hollow('M-33,-37L-40,-70L32,-60L33,-37Z', '#2b0a0c');
    k.glow('M-24,-40L-28,-58L22,-52L24,-40Z', '#b23214', 8, 0.9);
    k.at(-34, -40, -0.34, 1, () => {
      k.fill('M-2,-18C4,-38 62,-38 70,-18V-9H-2Z', wood, { y0: -36, y1: -9, hatch: 8 });
      k.fill('M-2,-16H70V-8H-2Z', gold, { ink: 2.4, y0: -16, y1: -8 });
      k.fill('M2,-8L7,5L12,-8ZM16,-8L21,7L26,-8ZM30,-8L35,7L40,-8ZM44,-8L49,7L54,-8ZM58,-8L62,5L67,-8Z', '#f0e6cc', { ink: 1.6, shade: 0 });
    });
    box(-38);
    k.fill('M-30,-37L-25,-50L-20,-37ZM-14,-37L-9,-51L-4,-37ZM3,-37L8,-51L13,-37ZM19,-37L24,-50L29,-37Z', '#f0e6cc', { ink: 1.6, shade: 0 });
  } else {
    k.fill('M-35,-38C-32,-58 32,-58 35,-38Z', wood, { y0: -56, y1: -38, hatch: 8 });
    k.fill('M-36,-42H36V-35H-36Z', gold, { ink: 2.4, y0: -42, y1: -35 });
    box(-36);
    k.fill('M-7,-41H7V-27C7,-22 -7,-22 -7,-27Z', iron, { ink: 2.2, y0: -41, y1: -22 });
    k.glow('M-2,-35A2.6,2.6 0 1 1 2,-35L3,-28H-3Z', '#ff8a3a', 5);
  }
};

/** Tall and thin under a veil, with a mirror where the face should be. */
const echo: Draw = (k, wind) => {
  const veil = '#8d94ad';
  const gown = '#4c4f70';
  const silver = '#b9bccb';
  const skin = '#a9a8ba';
  if (!wind) {
    k.limb('M-9,-88C-17,-70 -18,-52 -15,-36', 4.6, skin);
    claw(k, -15, -34, 1.6, 0.62, skin);
  }
  k.fill(`M-9,-94C-13,-60 -13,-30 -17,-1${hem(-17, 17, 0, 5, 7, 21)}C13,-30 13,-60 9,-94Z`, gown, { hatch: 6, y0: -94 });
  k.line('M-4,-80C-5,-50 -6,-26 -8,-3M4,-80C5,-50 6,-26 7,-3', 1.7);
  // The veil hangs from the frame and trails behind.
  k.fill('M-15,-122C-23,-100 -23,-76 -28,-48C-23,-51 -20,-48 -18,-42C-15,-60 -13,-76 -11,-92L11,-92C13,-78 14,-68 18,-54C20,-58 22,-58 24,-56C20,-80 21,-102 15,-122C9,-134 -9,-134 -15,-122Z', veil, { to: darker(veil, 0.5), y0: -132, y1: -44 });
  k.line('M-17,-104C-19,-86 -20,-72 -23,-56M17,-104C18,-88 18,-78 20,-64', 1.5);
  k.at(wind ? 2 : 0, -109, wind ? 0.12 : 0, 1, () => {
    k.fill(ellipse(0, 0, 14.5, 19.5), silver, { ink: 3, y0: -20, y1: 20 });
    k.fill(ellipse(0, 0, 10, 14.5), '#22304a', { ink: 2, shade: 0 });
    k.glow(ellipse(0, 0, 9, 13.5), wind ? '#ff6a3a' : '#7fb0d8', 7, wind ? 0.85 : 0.6);
    // What it shows: whoever looks into it.
    k.fill('M-6,11C-6,1 -3,-2 -3,-6C-3,-10 3,-10 3,-6C3,-2 6,1 6,11Z', '#101626', { ink: 0, shade: 0 });
    k.line('M-7,-6L-1,-13M-7.5,0L4,-13', 1.6, '#f2fbff', 0.75);
    k.fill('M-4,-19L0,-27L4,-19Z', lighter(silver, 0.2), { ink: 2, shade: 0 });
  });
  if (wind) {
    k.limb('M-8,-86C-24,-92 -32,-106 -32,-122', 4.8, skin);
    claw(k, -32, -124, -1.8, 0.85, skin);
    k.limb('M8,-86C24,-92 34,-106 36,-122', 4.8, skin);
    claw(k, 37, -124, -1.2, 0.95, skin);
  } else {
    k.limb('M9,-88C18,-72 19,-54 16,-38', 4.6, skin);
    claw(k, 16, -36, 1.5, 0.62, skin);
  }
};

export const NEWCOMERS = { monstrance, echo };
