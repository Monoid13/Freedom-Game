import { WebGLUnavailableError } from './types';

export type GL = WebGL2RenderingContext;

export function getContext(canvas: HTMLCanvasElement): GL {
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: true,
    powerPreference: 'high-performance', preserveDrawingBuffer: false,
  });
  if (!gl) throw new WebGLUnavailableError();
  return gl;
}

export interface Program {
  readonly id: WebGLProgram;
  /** False while the driver is known to be still at work, so that finish() would hold up the page. */
  ready(): boolean;
  /**
   * Waits for the driver, throws if it refused the shader, and looks up the uniforms. Start every program before
   * finishing the first: drivers compile side by side.
   */
  finish(): void;
  /** Uniform location by name, once finished; null when the shader does not use it. Arrays are looked up without the [0]. */
  u(name: string): WebGLUniformLocation | null;
}

export function program(gl: GL, vs: string, fs: string, attribs: string[] = []): Program {
  const compile = (type: number, src: string): WebGLShader => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, `#version 300 es\nprecision highp float;\nprecision highp int;\n${src}`);
    gl.compileShader(s);
    return s;
  };
  const v = compile(gl.VERTEX_SHADER, vs);
  const f = compile(gl.FRAGMENT_SHADER, fs);
  const id = gl.createProgram()!;
  gl.attachShader(id, v);
  gl.attachShader(id, f);
  attribs.forEach((name, i) => gl.bindAttribLocation(id, i, name));
  gl.linkProgram(id);
  const cache = new Map<string, WebGLUniformLocation | null>();
  let finished = false;
  const finish = (): void => {
    finished = true;
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) {
      const log = `${gl.getShaderInfoLog(v) ?? ''}\n${gl.getShaderInfoLog(f) ?? ''}\n${gl.getProgramInfoLog(id) ?? ''}`;
      throw new Error(`render: shader failed to link\n${log.trim()}`);
    }
    gl.deleteShader(v);
    gl.deleteShader(f);
    // Asked for once, here: each question later would stall until the driver has caught up.
    const n = gl.isContextLost() ? 0 : (gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS) as number);
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(id, i)!.name.replace('[0]', '');
      cache.set(name, gl.getUniformLocation(id, name));
    }
  };
  return {
    id, finish,
    ready: () => {
      const ext = gl.getExtension('KHR_parallel_shader_compile');
      return finished || !ext || gl.isContextLost() || gl.getProgramParameter(id, ext.COMPLETION_STATUS_KHR) !== false;
    },
    u: (name) => {
      // Null would make every uniform call do nothing, without a word.
      if (!finished) throw new Error(`render: ${name} was asked for before the program was finished`);
      return cache.get(name) ?? null;
    },
  };
}

/** Looks at a fence before it is taken as passed all the same, and ms spent on collecting programs in one frame. */
const PATIENCE = 600;
const LINK_MS = 4;

/**
 * Tells when the driver has done all it was told so far. Reading anything back would make the page wait for it; this
 * only looks. A fence cannot pass while a script runs, so whoever asks twice in one task is not kept waiting.
 */
function fence(gl: GL): () => boolean {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  let looks = 0;
  let sameTask = false;
  let passed = !sync;
  return () => {
    if (passed) return true;
    passed = sameTask || ++looks > PATIENCE || gl.getSyncParameter(sync!, gl.SYNC_STATUS) !== gl.UNSIGNALED;
    if (passed) gl.deleteSync(sync);
    sameTask = true;
    queueMicrotask(() => { sameTask = false; });
    return passed;
  };
}

/** Makes programs usable a little at a time: call it once a frame until it says true. */
export function collect(gl: GL, all: readonly Program[]): () => boolean {
  let idle: (() => boolean) | null = null;
  let done = 0;
  return () => {
    if (done === all.length) return true;
    idle ??= fence(gl);
    if (!idle()) return false;
    const until = performance.now() + LINK_MS;
    while (done < all.length && performance.now() <= until) all[done++]!.finish();
    return false;
  };
}

/**
 * Hides a canvas until its first picture is truly finished. Many drivers compile a shader once more when it first
 * draws, and a browser that reads a visible canvas back holds up the whole page for as long as that takes.
 */
export class Curtain {
  private idle: (() => boolean) | null = null;
  constructor(private gl: GL, private canvas: HTMLCanvasElement) { canvas.style.visibility = 'hidden'; }

  /** The first picture is not finished yet. */
  get down(): boolean { return !!this.canvas.style.visibility; }
  /** It has been asked for. */
  get asked(): boolean { return this.idle !== null; }

  /** Before each picture: false while the first one is still being made and no other should be asked for. */
  ready(): boolean {
    if (!this.down || !this.idle) return true;
    if (!this.idle()) return false;
    this.canvas.style.visibility = '';
    return true;
  }

  /** The context was lost and is back. What was asked of the old one will never be answered. */
  restored(): void { if (this.down) this.idle = null; }

  /** After each picture. */
  drawn(): void { this.idle ??= fence(this.gl); }
}

export function texture(gl: GL, filter: number, wrap: number = gl.CLAMP_TO_EDGE): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.LINEAR_MIPMAP_LINEAR ? gl.LINEAR : filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return t;
}

export function uploadCanvas(gl: GL, tex: WebGLTexture, source: HTMLCanvasElement, premultiply: boolean, mips: boolean): void {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  if (mips) gl.generateMipmap(gl.TEXTURE_2D);
}

/**
 * Texture memory with every level cleared. A browser has to do that itself before memory is read or partly written,
 * and Firefox does it slowly, on the processor, with a warning.
 */
export function clearedTexture(gl: GL, w: number, h: number, levels: number, filter: number): WebGLTexture {
  const tex = texture(gl, filter);
  gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, w, h);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.clearColor(0, 0, 0, 0);
  for (let i = 0; i < levels; i++) {
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, i);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fbo);
  return tex;
}

/** For every cell of a grid over a picture: is anything painted there, and is all of it solid? */
export function coverage(source: HTMLCanvasElement, cols: number, rows: number): { some: Uint8Array; all: Uint8Array } {
  const { width: w, height: h } = source;
  const px = new Uint32Array(source.getContext('2d')!.getImageData(0, 0, w, h).data.buffer);
  const some = new Uint8Array(cols * rows);
  const all = new Uint8Array(cols * rows).fill(1);
  // Every second pixel is enough: nothing is painted that fine.
  for (let y = 0; y < h; y += 2) {
    const row = Math.floor((y * rows) / h) * cols;
    for (let x = 0; x < w; x += 2) {
      const a = px[y * w + x]! >>> 24;
      const i = row + Math.floor((x * cols) / w);
      if (a) some[i] = 1;
      if (a < 255) all[i] = 0;
    }
  }
  return { some, all };
}

export interface Target { tex: WebGLTexture; fbo: WebGLFramebuffer; depth?: WebGLRenderbuffer; w: number; h: number }

export interface TargetFormat { internal: number; format: number; type: number; hdr: boolean }

export function pickHdr(gl: GL): TargetFormat {
  const ok = gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float');
  return ok
    ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, hdr: true }
    : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, hdr: false };
}

export function target(gl: GL, w: number, h: number, f: TargetFormat, filter: number = gl.LINEAR, withDepth = false): Target {
  const tex = texture(gl, filter);
  const tw = Math.max(1, Math.floor(w));
  const th = Math.max(1, Math.floor(h));
  gl.texImage2D(gl.TEXTURE_2D, 0, f.internal, tw, th, 0, f.format, f.type, null);
  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const depth = withDepth ? gl.createRenderbuffer()! : undefined;
  if (depth) {
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, tw, th);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
  }
  // Some targets are bound for reading before anything has been drawn into them.
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fbo, depth, w: tw, h: th };
}

export function freeTarget(gl: GL, t: Target | null): void {
  if (!t) return;
  if (t.depth) gl.deleteRenderbuffer(t.depth);
  gl.deleteTexture(t.tex);
  gl.deleteFramebuffer(t.fbo);
}

/** Growable instanced quad batch: one static corner attribute at 0 and packed per-instance floats after it. */
export class QuadBatch {
  readonly data: Float32Array;
  count = 0;
  private uploaded = 0;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buf: WebGLBuffer;
  private readonly corner: WebGLBuffer;

  /** layout: component count of each instance attribute, starting at location 1. */
  constructor(private readonly gl: GL, readonly stride: number, layout: number[], readonly capacity: number) {
    this.data = new Float32Array(stride * capacity);
    this.vao = gl.createVertexArray()!;
    this.buf = gl.createBuffer()!;
    this.corner = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corner);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    let offset = 0;
    layout.forEach((n, i) => {
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribPointer(i + 1, n, gl.FLOAT, false, stride * 4, offset);
      gl.vertexAttribDivisor(i + 1, 1);
      offset += n * 4;
    });
    gl.bindVertexArray(null);
  }

  /** Offset of a fresh instance, or -1 when full. */
  next(): number {
    return this.count < this.capacity ? this.count++ * this.stride : -1;
  }

  /** Send the instances once, even if two passes need them. */
  upload(): void {
    this.uploaded = this.count;
    this.count = 0;
    if (!this.uploaded) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW, 0, this.uploaded * this.stride);
  }

  draw(): void {
    if (!this.uploaded) return;
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.uploaded);
    gl.bindVertexArray(null);
  }

  flush(): void {
    this.upload();
    this.draw();
  }

  dispose(): void {
    this.gl.deleteVertexArray(this.vao);
    this.gl.deleteBuffer(this.buf);
    this.gl.deleteBuffer(this.corner);
  }
}
