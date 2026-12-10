// WebGL2-Renderer: ein Programm je Look (bei Bedarf übersetzt), Vollbild-Dreieck.
import { COMMON, LOOKS, PARAMS } from './looks.js';

const VERT = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;

const UNIFORMS = ['u_res', 'u_phase', 'u_seed', 'u_col', 'u_ncol', 'u_finish', 'u_famount', 'u_text', 'u_hastext',
  ...PARAMS.map((p) => 'u_' + p.key)];

export function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

export class Renderer {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: !!opts.preserve });
    if (!gl) throw new Error('Dieser Browser kann kein WebGL2.');
    this.gl = gl;
    this.programs = new Map();
    this.vao = gl.createVertexArray();
    this.textTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.textTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.hasText = false;
    this.textKey = '';
  }

  program(lookId) {
    if (this.programs.has(lookId)) return this.programs.get(lookId);
    const look = LOOKS.find((l) => l.id === lookId) || LOOKS[0];
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Shader ${look.id}: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, COMMON + look.body));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`Programm ${look.id}: ${gl.getProgramInfoLog(prog)}`);
    const loc = {};
    for (const u of UNIFORMS) loc[u] = gl.getUniformLocation(prog, u);
    const entry = { prog, loc };
    this.programs.set(lookId, entry);
    return entry;
  }

  /** Text-Ebene setzen: ein Canvas (vormultipliziert) oder null. */
  setText(canvas, key) {
    if (key === this.textKey) return;
    this.textKey = key;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.textTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (canvas) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    this.hasText = !!canvas;
  }

  draw(state, phase, width, height) {
    const gl = this.gl;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const { prog, loc } = this.program(state.look);
    gl.viewport(0, 0, width, height);
    gl.useProgram(prog);
    gl.bindVertexArray(this.vao);
    gl.uniform2f(loc.u_res, width, height);
    gl.uniform1f(loc.u_phase, phase);
    gl.uniform1f(loc.u_seed, state.seed % 1000);
    for (const p of PARAMS) gl.uniform1f(loc['u_' + p.key], state.params[p.key]);
    const cols = state.colors.slice(0, 5);
    const flat = new Float32Array(15);
    cols.forEach((c, i) => flat.set(hexToRgb(c), i * 3));
    gl.uniform3fv(loc.u_col, flat);
    gl.uniform1i(loc.u_ncol, cols.length);
    gl.uniform1i(loc.u_finish, state.finish);
    gl.uniform1f(loc.u_famount, state.finishAmount);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.textTex);
    gl.uniform1i(loc.u_text, 0);
    gl.uniform1f(loc.u_hastext, this.hasText ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
