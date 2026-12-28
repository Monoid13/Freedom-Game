/** localStorage that never throws: private windows, full disks and blocked cookies all fall back to memory. */
export interface Store {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
  /** False when nothing will survive a reload. */
  readonly durable: boolean;
}

export const memoryStore = (): Store => {
  const map = new Map<string, string>();
  return {
    durable: false,
    get: (k) => map.get(k) ?? null,
    set: (k, v) => void map.set(k, v),
    remove: (k) => void map.delete(k),
  };
};

export function openStore(raw: () => Storage): Store {
  let native: Storage;
  let durable = true;
  try {
    native = raw();
    native.getItem('vesperstone.probe');
  } catch {
    return memoryStore();
  }
  // A disk that is full takes nothing new, but what is on it can still be read.
  try {
    native.setItem('vesperstone.probe', '1');
    native.removeItem('vesperstone.probe');
  } catch { durable = false; }
  // A write that fails (quota) keeps the newest value in memory, so the session itself stays consistent.
  const shadow = new Map<string, string>();
  return {
    get durable() { return durable; },
    get(key) {
      const held = shadow.get(key);
      if (held !== undefined) return held;
      try { return native.getItem(key); } catch { return null; }
    },
    set(key, value) {
      try {
        native.setItem(key, value);
        shadow.delete(key);
        durable = !shadow.size;
      } catch {
        shadow.set(key, value);
        durable = false;
      }
    },
    remove(key) {
      shadow.delete(key);
      try { native.removeItem(key); } catch { /* nothing stored, nothing to remove */ }
    },
  };
}

/** Parse JSON without trusting it. */
export function parse(text: string | null): unknown {
  if (text === null) return undefined;
  try { return JSON.parse(text) as unknown; } catch { return undefined; }
}

export type Dict = Record<string, unknown>;
export const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);
export const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
export const num = (v: unknown, fallback: number, min = -Infinity, max = Infinity): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
export const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
export const strings = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : []);
export const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;
export const counts = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (isDict(v)) for (const [k, n] of Object.entries(v)) if (typeof n === 'number' && Number.isFinite(n) && n >= 0) out[k] = Math.floor(n);
  return out;
};
