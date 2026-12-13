// WebGL2-Renderer: ein Programm je Look (bei Bedarf übersetzt), Vollbild-Dreieck.
// Mit eingeschalteter Kamera (Display Cam) zwei Durchgänge: Inhalt in einen Zwischenpuffer
// im Format des gefilmten Bildschirms, danach die Kamera über diesen Puffer.
import { COMMON, LOOKS, PARAMS, MEDIA_BODY } from './looks.js';
import { CAM_FRAG, CAM_PARAMS, camAspect } from './displaycam.js';

const VERT = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;

const UNIFORMS = ['u_res', 'u_phase', 'u_seed', 'u_col', 'u_ncol', 'u_finish', 'u_famount', 'u_text', 'u_hastext',
  'u_media', 'u_mediaRes', 'u_drift', ...PARAMS.map((p) => 'u_' + p.key)];
const CAM_UNIFORMS = ['u_src', 'u_res', 'u_srcRes', 'u_t', 'u_dur', 'u_frame', 'u_seed', 'u_asp', 'u_roomCol', 'u_text', 'u_hastext',
  ...CAM_PARAMS.map((p) => 'u_' + p.key)];

export const MEDIA_LOOK = '__media';

export function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

function texture(gl) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  return t;
}

export class Renderer {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: !!opts.preserve });
    if (!gl) throw new Error('Dieser Browser kann kein WebGL2.');
    this.gl = gl;
    this.programs = new Map();
    this.vao = gl.createVertexArray();
    this.textTex = texture(gl);
    this.mediaTex = texture(gl);
    this.media = null;
    this.mediaSize = [1, 1];
    this.hasText = false;
    this.textKey = '';
    this.fbo = null;
  }

  compile(name, fragSrc, uniforms) {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Shader ${name}: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fragSrc));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`Programm ${name}: ${gl.getProgramInfoLog(prog)}`);
    const loc = {};
    for (const u of uniforms) loc[u] = gl.getUniformLocation(prog, u);
    return { prog, loc };
  }

  program(lookId) {
    if (this.programs.has(lookId)) return this.programs.get(lookId);
    let entry;
    if (lookId === '__cam') entry = this.compile('Kamera', CAM_FRAG, CAM_UNIFORMS);
    else if (lookId === MEDIA_LOOK) entry = this.compile('Bild/Video', COMMON + MEDIA_BODY, UNIFORMS);
    else {
      const look = LOOKS.find((l) => l.id === lookId) || LOOKS[0];
      entry = this.compile(look.id, COMMON + look.body, UNIFORMS);
    }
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
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.hasText = !!canvas;
  }

  /** Eigenes Bild oder Video (HTMLImageElement, HTMLVideoElement, ImageBitmap) oder null. */
  setMedia(el) {
    this.media = el;
    this.mediaUploaded = false;
  }

  uploadMedia() {
    const el = this.media;
    if (!el) return;
    const isVideo = 'videoWidth' in el; // auch für Elemente aus dem Studiofenster
    if (this.mediaUploaded && !isVideo) return;
    const w = el.videoWidth || el.naturalWidth || el.width, h = el.videoHeight || el.naturalHeight || el.height;
    if (!w || !h || (isVideo && el.readyState < 2)) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.mediaTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
    this.mediaSize = [w, h];
    this.mediaUploaded = true;
  }

  target(w, h) {
    const gl = this.gl;
    if (!this.fbo) {
      this.fbo = gl.createFramebuffer();
      this.fboTex = texture(gl);
      this.fboSize = [0, 0];
    }
    if (this.fboSize[0] !== w || this.fboSize[1] !== h) {
      gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fboTex, 0);
      this.fboSize = [w, h];
    }
    return this.fbo;
  }

  /** Ein Bild zeichnen. phase 0…1 im Loop, frame = Bildnummer im Loop (für Rauschen der Kamera). */
  draw(state, phase, width, height, frame = 0) {
    const gl = this.gl;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const lookId = state.source === 'media' && this.media ? MEDIA_LOOK : state.look;
    if (lookId === MEDIA_LOOK) this.uploadMedia();
    const cam = state.cam;
    if (!cam?.on) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.drawContent(state, lookId, phase, width, height, true);
      return;
    }
    // Bildschirm im Format der Aufnahme, eingepasst in die Ausgabe (wie im Plugin)
    const asp = camAspect(cam, width, height);
    let cw = width, ch = Math.round(width / asp);
    if (asp < width / height) { ch = height; cw = Math.round(height * asp); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target(cw, ch));
    this.drawContent(state, lookId, phase, cw, ch, false);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const { prog, loc } = this.program('__cam');
    gl.viewport(0, 0, width, height);
    gl.useProgram(prog);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.uniform1i(loc.u_src, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.textTex);
    gl.uniform1i(loc.u_text, 0);
    gl.uniform1f(loc.u_hastext, this.hasText ? 1 : 0);
    gl.uniform2f(loc.u_res, width, height);
    gl.uniform2f(loc.u_srcRes, cw, ch);
    gl.uniform1f(loc.u_t, phase * state.duration);
    gl.uniform1f(loc.u_dur, state.duration);
    gl.uniform1f(loc.u_frame, frame);
    gl.uniform1f(loc.u_seed, (state.seed % 97) + 1);
    gl.uniform1f(loc.u_asp, asp);
    gl.uniform3fv(loc.u_roomCol, hexToRgb(cam.roomColor));
    for (const p of CAM_PARAMS) gl.uniform1f(loc['u_' + p.key], cam[p.key]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  drawContent(state, lookId, phase, width, height, withText) {
    const gl = this.gl;
    const { prog, loc } = this.program(lookId);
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
    gl.uniform1f(loc.u_hastext, withText && this.hasText ? 1 : 0);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.mediaTex);
    gl.uniform1i(loc.u_media, 2);
    gl.uniform1f(loc.u_drift, state.drift || 0);
    gl.uniform2f(loc.u_mediaRes, this.mediaSize[0], this.mediaSize[1]);
    gl.activeTexture(gl.TEXTURE0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
