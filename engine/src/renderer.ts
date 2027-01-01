/** WebGL2 の描画：パーツごとのテクスチャ付きメッシュ、柔らかい切り抜き、前髪の影、ワイヤーフレーム。 */
import type { Params, Rig, RigPart } from './types.ts';
import type { Chain } from './physics.ts';
import { drawSheet, SHEET, type Batch } from './effects.ts';
import { bodyPoint, deformPoint, liveOpacity, makePose } from './deform.ts';
import { ramp, smooth } from './math.ts';

const VERT = `#version 300 es
in vec2 a_pos; in vec2 a_uv;
uniform vec4 u_view; // 拡大 x、拡大 y、移動 x、移動 y：キャンバスピクセル → クリップ空間
out vec2 v_uv;
void main() { v_uv = a_uv; gl_Position = vec4(a_pos * u_view.xy + u_view.zw, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex; uniform sampler2D u_mask;
uniform vec2 u_size; uniform float u_opacity; uniform bool u_clip; uniform vec4 u_tint;
out vec4 color;
void main() {
  vec4 c = texture(u_tex, v_uv);           // 乗算済みアルファ
  c = mix(c, vec4(u_tint.rgb * c.a, c.a), u_tint.a);
  float m = u_clip ? texture(u_mask, gl_FragCoord.xy / u_size).r : 1.0;
  color = c * (u_opacity * m);
}`;

const LINE_FRAG = `#version 300 es
precision highp float; in vec2 v_uv; uniform vec4 u_tint; out vec4 color;
void main() { color = vec4(u_tint.rgb * u_tint.a, u_tint.a) + v_uv.x * 0.0; }`;

/** 頂点ごとに色と濃さを持つ三角形。残像と軌跡と火花を、体と同じ描き方で重ねる。 */
const PAINT_VERT = `#version 300 es
in vec2 a_pos; in vec2 a_uv; in vec4 a_color;
uniform vec4 u_view;
out vec2 v_uv; out vec4 v_color;
void main() { v_uv = a_uv; v_color = vec4(a_color.rgb * a_color.a, a_color.a); gl_Position = vec4(a_pos * u_view.xy + u_view.zw, 0.0, 1.0); }`;

const PAINT_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv; in vec4 v_color;
uniform sampler2D u_tex;
out vec4 color;
void main() { color = texture(u_tex, v_uv) * v_color; }`;

const DEFAULT_MESH: Partial<Record<RigPart['role'], [number, number]>> = {
  back_hair: [14, 22], body: [16, 32], arm: [8, 18], face: [14, 14], hair_front: [16, 12],
  hair_side: [6, 20], lash_upper: [12, 3], lash_lower: [10, 2], eye_white: [10, 8], iris: [6, 6],
  mouth_line: [10, 2], mouth_inside: [10, 6], brow: [8, 2], skirt: [14, 10], tail: [8, 20],
  cloth: [26, 34], forearm: [10, 22],
};

export interface View { zoom: number; panX: number; panY: number }

interface Mesh {
  part: RigPart;
  opacity: number;
  rest: Float32Array;
  live: Float32Array;
  vao: WebGLVertexArrayObject;
  lineVao: WebGLVertexArrayObject;
  positions: WebGLBuffer;
  count: number;
  lineCount: number;
  texture: WebGLTexture;
}
interface Mask { texture: WebGLTexture; frame: WebGLFramebuffer }

/** cols x rows の格子の三角形と、重複のない辺。テスト用に公開。 */
export function gridIndices(cols: number, rows: number): { triangles: number[]; edges: number[] } {
  const triangles: number[] = [], edges: number[] = [];
  const at = (c: number, r: number) => r * (cols + 1) + c;
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    if (c < cols) edges.push(at(c, r), at(c + 1, r));
    if (r < rows) edges.push(at(c, r), at(c, r + 1));
    if (c < cols && r < rows) {
      triangles.push(at(c, r), at(c + 1, r), at(c, r + 1), at(c + 1, r), at(c + 1, r + 1), at(c, r + 1));
    }
  }
  return { triangles, edges };
}

export class Renderer {
  wireframe = false;
  readonly hidden = new Set<string>();
  /** 現在の腕ポーズ。他のポーズのパーツは描かない。 */
  pose = '';
  /** 腕の移動中は 0 が待機、1 が指定ポーズ。 */
  armProgress = 1;
  /** 全身の不透明度。 */
  opacity = 1;
  /** 映す範囲：キャンバスピクセルでの x、y、幅、高さ。 */
  frame: [number, number, number, number];
  /** ページのレイアウトではなく、このピクセルサイズで描く。 */
  fixed: [number, number] | null = null;
  private readonly gl: WebGL2RenderingContext;
  readonly canvas: HTMLCanvasElement;
  private readonly cover: WebGLVertexArrayObject;
  private readonly rig: Rig;
  private readonly main: WebGLProgram;
  private readonly lines: WebGLProgram;
  private readonly meshes: Mesh[] = [];
  private readonly byId = new Map<string, Mesh>();
  private readonly masks = new Map<string, Mask>();
  /** 格闘キャラクターを描くときだけ作る。 */
  private brush: { program: WebGLProgram; vao: WebGLVertexArrayObject; points: WebGLBuffer; index: WebGLBuffer; lines: WebGLVertexArrayObject; edges: WebGLBuffer; fx: WebGLTexture } | undefined;
  private readonly uniforms = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private viewVec: [number, number, number, number] = [1, 1, 0, 0];
  private maskW = 0;
  private maskH = 0;

  constructor(canvas: HTMLCanvasElement, rig: Rig, images: Map<string, TexImageSource>) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This browser has no WebGL2.');
    this.gl = gl;
    this.canvas = canvas;
    this.rig = rig;
    this.frame = [0, 0, ...rig.canvas];
    this.main = this.link(VERT, FRAG);
    this.lines = this.link(VERT, LINE_FRAG);
    this.cover = gl.createVertexArray()!;
    gl.bindVertexArray(this.cover);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const part of rig.parts) {
      const image = images.get(part.id);
      if (!image) throw new Error(`No image for part "${part.id}"`);
      const mesh = this.buildMesh(part, image);
      this.meshes.push(mesh);
      this.byId.set(part.id, mesh);
    }
    for (const part of rig.parts) {
      if (part.clip && !this.byId.has(part.clip)) throw new Error(`Part "${part.id}" clips to missing part "${part.clip}"`);
    }
  }

  private link(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const program = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader error');
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'a_pos');
    gl.bindAttribLocation(program, 1, 'a_uv');
    gl.bindAttribLocation(program, 2, 'a_color');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link error');
    this.uniforms.set(program, new Map());
    return program;
  }

  private at(program: WebGLProgram, name: string): WebGLUniformLocation | null {
    const known = this.uniforms.get(program)!;
    if (!known.has(name)) known.set(name, this.gl.getUniformLocation(program, name));
    return known.get(name)!;
  }

  private buildMesh(part: RigPart, image: TexImageSource): Mesh {
    const gl = this.gl;
    const [cols, rows] = part.mesh ?? DEFAULT_MESH[part.role] ?? [8, 8];
    const [x, y, w, h] = part.rect;
    const rest = new Float32Array((cols + 1) * (rows + 1) * 2);
    const uv = new Float32Array(rest.length);
    let i = 0;
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++, i += 2) {
      rest[i] = x + (w * c) / cols;
      rest[i + 1] = y + (h * r) / rows;
      uv[i] = c / cols;
      uv[i + 1] = r / rows;
    }
    const { triangles, edges } = gridIndices(cols, rows);
    const positions = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, positions);
    gl.bufferData(gl.ARRAY_BUFFER, rest, gl.DYNAMIC_DRAW);
    const uvs = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, uvs);
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    const vaoFor = (list: number[]): WebGLVertexArrayObject => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, positions);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, uvs);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(list), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return vao;
    };
    const vao = vaoFor(triangles), lineVao = vaoFor(edges);

    const texture = this.upload(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image));
    return { part, opacity: 1, rest, live: rest.slice(), vao, lineVao, positions, count: triangles.length, lineCount: edges.length, texture };
  }

  private upload(fill: () => void): WebGLTexture {
    const gl = this.gl;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    fill();
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  private makeBrush(): NonNullable<Renderer['brush']> {
    const gl = this.gl, points = gl.createBuffer()!;
    const vaoFor = (index: WebGLBuffer): WebGLVertexArrayObject => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, points);
      for (const [at, size, offset] of [[0, 2, 0], [1, 2, 8], [2, 4, 16]]) {
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, size, gl.FLOAT, false, 32, offset);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
      gl.bindVertexArray(null);
      return vao;
    };
    const index = gl.createBuffer()!, edges = gl.createBuffer()!, alpha = drawSheet(), light = new Uint8Array(alpha.length * 4).fill(255);
    alpha.forEach((a, i) => { light[i * 4 + 3] = a; });
    return {
      program: this.link(PAINT_VERT, PAINT_FRAG), points, index, edges, vao: vaoFor(index), lines: vaoFor(edges),
      fx: this.upload(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SHEET, SHEET, 0, gl.RGBA, gl.UNSIGNED_BYTE, light)),
    };
  }

  /** 格闘キャラクターの束を、並んでいる順に描く。`place` は体の座標の原点（キャンバスピクセル）と、前の向き。 */
  paint(batches: readonly Batch[], place: readonly [x: number, y: number, sign: number], view: View): void {
    const gl = this.gl;
    this.resize(view);
    const brush = (this.brush ??= this.makeBrush());
    const vertices = new Float32Array(batches.reduce((n, b) => n + b.xy.length * 4, 0));
    const index = new Uint16Array(batches.reduce((n, b) => n + b.index.length, 0));
    let v = 0, i = 0;
    const runs = batches.map((b) => {
      const start = i;
      for (const k of b.index) index[i++] = v + k;
      for (let k = 0; k < b.xy.length / 2; k++, v++) {
        vertices.set([b.xy[k * 2], b.xy[k * 2 + 1], b.uv[k * 2], b.uv[k * 2 + 1], b.rgba[k * 4], b.rgba[k * 4 + 1], b.rgba[k * 4 + 2], b.rgba[k * 4 + 3]], v * 8);
      }
      return [start, i - start] as const;
    });
    const [sx, sy, ox, oy] = this.viewVec, [x, y, sign] = place;
    const at = [sx * sign, -sy, ox + x * sx, oy + y * sy] as const;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(brush.program);
    gl.uniform4f(this.at(brush.program, 'u_view'), ...at);
    gl.uniform1i(this.at(brush.program, 'u_tex'), 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(brush.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, brush.points);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.DYNAMIC_DRAW);
    batches.forEach((b, n) => {
      gl.bindTexture(gl.TEXTURE_2D, b.id === 'fx' ? brush.fx : this.byId.get(b.id)!.texture);
      gl.drawElements(gl.TRIANGLES, runs[n][1], gl.UNSIGNED_SHORT, runs[n][0] * 2);
    });
    if (this.wireframe) {
      const edges: number[] = [];
      batches.forEach((b, n) => {
        if (b.id !== 'fx') for (let k = runs[n][0]; k < runs[n][0] + runs[n][1]; k += 3) edges.push(index[k], index[k + 1], index[k + 1], index[k + 2], index[k + 2], index[k]);
      });
      gl.useProgram(this.lines);
      gl.uniform4f(this.at(this.lines, 'u_view'), ...at);
      gl.uniform4f(this.at(this.lines, 'u_tint'), 0.1, 0.5, 0.95, 0.4);
      gl.bindVertexArray(brush.lines);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(edges), gl.DYNAMIC_DRAW);
      gl.drawElements(gl.LINES, edges.length, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(null);
  }

  /** リグ上のキャンバスピクセル → ページの CSS ピクセル、およびその逆。 */
  toRig(cssX: number, cssY: number): [number, number] {
    const [sx, sy, ox, oy] = this.viewVec;
    const box = this.canvas.getBoundingClientRect();
    const cx = (cssX / box.width) * 2 - 1, cy = 1 - (cssY / box.height) * 2;
    return [(cx - ox) / sx, (cy - oy) / sy];
  }

  private resize(view: View): void {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const w = this.fixed ? this.fixed[0] : Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const h = this.fixed ? this.fixed[1] : Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const [x, y, cw, ch] = this.frame;
    const fit = Math.min(w / cw, h / ch) * view.zoom;
    this.viewVec = [
      (2 * fit) / w, (-2 * fit) / h,
      (-fit * (cw + 2 * x)) / w + view.panX * 2, (fit * (ch + 2 * y)) / h - view.panY * 2,
    ];
  }

  private mask(id: string): Mask {
    const gl = this.gl;
    let mask = this.masks.get(id);
    if (!mask) {
      mask = { texture: gl.createTexture()!, frame: gl.createFramebuffer()! };
      this.masks.set(id, mask);
      gl.bindTexture(gl.TEXTURE_2D, mask.texture);
      // 切り抜きにはアルファだけあればよい。白で描いた乗算済みの赤成分を使う。
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, this.maskW, this.maskH);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, mask.frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mask.texture, 0);
    }
    return mask;
  }

  private draw(mesh: Mesh, opacity: number, clip?: string, tint: readonly number[] = [0, 0, 0, 0], dx = 0, dy = 0): void {
    const gl = this.gl;
    const [sx, sy, ox, oy] = this.viewVec;
    gl.uniform4f(this.at(this.main, 'u_view'), sx, sy, ox + dx * sx, oy + dy * sy);
    gl.uniform1f(this.at(this.main, 'u_opacity'), opacity);
    gl.uniform4f(this.at(this.main, 'u_tint'), tint[0], tint[1], tint[2], tint[3]);
    const mask = clip ? this.masks.get(clip) : undefined;
    gl.uniform1i(this.at(this.main, 'u_clip'), mask ? 1 : 0);
    if (mask) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, mask.texture);
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.bindTexture(gl.TEXTURE_2D, mesh.texture);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  render(params: Params, chains: Map<string, Chain>, view: View): void {
    const gl = this.gl, rig = this.rig;
    this.resize(view);
    const pose = makePose(params);
    const neckBase = bodyPoint(rig, pose, ...rig.anchors.neck);
    const home = rig.poses?.[0] ?? '';
    const wave = this.pose === 'wave';
    const progress = smooth(this.armProgress);
    const activePose = this.armProgress < (wave ? 0.12 : 0.5) ? home : this.pose;
    const fold = wave ? 1 - progress : 0;
    let shift = 0;
    if (this.pose === 'hold' && this.armProgress < 1) {
      const rest = this.byId.get('hands@' + home)?.part.rect, hold = this.byId.get('hands@hold')?.part.rect;
      if (rest && hold) {
        const rise = rest[1] + rest[3] * 0.5 - hold[1] - hold[3] * 0.5;
        shift = rise * ((activePose === home ? 0 : 1) - progress);
      }
    }

    // 表示中のパーツが使うマスクだけを作る。非表示のパーツもマスクや影には必要になる。
    const shown: Mesh[] = [], bangs: Mesh[] = [];
    const needed = new Set<string>();
    let face: Mesh | undefined;
    for (const mesh of this.meshes) {
      const part = mesh.part;
      if (this.hidden.has(part.id) || (part.pose && !part.pose.includes(activePose))) continue;
      mesh.opacity = liveOpacity(part, params);
      if (part.role === 'prop' && part.pose) mesh.opacity *= ramp(0.5, 0.88, this.armProgress);
      if (part.role === 'hair_front') bangs.push(mesh);
      if (part.role === 'face' && !face) face = mesh;
      if (part.clip && mesh.opacity > 0) needed.add(part.clip);
      // 腕を下ろす区間では、ひじの切り口を袖の奥に隠す。
      const cuff = fold > 0.5 && part.role === 'forearm'
        ? shown.findIndex((m) => m.part.side === part.side && m.part.id.startsWith('sleeve_')) : -1;
      if (cuff < 0) shown.push(mesh);
      else shown.splice(cuff, 0, mesh);
    }
    if (face && bangs.length) needed.add(face.part.id);
    const update = (mesh: Mesh) => {
      const chain = mesh.part.chain ? chains.get(mesh.part.chain) : undefined;
      const move = shift && (mesh.part.id.startsWith('hands') || mesh.part.role === 'prop') ? shift : 0;
      for (let i = 0; i < mesh.rest.length; i += 2) {
        const at = deformPoint(rig, mesh.part, params, pose, chain, mesh.rest[i], mesh.rest[i + 1], neckBase, fold, move);
        mesh.live[i] = at[0];
        mesh.live[i + 1] = at[1];
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.positions);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.live);
    };
    for (const mesh of shown) {
      if (needed.has(mesh.part.id)) continue;
      if (mesh.opacity > 0 || this.wireframe || mesh.part.role === 'hair_front') update(mesh);
    }

    // マスクはステンシルではなくテクスチャなので、切り抜いた縁もなめらかなまま。
    if (this.maskW !== this.canvas.width || this.maskH !== this.canvas.height) {
      for (const m of this.masks.values()) { gl.deleteTexture(m.texture); gl.deleteFramebuffer(m.frame); }
      this.masks.clear();
      this.maskW = this.canvas.width;
      this.maskH = this.canvas.height;
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.useProgram(this.main);
    gl.uniform2f(this.at(this.main, 'u_size'), this.canvas.width, this.canvas.height);
    gl.uniform1i(this.at(this.main, 'u_tex'), 0);
    gl.uniform1i(this.at(this.main, 'u_mask'), 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    for (const id of needed) {
      const mesh = this.byId.get(id)!;
      update(mesh);
      const target = this.mask(id);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.draw(mesh, 1, undefined, [1, 1, 1, 1]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const lastBangs = bangs[bangs.length - 1];
    const r = rig.anchors.head.radius;
    for (const mesh of shown) {
      if (mesh.opacity > 0.003) this.draw(mesh, mesh.opacity, mesh.part.clip);
      if (mesh === face) {
        // 前髪が肌に柔らかい影を落とす。頭が回ると影もずれる。
        for (const hair of bangs) {
          this.draw(hair, 0.2, face.part.id, [0.8, 0.36, 0.3, 1], -pose.sinX * r[0] * 0.08, r[1] * (0.055 - pose.sinY * 0.05));
        }
      }
      if (mesh === lastBangs) {
        for (const under of shown) {
          const through = under.part.showThrough ?? 0;
          if (through > 0 && under.opacity > 0) this.draw(under, through * under.opacity, under.part.clip);
        }
      }
    }

    if (this.opacity < 1) {
      // 完成した絵全体を薄くする。パーツごとに薄くすると、下のレイヤーが透けてしまう。
      gl.useProgram(this.lines);
      gl.uniform4f(this.at(this.lines, 'u_view'), 1, 1, 0, 0);
      gl.blendColor(0, 0, 0, Math.max(0, this.opacity));
      gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA);
      gl.bindVertexArray(this.cover);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    if (this.wireframe) {
      gl.useProgram(this.lines);
      gl.uniform4f(this.at(this.lines, 'u_view'), ...this.viewVec);
      gl.uniform4f(this.at(this.lines, 'u_tint'), 0.1, 0.5, 0.95, 0.4);
      for (const mesh of shown) {
        gl.bindVertexArray(mesh.lineVao);
        gl.drawElements(gl.LINES, mesh.lineCount, gl.UNSIGNED_SHORT, 0);
      }
    }
    gl.bindVertexArray(null);
  }
}
