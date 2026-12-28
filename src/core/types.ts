/**
 * Shared contract between simulation, renderer, audio and UI.
 * Everything in GameState is plain JSON so a run can be saved, replayed and cloned.
 * Extending is fine; renaming or removing needs agreement from every consumer.
 */
export type Dir = 0 | 1 | 2 | 3; // N, E, S, W
export interface Vec { x: number; y: number }

export type Tile = 'floor' | 'wall' | 'pillar' | 'glass' | 'pit' | 'brazier' | 'stairs' | 'shrine';
// wall+pillar block movement and light; glass+brazier+shrine block movement only; pit blocks walking, not light.

export type Stratum = 'cloister' | 'cistern' | 'undersun';
export type LanternId = 'hooded' | 'bullseye' | 'votive' | 'janus';

export type EnemyKind =
  | 'husk' | 'lurcher' | 'moth' | 'cantor' | 'brute' | 'eclipse' | 'snuffer' | 'wraith' | 'monstrance' | 'echo'
  | 'sexton' | 'saintA' | 'saintB' | 'drownedSun';

export interface Enemy extends Vec {
  id: number;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  dir: Dir;
  /** Telegraphed attack: these tiles are struck when it next acts. Null when not winding up. */
  windup: { tiles: Vec[]; damage: number } | null;
  /** Kind-specific counters (boss phase, cooldowns). */
  data: Record<string, number>;
}

export interface Player extends Vec {
  dir: Dir;
  hp: number;
  maxHp: number;
  oil: number;
  maxOil: number;
  ash: number;
  shutterOpen: boolean;
  lantern: LanternId;
  relics: string[];
  tools: ToolSlot[];
  /** Small counters used by relics and tools (mirror turns left, held breath...). Missing means 0. */
  flags: Record<string, number>;
}

export interface ToolSlot { id: string; charges: number; maxCharges: number }

/** Fixed light besides the lantern and lit braziers: flares, candles, moonbeams. ttl null = permanent. */
export interface LightSource extends Vec { id: number; kind: 'flare' | 'candle' | 'moon' | 'sun'; radius: number; ttl: number | null }

/** Pools of tool-made darkness. They unmake every light inside them except flares. */
export interface DarkPool extends Vec { id: number; radius: number; ttl: number }

/** Things drawn on the floor. Graves raise husks; salt cannot be crossed by creatures. ttl null = permanent. */
export interface FloorMark extends Vec { id: number; kind: 'grave' | 'salt' | 'shade'; ttl: number | null }

export interface Pickup extends Vec { id: number; kind: 'oil' | 'heart' | 'ash' | 'tool'; amount: number; toolId?: string }

export interface Brazier extends Vec { id: number; lit: boolean }

/** A rare floor with a light of its own. lamp: a beam turns about the pillar at `lamp`; tide: light frees and darkness holds; pyre: the dead burn as candles. */
export type FloorRule = 'lamp' | 'tide' | 'pyre';

export interface Floor {
  rule?: FloorRule;
  /** The pillar whose beam turns, on a 'lamp' floor. */
  lamp?: Vec;
  index: number; // 1-based depth
  stratum: Stratum;
  width: number;
  height: number;
  tiles: Tile[]; // row-major, y * width + x
  braziers: Brazier[];
  lights: LightSource[];
  pickups: Pickup[];
  stairs: Vec;
  stairsOpen: boolean;
  omen: string | null;
  boss: boolean;
  turn: number;
  /** Turns until the Gathering next spawns something. */
  gatherIn: number;
  /** How many times the Gathering has already come on this floor. */
  gatherings: number;
  darks: DarkPool[];
  marks: FloorMark[];
  /** What the shrine on this floor still sells. Copied to GameState.offers while phase is 'shrine'. */
  shrineStock: Offer[];
  name: string;
}

export type Phase = 'play' | 'boon' | 'path' | 'shrine' | 'dead' | 'won';

export interface Offer { id: string; type: 'relic' | 'tool' | 'heal' | 'oil' | 'maxhp' | 'omen'; cost: number }

export interface RunStats {
  turns: number; kills: number; shoved: number; pitKills: number; braziersLit: number; damageTaken: number;
  ashEarned: number; killedBy: string | null;
}

export interface GameState {
  version: number;
  seed: string;
  rng: number;
  nextId: number;
  phase: Phase;
  vigil: number; // difficulty 0..8
  player: Player;
  enemies: Enemy[];
  floor: Floor;
  offers: Offer[]; // meaningful in boon / path / shrine
  stats: RunStats;
  /** True for the tutorial. It ends in phase 'won'. */
  tutorial: boolean;
  /** Shades carried: one for each keeper (floors 4, 8, 12) that fell while the player's own tile was dark. */
  shades: number;
  /** Set when the Drowned Sun falls: 'dusk' with all three shades, otherwise 'dawn'. */
  ending: 'dawn' | 'dusk' | null;
  /** Index into STATIONS, or null outside that mode. */
  station: number | null;
  /** What a station asks for. Null outside that mode. */
  goal: 'kill' | 'light' | 'stair' | null;
  /** How often ash has bought mending after a floor: each time the price rises. */
  mends?: number;
  /** Relic and tool ids never offered in this run. */
  locked: string[];
}

export interface NewRunOptions { seed: string; lantern: LanternId; vigil?: number; tutorial?: boolean; locked?: string[] }

export type Action =
  | { type: 'move'; dir: Dir }
  | { type: 'face'; dir: Dir }
  | { type: 'shutter' }
  | { type: 'wait' }
  | { type: 'tool'; slot: number; target?: Vec }
  | { type: 'choose'; index: number } // boon / path / shrine; -1 = decline or leave
  ;

/** Emitted in chronological order. Renderer and audio animate from these. */
export type GameEvent =
  | { type: 'playerMove'; from: Vec; to: Vec }
  | { type: 'playerFace'; dir: Dir }
  | { type: 'shutter'; open: boolean }
  | { type: 'strike'; target: number; at: Vec }
  | { type: 'shove'; target: number; from: Vec; to: Vec; result: 'moved' | 'blocked' | 'collide' | 'pit' }
  | { type: 'enemyMove'; id: number; from: Vec; to: Vec }
  | { type: 'enemyWindup'; id: number; tiles: Vec[] }
  | { type: 'enemyStrike'; id: number; tiles: Vec[]; hit: boolean }
  | { type: 'enemyFrozen'; id: number }
  | { type: 'enemyFreed'; id: number }
  | { type: 'enemyHurt'; id: number; hp: number; at: Vec }
  | { type: 'enemyDeath'; id: number; kind: EnemyKind; at: Vec; cause: 'strike' | 'collide' | 'pit' | 'tool' | 'other' }
  | { type: 'enemySpawn'; id: number; kind: EnemyKind; at: Vec }
  | { type: 'enemySpecial'; id: number; name: string; at: Vec }
  | { type: 'playerHurt'; amount: number; hp: number; by: EnemyKind | 'pit' | 'other' }
  | { type: 'playerHeal'; amount: number; hp: number }
  | { type: 'oil'; delta: number }
  | { type: 'lampOut' }
  | { type: 'ash'; delta: number }
  | { type: 'brazier'; id: number; lit: boolean; at: Vec }
  | { type: 'stairsOpen'; at: Vec }
  | { type: 'pickup'; kind: Pickup['kind']; at: Vec }
  | { type: 'tool'; id: string; from: Vec; target?: Vec }
  | { type: 'lightAdded'; at: Vec; radius: number }
  | { type: 'lightExpired'; at: Vec }
  | { type: 'gathering' }
  | { type: 'relicTrigger'; id: string }
  | { type: 'phase'; phase: Phase }
  | { type: 'floorEnter'; index: number; stratum: Stratum; boss: boolean }
  | { type: 'invalid'; reason: string };

export interface StepResult {
  state: GameState; // new object; the input is never mutated
  events: GameEvent[];
  /** False when the action was illegal and no turn passed. state is then the input. */
  ok: boolean;
}

/** Per-tile light. lit decides stone/flesh. fromLantern lets the renderer shape the cone. */
export interface LightMap { lit: boolean[]; fromLantern: boolean[] }

/** Exact result of an action, summarised for the UI. */
export interface Preview {
  ok: boolean;
  /** What the action does at its target. */
  verb: 'move' | 'strike' | 'shove' | 'light' | 'descend' | 'shrine' | 'face' | 'shutter' | 'wait' | 'tool' | 'none';
  light: LightMap; // snapshot after the player's action, before enemies act
  damage: number; // hearts lost this turn
  kills: number[];
  frozen: number[]; // enemies held by the snapshot
  freed: number[]; // enemies that will act
  threatened: Vec[]; // tiles telegraphed after the turn
}

export interface EnemyInfo { kind: EnemyKind; name: string; blurb: string; hp: number; shovable: boolean; opaque: boolean }
export interface RelicInfo { id: string; name: string; text: string; flavour: string; rarity: 'common' | 'rare' | 'cursed' }
export interface ToolInfo { id: string; name: string; text: string; charges: number; targeting: 'none' | 'tile' | 'dir'; range: number }
export interface OmenInfo { id: string; name: string; text: string }
export interface LanternInfo { id: LanternId; name: string; text: string }
/** `id` never changes, wherever the station stands. `solution` solves it in `par` actions. */
export interface StationInfo { id: string; title: string; epigraph: string; goal: string; par: number; solution: readonly Action[] }
export interface VigilInfo { name: string; text: string }
export interface TutorialInfo { title: string; text: string; goal: string }
