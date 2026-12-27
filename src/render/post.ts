/** Glow and grade for the full-screen scenes: a chain of halved pictures, added back up, then the final pass. */
import { type GL, type Program, type Target, type TargetFormat, freeTarget, pickHdr, program, target } from './gl';
import { DOWN_FS, FINAL_FS, POST_VS, UP_FS } from './shaders';

export interface Grade { bloom: number; knee: number; grain: number; vignette: number; fade: number; time: number; shadow: readonly [number, number, number]; light: readonly [number, number, number] }

export class Post {
  readonly hdr: TargetFormat;
  /** Draw the scene in here, scaled by `scale`. */
  main: Target | null = null;
  readonly programs: readonly Program[];
  private readonly down: Program;
  private readonly up: Program;
  private readonly final: Program;
  private mips: Target[] = [];
  private ups: Target[] = [];

  constructor(private readonly gl: GL, private readonly low: boolean) {
    this.hdr = pickHdr(gl);
    this.down = program(gl, POST_VS, DOWN_FS);
    this.up = program(gl, POST_VS, UP_FS);
    this.final = program(gl, POST_VS, FINAL_FS);
    this.programs = [this.down, this.up, this.final];
  }

  /** What colours are multiplied by before they are stored. */
  get scale(): number { return this.hdr.hdr ? 1 : 0.45; }

  resize(w: number, h: number): void {
    const { gl, low } = this;
    this.free();
    this.main = target(gl, w, h, this.hdr);
    let mw = this.main.w;
    let mh = this.main.h;
    for (let i = 0; i < (low ? 3 : 5) && Math.min(mw, mh) > 8; i++) {
      mw = Math.ceil(mw / 2);
      mh = Math.ceil(mh / 2);
      this.mips.push(target(gl, mw, mh, this.hdr));
      this.ups.push(target(gl, mw, mh, this.hdr));
    }
  }

  into(t: Target | null): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, t ? t.w : gl.drawingBufferWidth, t ? t.h : gl.drawingBufferHeight);
  }

  bind(unit: number, t: WebGLTexture | null): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
  }

  /** From `main` to the canvas. `quad` draws a unit square. */
  finish(o: Grade, quad: () => void): void {
    const { gl, down, up, final, mips, ups } = this;
    let src = this.main!;
    gl.useProgram(down.id);
    gl.uniform1i(down.u('uTex'), 0);
    gl.uniform1f(down.u('uHdr'), this.scale);
    mips.forEach((m, i) => {
      this.into(m);
      this.bind(0, src.tex);
      gl.uniform2f(down.u('uStep'), 1 / src.w, 1 / src.h);
      gl.uniform1f(down.u('uKnee'), i ? 0 : o.knee);
      quad();
      src = m;
    });
    gl.useProgram(up.id);
    gl.uniform1i(up.u('uTex'), 0);
    gl.uniform1i(up.u('uBase'), 1);
    gl.uniform1f(up.u('uMix'), 0.9);
    for (let i = mips.length - 2; i >= 0; i--) {
      this.into(ups[i]!);
      this.bind(0, src.tex);
      this.bind(1, mips[i]!.tex);
      gl.uniform2f(up.u('uStep'), 1 / src.w, 1 / src.h);
      quad();
      src = ups[i]!;
    }
    this.into(null);
    gl.useProgram(final.id);
    this.bind(0, this.main!.tex);
    this.bind(1, src.tex);
    gl.uniform1i(final.u('uTex'), 0);
    gl.uniform1i(final.u('uBloom'), 1);
    gl.uniform1f(final.u('uHdr'), this.scale);
    gl.uniform1f(final.u('uBloomAmt'), o.bloom);
    gl.uniform1f(final.u('uTime'), o.time);
    gl.uniform1f(final.u('uGrain'), o.grain);
    gl.uniform1f(final.u('uVignette'), o.vignette);
    gl.uniform1f(final.u('uFade'), o.fade);
    gl.uniform3f(final.u('uFlash'), 0, 0, 0);
    gl.uniform3f(final.u('uShadowTint'), ...o.shadow);
    gl.uniform3f(final.u('uLightTint'), ...o.light);
    quad();
    // The next frame is drawn into `main`: it must not still be bound for reading.
    this.bind(1, null);
    this.bind(0, null);
  }

  private free(): void {
    for (const t of [this.main, ...this.mips, ...this.ups]) freeTarget(this.gl, t);
    this.main = null;
    this.mips = [];
    this.ups = [];
  }

  dispose(): void {
    this.free();
    for (const p of this.programs) this.gl.deleteProgram(p.id);
  }
}
