/** The four lamplighters. Each has front, back and side views; the shutter changes the lantern itself. */
import type { LanternId } from '../../core/index';
import { type Ink, circle, darker, ellipse, hem } from './ink';

export type View = 'front' | 'back' | 'side';
export const VIEWS: readonly View[] = ['front', 'back', 'side'];

const FLAME = '#ffc05a';
const SKIN = '#d8ac84';

/** Where the lantern flame sits in tile units relative to the feet, for light and flame effects. x mirrors when facing west. */
export const FLAME_AT: Record<LanternId, Record<View, readonly (readonly [number, number])[]>> = {
  hooded: { front: [[0.27, -0.36]], back: [[-0.29, -0.5]], side: [[0.42, -0.42]] },
  bullseye: { front: [[0.0, -0.45]], back: [], side: [[0.27, -0.47]] },
  votive: {
    front: [[-0.17, -1.17], [0, -1.24], [0.17, -1.17]], back: [[-0.17, -1.17], [0, -1.24], [0.17, -1.17]],
    side: [[-0.14, -1.17], [0.02, -1.24], [0.16, -1.17]],
  },
  janus: { front: [[-0.44, -0.4], [0.44, -0.4]], back: [[-0.44, -0.4], [0.44, -0.4]], side: [[-0.42, -0.42], [0.42, -0.42]] },
};

function boots(k: Ink, side: boolean): void {
  if (side) k.fill('M-13,-14L-15,-1H2L1,-14ZM3,-14L4,-1H22C22,-7 16,-8 14,-14Z', '#3a2a24', { ink: 2.8, y0: -14 });
  else k.fill('M-15,-14L-17,-1H-2V-14ZM2,-14V-1H17L15,-14Z', '#3a2a24', { ink: 2.8, y0: -14 });
}

/** Hand lantern hanging from (x,y). */
function lantern(k: Ink, x: number, y: number, open: boolean, s = 1, metal = '#b08a48'): void {
  k.at(x, y, 0, s, () => {
    k.line('M-7,7C-8,-3 8,-3 7,7', 2.6, metal);
    k.fill('M-8,7L0,1L8,7Z', metal, { ink: 2.4, y0: 0, y1: 8 });
    k.fill('M-8,8H8L7,25H-7Z', open ? '#5a3a1a' : '#4a4038', { ink: 2.4, y0: 8, y1: 25, shade: 0.2 });
    if (open) k.glow('M-5.5,10H5.5L5,23H-5Z', FLAME, 8);
    else k.line('M-5,13H5M-5,17H5M-5,21H5', 1.6);
    k.line('M0,8V25', 1.7);
    k.fill('M-9,25H9V29H-9Z', metal, { ink: 2.2, y0: 24, y1: 30 });
  });
}

type Bearer = (k: Ink, view: View, open: boolean) => void;

const hooded: Bearer = (k, view, open) => {
  const cloak = '#b5602c';
  const cloakDk = '#6d3019';
  boots(k, view === 'side');
  if (view === 'side') {
    k.fill(`M-10,-74C-26,-52 -34,-24 -36,-6${hem(-36, 18, -6, 6, 7, 11)}C20,-28 18,-56 10,-74Z`, cloak, { to: cloakDk, hatch: 7, y0: -78 });
    k.line('M-12,-56C-20,-36 -24,-20 -25,-8M-2,-54C-6,-34 -8,-20 -8,-6', 1.8);
    k.limb('M4,-62C14,-56 24,-60 36,-62', 8, cloak);
    k.fill(circle(39, -62, 5), SKIN, { ink: 2.3 });
    lantern(k, 42, -60, open);
    k.fill('M-15,-70C-24,-92 -18,-112 0,-115C-10,-120 -16,-118 -22,-122C-14,-128 4,-126 12,-116C22,-108 24,-96 20,-88C18,-78 12,-68 6,-66Z', cloak, { to: cloakDk, y0: -126, y1: -64 });
    k.hollow('M8,-104C18,-102 22,-94 19,-86C16,-76 10,-72 6,-74C2,-84 2,-98 8,-104Z', '#24110f');
    k.fill('M10,-97C17,-96 20,-91 19,-87L22,-84L18,-82C17,-76 12,-74 9,-76C7,-84 7,-92 10,-97Z', SKIN, { ink: 1.8, y0: -98, y1: -74, shade: 0.3 });
    k.line('M15,-90V-87', 2.6);
    k.line('M-8,-68C0,-62 8,-64 12,-68', 6);
    k.line('M-8,-68C0,-62 8,-64 12,-68', 3, '#e0c27a');
    return;
  }
  const back = view === 'back';
  if (back) { k.limb('M-16,-60C-24,-62 -28,-68 -29,-72', 8, cloak); lantern(k, -29, -68, open); }
  k.fill(`M-17,-74C-28,-52 -31,-24 -32,-6${hem(-32, 32, -6, 7, 7, 4)}C31,-24 28,-52 17,-74Z`, cloak, { to: cloakDk, hatch: 7, y0: -78 });
  if (back) {
    k.line('M-10,-60C-15,-40 -16,-22 -17,-8M0,-62V-7M10,-60C15,-40 16,-22 17,-8', 1.8);
  } else {
    k.fill('M-6,-66C-9,-44 -10,-24 -9,-6L10,-5C10,-24 9,-44 6,-66Z', '#4a3730', { ink: 2.4, y0: -66, y1: -5 });
    k.fill('M-9,-38H9V-32H-9Z', '#8a6236', { ink: 2, shade: 0 });
    k.fill('M-3,-39H3V-31H-3Z', '#e0c27a', { ink: 1.5, shade: 0 });
    k.line('M-18,-54C-22,-36 -23,-22 -23,-8M18,-54C22,-36 23,-22 23,-8', 1.8);
  }
  k.fill('M-20,-72C-27,-94 -18,-116 -2,-118C-4,-124 2,-130 8,-129C4,-124 6,-120 6,-117C20,-112 27,-92 20,-72C10,-64 -10,-64 -20,-72Z', cloak, { to: cloakDk, y0: -126, y1: -62 });
  if (back) {
    k.line('M2,-114C-2,-100 -1,-84 0,-70M-12,-106C-16,-94 -16,-84 -13,-74M13,-104C16,-94 16,-84 13,-74', 1.8);
  } else {
    k.hollow('M-13,-88C-14,-104 14,-104 13,-88C12,-76 6,-70 0,-70C-6,-70 -12,-76 -13,-88Z', '#24110f');
    k.fill('M-10,-87C-10,-97 10,-97 10,-87C10,-78 5,-72 0,-72C-5,-72 -10,-78 -10,-87Z', SKIN, { ink: 1.8, y0: -96, y1: -72, shade: 0.35 });
    k.line('M-4.5,-86V-83M4.5,-86V-83', 2.7);
    k.line('M-7,-90L-2.5,-89M7,-90L2.5,-89M-2,-77H2', 1.5);
    k.limb('M16,-60C24,-56 27,-56 27,-58', 8, cloak);
    lantern(k, 27, -54, open);
    k.fill(circle(27, -55, 4.6), SKIN, { ink: 2.2 });
  }
  k.line('M-17,-70C-6,-62 6,-62 17,-70', 6);
  k.line('M-17,-70C-6,-62 6,-62 17,-70', 3, '#e0c27a');
};

const bullseye: Bearer = (k, view, open) => {
  const coat = '#33507a';
  const coatDk = '#1b2741';
  const brass = '#d3a850';
  const hat = '#26304a';
  boots(k, view === 'side');
  const disc = (x: number, y: number, rx: number): void => {
    k.fill(ellipse(x, y, rx + 5, 15), brass, { ink: 3, y0: y - 15, y1: y + 15 });
    k.fill(ellipse(x, y, rx, 10), open ? '#5a3a1a' : '#31343c', { ink: 2.2, shade: 0 });
    if (open) {
      k.glow(ellipse(x, y, rx * 0.86, 8.4), FLAME, 10);
      k.glow(ellipse(x, y, rx * 0.45, 4.4), '#fff4cf', 3);
    } else k.line(`M${x - rx},${y - 4}H${x + rx}M${x - rx},${y}H${x + rx}M${x - rx},${y + 4}H${x + rx}`, 1.6);
  };
  if (view === 'side') {
    k.fill('M-14,-76C-20,-52 -26,-26 -28,-10L-8,-12L-2,-30L6,-10L20,-13C18,-36 16,-58 12,-76Z', coat, { to: coatDk, hatch: 7, y0: -80 });
    k.line('M-8,-60C-12,-40 -14,-26 -16,-14M14,-52L16,-16', 1.8);
    k.fill('M6,-56L20,-60V-34L6,-38Z', brass, { ink: 2.8, y0: -60, y1: -34 });
    disc(23, -47, 4);
    k.limb('M-6,-64C-10,-52 0,-44 10,-42', 8, coat);
    k.fill(circle(12, -42, 5), '#8a5f3c', { ink: 2.3 });
    k.fill('M-10,-98C-10,-108 12,-108 13,-96L18,-90L13,-88C13,-80 8,-75 0,-75C-8,-76 -11,-88 -10,-98Z', SKIN, { ink: 2.4, y0: -104, y1: -75, shade: 0.35 });
    k.line('M8,-95V-91', 2.8);
    k.fill('M-12,-82C-12,-74 14,-72 16,-80L14,-68H-14Z', '#a03c34', { ink: 2.4, y0: -84, y1: -66 });
    k.line('M-12,-76C-22,-74 -28,-68 -32,-72', 7);
    k.line('M-12,-76C-22,-74 -28,-68 -32,-72', 3.6, '#a03c34');
    k.fill('M-30,-102C-22,-106 -16,-104 -13,-106C-14,-120 -6,-126 2,-124C12,-126 16,-116 15,-105C24,-104 32,-100 34,-95C20,-99 -12,-99 -30,-102Z', hat, { y0: -126, y1: -94 });
    k.line('M-13,-108Q0,-104 15,-107', 3, brass);
    return;
  }
  const back = view === 'back';
  k.fill('M-18,-76C-26,-54 -30,-28 -31,-10L-12,-13L0,-24L12,-13L31,-10C30,-28 26,-54 18,-76Z', coat, { to: coatDk, hatch: 7, y0: -80 });
  if (back) {
    k.line('M0,-70V-25M-14,-56C-17,-40 -18,-26 -20,-14M14,-56C17,-40 18,-26 20,-14', 1.8);
    k.fill('M-15,-42H15V-37H-15Z', '#7a5330', { ink: 2, shade: 0 });
    // Oil tank on the back, so the pose cannot be mistaken for the front.
    k.fill('M-10,-68H10V-44C10,-40 -10,-40 -10,-44Z', brass, { ink: 2.8, y0: -68, y1: -40 });
    k.line('M-10,-58H10M-4,-68V-73H4V-68', 2);
  } else {
    k.line('M-16,-56L-19,-14M16,-56L19,-14', 1.8);
    k.fill('M-15,-72L0,-60L15,-72L10,-78H-10Z', darker(coat, 0.3), { ink: 2.2, y0: -78, y1: -60 });
    disc(0, -45, 10);
  }
  k.limb('M-18,-66C-28,-56 -26,-46 -16,-42', 8, coat);
  k.limb('M18,-66C28,-56 26,-46 16,-42', 8, coat);
  if (!back) k.fill(circle(-14, -41, 4.8) + circle(14, -41, 4.8), '#8a5f3c', { ink: 2.3 });
  k.fill('M-12,-96C-12,-108 12,-108 12,-96C12,-84 7,-76 0,-76C-7,-76 -12,-84 -12,-96Z', back ? '#4a3527' : SKIN, { ink: 2.4, y0: -104, y1: -76, shade: 0.35 });
  if (!back) {
    k.line('M-4.8,-93V-90M4.8,-93V-90', 2.8);
    k.fill('M-9,-86Q0,-91 9,-86Q5,-81 0,-84Q-5,-81 -9,-86Z', '#4a3527', { ink: 1.4, shade: 0 });
  }
  k.fill('M-15,-80C-6,-74 6,-74 15,-80L13,-68C6,-64 -6,-64 -13,-68Z', '#a03c34', { ink: 2.4, y0: -82, y1: -64 });
  k.fill('M-34,-98C-24,-106 -18,-104 -15,-106C-16,-122 -8,-127 0,-125C8,-127 16,-122 15,-106C18,-104 24,-106 34,-98C20,-101 -20,-101 -34,-98Z', hat, { y0: -127, y1: -97 });
  k.line('M-15,-108Q0,-104 15,-108', 3, brass);
};

const votive: Bearer = (k, view, open) => {
  const veil = '#e6dcc6';
  const veilDk = '#8f7f78';
  const gown = '#7a4a58';
  const wax = '#f0e2bc';
  const crown = (xs: readonly (readonly [number, number])[]): void => {
    k.line('M-21,-101Q0,-110 21,-101', 7);
    k.line('M-21,-101Q0,-110 21,-101', 3.6, '#c79c4c');
    for (const [x, h] of xs) {
      k.fill(`M${x - 4},${-102}V${-102 - h}H${x + 4}V${-102}Z`, wax, { ink: 2.1, y0: -102 - h, y1: -100, shade: 0.3 });
      k.fill(`M${x - 4},${-102 - h}q1,7 2.6,1q2,9 3,0Z`, wax, { ink: 0, shade: 0 });
      if (!open) k.line(`M${x},${-102 - h}v-4`, 1.8);
      else k.glow(ellipse(x, -106 - h, 1.6, 3), FLAME, 4);
    }
  };
  if (view === 'side') {
    k.fill(`M-6,-72C-14,-50 -20,-26 -22,-4${hem(-22, 20, -3, 5, 5, 31)}C20,-26 16,-52 12,-72Z`, gown, { hatch: 7, y0: -76 });
    crown([[-14, 10], [2, 17], [16, 10]]);
    k.fill(`M8,-104C-10,-112 -22,-98 -22,-82C-24,-56 -34,-34 -40,-14${hem(-40, -8, -14, 4, 7, 8)}C-8,-34 -4,-56 2,-70C4,-84 2,-98 12,-102Z`, veil, { to: veilDk, y0: -110, y1: -12 });
    k.fill('M4,-102C16,-104 19,-96 18,-91L22,-87L18,-85C17,-78 10,-74 3,-77C0,-86 0,-96 4,-102Z', '#a87450', { ink: 2.3, y0: -102, y1: -76, shade: 0.35 });
    k.line('M13,-91L16,-90M15,-81L18,-81', 1.9);
    k.limb('M2,-64C10,-54 18,-54 24,-60', 7, gown);
    k.fill('M20,-70C26,-72 30,-66 28,-58H20Z', '#a87450', { ink: 2.2, y0: -70, y1: -58 });
    return;
  }
  const back = view === 'back';
  k.fill(`M-15,-74C-22,-50 -26,-26 -27,-4${hem(-27, 27, -3, 6, 5, 14)}C26,-26 22,-50 15,-74Z`, gown, { hatch: 7, y0: -76 });
  crown([[-17, 10], [0, 17], [17, 10]]);
  if (back) {
    k.fill(`M-21,-98C-20,-108 20,-108 21,-98C28,-66 32,-36 34,-12${`L22,-4L14,-13L4,-3L-6,-13L-16,-4L-34,-12`}C-32,-36 -28,-66 -21,-98Z`, veil, { to: veilDk, y0: -108, y1: -8, hatch: 9 });
    k.line('M-8,-92C-12,-60 -12,-34 -14,-14M8,-92C12,-60 12,-34 14,-14M0,-94V-14', 1.7);
  } else {
    k.fill('M-12,-90C-12,-103 12,-103 12,-90C12,-80 6,-73 0,-73C-6,-73 -12,-80 -12,-90Z', '#a87450', { ink: 2.2, y0: -102, y1: -73, shade: 0.35 });
    k.line('M-7,-88Q-4.5,-86 -2.5,-88M7,-88Q4.5,-86 2.5,-88M-2,-79H2', 1.9);
    k.fill('M-21,-98C-20,-108 20,-108 21,-98C28,-66 32,-36 34,-14L20,-8C22,-40 18,-62 12,-76C15,-90 10,-100 0,-100C-10,-100 -15,-90 -12,-76C-18,-62 -22,-40 -20,-8L-34,-14C-32,-36 -28,-66 -21,-98Z', veil, { to: veilDk, y0: -108, y1: -8 });
    k.limb('M-14,-60C-14,-50 -8,-46 -3,-48', 7, gown);
    k.limb('M14,-60C14,-50 8,-46 3,-48', 7, gown);
    k.fill('M-6,-46C-6,-56 -2,-62 0,-63C2,-62 6,-56 6,-46Z', '#a87450', { ink: 2.2, y0: -63, y1: -46 });
    k.line('M0,-61V-48', 1.4);
  }
};

const janus: Bearer = (k, view, open) => {
  const day = '#c9a24a';
  const night = '#4b3a68';
  const mask = '#efe4cc';
  boots(k, view === 'side');
  const face = (x: number, s: number, white: boolean): void => {
    k.at(x, -90, 0, 1, () => {
      k.save();
      k.scale(s, 1);
      k.fill('M-1,-17C10,-18 14,-8 13,-2L18,3L13,5C12,12 7,17 -1,17Z', white ? mask : '#3a2f4a', { ink: 2.4, y0: -17, y1: 17, shade: 0.35 });
      k.line('M6,-4H11M7,10L12,8', 2.2, white ? '#2a1a20' : mask);
      k.restore();
    });
  };
  if (view === 'side') {
    k.fill(`M-3,-76C-18,-52 -26,-26 -28,-6${hem(-28, 0, -5, 4, 6, 41)}L0,-76Z`, night, { hatch: 7, y0: -78 });
    k.fill(`M3,-76C18,-52 26,-26 28,-6L22,1L14,-6L7,2L0,-5L0,-76Z`, day, { to: '#74501f', y0: -78 });
    k.line('M-10,-54C-14,-36 -15,-22 -16,-8M10,-54C14,-36 15,-22 16,-8', 1.8);
    face(1, 1, true);
    face(-1, -1, false);
    k.fill('M-15,-104C-10,-116 10,-116 15,-104L0,-100Z', '#8a2f35', { ink: 2.6, y0: -114, y1: -100 });
  } else {
    const front = view === 'front';
    const main = front ? day : night;
    k.fill(`M-17,-76C-24,-52 -28,-26 -29,-6${hem(-29, 29, -5, 7, 6, 44)}C28,-26 24,-52 17,-76Z`, main, { to: front ? '#74501f' : '#1e1730', hatch: 7, y0: -78 });
    k.fill('M-6,-72L-9,-4L0,2L9,-4L6,-72Z', front ? night : day, { ink: 2.3, y0: -72, y1: 0 });
    k.line('M-17,-54C-20,-36 -20,-22 -21,-8M17,-54C20,-36 20,-22 21,-8', 1.8);
    k.fill('M-14,-92C-14,-108 14,-108 14,-92C14,-80 7,-73 0,-73C-7,-73 -14,-80 -14,-92Z', front ? mask : '#3a2f4a', { ink: 2.6, y0: -106, y1: -73, shade: 0.35 });
    const lineC = front ? '#2a1a20' : mask;
    k.line('M-8,-91Q-5,-94 -2.5,-91M8,-91Q5,-94 2.5,-91', 2.3, lineC);
    k.line(front ? 'M-5,-81Q0,-77 5,-81' : 'M-5,-79Q0,-83 5,-79', 2.2, lineC);
    k.line('M0,-90V-85', 1.7, lineC);
    k.fill('M-16,-100C-12,-116 12,-116 16,-100Q0,-106 -16,-100Z', '#8a2f35', { ink: 2.6, y0: -114, y1: -100 });
  }
  // A yoke with a lantern at each end.
  k.limb('M-46,-64Q0,-76 46,-64', 5, '#7a5330');
  lantern(k, -44, -62, open);
  lantern(k, 44, -62, open);
  k.fill(circle(-16, -69, 4.8) + circle(16, -69, 4.8), SKIN, { ink: 2.2 });
};

export const BEARERS: Record<LanternId, Bearer> = { hooded, bullseye, votive, janus };
