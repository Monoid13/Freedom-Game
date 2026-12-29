import type { Floor } from '../core/index';
import { FACE } from './art/board';
import type { GL } from './gl';
import { hash2 } from './noise';

type Point = readonly [number, number, number];
const UP: Point = [0, 0, 1];
const STRIDE = 9; // xyz, atlas coordinates in tiles, normal, stone tone (zero samples the atlas)

/** One static mesh per floor. The two views share the same painted atlas. */
export function masonry(f: Floor, flat: boolean): Float32Array {
  const { width: w, height: h, tiles } = f;
  const data: number[] = [];
  function quad(a: Point, b: Point, c: Point, d: Point, n: Point, tone = 0,
    u = a[0], v = a[1], right = c[0], bottom = c[1]): void {
    const put = (p: Point, x: number, y: number): void => { data.push(...p, x, y, ...n, tone); };
    put(a, u, v); put(b, right, v); put(c, right, bottom);
    put(a, u, v); put(c, right, bottom); put(d, u, bottom);
  }
  function slab(l: number, t: number, r: number, b: number, z = 0, tone = 0, end = b): void {
    quad([l,t,z], [r,t,z], [r,b,z], [l,b,z], UP, tone, l,t,r,end);
  }
  // Four bands outside the floor let the painted surround run beneath the architecture.
  if (flat) slab(-50,-50,w+50,h+50);
  else {
    slab(-50,-50,w+50,0); slab(-50,h,w+50,h+50);
    slab(-50,0,0,h); slab(w,0,w+50,h);
  }
  /** Stack rings of cut stone. Sloping shoulders and bands of brass catch the lantern. */
  function column(x: number, y: number, height: number, radius: number): void {
    const ring: Point[] = [
      [0,1,0.28], [0.09,1,0.55], [0.16,0.78,0.31], [0.21,0.78,0.75],
      [0.25,0.65,0.5], [0.72,0.57,0.5], [0.76,0.7,0.79], [0.8,0.7,0.34],
      [0.9,0.97,0.56], [0.97,0.97,0.42], [1,0.84,0.76], [1,0.67,0.24], [1,0,0.49],
    ];
    const count = 12, arc = Math.PI * 2 / count;
    const pos = ([z,r]: Point, a: number): Point => [x + radius*r*Math.cos(a), y + radius*r*Math.sin(a), z*height];
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1]!, b = ring[i]!;
      const slope = Math.atan2((a[1] - b[1]) * radius, (b[0] - a[0]) * height);
      for (let j = 0; j < count; j++) {
        const lo = (j - 0.5) * arc, hi = (j + 0.5) * arc;
        const n: Point = [Math.cos(j * arc)*Math.cos(slope), Math.sin(j * arc)*Math.cos(slope), Math.sin(slope)];
        const fluting = i === 5 && j % 2 ? 0.78 : 1;
        quad(pos(b,lo), pos(b,hi), pos(a,hi), pos(a,lo), n, b[2] * fluting);
      }
    }
  }
  /** A pointed arch springs from each pair of shafts on the north wall. */
  function arcade(x: number): void {
    const spring = 0.91;
    for (const side of [-1, 1]) {
      const point = (t: number, y: number, rise: number): Point =>
        [x + side * (1 - t * t), y, spring + 0.91 * t + rise];
      for (let j = 0; j < 6; j++) {
        const a = j / 6, b = (j + 1) / 6;
        const n = Math.atan2(0.91, a + b);
        quad(point(a,1.08,0.13), point(b,1.08,0.13), point(b,1.08,0), point(a,1.08,0), [0,1,0], j % 2 ? 0.59 : 0.49);
        quad(point(a,1,0.13), point(b,1,0.13), point(b,1.08,0.13), point(a,1.08,0.13), [side*Math.sin(n),0,Math.cos(n)], 0.72);
        quad(point(a,1,0), point(b,1,0), point(b,1.08,0), point(a,1.08,0), [0,1,0], 0.23);
      }
    }
  }
  for (let y = 0; !flat && y < h; y++) for (let x = 0; x < w; x++) {
    const i = y*w + x, t = tiles[i], r = x+1, b = y+1;
    if (t === 'wall') {
      // A high north arcade, buttressed aisles and cutaway interior walls. The front parapet stays below the last row.
      const aisle = x === 0 || r === w;
      const z = y === 0 ? 1.85 : b === h ? 0.075 : aisle ? 0.92 : 0.5;
      const face = b < h && tiles[i+w] !== 'wall';
      const end = face ? b - FACE : b;
      slab(x,y,r,b,z,0,end);
      quad([x,b,z],[r,b,z],[r,b,0],[x,b,0],[0,1,0],face ? 0 : 0.29,x,end,r,b);
      quad([x,y,z],[x,b,z],[x,b,0],[x,y,0],[-1,0,0],0.42);
      quad([r,y,z],[r,b,z],[r,b,0],[r,y,0],[1,0,0],0.42);
      if (y === 0) {
        if (x % 2 === 0) column(x + 0.5, 1.01, 1.19, 0.21);
        else if (r < w) arcade(x + 0.5);
      } else if (aisle && y % 2 === 0 && b < h) {
        column(x + (x ? 0.24 : 0.76), y + 0.5, 1.96, 0.32);
      }
    } else if (t === 'pit') {
      // The far lip and shaft share the original broken-brick texture. Adjoining pits open into one another.
      const depth = -0.83;
      const far = tiles[i-w] !== 'pit';
      const near = tiles[i+w] !== 'pit';
      const left = tiles[i-1] !== 'pit', right = tiles[i+1] !== 'pit';
      const l = x + (left ? 0.08 : 0), u = r - (right ? 0.08 : 0);
      if (far) slab(x,y,r,y+0.08);
      if (near) slab(x,b-0.08,r,b);
      const back = y + (far ? 0.08 : 0), front = b - (near ? 0.08 : 0);
      if (left) slab(x,back,l,front);
      if (right) slab(u,back,r,front);
      if (far) quad([l,back,0],[u,back,0],[u,back,depth],[l,back,depth],[0,1,0],0,l,back,u,y+0.64);
      if (left) quad([l,back,0],[l,front,0],[l,front,depth],[l,back,depth],[1,0,0],0.18);
      if (right) quad([u,back,0],[u,front,0],[u,front,depth],[u,back,depth],[-1,0,0],0.18);
      slab(l,back,u,front,depth);
    } else {
      slab(x,y,r,b);
      if (t === 'pillar') column(x+0.5, y+0.5, 1.4 + hash2(x,y)*0.15, 0.43);
    }
  }
  return new Float32Array(data);
}

/** Reused across floors. Only the board pass needs depth, all signals and figures go over it. */
export class Masonry {
  private vao: WebGLVertexArrayObject;
  private buffer: WebGLBuffer;
  private count = 0;

  constructor(private gl: GL) {
    this.vao = gl.createVertexArray()!;
    this.buffer = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    let offset = 0;
    for (const [i, n] of [3,2,3,1].entries()) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, offset);
      offset += n * 4;
    }
    gl.bindVertexArray(null);
  }

  upload(f: Floor, flat: boolean): void {
    const d = masonry(f, flat), gl = this.gl;
    this.count = d.length / STRIDE;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
  }

  draw(): void {
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
  }

  dispose(): void {
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteVertexArray(this.vao);
  }
}
