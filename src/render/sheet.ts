/** The sprite sheet on the GPU, painted a few milliseconds at a time so that no frame ever waits for all of it. */
import { type Frame, type Painted, type Plan, paintCell, planSheet } from './art/atlas';
import { clearedTexture, type GL } from './gl';

/** Sprites painted ahead of time behind the title, waiting for a renderer to pick them up. */
const larder = { plan: null as Plan | null, cells: new Map<string, Painted>(), open: true };

/** Paint ahead for about `ms`. Does nothing once a renderer has its whole sheet, or when everything is painted. */
export function paintAhead(scale: number, ms: number): void {
  if (!larder.open) return;
  if (larder.plan?.scale !== scale) { larder.plan = planSheet(scale); larder.cells.clear(); }
  const end = performance.now() + ms;
  for (const [key, slot] of larder.plan.slots) {
    if (larder.cells.has(key)) continue;
    larder.cells.set(key, paintCell(slot));
    if (performance.now() >= end) return;
  }
}

export class Sheet {
  readonly albedo: WebGLTexture;
  readonly emissive: WebGLTexture;
  private readonly plan: Plan;
  private readonly todo: Set<string>;
  private stale = false;
  /** Painted since the smaller levels were last made, so they show nothing of these yet. */
  private readonly raw = new Set<string>();
  private missed = false;

  constructor(private readonly gl: GL, scale: number) {
    // Anything painted ahead at this size or finer is used as it is.
    this.plan = larder.plan && larder.plan.scale >= scale && larder.cells.size ? larder.plan : planSheet(scale);
    this.todo = new Set(this.plan.slots.keys());
    const { w, h } = this.plan;
    const levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
    this.albedo = clearedTexture(gl, w, h, levels, gl.LINEAR_MIPMAP_LINEAR);
    this.emissive = clearedTexture(gl, w, h, levels, gl.LINEAR_MIPMAP_LINEAR);
  }

  get scale(): number { return this.plan.scale; }
  get complete(): boolean { return this.todo.size === 0 && !this.stale; }

  private add(key: string): void {
    const { gl } = this;
    const slot = this.plan.slots.get(key)!;
    const own = larder.plan === this.plan ? larder.cells.get(key) : undefined;
    const art = own ?? paintCell(slot);
    if (own) larder.cells.delete(key);
    this.todo.delete(key);
    this.stale = true;
    this.raw.add(key);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const [tex, src] of [[this.albedo, art.albedo], [this.emissive, art.emissive]] as const) {
      if (!src) continue;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, slot.x, slot.y, gl.RGBA, gl.UNSIGNED_BYTE, src);
      // Give the memory back now instead of when the collector gets to it.
      src.width = src.height = 0;
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  private finishMips(): void {
    const { gl } = this;
    this.stale = this.missed = false;
    this.raw.clear();
    for (const tex of [this.albedo, this.emissive]) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
  }

  /** Paint for about `ms`, the wanted sprites first. True once all of those can be drawn. */
  work(wanted: Iterable<string>, ms: number): boolean {
    const end = performance.now() + ms;
    for (const key of wanted) {
      if (!this.todo.has(key)) continue;
      if (performance.now() >= end) return false;
      this.add(key);
    }
    if (this.stale) this.finishMips();
    return true;
  }

  /** Fill in the rest while nothing else is going on. */
  idle(ms: number): void {
    if (this.complete) return;
    const end = performance.now() + ms;
    for (const key of this.todo) {
      if (performance.now() >= end) return;
      this.add(key);
    }
    this.finishMips();
    larder.open = false;
    larder.cells.clear();
    larder.plan = null;
  }

  /** The frame of a sprite; one that nobody foresaw is painted on the spot. Call `settle` before drawing. */
  frame(key: string): Frame {
    if (this.todo.has(key)) this.add(key);
    if (this.raw.has(key)) this.missed = true;
    return this.plan.slots.get(key)!.frame;
  }

  /** Makes the smaller levels, once for all the sprites that were asked for before they had any. */
  settle(): void { if (this.missed) this.finishMips(); }

  dispose(): void {
    this.gl.deleteTexture(this.albedo);
    this.gl.deleteTexture(this.emissive);
    larder.open = true;
  }
}
