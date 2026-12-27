/** Public API of the simulation. Other folders import only from here. */
import type {
  Action, EnemyInfo, EnemyKind, GameState, LanternId, LanternInfo, LightMap, NewRunOptions, OmenInfo, Preview,
  RelicInfo, StepResult, ToolInfo, Vec,
} from './types';

export type * from './types';

const todo = (name: string): never => { throw new Error(`core: ${name} is not implemented yet`); };

export const newRun = (_options: NewRunOptions): StepResult => todo('newRun');
export const step = (_state: GameState, _action: Action): StepResult => todo('step');
export const legalActions = (_state: GameState): Action[] => todo('legalActions');
export const previewAction = (_state: GameState, _action: Action): Preview => todo('previewAction');
export const computeLight = (_state: GameState): LightMap => todo('computeLight');
/** Every tile that a wind-up in progress will strike. */
export const threatenedTiles = (_state: GameState): Vec[] => todo('threatenedTiles');
/** Valid target tiles for a tool slot. */
export const toolTargets = (_state: GameState, _slot: number): Vec[] => todo('toolTargets');

export const ENEMIES = {} as Record<EnemyKind, EnemyInfo>;
export const RELICS = {} as Record<string, RelicInfo>;
export const TOOLS = {} as Record<string, ToolInfo>;
export const OMENS = {} as Record<string, OmenInfo>;
export const LANTERNS = {} as Record<LanternId, LanternInfo>;
