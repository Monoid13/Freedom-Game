import type { Enemy, Floor, Vec } from './types.ts';
import { layout, makeEnemy, setBraziers } from './gen.ts';
import { TUTORIAL_TEMPLATES } from './templates.ts';

/** The lessons. No Gathering, no oil burnt; dying restarts the floor. */
export function makeTutorialFloor(index: number, nextId: number): { floor: Floor; enemies: Enemy[]; start: Vec; nextId: number } {
  const template = TUTORIAL_TEMPLATES[Math.min(index, TUTORIAL_TEMPLATES.length) - 1]!;
  const { floor, start, sites, spawns } = layout(template, template.rows, index, () => 'floor');
  let id = nextId;
  setBraziers(floor, sites);
  floor.gatherIn = 99;
  for (const l of floor.lights) l.id = id++;
  const enemies = spawns.map((v) => makeEnemy(id++, KINDS[v.char] ?? 'husk', v.x, v.y, start));
  if (index === 1) for (const e of enemies) e.hp = e.maxHp = 8;
  return { floor, enemies, start, nextId: id };
}
const KINDS: Record<string, Enemy['kind']> = { h: 'husk', r: 'brute', l: 'lurcher', n: 'cantor' };
