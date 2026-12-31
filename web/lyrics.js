import './ui.js';
import { free, watchEdition } from './edition.js';
import { createScroller, scrolls, scrollStyle, scrollDefaults, scrollFields, orderedRows, scrollAt, views } from './scroll-lyrics.mjs';
import { setLead, leadLabel } from './anticipation.mjs';
import { trainRecording } from './listen.mjs';
import { setupSpeech } from './speech.js';
import { saveFolder, loadFolder } from './project-folder.mjs';
import { savedSource } from './create.js';
// LZ Loops · Lyrics – Timeline-Editor für Songtexte als transparente Ebenen in Resolume.
// Herkunft: Lyrics Studio (resolume-lyrics). Neu hier: Loops aus dem Studio als Hintergrund,
// Bilder werden im Browser zusammengesetzt und über den lokalen Server an ffmpeg gegeben.
import { findeVerweisImText, folien } from './bibel.mjs';
import { validProject, readLook, fpsInfo, tcToFrames, framesToTc, TC_PATTERN, readText, splitText, stripPunct, clipAlpha } from './lyrics-core.mjs';
import { Renderer } from './renderer.js';
import { drawText, textKey, frameCount, decodeCode, encodeCode, sanitize, defaultState, lookDefaults } from './state.js';
import { LOOKS, PALETTES } from './looks.js';

// ======================================================================= Grundlagen
const $ = (s) => document.querySelector(s);
await watchEdition(() => {
  updateEdition();
  if (free()) {
    unloadAudio();
    for (const id of ['dLive','dTiming']) if ($('#' + id).open) $('#' + id).close();
  } else if (P.audio) loadAudioRef();
  clipCache.clear();
  layout();
  if ($('#dExport').open && !exporting) loadCodecs();
});
const proButtons = ['bAudio','bYtAudio','bTiming','bLive','bAddBg','bLoop'];
function updateEdition() {
  for (const id of proButtons) {
    const button = $('#' + id);
    button.classList.toggle('lyrics-pro', free());
    if (free()) button.setAttribute('aria-haspopup','dialog');
    else button.removeAttribute('aria-haspopup');
  }
  for (const input of document.querySelectorAll('input[name=ik][value=youtube],input[name=ik][value=video]'))
    input.disabled = free();
  if (free() && $('input[name=ik]:checked')?.disabled) $('input[name=ik][value=text]').checked = true;
  $('#exFree').hidden = !free();
  $('#mp4-label').textContent = free() ? 'H.264 / MP4 ohne Ton' : 'MP4-Vorschau mit Ton';
}
updateEdition();
$('#lyrics-license').onclick = () => {
  $('#dLyricsPro').close();
  if (window.opener && !window.opener.closed) {
    window.opener.postMessage('lz-open-license', location.origin);
    window.opener.focus();
  } else location.href = 'index.html#lizenz';
};
for (const id of proButtons) $('#' + id).addEventListener('click', event => {
  if (!free()) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  $('#dLyricsPro').showModal();
}, true);
const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const API = '/api/lyrics';
for (const link of document.querySelectorAll('a[href="index.html"]')) {
  link.onclick = (event) => {
    if (!window.opener || window.opener.closed) return;
    event.preventDefault();
    window.opener.focus();
  };
}

const ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M9 7V3L2 10l7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="M15 7V3l7 7-7 7v-4.1c-5 0-8.5 1.6-11 5.1 1-5 4-10 11-11z"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M12 5C6.5 5 2.7 9.3 1.5 12c1.2 2.7 5 7 10.5 7s9.3-4.3 10.5-7C21.3 9.3 17.5 5 12 5zm0 11.5A4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 0 1 0 9zm0-7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/></svg>',
  out: '<svg viewBox="0 0 24 24"><path d="M11 3h2v10.2l3.6-3.6 1.4 1.4-6 6-6-6 1.4-1.4 3.6 3.6zM4 19h16v2H4z"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 6l7 8H5z"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 18l-7-8h14z"/></svg>',
};
$('#bPlay').innerHTML = ICON.play; $('#bUndo').innerHTML = ICON.undo; $('#bRedo').innerHTML = ICON.redo;

function applyTheme(th) {
  if (th === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = th;
  document.querySelectorAll('[data-theme-set]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeSet === th)));
  localStorage.setItem('lz-loops-theme', th);
  colors = null; if (typeof drawTimeline === 'function' && P) drawTimeline();
}
document.querySelectorAll('[data-theme-set]').forEach((b) => { b.setAttribute('role', 'radio'); b.onclick = () => applyTheme(b.dataset.themeSet); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { colors = null; drawTimeline(); });

let online = true;
function setOnline(v) {
  online = v; const b = $('#conn');
  b.textContent = v ? 'Verbunden' : 'Server getrennt – App neu starten'; b.classList.toggle('weg', !v);
}
async function api(p, opts = {}) {
  let r;
  try { r = await fetch(API + p, opts); } catch (e) { if (opts.signal?.aborted) throw e; setOnline(false); throw new Error('Keine Verbindung zum Server. Läuft LZ Loops noch?'); }
  setOnline(true);
  let d; try { d = await r.json(); } catch { throw new Error('Unerwartete Antwort vom Server (HTTP ' + r.status + ')'); }
  if (!r.ok || d.error) throw Object.assign(new Error(d.error || (d.errors || []).join('\n') || 'HTTP ' + r.status), { data: d });
  return d;
}
const postJSON = (p, obj) => api(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
async function runJob(id, onProgress) {
  for (let i = 0; ; i++) {
    await sleep(i < 5 ? 300 : 700);
    let j; try { j = await api('/job?id=' + id); } catch (e) { if (i > 3) throw e; continue; }
    onProgress && onProgress(j.progress);
    if (j.state === 'done') return j;
    if (j.state === 'error' || j.state === 'unknown') throw new Error(j.progress);
  }
}

// Eigene Rückfragen statt prompt/confirm (prompt gibt es in Electron nicht)
function ask(title, { text = '', value = null, ok = 'OK', cancel = 'Abbrechen' } = {}) {
  const d = $('#dAsk');
  $('#askTitle').textContent = title; $('#askText').textContent = text; $('#askText').hidden = !text;
  const inp = $('#askInput'); inp.hidden = value === null; inp.value = value ?? '';
  $('#askYes').textContent = ok; $('#askNo').textContent = cancel; $('#askNo').hidden = !cancel;
  d.returnValue = '';
  d.showModal(); if (value !== null) { inp.focus(); inp.select(); }
  return new Promise((res) => d.addEventListener('close', () => res(d.returnValue === 'ja' ? (value === null ? true : inp.value) : null), { once: true }));
}
$('#askInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#dAsk').close('ja'); } });
const note = (title, text) => ask(title, { text, cancel: '' });

// ======================================================================= Projekt
import { TEXT_STYLE, BG_STYLE, splitLine, songLayer } from './song.mjs';
function newProject() {
  return { name: 'lyrics', width: 1920, height: 1080, fps: 25, tcRate: '25', startTc: '01:00:00:00', duration: 240,
    bpm: 0, beatOffset: 0, markers: [], fonts: [], queue: [], queueLayer: null, guides: [],
    layers: [
      { id: uid(), name: 'Haupttext', type: 'text', visible: true, export: true, opacity: 100, style: { ...TEXT_STYLE }, clips: [] },
      { id: uid(), name: 'Hintergrund', type: 'bg', visible: true, export: true, opacity: 100, style: { ...BG_STYLE }, clips: [] },
    ] };
}
function load() { try { return JSON.parse(localStorage.getItem('lyricstudio')); } catch { return null; } }
let P = load();
if (!validProject(P)) P = newProject();
let sel = { layer: P.layers[0].id, clip: null };
let tab = 'project';
let t = 0, playing = false, pxs = 60, scrollX = 0;
let peaks = null, audioName = '', audioFile = null, loadedAudioId = null;
const audio = $('#audio');
const hist = [], redo = [];
let colors = null;

let saveT = 0, autoT = 0;
function persist() {
  clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem('lyricstudio', JSON.stringify(P)); } catch { /* voll */ } }, 400);
  clearTimeout(autoT);
  P.recoveryId ||= uid();
  const name = '_autosave_' + location.port + '_' + P.recoveryId;
  autoT = setTimeout(() => { postJSON('/save', { name, project: P }).catch(() => toast('Automatische Sicherung fehlgeschlagen. Bitte Projekt als Datei herunterladen.', 7000)); }, 4000);
}
function commit() { hist.push(JSON.stringify(P)); if (hist.length > 200) hist.shift(); redo.length = 0; }
function undo() { if (!hist.length) return; redo.push(JSON.stringify(P)); P = JSON.parse(hist.pop()); afterLoad(); }
function redoF() { if (!redo.length) return; hist.push(JSON.stringify(P)); P = JSON.parse(redo.pop()); afterLoad(); }
function afterLoad(save = true) {
  if (P.audio) loadAudioRef(); else if (audioFile) unloadAudio();
  setTimeout(() => ensureFontsUsed(), 0);
  P.guides = P.guides || []; P.markers = P.markers || []; P.fonts = P.fonts || []; P.queue = P.queue || [];
  if (!P.layers.find((l) => l.id === sel.layer)) sel.layer = P.layers[0]?.id;
  if (sel.clip && !findClip(sel.clip)) sel.clip = null;
  $('#pname').value = P.name || '';
  sizePreview(); loadFonts(); clearPreviewCache(); changed(true, save);
}
const layerById = (id) => P.layers.find((l) => l.id === id);
function findClip(id) { for (const l of P.layers) { const c = l.clips.find((c) => c.id === id); if (c) return [l, c]; } return null; }
$('#pname').onchange = (e) => { commit(); P.name = e.target.value.trim() || 'lyrics'; changed(false); };

// ======================================================================= Timecode
const secToTc = (s) => framesToTc(tcToFrames(P.startTc, P.tcRate) + Math.round(s * fpsInfo(P.tcRate).real), P.tcRate);
const frameDur = () => 1 / P.fps;

// ======================================================================= Zeichnen
const imgCache = new Map();
function getImg(src) {
  if (!src) return null;
  let i = imgCache.get(src);
  if (!i) { i = new Image(); i.onload = () => { clearPreviewCache(); drawPreview(); }; i.src = src; imgCache.set(src, i); }
  return i.complete && i.naturalWidth ? i : null;
}
const styleOf = (l, c) => ({ ...l.style, ...(c.style || {}) });

// Loops aus dem Studio: ein gemeinsamer WebGL-Renderer, Phase aus der Zeit im Clip
let glCanvas = null, glr = null;
const loopStates = new Map();
function loopState(code) {
  code = code || '';
  let s = loopStates.get(code);
  if (!s) { try { s = code ? decodeCode(code) : defaultState(); } catch { s = defaultState(); } loopStates.set(code, s); }
  return s;
}
const isLoop = (l, c) => l.type === 'bg' && styleOf(l, c).bgType === 'loop';
function drawLoop(ctx, W, H, st, clip, tt) {
  if (!glr) { glCanvas = document.createElement('canvas'); glr = new Renderer(glCanvas, { preserve: true }); }
  const s = loopState(st.loop);
  const ph = ((((tt ?? clip.start) - clip.start) / s.duration) % 1 + 1) % 1;
  const key = textKey(s, W, H);
  if (key !== glr.textKey) glr.setText(drawText(document.createElement('canvas'), s.text, W, H, s.colors), key);
  const media=s.source==='media'?getImg(st.image):null;
  if(media!==glr.media)glr.setMedia(media);
  glr.draw(s, ph, W, H, Math.floor(ph * frameCount(s)));
  ctx.drawImage(glCanvas, 0, 0, W, H);
}

function wrapLines(ctx, text, maxW) {
  const out = [];
  for (const para of text.split('\n')) {
    let cur = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const tt = cur ? cur + ' ' + w : w;
      if (ctx.measureText(tt).width <= maxW || !cur) cur = tt; else { out.push(cur); cur = w; }
    }
    out.push(cur);
  }
  return out;
}

/** Clip ohne Fades in ctx (W × H) zeichnen; tt nur für Loops */
function renderClip(ctx, W, H, layer, clip, tt) {
  if (free() && layer.type !== 'text') return;
  const st = styleOf(layer, clip);
  ctx.save();
  if (layer.type === 'bg') {
    ctx.globalAlpha = st.opacity / 100;
    if (st.bgType === 'color') { ctx.fillStyle = st.color; ctx.fillRect(0, 0, W, H); }
    else if (st.bgType === 'gradient') {
      const a = st.angle * Math.PI / 180, r = Math.abs(W * Math.cos(a)) / 2 + Math.abs(H * Math.sin(a)) / 2;
      const g = ctx.createLinearGradient(W / 2 - Math.cos(a) * r, H / 2 - Math.sin(a) * r, W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r);
      g.addColorStop(0, st.color); g.addColorStop(1, st.color2); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    } else if (st.bgType === 'image') {
      const im = getImg(st.image);
      if (im) {
        let w = W, h = H, x = 0, y = 0;
        if (st.fit !== 'stretch') { const s = (st.fit === 'cover' ? Math.max : Math.min)(W / im.naturalWidth, H / im.naturalHeight);
          w = im.naturalWidth * s; h = im.naturalHeight * s; x = (W - w) / 2; y = (H - h) / 2; }
        ctx.drawImage(im, x, y, w, h);
      }
    } else if (st.bgType === 'loop') drawLoop(ctx, W, H, st, clip, tt);
    ctx.restore(); return;
  }
  let text = clip.text || '';
  if (st.textCase === 'upper') text = text.toUpperCase(); else if (st.textCase === 'lower') text = text.toLowerCase();
  let size = st.size / 100 * H;
  const room=st.align==='center'?2*Math.min(st.x,100-st.x):st.align==='left'?100-st.x:st.x;
  const maxW = Math.max(1,Math.min(st.maxWidth,st.singleLine?Math.max(1,room):100)/100*W);
  let lines;
  for (let k = 0; k < 40; k++) {
    ctx.font = (st.italic ? 'italic ' : '') + st.weight + ' ' + size + 'px "' + st.font + '", sans-serif';
    ctx.letterSpacing = (st.letterSpacing * size / 100) + 'px';
    lines = st.singleLine ? [text.replace(/\s*\n\s*/g,' ')] : wrapLines(ctx, text, maxW);
    if(st.singleLine && ctx.measureText(lines[0]).width>maxW*1.001){
      size*=maxW/ctx.measureText(lines[0]).width;
      continue;
    }
    const tooWide = Math.max(...lines.map((l) => ctx.measureText(l).width)) > maxW * 1.001;
    if ((!tooWide && lines.length * size * st.lineHeight <= H * 0.98) || size < 4) break;
    size *= 0.93;
  }
  const lh = size * st.lineHeight, th = lh * lines.length;
  const cx = st.x / 100 * W, cy = st.y / 100 * H;
  ctx.textAlign = st.align; ctx.textBaseline = 'middle';
  const y0 = cy - th / 2 + lh / 2;
  const sw = st.stroke / 100 * size;
  if (st.box) {
    const bw = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const pad = st.boxPad / 100 * size;
    const bx = st.align === 'center' ? cx - bw / 2 : st.align === 'left' ? cx : cx - bw;
    ctx.globalAlpha = st.boxOpacity / 100; ctx.fillStyle = st.boxColor;
    ctx.beginPath(); ctx.roundRect(bx - pad - sw, cy - th / 2 - pad * 0.6, bw + 2 * pad + 2 * sw, th + pad * 1.2, st.boxRadius / 100 * size); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.globalAlpha = st.opacity / 100;
  ctx.lineJoin = 'round'; ctx.miterLimit = 2;
  // Text und Kontur auf eigene Ebene, damit der Schatten einmal sauber darunter liegt
  const tmp = new OffscreenCanvas(W, H), tc = tmp.getContext('2d');
  tc.font = ctx.font; tc.letterSpacing = ctx.letterSpacing; tc.textAlign = ctx.textAlign; tc.textBaseline = 'middle'; tc.lineJoin = 'round';
  lines.forEach((l, i) => {
    const y = y0 + i * lh;
    if (sw > 0) { tc.strokeStyle = st.strokeColor; tc.lineWidth = sw * 2; tc.strokeText(l, cx, y); }
    tc.fillStyle = st.color; tc.fillText(l, cx, y);
  });
  if (st.shadow) { ctx.shadowColor = st.shadowColor; ctx.shadowBlur = st.shadowBlur / 100 * size;
    ctx.shadowOffsetX = st.shadowX / 100 * size; ctx.shadowOffsetY = st.shadowY / 100 * size; }
  ctx.drawImage(tmp, 0, 0);
  const width=Math.max(...lines.map(line=>ctx.measureText(line).width));
  const left=st.align==='center'?cx-width/2:st.align==='left'?cx:cx-width;
  ctx.restore();
  return {left,right:left+width,top:cy-th/2,bottom:cy+th/2};
}

// ======================================================================= Vorschau
const pv = $('#pv'), pctx = pv.getContext('2d');
const clipCache = new Map();
const previewScroll = createScroller(renderClip);
const scrollHits = new Map();
function clearPreviewCache() {
  clipCache.clear();
  previewScroll.clear();
}
let pvBg = 'checker', pvBgImg = null;
function sizePreview() {
  const box = $('#pvBox'), bw = box.clientWidth - 20, bh = box.clientHeight - 20;
  const s = Math.max(0.01, Math.min(bw / P.width, bh / P.height));
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  pv.style.width = Math.round(P.width*s)+'px';
  pv.style.height = Math.round(P.height*s)+'px';
  pv.width = Math.max(2, Math.round(P.width*s*ratio)); pv.height = Math.max(2, Math.round(P.height*s*ratio));
  clearPreviewCache();
}
function cachedClip(l, c) {
  const key = c.id + '|' + pv.width + '|' + JSON.stringify(styleOf(l, c)) + '|' + (c.text || '');
  let e = clipCache.get(c.id);
  if (!e || e.key !== key) { const oc = new OffscreenCanvas(pv.width, pv.height); const bounds=renderClip(oc.getContext('2d'), pv.width, pv.height, l, c); e = { key, oc, bounds }; clipCache.set(c.id, e);
    if(clipCache.size>12)clipCache.delete(clipCache.keys().next().value); }
  return e.oc;
}
const loopTmp = { oc: null };
function drawPreview() {
  if(playing && tab==='song' && !movingText && !drag && !document.activeElement?.matches('#insp textarea,#insp input,#insp select')){
    const l = currentText();
    const active = scrolls(l) ? orderedRows(l).findLast(c => t >= c.start && t < c.end)
      : l?.clips.find(c => t >= c.start && t < c.end);
    if(active && active.id!==sel.clip && $('#songText')){
      sel={layer:l.id,clip:active.id};renderInspector();
    }
  }
  const W = pv.width, H = pv.height;
  scrollHits.clear();
  pctx.clearRect(0, 0, W, H);
  if (pvBg === 'checker') { const s = 12; for (let y = 0; y < H; y += s) for (let x = 0; x < W; x += s) { pctx.fillStyle = ((x + y) / s) % 2 ? '#2a2a2a' : '#3a3a3a'; pctx.fillRect(x, y, s, s); } }
  else if (pvBg === 'img' && pvBgImg) pctx.drawImage(pvBgImg, 0, 0, W, H);
  else { pctx.fillStyle = pvBg; pctx.fillRect(0, 0, W, H); }
  for (let i = P.layers.length - 1; i >= 0; i--) {
    const l = P.layers[i]; if (!l.visible) continue;
    if (scrolls(l)) {
      const frame = scrollAt(orderedRows(l), t, scrollStyle(l.style));
      if (frame) {
        pctx.globalAlpha = frame.alpha * l.opacity / 100;
        scrollHits.set(l, previewScroll.draw(pctx, l, frame));
      }
      continue;
    }
    for (const c of l.clips) if (t >= c.start && t < c.end) {
      pctx.globalAlpha = clipAlpha(c, t) * l.opacity / 100;
      if (isLoop(l, c)) {
        if (!loopTmp.oc || loopTmp.oc.width !== W || loopTmp.oc.height !== H) loopTmp.oc = new OffscreenCanvas(W, H);
        const lc = loopTmp.oc.getContext('2d'); lc.clearRect(0, 0, W, H); renderClip(lc, W, H, l, c, t);
        pctx.drawImage(loopTmp.oc, 0, 0);
      } else pctx.drawImage(cachedClip(l, c), 0, 0);
    }
  }
  // Guides und Masken: nur Vorschau, nicht im Export
  for (const g of P.guides || []) { if (!g.on) continue; const im = getImg(g.image); if (im) { pctx.globalAlpha = g.opacity / 100; pctx.drawImage(im, 0, 0, W, H); } }
  pctx.globalAlpha = 1;
  $('#tc').textContent = secToTc(t); $('#secs').textContent = t.toFixed(2).replace('.', ',') + ' s';
}

// ======================================================================= Timeline
const tlc = $('#tlc'), tctx = tlc.getContext('2d');
const RULER = 26, WAVE = 46, ROW = 44;
const rowY = (i) => RULER + WAVE + i * ROW;
const xOf = (s) => (s - scrollX) * pxs;
const sOf = (x) => x / pxs + scrollX;
function palette() {
  if (colors) return colors;
  const probe = document.createElement('span'); document.body.append(probe);
  const resolve = (val) => { probe.style.color = val; const c = getComputedStyle(probe).color; return c; };
  colors = { bg: resolve('var(--surface-0)'), row: resolve('var(--surface-1)'), rowSel: resolve('color-mix(in oklab, var(--accent) 10%, var(--surface-1))'),
    line: resolve('var(--line)'), muted: resolve('var(--text-muted)'), text: resolve('var(--text)'), wave: resolve('color-mix(in oklab, var(--stahlblau) 80%, var(--surface-0))'),
    waveBg: resolve('var(--surface-2)'), clip: resolve('color-mix(in oklab, var(--accent) 55%, var(--surface-1))'), clipSel: resolve('var(--accent)'),
    bgClip: resolve('color-mix(in oklab, var(--warn) 45%, var(--surface-1))'), bgClipSel: resolve('var(--warn)'), clipText: resolve('var(--text-strong)'),
    clipTextSel: resolve('var(--accent-text)'), marker: resolve('var(--warn)'), head: resolve('var(--tally)'), beat: resolve('color-mix(in oklab, var(--accent) 25%, transparent)'),
    beatSoft: resolve('color-mix(in oklab, var(--accent) 10%, transparent)'), end: resolve('color-mix(in oklab, var(--surface-2) 70%, transparent)') };
  probe.remove();
  return colors;
}
function sizeTimeline() {
  const w = $('#tlCanvasWrap').clientWidth, h = rowY(P.layers.length) + 10;
  const dpr = devicePixelRatio || 1;
  tlc.width = w * dpr; tlc.height = h * dpr; tlc.style.width = w + 'px'; tlc.style.height = h + 'px';
  tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
function niceStep(minPx) { const c = [0.04, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300]; return c.find((s) => s * pxs >= minPx) || 600; }
function drawTimeline() {
  const C = palette();
  const W = tlc.clientWidth || tlc.width, H = rowY(P.layers.length) + 10;
  tctx.fillStyle = C.bg; tctx.fillRect(0, 0, W, H);
  const step = niceStep(80), s0 = Math.floor(scrollX / step) * step;
  tctx.font = '10px ' + getComputedStyle(document.body).fontFamily; tctx.textBaseline = 'top';
  for (let s = s0; xOf(s) < W; s += step) {
    const x = Math.round(xOf(s)) + .5; tctx.strokeStyle = C.line; tctx.beginPath(); tctx.moveTo(x, RULER); tctx.lineTo(x, H); tctx.stroke();
    tctx.strokeStyle = C.muted; tctx.beginPath(); tctx.moveTo(x, 16); tctx.lineTo(x, RULER); tctx.stroke();
    tctx.fillStyle = C.muted; tctx.fillText(secToTc(Math.max(0, s)), x + 3, 4);
  }
  if (P.bpm > 0) { const b = 60 / P.bpm; if (b * pxs > 6) {
    let k = Math.floor((scrollX - P.beatOffset) / b);
    for (let s = P.beatOffset + k * b; xOf(s) < W; s += b, k++) { const x = Math.round(xOf(s)) + .5; if (x < 0) continue;
      tctx.strokeStyle = k % 4 === 0 ? C.beat : C.beatSoft; tctx.beginPath(); tctx.moveTo(x, RULER + WAVE); tctx.lineTo(x, H); tctx.stroke(); } } }
  tctx.fillStyle = C.waveBg; tctx.fillRect(0, RULER, W, WAVE);
  if (peaks) { tctx.fillStyle = C.wave; const mid = RULER + WAVE / 2;
    for (let x = 0; x < W; x++) { const a = Math.floor(sOf(x) * 100), b = Math.max(a + 1, Math.floor(sOf(x + 1) * 100)); let m = 0;
      for (let i = a; i < b && i < peaks.length; i++) if (i >= 0) m = Math.max(m, peaks[i]); const h = m * (WAVE / 2 - 2); tctx.fillRect(x, mid - h, 1, h * 2 || 1); } }
  else { tctx.fillStyle = C.muted; tctx.font = '12px ' + getComputedStyle(document.body).fontFamily; tctx.fillText('Kein Audio – „Audio laden“', 8, RULER + 16); }
  P.layers.forEach((l, i) => {
    const y = rowY(i);
    tctx.fillStyle = l.id === sel.layer ? C.rowSel : C.row; tctx.fillRect(0, y, W, ROW - 1);
    for (const c of l.clips) {
      const x1 = xOf(c.start), x2 = xOf(c.end); if (x2 < 0 || x1 > W) continue;
      const on = c.id === sel.clip;
      tctx.fillStyle = l.type === 'bg' ? (on ? C.bgClipSel : C.bgClip) : (on ? C.clipSel : C.clip);
      if (!l.visible) tctx.globalAlpha = .4;
      tctx.beginPath(); tctx.roundRect(x1, y + 4, Math.max(2, x2 - x1), ROW - 9, 5); tctx.fill();
      tctx.fillStyle = 'rgba(255,255,255,.22)';
      if (c.fadeIn > 0) { tctx.beginPath(); tctx.moveTo(x1, y + ROW - 5); tctx.lineTo(x1 + c.fadeIn * pxs, y + 4); tctx.lineTo(x1, y + 4); tctx.fill(); }
      if (c.fadeOut > 0) { tctx.beginPath(); tctx.moveTo(x2, y + ROW - 5); tctx.lineTo(x2 - c.fadeOut * pxs, y + 4); tctx.lineTo(x2, y + 4); tctx.fill(); }
      tctx.save(); tctx.beginPath(); tctx.rect(x1 + 3, y, Math.max(0, x2 - x1 - 6), ROW); tctx.clip();
      tctx.fillStyle = on && l.type !== 'bg' ? C.clipTextSel : C.clipText; tctx.font = '600 12px ' + getComputedStyle(document.body).fontFamily; tctx.textBaseline = 'middle';
      const st = styleOf(l, c);
      const label = l.type === 'bg' ? ({ image: 'Bild', gradient: 'Verlauf', loop: 'Loop · ' + (LOOKS.find((k) => k.id === loopState(st.loop).look)?.name || '') })[st.bgType] || 'Farbe ' + st.color : (c.text || '…');
      tctx.fillText(label, Math.max(x1, 0) + 6, y + ROW / 2);
      tctx.restore(); tctx.globalAlpha = 1;
    }
  });
  const xe = xOf(P.duration); if (xe < W) { tctx.fillStyle = C.end; tctx.fillRect(xe, RULER, W - xe, H); }
  tctx.font = '600 10px ' + getComputedStyle(document.body).fontFamily; tctx.textBaseline = 'top';
  for (const m of P.markers) { const x = xOf(m.t); if (x < 0 || x > W) continue; tctx.fillStyle = C.marker; tctx.fillRect(x, RULER, 1, H);
    tctx.beginPath(); tctx.moveTo(x - 5, RULER); tctx.lineTo(x + 5, RULER); tctx.lineTo(x, RULER + 7); tctx.fill(); tctx.fillText(m.label || '', x + 4, RULER + 2); }
  const xp = xOf(t); tctx.fillStyle = C.head; tctx.fillRect(Math.round(xp), 0, 1.5, H);
  tctx.beginPath(); tctx.moveTo(xp - 6, 0); tctx.lineTo(xp + 6, 0); tctx.lineTo(xp, 9); tctx.fill();
}

function renderHeads() {
  const h = $('#heads'); h.innerHTML = '';
  const sp = document.createElement('div'); sp.className = 'headSpacer'; sp.style.height = (RULER + WAVE) + 'px';
  sp.innerHTML = '<div>' + P.width + ' × ' + P.height + ' px · ' + String(P.fps).replace('.', ',') + ' fps</div><div>Start ' + esc(P.startTc) + ' @ ' + esc(P.tcRate) + '</div>' + (audioName ? '<div>Audio: ' + esc(audioName) + '</div>' : '');
  h.appendChild(sp);
  P.layers.forEach((l, i) => {
    const d = document.createElement('div'); d.className = 'head' + (l.id === sel.layer ? ' sel' : '');
    d.innerHTML = '<div class="n"><b title="' + esc(l.name) + '">' + esc(l.name) + '</b>' +
      '<button class="ic ' + (l.visible ? '' : 'off') + '" data-a="vis" title="' + (l.visible ? 'Ausblenden' : 'Einblenden') + '" aria-label="Sichtbar" aria-pressed="' + l.visible + '">' + ICON.eye + '</button>' +
      '<button class="ic ' + (l.export ? '' : 'off') + '" data-a="exp" title="' + (l.export ? 'Nicht exportieren' : 'Exportieren') + '" aria-label="Exportieren" aria-pressed="' + l.export + '">' + ICON.out + '</button>' +
      '<button class="ic" data-a="up" title="Nach vorne" aria-label="Nach vorne">' + ICON.up + '</button><button class="ic" data-a="down" title="Nach hinten" aria-label="Nach hinten">' + ICON.down + '</button></div>' +
      '<div class="meta2">' + (l.type === 'bg' ? 'Hintergrund' : 'Text') + ' · ' + l.clips.length + ' Clips' + (P.queueLayer === l.id && P.queue.length ? ' · ' + P.queue.length + ' in der Warteschlange' : '') + '</div>';
    d.onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a) {
        commit();
        if (a === 'vis') l.visible = !l.visible; if (a === 'exp') l.export = !l.export;
        if (a === 'up' && i > 0) [P.layers[i - 1], P.layers[i]] = [P.layers[i], P.layers[i - 1]];
        if (a === 'down' && i < P.layers.length - 1) [P.layers[i + 1], P.layers[i]] = [P.layers[i], P.layers[i + 1]];
      }
      sel.layer = l.id; if (!a) { sel.clip = null; tab = 'layer'; } changed(true);
    };
    h.appendChild(d);
  });
}

// ---------------------------------------------------------------- Maus
let drag = null, dragSnap = null;
function snapT(s, exclude) {
  if (!$('#cSnap').checked) return s;
  const cands = [t, 0, ...P.markers.map((m) => m.t)];
  for (const l of P.layers) for (const c of l.clips) if (c !== exclude) cands.push(c.start, c.end);
  let best = s, bd = 8 / pxs;
  for (const c of cands) if (Math.abs(c - s) < bd) { bd = Math.abs(c - s); best = c; }
  if (best === s && P.bpm > 0) { const b = 60 / P.bpm, g = P.beatOffset + Math.round((s - P.beatOffset) / b) * b; if (Math.abs(g - s) < 8 / pxs) best = g; }
  return best;
}
function hit(x, y) {
  if (y < RULER + WAVE) return { zone: 'ruler' };
  const l = P.layers[Math.floor((y - RULER - WAVE) / ROW)]; if (!l) return { zone: 'none' };
  for (const c of [...l.clips].reverse()) {
    const x1 = xOf(c.start), x2 = xOf(c.end);
    if (x >= x1 - 4 && x <= x2 + 4) {
      if (Math.abs(x - x1) < 6) return { zone: 'clip', l, c, edge: 'start' };
      if (Math.abs(x - x2) < 6) return { zone: 'clip', l, c, edge: 'end' };
      if (x > x1 && x < x2) return { zone: 'clip', l, c, edge: null };
    }
  }
  return { zone: 'row', l, s: sOf(x) };
}
tlc.addEventListener('mousedown', (e) => {
  const r = tlc.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, h = hit(x, y);
  if (h.zone === 'ruler') { seek(sOf(x)); drag = { type: 'seek' }; return; }
  if (free() && h.l?.type === 'bg') return $('#dLyricsPro').showModal();
  if (h.zone === 'clip') { dragSnap = JSON.stringify(P); sel.layer = h.l.id; sel.clip = h.c.id; tab = h.l.type==='text' && h.l.visible?'song':'clip';
    if(tab==='song'&&!playing)seek(h.c.start+Math.min(.2,(h.c.end-h.c.start)/2));
    drag = { type: h.edge || 'move', c: h.c, l: h.l, x0: x, s0: h.c.start, e0: h.c.end }; changed(true); return; }
  if (h.zone === 'row') {
    if (e.detail >= 2) return createAt(h);
    sel.layer = h.l.id; sel.clip = null; tab = 'layer'; changed(true);
  }
});
function createAt(h) {
  commit(); const s = snapT(h.s); const next = h.l.clips.filter((c) => c.start > s).map((c) => c.start);
  const c = newClip(h.l, s, Math.min(s + 2, ...next), h.l.type === 'text' ? 'Neuer Text' : '');
  sel.layer = h.l.id; sel.clip = c.id; tab = 'clip'; changed(true);
}
window.addEventListener('mousemove', (e) => {
  const r = tlc.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (!drag) { const h = (e.target === tlc) ? hit(x, y) : null; tlc.style.cursor = h && h.zone === 'clip' ? (h.edge ? 'ew-resize' : 'grab') : 'default'; return; }
  if (drag.type === 'seek') { seek(sOf(x)); return; }
  const d = (x - drag.x0) / pxs, c = drag.c, fd = frameDur();
  if (drag.type === 'move') {
    const len = drag.e0 - drag.s0; let s = Math.max(0, drag.s0 + d);
    const ss = snapT(s, c), se = snapT(s + len, c); s = (ss !== s) ? ss : (se !== s + len ? se - len : s);
    c.start = Math.max(0, s); c.end = c.start + len;
    const tl = P.layers[Math.floor((y - RULER - WAVE) / ROW)];
    if (tl && tl !== drag.l && tl.type === drag.l.type) { drag.l.clips.splice(drag.l.clips.indexOf(c), 1); tl.clips.push(c); drag.l = tl; sel.layer = tl.id; }
  } else if (drag.type === 'start') c.start = clamp(snapT(drag.s0 + d, c), 0, c.end - fd);
  else if (drag.type === 'end') c.end = Math.max(c.start + fd, snapT(drag.e0 + d, c));
  changed(false);
});
window.addEventListener('mouseup', () => {
  if (drag && drag.type !== 'seek') {
    drag.l.clips.sort((a, b) => a.start - b.start);
    if (dragSnap && dragSnap !== JSON.stringify(P)) { hist.push(dragSnap); redo.length = 0; }
    changed(true);
  }
  drag = null; dragSnap = null;
});
tlc.addEventListener('wheel', (e) => {
  if(tab==='song'&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&Math.abs(e.deltaY)>Math.abs(e.deltaX)
      && $('#tlBody').scrollHeight>$('#tlBody').clientHeight)return;
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) { const r = tlc.getBoundingClientRect(), x = e.clientX - r.left, s = sOf(x);
    pxs = clamp(pxs * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 2, 600); scrollX = Math.max(0, s - x / pxs); $('#zoom').value = pxs; }
  else scrollX = Math.max(0, scrollX + (e.deltaX || e.deltaY) / pxs);
  drawTimeline();
}, { passive: false });
$('#zoom').oninput = (e) => { pxs = +e.target.value; scrollX = Math.max(0, t - (tlc.clientWidth / 2) / pxs); drawTimeline(); };

function newClip(l, s, e, text) {
  const c = { id: uid(), start: s, end: e, fadeIn: l.style.fadeIn, fadeOut: l.style.fadeOut };
  if (l.type === 'text') c.text = text;
  l.clips.push(c); l.clips.sort((a, b) => a.start - b.start); return c;
}

// ---------------------------------------------------------------- Transport & Tastatur
function seek(s) { t = clamp(s, 0, P.duration); if (audio.src) audio.currentTime = Math.min(t, audio.duration || t); drawPreview(); drawTimeline(); }
function play() {
  if (playing) { playing = false; audio.pause(); $('#bPlay').innerHTML = ICON.play; $('#bPlay').setAttribute('aria-label', 'Abspielen'); return; }
  playing = true; $('#bPlay').innerHTML = ICON.pause; $('#bPlay').setAttribute('aria-label', 'Pause');
  if (audio.src) { audio.currentTime = t; audio.play().catch(() => {}); }
  let last = performance.now();
  const loop = (now) => {
    if (!playing) return;
    if (audio.src && !audio.paused) t = audio.currentTime; else t += (now - last) / 1000; last = now;
    if (t >= P.duration) { t = P.duration; play(); }
    const W = tlc.clientWidth; if (xOf(t) > W * 0.9 || xOf(t) < 0) scrollX = t - W * 0.1 / pxs;
    drawPreview(); drawTimeline(); requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
let lastTap = null;
function tap(endOnly) {
  const l = layerById(P.queueLayer) || layerById(sel.layer);
  if (!l || l.type !== 'text') return toast('Erst eine Text-Ebene wählen');
  commit();
  const now = t;
  if (lastTap && lastTap.end > now && lastTap.start < now) lastTap.end = now;
  if (endOnly) { lastTap = null; return changed(true); }
  if (!P.queue.length) { lastTap = null; toast('Warteschlange leer – „Lyrics importieren“'); return changed(true); }
  const text = P.queue.shift();
  const next = l.clips.filter((c) => c.start > now + 0.01).map((c) => c.start);
  lastTap = newClip(l, now, Math.min(now + 4, P.duration, ...next), text);
  sel.clip = lastTap.id; changed(true);
}
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input,textarea,select') || document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase();
  if (e.code === 'Space' && e.target.closest('button,a,summary')) return;
  if (e.code === 'Space') { e.preventDefault(); play(); }
  else if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redoF() : undo(); }
  else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redoF(); }
  else if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); saveProject(); }
  else if ((e.ctrlKey || e.metaKey) && k === 'd') { e.preventDefault(); const f = sel.clip && findClip(sel.clip);
    if (f) { commit(); const [l, c] = f, len = c.end - c.start; const n = { ...JSON.parse(JSON.stringify(c)), id: uid(), start: c.end, end: c.end + len }; l.clips.push(n); l.clips.sort((a, b) => a.start - b.start); sel.clip = n.id; changed(true); } }
  else if (e.ctrlKey || e.metaKey || e.altKey && !k.startsWith('arrow')) return;
  else if (k === 't') tap(e.shiftKey);
  else if (k === 'm') { commit(); P.markers.push({ t, label: 'M' + (P.markers.length + 1) }); P.markers.sort((a, b) => a.t - b.t); changed(true); }
  else if (k === 's') { const f = sel.clip && findClip(sel.clip); if (f && t > f[1].start && t < f[1].end) { commit(); const [l, c] = f;
    const n = { ...JSON.parse(JSON.stringify(c)), id: uid(), start: t }; c.end = t; l.clips.push(n); l.clips.sort((a, b) => a.start - b.start); changed(true); } }
  else if (k === 'delete' || k === 'backspace') { const f = sel.clip && findClip(sel.clip); if (f) { commit(); f[0].clips.splice(f[0].clips.indexOf(f[1]), 1); sel.clip = null; changed(true); toast('Clip gelöscht – Strg+Z holt ihn zurück'); } }
  else if (k === 'arrowleft' || k === 'arrowright') { e.preventDefault(); const d = (k === 'arrowleft' ? -1 : 1) * frameDur() * (e.shiftKey ? 10 : 1);
    const f = sel.clip && findClip(sel.clip); if (f && e.altKey) { commit(); f[1].start = Math.max(0, f[1].start + d); f[1].end += d; changed(true); } else seek(t + d); }
  else if (k === 'home') seek(0);
});
let toastT;
function toast(m, ms = 3500) { const q = $('#queueInfo'); q.textContent = m; q.classList.add('meldung'); clearTimeout(toastT); toastT = setTimeout(() => { q.classList.remove('meldung'); updQueue(); }, ms); }
function updQueue() { const l = layerById(P.queueLayer); $('#queueInfo').textContent = P.queue.length ? 'Warteschlange → ' + (l ? l.name : '?') + ': ' + P.queue.length + ' Zeilen · nächste: „' + P.queue[0] + '“ (T drücken)' : ''; }

// ======================================================================= Inspector
const FONT_FAMILIES = new Set(['Poppins', 'DejaVu Sans']);
api('/fonts').then((list) => { for (const n of list) FONT_FAMILIES.add(n); fontDatalist(); }).catch(() => {});
const TEXT_FIELDS = [
  ['h', 'Schrift'], ['singleLine','Einzeilig','check'], ['font', 'Schriftart', 'font'], ['weight', 'Stärke', 'select', ['300', '400', '500', '600', '700', '800', '900']], ['italic', 'Kursiv', 'check'],
  ['size', 'Größe (% Höhe)', 'range', 2, 100, 0.5], ['lineHeight', 'Zeilenabstand', 'range', 0.7, 2, 0.05], ['letterSpacing', 'Laufweite (%)', 'range', -10, 50, 1],
  ['textCase', 'Schreibweise', 'select', ['none', 'upper', 'lower'], ['normal', 'GROSS', 'klein']],
  ['color', 'Farbe', 'color'], ['opacity', 'Deckkraft %', 'range', 0, 100, 1],
  ['h', 'Position'], ['x', 'X (%)', 'range', 0, 100, 0.5], ['y', 'Y (%)', 'range', 0, 100, 0.5],
  ['align', 'Ausrichtung', 'select', ['left', 'center', 'right'], ['links', 'mittig', 'rechts']], ['maxWidth', 'Max. Breite (%)', 'range', 5, 100, 1],
  ['h', 'Kontur und Schatten'], ['stroke', 'Kontur (% Größe)', 'range', 0, 30, 0.5], ['strokeColor', 'Konturfarbe', 'color'],
  ['shadow', 'Schatten', 'check'], ['shadowColor', 'Schattenfarbe', 'color'], ['shadowBlur', 'Weichheit', 'range', 0, 100, 1],
  ['shadowX', 'Versatz X', 'range', -50, 50, 1], ['shadowY', 'Versatz Y', 'range', -50, 50, 1],
  ['h', 'Hintergrund-Box'], ['box', 'Box', 'check'], ['boxColor', 'Boxfarbe', 'color'], ['boxOpacity', 'Deckkraft %', 'range', 0, 100, 1],
  ['boxPad', 'Innenabstand', 'range', 0, 100, 1], ['boxRadius', 'Rundung', 'range', 0, 100, 1],
];
function lookButtons(target, base = null) {
  // Bewegungen gehören zur gesamten Spur, auch wenn ein Clip eigene Schriftwerte hat.
  const fields = base ? TEXT_FIELDS : [...TEXT_FIELDS, ...scrollFields];
  const bar = document.createElement('div');
  bar.className = 'reihe';
  bar.append(button('Preset speichern', () => {
    const lyricsLook = readLook({ lyricsLook: { ...(base || scrollDefaults), ...target } }, fields);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ lyricsLook }, null, 2)], { type: 'application/json' }));
    a.download = 'Textstil.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }), button('Preset laden', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async () => {
      try {
        const data = JSON.parse(await input.files[0].text());
        const look = readLook(data, fields);
        commit();
        Object.assign(target, look);
        changed(true);
        if (data.res) toast('Textstil übernommen. Eigene Schriftdateien bei Bedarf neu laden.');
      } catch (e) { note('Preset laden', e.message); }
    };
    input.click();
  }));
  return bar;
}
// letzte Spalte: nur bei diesen Arten zeigen
const BG_FIELDS = [
  ['h', 'Hintergrund'], ['bgType', 'Art', 'select', ['color', 'gradient', 'image', 'loop'], ['Farbe', 'Verlauf', 'Bild', 'Loop']],
  ['color', 'Farbe 1', 'color', null, null, null, ['color', 'gradient']], ['color2', 'Farbe 2', 'color', null, null, null, ['gradient']],
  ['angle', 'Winkel', 'range', 0, 360, 1, ['gradient']],
  ['image', 'Bild', 'image', null, null, null, ['image']], ['fit', 'Einpassen', 'select', ['cover', 'contain', 'stretch'], ['füllen', 'einpassen', 'strecken'], null, ['image']],
  ['loop', 'Loop', 'loop', null, null, null, ['loop']],
  ['opacity', 'Deckkraft %', 'range', 0, 100, 1],
];
function row(label) {
  const w = document.createElement('div'); w.className = 'f';
  const lab = document.createElement('label'); lab.textContent = label; w.appendChild(lab);
  return w;
}
function field(obj, def, onchange, fallback) {
  const [k, label, type, a, b, c] = def;
  if (k === 'h') { const h = document.createElement('h4'); h.textContent = label; return h; }
  const w = row(label);
  const val = obj[k] !== undefined ? obj[k] : fallback?.[k];
  let inp;
  if (type === 'select') { inp = document.createElement('select'); a.forEach((o, i) => inp.add(new Option(b ? b[i] : o, o))); inp.value = val; }
  else if (type === 'check') { inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = !!val; }
  else if (type === 'color') { inp = document.createElement('input'); inp.type = 'color'; inp.value = val; }
  else if (type === 'range') {
    const d = document.createElement('div'); d.className = 'reihe';
    const r = document.createElement('input'); r.type = 'range'; r.min = a; r.max = b; r.step = c; r.value = val; r.setAttribute('aria-label', label);
    const n = document.createElement('input'); n.type = 'number'; n.step = c; n.value = val; n.setAttribute('aria-label', label);
    r.oninput = () => { n.value = r.value; onchange(k, +r.value, false); }; r.onchange = () => onchange(k, +r.value, true);
    n.onchange = () => { r.value = n.value; onchange(k, +n.value, true); };
    d.append(r, n); w.appendChild(d); return w;
  } else if (type === 'font') {
    inp = document.createElement('input'); inp.type = 'text'; inp.value = val; inp.setAttribute('list', 'fontList');
    const d = document.createElement('div'); d.className = 'reihe'; inp.style.flex = '1';
    const up = document.createElement('button'); up.className = 'btn'; up.textContent = 'Datei'; up.title = 'Schrift (TTF, OTF, WOFF) laden';
    up.onclick = () => pickFont((fam) => { inp.value = fam; onchange(k, fam, true); });
    inp.onchange = () => onchange(k, inp.value, true); d.append(inp, up); w.appendChild(d); return w;
  } else if (type === 'image') {
    inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = () => { const f = inp.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => onchange(k, r.result, true); r.readAsDataURL(f); };
    w.appendChild(inp); return w;
  } else if (type === 'loop') return loopField(w, val, (v) => onchange(k, v, true));
  else { inp = document.createElement('input'); inp.type = 'text'; inp.value = val; }
  inp.onchange = () => onchange(k, type === 'check' ? inp.checked : inp.value, true);
  if (type === 'color') inp.oninput = () => onchange(k, inp.value, false);
  w.appendChild(inp); return w;
}
/** Loop als Hintergrund: Look, Palette, aus dem Studio übernehmen oder Loop-Code einfügen */
function loopField(w, code, set) {
  const s = loopState(code);
  const d = document.createElement('div'); d.className = 'reihe';
  const look = document.createElement('select'); look.setAttribute('aria-label', 'Look');
  for (const l of LOOKS) look.add(new Option(l.name, l.id)); look.value = s.look;
  look.onchange = () => set(encodeCode(sanitize({ ...s, look: look.value, params: lookDefaults(look.value) })));
  const pal = document.createElement('select'); pal.setAttribute('aria-label', 'Palette');
  pal.add(new Option('Eigene Farben', '')); PALETTES.forEach((p, i) => pal.add(new Option(p.name, String(i))));
  pal.value = String(PALETTES.findIndex((p) => p.colors.join() === s.colors.join()));
  if (pal.value === '-1') pal.value = '';
  pal.onchange = () => { if (pal.value !== '') set(encodeCode(sanitize({ ...s, colors: [...PALETTES[+pal.value].colors] }))); };
  d.append(look, pal); w.appendChild(d);
  const frag = document.createDocumentFragment(); frag.append(w);
  const r2 = row('');
  const d2 = document.createElement('div'); d2.className = 'reihe';
  const fromStudio = document.createElement('button'); fromStudio.className = 'btn'; fromStudio.textContent = 'Aus dem Loop-Studio übernehmen';
  fromStudio.onclick = () => {
    const design = studioDesign();
    if (design) set(encodeCode(design));
  };
  const paste = document.createElement('button'); paste.className = 'btn'; paste.textContent = 'Loop-Code einfügen';
  paste.onclick = async () => { const v = await ask('Loop-Code einfügen', { text: 'Code aus dem Loop-Studio (beginnt mit „LZL1.“)', value: '' });
    if (!v) return; try { set(encodeCode(decodeCode(v))); } catch (e) { note('Loop-Code', e.message); } };
  d2.append(fromStudio, paste); r2.appendChild(d2); frag.append(r2);
  const h = document.createElement('p'); h.className = 'hint'; h.textContent = 'Ein Durchlauf dauert ' + String(s.duration).replace('.', ',') + ' s und wiederholt sich nahtlos über die Clip-Länge.';
  frag.append(h);
  const box = document.createElement('div'); box.append(frag); return box;
}
function fontDatalist() {
  let dl = $('#fontList'); if (!dl) { dl = document.createElement('datalist'); dl.id = 'fontList'; document.body.appendChild(dl); }
  dl.innerHTML = [...new Set([...FONT_FAMILIES, ...P.fonts.map((f) => f.family)])].sort((a, b) => a.localeCompare(b, 'de')).map((f) => '<option value="' + esc(f) + '">').join('');
}
function pickFont(cb) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.ttf,.otf,.woff,.woff2';
  i.onchange = () => { const f = i.files[0]; if (!f) return; const r = new FileReader();
    r.onload = async () => { const fam = f.name.replace(/\.[^.]+$/, ''); P.fonts = P.fonts.filter((x) => x.family !== fam); P.fonts.push({ family: fam, data: r.result });
      await loadFonts(); cb(fam); };
    r.readAsDataURL(f); };
  i.click();
}
async function loadFonts() {
  for (const f of P.fonts) {
    if ([...document.fonts].some((x) => x.family === f.family || x.family === '"' + f.family + '"')) continue;
    try { const ff = new FontFace(f.family, 'url(' + f.data + ')'); await ff.load(); document.fonts.add(ff); } catch (e) { console.warn(e); }
  }
  fontDatalist(); clearPreviewCache(); drawPreview();
}
async function ensureFontsUsed() {
  const fams = new Set();
  for (const l of P.layers) if (l.type === 'text') for (const c of [{}, ...l.clips]) { const s = styleOf(l, c); fams.add((s.italic ? 'italic ' : '') + s.weight + ' 40px "' + s.font + '"'); }
  await Promise.all([...fams].map((f) => document.fonts.load(f).catch(() => {})));
}

function numRow(label, val, step, onch, extra) {
  const w = row(label);
  const d = document.createElement('div'); d.className = 'reihe';
  const n = document.createElement('input'); n.type = 'number'; n.step = step; n.value = val; n.onchange = () => onch(+n.value); n.setAttribute('aria-label', label);
  d.appendChild(n); if (extra) d.appendChild(extra); w.appendChild(d); return w;
}
function textRow(label, val, onch, attrs = {}) {
  const w = row(label);
  const n = document.createElement(attrs.area ? 'textarea' : 'input'); if (!attrs.area) n.type = 'text'; n.value = val; n.setAttribute('aria-label', label);
  if (attrs.area) n.rows = 3; if (attrs.title) n.title = attrs.title; n.onchange = () => onch(n.value); w.appendChild(n); return w;
}
function selRow(label, val, opts, onch) {
  const w = row(label);
  const s = document.createElement('select'); opts.forEach(([v, tx]) => s.add(new Option(tx, v))); s.value = val; s.onchange = () => onch(s.value); s.setAttribute('aria-label', label); w.appendChild(s); return w;
}
const hint = (html, cls = 'hint') => { const p = document.createElement('p'); p.className = cls; p.innerHTML = html; return p; };
const button = (label, onclick, cls = 'btn') => { const b = document.createElement('button'); b.className = cls; b.textContent = label; b.onclick = onclick; return b; };
const visibleFields = (defs, st) => defs.filter((d) => !d[6] || d[6].includes(st.bgType));

let oneLineOnly = false;
function focusSong(l, c, move = true) {
  if (!l) return;
  tab = 'song';
  sel = { layer: l.id, clip: c?.id || null };
  if (c && move) {
    scrollX = Math.max(0, c.start - 1);
    seek(c.start + Math.min(0.2, (c.end - c.start) / 2));
  }
  changed(true, false);
  $('#inspector').scrollTop = 0;
}
function currentText() {
  const layers = P.layers.filter((l) => l.type === 'text' && l.visible);
  const selected = layers.find((l) => l.id === sel.layer);
  return selected || layers.find((l) => l.clips.length) || layers[0];
}
$('#songEdit').onclick = () => {
  const l = currentText();
  if (!l) return toast('Zuerst eine sichtbare Text-Ebene anlegen.');
  focusSong(
    l,
    l.clips.find((c) => t >= c.start && t < c.end) || l.clips.find((c) => c.id === sel.clip) || l.clips[0],
  );
};
function applySongStyle(l, c, patch) {
  if (oneLineOnly) {
    c.style = { ...c.style, ...patch };
  } else {
    Object.assign(l.style, patch);
    for (const other of l.clips) if (other.style) for (const k of Object.keys(patch)) delete other.style[k];
  }
}
function scrollControls(box, layer) {
  const values = scrollStyle(layer.style);
  const picker = selRow('Lyrics-Ansicht', values.lyricsView, views, value => {
    commit();
    layer.style.lyricsView = value;
    changed(true);
  });
  picker.querySelector('select').id = 'lyrics-view';
  picker.querySelector('label').htmlFor = 'lyrics-view';
  box.append(picker);
  if (!scrolls(layer)) return;
  const details = document.createElement('details');
  details.className = 'scroll-options';
  details.open = scrollOptionsOpen;
  details.ontoggle = () => { if (details.isConnected) scrollOptionsOpen = details.open; };
  const summary = document.createElement('summary');
  summary.textContent = 'Zeilen und Bewegung';
  details.append(summary);
  for (const def of scrollFields.slice(1)) {
    if (values.lyricsView === 'tunnel' && def[0].startsWith('above')) continue;
    let adjusting = false;
    details.append(field(values, def, (k, v, final) => {
      if (!adjusting) commit();
      adjusting = true;
      layer.style[k] = scrollStyle({ [k]: v })[k];
      if (final) changed(true);
      else { drawPreview(); persist(); }
    }));
  }
  details.append(hint('Gilt für die ganze Spur. Kurze Pausen werden überbrückt. Klicke im Bild auf eine Nachbarzeile, um dorthin zu springen.'));
  box.append(details);
}
let scrollOptionsOpen = false;
function songPanel(box) {
  const l = currentText();
  const clips = l ? [...l.clips].sort((a, b) => a.start - b.start) : [];
  const c =
    clips.find((item) => item.id === sel.clip) ||
    clips.find((item) => t >= item.start && t < item.end) ||
    clips[0];
  if (!c) {
    box.append(
      hint('Lade einen Song und erstelle eine Zeile pro Gesangsphrase.'),
      button('Audio laden', () => $('#bAudio').click()),
      button('Audio-Timing', () => $('#bTiming').click(), 'btn primaer'),
      button('Text importieren', () => $('#bImport').click()),
    );
    return;
  }
  sel = { layer: l.id, clip: c.id };
  const idx = clips.indexOf(c),
    st = styleOf(l, c);
  const group = (...items) => {
    const div = document.createElement('div');
    div.className = 'song-row';
    div.append(...items);
    box.append(div);
  };
  const select = (label, items, value, fn) => {
    const el = document.createElement('select');
    el.setAttribute('aria-label', label);
    for (const [v, title] of items) el.add(new Option(title, v));
    el.value = value;
    el.onchange = () => fn(el.value);
    return el;
  };
  const change = (patch) => {
    if (patch.singleLine && !st.singleLine && st.size > 20) patch.size = TEXT_STYLE.size;
    commit();
    applySongStyle(l, c, patch);
    changed(true);
  };
  const prev = button('←', () => focusSong(l, clips[idx - 1])),
    next = button('→', () => focusSong(l, clips[idx + 1]));
  prev.disabled = !idx;
  next.disabled = idx === clips.length - 1;
  prev.title = 'Vorige Zeile';
  next.title = 'Nächste Zeile';
  const jump = select(
    'Songzeile',
    clips.map((v, i) => [
      i,
      i + 1 + ' · ' + (v.review ? 'Prüfen · ' : '') + (v.section || '') + '  ' + v.text,
    ]),
    idx,
    (i) => focusSong(l, clips[i]),
  );
  group(prev, jump, next);
  scrollControls(box, l);
  const nav = document.createElement('div');
  nav.className = 'song-parts';
  for (const [i, v] of clips.entries()) {
    if (i && v.section === clips[i - 1].section && (v.section || i % 4)) continue;
    const b = button(v.section || 'Teil ' + (Math.floor(i / 4) + 1), () => focusSong(l, v), 'btn');
    b.title = v.start.toFixed(2) + ' s';
    b.dataset.start = v.start;
    if (i <= idx) nav.querySelector('.active')?.classList.remove('active');
    if (i <= idx) b.classList.add('active');
    nav.append(b);
  }
  box.append(nav);
  const control=document.createElement('label');
  control.className='ly-lead';
  const lead=document.createElement('input'),readout=document.createElement('output');
  lead.type='range';lead.id='song-lead';lead.min=Math.min(0,l.leadMs||0);lead.max=4000;lead.step=20;lead.value=l.leadMs||0;
  lead.setAttribute('aria-label','Textvorlauf für die ganze Spur');
  readout.textContent=leadLabel(+lead.value);
  control.append('Vorlauf · ganze Spur',readout,lead);
  let adjusting=false;
  lead.oninput=()=>{
    if(!adjusting)commit();
    adjusting=true;
    setLead(l,+lead.value,P.fps);
    readout.textContent=leadLabel(l.leadMs);
    drawTimeline();drawPreview();persist();
  };
  lead.onchange=()=>{adjusting=false;};
  control.ondblclick=()=>{lead.value=0;lead.oninput();lead.onchange();};
  box.append(control);
  const active = nav.querySelector('.active');
  if (active) nav.scrollLeft = Math.max(0, active.offsetLeft - 30);
  const edit = document.createElement('textarea');
  edit.id = 'songText';
  edit.rows = 2;
  edit.value = c.text;
  edit.setAttribute('aria-label', 'Gesungener Text');
  let dirty = false;
  edit.oninput = () => {
    if (!dirty) commit();
    dirty = true;
    c.text = edit.value;
    drawPreview();
    drawTimeline();
    persist();
    jump.selectedOptions[0].textContent = idx + 1 + ' · ' + c.text;
  };
  box.append(edit);
  const split = () => {
    const pair = splitLine(c, edit.selectionStart, P.fps, uid());
    if (!pair) return toast('Cursor zwischen zwei Wörter setzen.');
    commit();
    l.clips.splice(l.clips.indexOf(c), 1, ...pair);
    persist();
    focusSong(l, pair[1]);
    $('#songText').focus();
    $('#songText').setSelectionRange(0, 0);
  };
  const merge = () => {
    const before = clips[idx - 1];
    if (!before) return;
    const pos = before.text.length;
    commit();
    before.text = before.text.trimEnd() + ' ' + c.text.trimStart();
    before.end = Math.max(before.end, c.end);
    before.fadeOut = c.fadeOut;
    l.clips.splice(l.clips.indexOf(c), 1);
    persist();
    focusSong(l, before);
    $('#songText').focus();
    $('#songText').setSelectionRange(pos, pos);
  };
  edit.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter' && (st.singleLine || e.altKey)) {
      e.preventDefault();
      split();
    }
    if (e.key === 'Backspace' && !edit.selectionStart && !edit.selectionEnd && idx) {
      e.preventDefault();
      merge();
    }
  };
  const join = button('Mit voriger verbinden', merge);
  join.disabled = !idx;
  group(button('Teilen', split), join);
  group(
    select(
      'Format anwenden auf',
      [
        ['all', 'Ganze Spur'],
        ['one', 'Nur diese Zeile'],
      ],
      oneLineOnly ? 'one' : 'all',
      (v) => {
        oneLineOnly = v === 'one';
        renderInspector();
      },
    ),
    select(
      'Zeilenumbruch',
      [
        ['on', 'Einzeilig'],
        ['off', 'Umbruch'],
      ],
      st.singleLine ? 'on' : 'off',
      (v) => change({ singleLine: v === 'on' }),
    ),
  );
  const fonts = [
    ...new Set([
      st.font,
      'Arial',
      'Helvetica Neue',
      'Georgia',
      'Verdana',
      ...FONT_FAMILIES,
      ...P.fonts.map((f) => f.family),
    ]),
  ];
  const font = select(
    'Schriftart',
    fonts.map((f) => [f, f]),
    st.font,
    (v) => change({ font: v }),
  );
  for (const opt of font.options) opt.style.fontFamily = opt.value;
  const color = document.createElement('input');
  color.type = 'color';
  color.value = st.color;
  color.setAttribute('aria-label', 'Textfarbe');
  const live = (el, patch) => {
    let started = false;
    el.oninput = () => {
      if (!started) commit();
      started = true;
      applySongStyle(l, c, patch());
      drawPreview();
      persist();
    };
    el.onchange = () => {
      if (!started) commit();
      applySongStyle(l, c, patch());
      changed(true);
    };
  };
  live(color, () => ({ color: color.value }));
  group(
    font,
    button('+ Schrift', () => pickFont((f) => change({ font: f }))),
    color,
  );
  const toggle = (label, yes, patch) => {
    const b = button(label, () => change(patch));
    b.setAttribute('aria-pressed', String(!!yes));
    return b;
  };
  const size = document.createElement('input');
  size.type = 'range';
  size.min = 2;
  size.max = Math.max(20, st.size);
  size.step = 0.25;
  size.value = st.size;
  size.setAttribute('aria-label', 'Schriftgröße');
  const amount = document.createElement('span');
  amount.textContent = st.size + ' %';
  live(size, () => {
    amount.textContent = size.value + ' %';
    return { size: +size.value };
  });
  group('Größe', size, amount);
  group(
    toggle('Fett', +st.weight >= 700, { weight: +st.weight >= 700 ? '400' : '700' }),
    toggle('Kursiv', st.italic, { italic: !st.italic }),
    toggle('Schatten', st.shadow, { shadow: !st.shadow }),
    toggle('Box', st.box, { box: !st.box }),
  );
  group(
    ...[
      ['Oben', 16],
      ['Mitte', 50],
      ['Unten', 84],
    ].map(([label, y]) => button(label, () => change({ x: 50, y, align: 'center' }))),
  );
  box.append(
    hint(
      'Text direkt im Bild ziehen. Enter teilt am Cursor, Rücktaste am Zeilenanfang verbindet. Die Größe passt sich der verfügbaren Breite an.',
    ),
  );
  const section = document.createElement('input');
  section.type = 'text';
  section.value = c.section || '';
  section.placeholder = 'z. B. Strophe 1';
  section.setAttribute('aria-label', 'Abschnitt');
  section.onchange = () => {
    commit();
    const old = c.section;
    for (let i = idx; i < clips.length && clips[i].section === old; i++)
      clips[i].section = section.value.trim();
    changed(true);
  };
  const part = row('Abschnitt ab hier');
  part.append(section);
  box.append(part);
  group(
    button('Timing ändern', () => {
      tab = 'clip';
      renderInspector();
    }),
    button('Mehr Format', () => {
      tab = oneLineOnly ? 'clip' : 'layer';
      renderInspector();
    }),
  );
}

let movingText = null;
function targetText(e) {
  const rect = pv.getBoundingClientRect(),
    x = ((e.clientX - rect.left) * pv.width) / rect.width,
    y = ((e.clientY - rect.top) * pv.height) / rect.height;
  for (const l of P.layers) {
    if (!l.visible || l.type !== 'text') continue;
    if (scrolls(l)) {
      const b = scrollHits.get(l)?.findLast(b => x >= b.left - 6 && x <= b.right + 6 && y >= b.top - 6 && y <= b.bottom + 6);
      if (b) return { l, c: b.clip, b, rect, jump: t < b.clip.start || t >= b.clip.end };
      continue;
    }
    for (const c of [...l.clips].reverse()) {
      const b = clipCache.get(c.id)?.bounds;
      if (t >= c.start && t < c.end && b && x >= b.left - 6 && x <= b.right + 6 &&
          y >= b.top - 6 && y <= b.bottom + 6) return { l, c, b, rect };
    }
  }
}
pv.onpointerdown = (e) => {
  if (e.button !== 0 || movingText) return;
  const target = targetText(e);
  if (!target) return;
  if (playing) play();
  const { l, c } = target;
  if (target.jump) return focusSong(l, c);
  focusSong(l, c, false);
  movingText = { ...target, x: e.clientX, y: e.clientY, st: styleOf(l, c) };
  pv.setPointerCapture(e.pointerId);
  pv.style.cursor = 'grabbing';
};
pv.onpointermove = (e) => {
  if (!movingText) {
    const hit = targetText(e);
    pv.style.cursor = hit?.jump ? 'pointer' : hit ? 'grab' : 'default';
    return;
  }
  const { l, c, b, rect, st, x, y } = movingText;
  if (!movingText.started) {
    if (Math.hypot(e.clientX - x, e.clientY - y) < 3) return;
    commit();
    movingText.started = true;
  }
  const snap = (v) => (Math.abs(v - 50) < 1 ? 50 : v);
  const dx = clamp(
    snap(st.x + (100 * (e.clientX - x)) / rect.width) - st.x,
    (-100 * b.left) / pv.width,
    (100 * (pv.width - b.right)) / pv.width,
  );
  const dy = clamp(
    snap(st.y + (100 * (e.clientY - y)) / rect.height) - st.y,
    (-100 * b.top) / pv.height,
    (100 * (pv.height - b.bottom)) / pv.height,
  );
  applySongStyle(l, c, { x: clamp(st.x + dx, 0, 100), y: clamp(st.y + dy, 0, 100) });
  drawPreview();
};
pv.onlostpointercapture = () => {
  const save = movingText?.started;
  movingText = null;
  pv.style.cursor = 'grab';
  if (save) changed(true);
};
pv.ondblclick = () => {
  const el = $('#songText');
  if (el) {
    el.focus();
    el.select();
  }
};

function renderInspector() {
  const songMode=tab==='song';
  if(document.body.classList.contains('song-mode')!==songMode){
    document.body.classList.toggle('song-mode',songMode);
    requestAnimationFrame(layout);
  }
  document.querySelectorAll('#inspector nav button').forEach((b) => { b.classList.toggle('aktiv', b.dataset.tab === tab); b.setAttribute('aria-pressed', String(b.dataset.tab === tab)); });
  const box = $('#insp'); box.innerHTML = ''; fontDatalist();
  const set = (o, k, v, final) => { if (final) commit(); o[k] = v; if (k === 'width' || k === 'height') sizePreview(); changed(final || k === 'bgType'); };
  if(tab==='song')return songPanel(box);
  if (tab === 'project') {
    box.append(textRow('Name', P.name, (v) => { set(P, 'name', v.trim() || 'lyrics', true); $('#pname').value = P.name; }));
    box.append(hint('<b>LED-Wand</b> – frei einstellbare Pixelgröße'));
    box.append(numRow('Breite px', P.width, 1, (v) => set(P, 'width', clamp(Math.round(v), 16, 16384), true)));
    box.append(numRow('Höhe px', P.height, 1, (v) => set(P, 'height', clamp(Math.round(v), 16, 16384), true)));
    const calc = row('Rechner');
    const cd = document.createElement('div'); cd.className = 'reihe';
    cd.innerHTML = '<input id="cW" type="number" step="0.1" value="8" aria-label="Breite in Metern" style="width:58px">×<input id="cH" type="number" step="0.1" value="2" aria-label="Höhe in Metern" style="width:58px">m, Pitch <input id="cP" type="number" step="0.1" value="3.9" aria-label="Pixelabstand in mm" style="width:58px">mm';
    cd.append(button('Übernehmen', () => { commit(); P.width = Math.round(+$('#cW').value * 1000 / +$('#cP').value); P.height = Math.round(+$('#cH').value * 1000 / +$('#cP').value); sizePreview(); changed(true); }));
    calc.append(cd); box.append(calc);
    const wr = [];
    if (P.width % 4 || P.height % 4) wr.push("Breite/Höhe kein Vielfaches von 4 → HAP wird rechts/unten transparent aufgefüllt (ProRes auf gerade Zahl, PNG exakt). <a href='#' id='r4'>Auf Vielfaches von 4 runden</a>");
    if (P.width > 16384 || P.height > 16384) wr.push('Sehr große Auflösung – ggf. auf mehrere Dateien aufteilen.');
    box.append(hint('Seitenverhältnis ' + (P.width / P.height).toFixed(3).replace('.', ',') + ':1 · ' + (P.width * P.height / 1e6).toFixed(2).replace('.', ',') + ' MPixel' + (wr.length ? '<br><span class="warn">' + wr.join('<br>') + '</span>' : '')));
    const r4 = box.querySelector('#r4'); if (r4) r4.onclick = (e) => { e.preventDefault(); commit(); P.width = Math.round(P.width / 4) * 4; P.height = Math.round(P.height / 4) * 4; sizePreview(); changed(true); };
    box.append(hint('<b>Guide / Maske</b> – nur Vorschau, wird nicht exportiert'));
    (P.guides || []).forEach((g, i) => {
      const w = document.createElement('div'); w.className = 'f';
      w.innerHTML = '<label><input type="checkbox" ' + (g.on ? 'checked' : '') + '> ' + esc(g.name) + '</label><div class="reihe"><input type="range" min="0" max="100" value="' + esc(g.opacity) + '" aria-label="Deckkraft"><button class="btn ghost" title="Entfernen">Entfernen</button></div>';
      const [cb, rg, del] = w.querySelectorAll('input,button');
      cb.onchange = () => { commit(); g.on = cb.checked; changed(false); };
      rg.oninput = () => { g.opacity = +rg.value; drawPreview(); persist(); };
      del.onclick = () => { commit(); P.guides.splice(i, 1); changed(true); toast('Guide entfernt – Strg+Z holt ihn zurück'); };
      box.append(w);
    });
    box.append(button('Guide oder Maske (PNG) hinzufügen', () => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = () => { const f = inp.files[0]; if (!f) return; const fr = new FileReader();
        fr.onload = () => { commit(); P.guides.push({ name: f.name.replace(/\.[^.]+$/, ''), image: fr.result, opacity: /mask/i.test(f.name) ? 70 : 40, on: true }); changed(true); };
        fr.readAsDataURL(f); };
      inp.click();
    }));
    box.append(hint('<b>Zeit</b>'));
    box.append(selRow('Video-FPS', String(P.fps), [['23.976', '23,976'], ['24', '24'], ['25', '25'], ['29.97', '29,97'], ['30', '30'], ['50', '50'], ['59.94', '59,94'], ['60', '60']], (v) => set(P, 'fps', +v, true)));
    box.append(selRow('Timecode-Rate', P.tcRate, [['24', '24'], ['25', '25 (EBU)'], ['29.97df', '29,97 Drop-Frame'], ['29.97', '29,97 Non-Drop'], ['30', '30']], (v) => set(P, 'tcRate', v, true)));
    box.append(textRow('Start-Timecode', P.startTc, (v) => { if (TC_PATTERN.test(v)) set(P, 'startTc', v, true); else { toast('Format HH:MM:SS:FF'); renderInspector(); } }, { title: 'HH:MM:SS:FF – Timecode, bei dem der Song startet' }));
    box.append(numRow('Länge (s)', +P.duration.toFixed(3), 0.1, (v) => set(P, 'duration', Math.max(1, v), true)));
    box.append(hint('Endet bei ' + secToTc(P.duration)));
    box.append(hint('<b>Raster</b>'));
    box.append(numRow('BPM', P.bpm, 0.1, (v) => set(P, 'bpm', Math.max(0, v), true)));
    box.append(numRow('Erster Beat (s)', +P.beatOffset.toFixed(3), 0.01, (v) => set(P, 'beatOffset', v, true), button('Abspielkopf', () => set(P, 'beatOffset', t, true))));
    box.append(hint('Clips rasten an Beats, anderen Clips, Markern und dem Abspielkopf ein.'));
    if (P.markers.length) {
      box.append(hint('<b>Marker</b> (gehen in die Cue-Liste)'));
      P.markers.forEach((m, i) => {
        const r = textRow(secToTc(m.t), m.label, (v) => { commit(); m.label = v; changed(true); });
        r.style.gridTemplateColumns = '124px 1fr auto';
        r.appendChild(button('Entfernen', () => { commit(); P.markers.splice(i, 1); changed(true); }, 'btn ghost'));
        box.append(r);
      });
    }
  } else if (tab === 'layer') {
    const l = layerById(sel.layer); if (!l) return box.append(hint('Keine Ebene gewählt.'));
    box.append(textRow('Name', l.name, (v) => set(l, 'name', v, true)));
    box.append(hint(l.type === 'text' ? 'Text-Ebene. Der Stil gilt für alle Clips dieser Ebene; einzelne Clips können einen eigenen haben.' : 'Hintergrund-Ebene: Farbe, Verlauf, Bild oder Loop.'));
    box.append(field(l, ['opacity', 'Ebenen-Deckkraft %', 'range', 0, 100, 1], (k, v, f) => set(l, k, v, f)));
    box.append(numRow('Fade-In Standard (s)', l.style.fadeIn, 0.05, (v) => set(l.style, 'fadeIn', v, true)));
    box.append(numRow('Fade-Out Standard (s)', l.style.fadeOut, 0.05, (v) => set(l.style, 'fadeOut', v, true)));
    if (l.type === 'text') {
      scrollControls(box, l);
      box.append(lookButtons(l.style));
    }
    for (const d of (l.type === 'text' ? TEXT_FIELDS : visibleFields(BG_FIELDS, l.style))) box.append(field(l.style, d, (k, v, f) => set(l.style, k, v, f)));
    const r = document.createElement('div'); r.className = 'row';
    r.append(button('Clip-Stile zurücksetzen', () => { commit(); l.clips.forEach((c) => delete c.style); changed(true); }),
      button('Fades auf alle Clips', () => { commit(); l.clips.forEach((c) => { c.fadeIn = l.style.fadeIn; c.fadeOut = l.style.fadeOut; }); changed(true); }),
      button('Duplizieren', () => { commit(); const n = JSON.parse(JSON.stringify(l)); n.id = uid(); n.name += ' Kopie'; n.clips.forEach((c) => { c.id = uid(); }); P.layers.splice(P.layers.indexOf(l), 0, n); sel.layer = n.id; changed(true); }),
      button('Ebene löschen', () => {
        if (P.layers.length < 2) return toast('Die letzte Ebene bleibt');
        commit(); P.layers = P.layers.filter((x) => x !== l); if (P.queueLayer === l.id) { P.queueLayer = null; P.queue = []; }
        sel.layer = P.layers[0].id; changed(true); toast('Ebene „' + l.name + '“ gelöscht – Strg+Z holt sie zurück', 6000);
      }));
    box.append(r);
  } else {
    const f = sel.clip && findClip(sel.clip); if (!f) return box.append(hint('Kein Clip gewählt. Klick auf einen Clip in der Timeline; Doppelklick auf eine leere Stelle erzeugt einen.'));
    const [l, c] = f;
    if (l.type === 'text') box.append(textRow('Text', c.text, (v) => set(c, 'text', v, true), { area: true }));
    const tcIn = document.createElement('span'); tcIn.className = 'dim'; tcIn.textContent = secToTc(c.start);
    const tcOut = document.createElement('span'); tcOut.className = 'dim'; tcOut.textContent = secToTc(c.end);
    box.append(numRow('Start (s)', +c.start.toFixed(3), 0.01, (v) => set(c, 'start', clamp(v, 0, c.end - frameDur()), true), tcIn));
    box.append(numRow('Ende (s)', +c.end.toFixed(3), 0.01, (v) => set(c, 'end', Math.max(c.start + frameDur(), v), true), tcOut));
    const r = document.createElement('div'); r.className = 'row';
    r.append(button('Start auf Abspielkopf', () => { commit(); c.start = Math.min(t, c.end - frameDur()); changed(true); }),
      button('Ende auf Abspielkopf', () => { commit(); c.end = Math.max(t, c.start + frameDur()); changed(true); }),
      button('Lücke zum nächsten schließen', () => { const n = l.clips.find((x) => x.start > c.start && x !== c); if (n) { commit(); c.end = n.start; changed(true); } }));
    box.append(r);
    box.append(numRow('Fade-In (s)', c.fadeIn, 0.05, (v) => set(c, 'fadeIn', Math.max(0, v), true)));
    box.append(numRow('Fade-Out (s)', c.fadeOut, 0.05, (v) => set(c, 'fadeOut', Math.max(0, v), true)));
    const own = document.createElement('label'); own.className = 'ly-klein'; own.innerHTML = '<input type="checkbox"> Eigener Stil für diesen Clip';
    own.firstChild.checked = !!c.style; own.firstChild.onchange = (e) => { commit(); if (e.target.checked) c.style = {}; else delete c.style; changed(true); };
    box.append(document.createElement('hr'), own);
    if (c.style || l.type === 'bg') {
      if (!c.style) c.style = {};
      if (l.type === 'text') box.append(lookButtons(c.style, l.style));
      for (const d of (l.type === 'text' ? TEXT_FIELDS : visibleFields(BG_FIELDS, styleOf(l, c)))) box.append(field(c.style, d, (k, v, fin) => set(c.style, k, v, fin), l.style));
    }
  }
}
document.querySelectorAll('#inspector nav button').forEach((b) => { b.onclick = () => { tab = b.dataset.tab; $('#inspector').scrollTop = 0; renderInspector(); }; });

// ======================================================================= Allgemein
let inspT = 0;
function changed(full, save = true) {
  if (save) persist();
  drawPreview(); drawTimeline();
  if (full) { sizeTimeline(); drawTimeline(); renderHeads(); updQueue(); clearTimeout(inspT); renderInspector(); }
  else {
    clearTimeout(inspT);
    inspT = setTimeout(() => { if (!document.activeElement || !document.activeElement.matches('#insp input[type=range],#insp input[type=color]')) renderInspector(); }, 250);
  }
  $('#pvInfo').textContent = P.width + ' × ' + P.height + ' px · ' + P.layers.length + ' Ebenen';
}
function layout() { sizePreview(); sizeTimeline(); drawPreview(); drawTimeline(); }
window.addEventListener('resize', layout);
$('#bPlay').onclick = play; $('#bUndo').onclick = undo; $('#bRedo').onclick = redoF;
$('#bAddText').onclick = () => {
  commit(); const n = P.layers.filter((l) => l.type === 'text').length + 1;
  const l = { id: uid(), name: 'Text ' + n, type: 'text', visible: true, export: true, opacity: 100, style: { ...TEXT_STYLE, y: 75 }, clips: [] };
  P.layers.unshift(l); sel.layer = l.id; tab = 'layer'; changed(true);
};
function studioDesign(allowArt=false) {
  const raw = localStorage.getItem('lz-loops-state');
  if (!raw) return toast('Öffne zuerst ein Design im Loop-Studio.');
  const design = sanitize(JSON.parse(raw));
  if (design.source === 'media' && !(allowArt && design.artId)) return toast('Wähle im Studio einen Look. Lokale Bilder und Videos sind nicht im Loop-Code enthalten.', 7000);
  return design;
}
$('#bLoop').onclick = async () => {
  const design = studioDesign(true);
  if (!design) return;
  const image=design.source==='media'?await savedSource(design.artId).catch(()=>null):'';
  if(design.source==='media'&&!image)return toast('Hintergrund nicht mehr verfügbar.');
  commit();
  const layer = { id: uid(), name: design.name, type: 'bg', visible: true, export: true, opacity: 100,
    style: { ...BG_STYLE, bgType: 'loop', image, loop: encodeCode(design), fadeIn: 0, fadeOut: 0 }, clips: [] };
  const firstBg = P.layers.findIndex(l => l.type === 'bg');
  P.layers.splice(firstBg < 0 ? P.layers.length : firstBg, 0, layer);
  sel = { layer: layer.id, clip: newClip(layer, 0, P.duration).id };
  tab = 'layer';
  changed(true);
};
$('#bAddBg').onclick = () => {
  commit();
  const l = { id: uid(), name: 'Hintergrund ' + (P.layers.filter((x) => x.type === 'bg').length + 1), type: 'bg', visible: true, export: true, opacity: 100, style: { ...BG_STYLE }, clips: [] };
  P.layers.push(l); sel.layer = l.id; tab = 'layer'; changed(true);
};
$('#pvBg').onchange = (e) => { if (e.target.value === 'img') $('#fPvBg').click(); else { pvBg = e.target.value; drawPreview(); } };
$('#fPvBg').onchange = (e) => { const f = e.target.files[0]; if (!f) return; const i = new Image(); i.onload = () => { pvBgImg = i; pvBg = 'img'; drawPreview(); }; i.src = URL.createObjectURL(f); };

// ---------------------------------------------------------------- Projektdateien
$('#bNew').onclick = () => {
  if (playing) play();
  t = scrollX = 0; lastTap = null;
  commit(); P = newProject(); sel = { layer: P.layers[0].id, clip: null }; unloadAudio(); afterLoad(); layout();
  toast('Neues Projekt – Strg+Z holt das vorige zurück', 6000);
};
async function saveProject(asName) {
  try {
    const name = asName || P.name || 'lyrics'; if (asName) { P.name = asName; $('#pname').value = asName; }
    const r = await postJSON('/save', { name, project: P }); persist(); toast('Gespeichert: ' + r.file, 5000); renderInspector();
  } catch (e) { note('Speichern fehlgeschlagen', e.message); }
}
function downloadProject() {
  const b = new Blob([JSON.stringify(P)], { type: 'application/json' }); const a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = (P.name || 'lyrics') + '.lyricstudio.json'; a.click();
}
function openProjectData(data) {
  let np; try { np = typeof data === 'string' ? JSON.parse(data) : data; } catch { return note('Öffnen', 'Keine gültige Projektdatei.'); }
  if (!validProject(np)) return note('Öffnen', 'Keine gültige Projektdatei.');
  if (playing) play();
  t = scrollX = 0; oneLineOnly=false;
  commit(); P = np; sel = { layer: P.layers[0].id, clip: null }; lastTap = null; afterLoad(); layout();
  if(currentText()?.clips.length)$('#songEdit').click();
  if (P.note) toast(P.note, 15000);
}
$('#bSave').onclick = () => saveProject();
$('#bOpen').onclick = async () => {
  const d = $('#dOpen'), list = $('#oList'), recovery = $('#oRecovery'), previous = $('#oPrevious');
  recovery.hidden = true;
  recovery.open = false;
  previous.replaceChildren();
  list.innerHTML = '<li class="dim">Lade …</li>';
  d.showModal();
  try {
    const r = await api('/projects');
    $('#oFolder').textContent = r.folder;
    list.replaceChildren();
    const items = r.items.filter(i => i.kind !== 'sicherung');
    if (!items.length) list.innerHTML = '<li class="dim">Noch keine Projekte gespeichert.</li>';
    const backups = r.items.filter(i => i.kind === 'sicherung').sort((a, b) => b.mtime - a.mtime);
    recovery.hidden = !backups.length;
    for (const it of [...items.filter(i => !i.name.startsWith('_')), ...items.filter(i => i.name.startsWith('_')), ...backups]) {
      const backup = it.kind === 'sicherung';
      const li = document.createElement('li');
      li.tabIndex = 0;
      li.setAttribute('role', 'button');
      const name = document.createElement('span');
      name.className = 'grow';
      name.textContent = it.name + (it.name.startsWith('_autosave') ? ' (automatisch gesichert)' : '');
      li.append(name);
      if (backup || it.kind === 'vorlage') {
        const label = document.createElement('span');
        label.className = 'art';
        label.textContent = backup ? 'Gesichert am ' + new Date(it.mtime).toLocaleString('de-DE') : 'Vorlage';
        li.append(label);
      }
      const go = async () => {
        try {
          const pr = await api('/project?kind=' + it.kind + '&file=' + encodeURIComponent(it.file));
          if (backup && validProject(pr)) {
            pr.recoveryId = uid();
            pr.name = 'Kopie-' + pr.recoveryId + '-' + String(pr.name || it.name).slice(0, 24);
          }
          d.close();
          openProjectData(pr);
        } catch (e) { note('Öffnen', e.message); }
      };
      li.onclick = go;
      li.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
      (backup ? previous : list).append(li);
    }
  } catch (e) { list.innerHTML = '<li class="melden fehler">' + esc(e.message) + '</li>'; }
};
$('#oClose').onclick = () => $('#dOpen').close();
$('#oFile').onclick = () => $('#fOpen').click();
$('#oSaveAs').onclick = async () => { const n = await ask('Speichern unter', { text: 'Projektname', value: P.name || 'lyrics', ok: 'Speichern' }); if (n) { $('#dOpen').close(); saveProject(n.trim() || 'lyrics'); } };
$('#oDownload').onclick = downloadProject;
if (typeof window.showDirectoryPicker === 'function') {
  const status = $('#oBundleStatus'), save = $('#oBundleSave'), open = $('#oBundleOpen');
  $('#oBundle').hidden = false;
  async function bundle(saving) {
    save.disabled = open.disabled = true;
    const dialog = $('#dOpen');
    const controller = new AbortController();
    const cancel = () => controller.abort();
    dialog.addEventListener('close', cancel, { once:true });
    try {
      status.textContent = '';
      const dir = await window.showDirectoryPicker({ mode:saving ? 'readwrite' : 'read' });
      if (saving) {
        status.textContent = 'Paket wird gespeichert …';
        const copy = structuredClone(P);
        if (copy.audio && loadedAudioId !== copy.audio.id)
          throw Error('Das Audio ist nicht vollständig geladen. Bitte neu laden.');
        const name = await saveFolder(dir, copy, audioFile);
        status.textContent = 'Gespeichert in ' + name;
      } else {
        status.textContent = 'Dateien werden geprüft …';
        const { project, audio } = await loadFolder(dir);
        controller.signal.throwIfAborted();
        if (audio) {
          const saved = await api('/media?name=' + encodeURIComponent(audio.name),
            {method:'POST', body:audio, signal:controller.signal});
          if (saved.id !== project.audio.id) throw Error('Audio passt nicht zum Projekt.');
        }
        controller.signal.throwIfAborted();
        project.recoveryId = uid();
        project.name = 'Kopie-' + uid() + '-' + (project.name || 'Lyrics');
        dialog.close();
        openProjectData(project);
        status.textContent = '';
      }
    } catch (error) {
      status.textContent = error.name === 'AbortError' ? 'Vorgang abgebrochen.' : 'Projektpaket: ' + error.message;
    } finally {
      dialog.removeEventListener('close', cancel);
      save.disabled = open.disabled = false;
    }
  }
  save.onclick = () => bundle(true);
  open.onclick = () => bundle(false);
}
$('#oReveal').onclick = () => postJSON('/reveal', { path: $('#oFolder').textContent }).catch((e) => note('Ordner zeigen', e.message));
$('#fOpen').onchange = (e) => { const f = e.target.files[0]; if (!f) return; f.text().then((s) => { $('#dOpen').close(); openProjectData(s); }); e.target.value = ''; };

// ---------------------------------------------------------------- Audio
$('#bAudio').onclick = () => $('#fAudio').click();
let trained=null, trainingSource=null;
async function reference(){
  const blob=audioFile;
  if(!blob)return null;
  if(blob!==trainingSource){
    trainingSource=blob;
    trained=(async()=>{
      const ctx=new OfflineAudioContext(1,1,16000);
      const buf=await ctx.decodeAudioData(await blob.arrayBuffer());
      return trainRecording(buf.getChannelData(0),buf.sampleRate,()=>audioFile!==blob);
    })();
  }
  return trained;
}
function unloadAudio() { trained=trainingSource=null; if (audio.src) URL.revokeObjectURL(audio.src); audio.removeAttribute('src'); audio.load(); audioFile = null; audioName = ''; peaks = null; loadedAudioId = null; }
$('#fAudio').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const project = P;
  commit(); delete P.audio; loadedAudioId = null;
  loadAudio(f, f.name);
  try {
    toast('Audio wird im Projekt gespeichert …');
    const r = await api('/media?name=' + encodeURIComponent(f.name), { method: 'POST', body: f });
    if (P !== project || audioFile !== f) return;
    P.audio = { id: r.id, name: f.name }; loadedAudioId = r.id; persist(); toast('Audio gespeichert – bleibt beim Projekt', 3000);
  } catch (err) { toast('Audio nur vorübergehend geladen: ' + err.message, 6000); }
};
$('#bYtAudio').onclick = async () => {
  const url = await ask('Audio von YouTube', { text: 'YouTube-Adresse', value: P.source?.youtube || '', ok: 'Laden' }); if (!url) return;
  const btn = $('#bYtAudio'); btn.disabled = true;
  try {
    const { job } = await postJSON('/yt_audio', { url });
    const j = await runJob(job, (p) => toast(p + ' (dauert 10–90 s)', 60000));
    const r = j.result; commit(); P.audio = { id: r.id, name: r.title }; P.source = { ...(P.source || {}), youtube: url };
    await loadAudioRef(); toast('Audio geladen: ' + r.title, 4000);
  } catch (e) { toast('YouTube-Audio fehlgeschlagen', 4000); note('YouTube-Audio fehlgeschlagen', e.message + '\n\nTipp: „System prüfen“ öffnen oder die Audiodatei direkt laden.'); }
  btn.disabled = false;
};
async function loadAudioRef() {
  if (free()) return;
  if (!P.audio || P.audio.id === loadedAudioId) return;
  const ref = P.audio;
  unloadAudio();
  try {
    const r = await fetch(API + '/media?id=' + encodeURIComponent(ref.id)); if (!r.ok) throw new Error('nicht gefunden');
    const blob = await r.blob();
    if (P.audio !== ref) return;
    loadedAudioId = ref.id; await loadAudio(blob, ref.name, true);
  } catch { if (P.audio === ref) toast('Audio „' + ref.name + '“ nicht gefunden – bitte neu laden', 6000); }
}
async function loadAudio(f, name, quiet) {
  if (free()) return;
  if (audio.src) URL.revokeObjectURL(audio.src);
  audioFile = f; audioName = name; audio.src = URL.createObjectURL(f);
  audio.onloadedmetadata = async () => {
    if (quiet || !audio.duration || Math.abs(audio.duration - P.duration) <= 0.5) return;
    if (await ask('Projektlänge anpassen?', { text: 'Projektlänge auf die Audiolänge (' + audio.duration.toFixed(1).replace('.', ',') + ' s) setzen?', ok: 'Anpassen', cancel: 'Behalten' })) { commit(); P.duration = audio.duration; changed(true); }
  };
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)(); const buf = await ac.decodeAudioData(await f.arrayBuffer());
    const d = buf.getChannelData(0), per = Math.floor(buf.sampleRate / 100); peaks = new Float32Array(Math.ceil(d.length / per)); let mx = 0;
    for (let i = 0; i < peaks.length; i++) { let m = 0; for (let j = i * per, e2 = Math.min(d.length, j + per); j < e2; j++) { const v = Math.abs(d[j]); if (v > m) m = v; } peaks[i] = m; if (m > mx) mx = m; }
    if (mx) for (let i = 0; i < peaks.length; i++) peaks[i] /= mx;
    ac.close();
  } catch (err) { console.warn(err); toast('Wellenform nicht lesbar – Abspielen geht trotzdem'); }
  renderHeads(); drawTimeline();
}

// ======================================================================= Import
const dI = $('#dImport');
$('#bImport').onclick = () => {
  $('#iGo').disabled = false; $('#iMsg').className = 'hinweis';
  if (!free() && P.source?.youtube) { $('#iUrl').value = P.source.youtube; document.querySelector('input[name=ik][value=youtube]').checked = true; }
  const s = $('#iLayer'); s.innerHTML = ''; P.layers.filter((l) => l.type === 'text').forEach((l) => s.add(new Option(l.name, l.id)));
  const cur = layerById(sel.layer); if (cur && cur.type === 'text') s.value = cur.id;
  $('#iMsg').textContent = ''; dI.showModal();
};
$('#iCancel').onclick = () => dI.close();
$('#iGo').onclick = async () => {
  const kind = document.querySelector('input[name=ik]:checked').value, msg = $('#iMsg');
  try {
    let src;
    $('#iGo').disabled = true; msg.className = 'hinweis';
    if (kind === 'text') src = readText($('#iText').value);
    else if (kind === 'bibel') {
      const v = findeVerweisImText($('#iBibel').value); if (!v) throw new Error('Bibelstelle nicht erkannt (z. B. Joh 3,16-18)');
      const f = $('#iBibelDatei').files[0]; if (!f) throw new Error('Bibeldatei (JSON) wählen: { "Johannes": { "3": { "16": "…" } } }');
      let bibel; try { bibel = JSON.parse(await f.text()); } catch { throw new Error('Bibeldatei ist kein gültiges JSON'); }
      const fl = folien(bibel, v, 1); if (!fl.length) throw new Error(v.buch + ' ' + v.kapitel + ' steht nicht in der Bibeldatei');
      src = { lines: fl.map((x) => ({ text: x.text, start: null, end: null })), source: 'bibel' };
    }
    else if (kind === 'youtube') {
      const url = $('#iUrl').value.trim(); if (!url) throw new Error('Keine YouTube-Adresse angegeben');
      const { job } = await postJSON('/import', { kind: 'youtube', value: url, lang: $('#iLang').value });
      src = (await runJob(job, (p) => { msg.textContent = p; })).result;
      P.source = { ...(P.source || {}), youtube: url };
    } else {
      const f = $('#iFile').files[0]; if (!f) throw new Error('Datei wählen');
      if (kind === 'file' && /\.(txt|lrc|srt|vtt)$/i.test(f.name)) src = readText(await f.text(), f.name);
      else {
        msg.textContent = 'Lade Video hoch …';
        const up = await api('/upload?name=' + encodeURIComponent(f.name), { method: 'POST', body: f });
        const { job } = await postJSON('/import', { kind: 'video', value: up.path, ocrLang: $('#iOcr').value });
        src = (await runJob(job, (p) => { msg.textContent = p; })).result;
      }
    }
    let segs = splitText(src.lines, $('#iMode').value, +$('#iN').value, +$('#iMax').value);
    if ($('#iStrip').checked) segs = stripPunct(segs);
    if (!segs.length) throw new Error('Kein Text gefunden');
    const l = layerById($('#iLayer').value); if (!l) throw new Error('Keine Text-Ebene vorhanden');
    commit();
    const timed = segs.every((s) => s.start != null);
    if (document.querySelector('input[name=it]:checked').value === 'queue' && !timed) {
      P.queue = segs.map((s) => s.text); P.queueLayer = l.id; sel.layer = l.id; lastTap = null;
      toast(segs.length + ' Zeilen in der Warteschlange – abspielen und mit T im Takt eintappen', 6000);
    } else {
      let s0 = t; const dur = +$('#iDur').value || 2;
      for (const s of segs) { if (timed) newClip(l, s.start, s.end, s.text); else { newClip(l, s0, s0 + dur, s.text); s0 += dur; } }
      const end = Math.max(...l.clips.map((c) => c.end)); if (end > P.duration) P.duration = Math.ceil(end + 2);
      sel={layer:l.id,clip:l.clips[0]?.id};tab='song';
      if(l.clips.length)seek(l.clips[0].start+Math.min(.2,(l.clips[0].end-l.clips[0].start)/2));
      toast(segs.length + ' Clips angelegt', 4000);
    }
    dI.close(); changed(true);
  } catch (e) { msg.textContent = 'Fehler: ' + e.message; msg.className = 'melden fehler'; }
  $('#iGo').disabled = false;
};

// ======================================================================= Export
const dE = $('#dExport');
let codecInfo = null, exporting = null;
async function loadCodecs() {
  try { codecInfo = (await api('/diag')).codecs; } catch { codecInfo = null; }
  const boxes = [...dE.querySelectorAll('fieldset input[type=checkbox][value]')];
  for (const b of boxes) {
    const proOnly = free() && !['png_seq','h264_preview'].includes(b.value);
    const ok = !proOnly && (!codecInfo || codecInfo[b.value]?.available);
    b.disabled = !ok; b.closest('label').classList.toggle('aus', !ok);
    b.closest('label').title = proOnly ? 'Mit Pro verfügbar' : ok ? (codecInfo?.[b.value]?.external ? 'Lokal installiertes ffmpeg' : '') : (codecInfo?.[b.value]?.hint || 'Das ffmpeg dieser App kann dieses Format nicht schreiben');
    if (!ok) b.checked = false;
  }
  const tooLarge = Math.max(P.width,P.height) > 1920 || Math.min(P.width,P.height) > 1080;
  const background = P.layers.some(l => l.type !== 'text' && l.visible && l.export && l.clips.length);
  $('#exGo').disabled = free() && (tooLarge || background);
  if ($('#exGo').disabled) {
    $('#exMsg').textContent = tooLarge ? 'Bitte die Größe auf maximal 1920 × 1080 oder 1080 × 1920 setzen.' :
      'Bitte für den Free-Export die Hintergrund-Ebenen vom Export ausschließen.';
  } else if (codecInfo?.h264_preview?.hint) $('#exMsg').textContent = codecInfo.h264_preview.hint;
  if (!boxes.some((b) => b.checked)) { const first = boxes.find((b) => !b.disabled); if (first) first.checked = true; }
}
$('#bExport').onclick = async () => {
  $('#exInfo').textContent = P.width + ' × ' + P.height + ' px · ' + String(P.fps).replace('.', ',') + ' fps · ' + P.duration.toFixed(1).replace('.', ',') + ' s · Start-TC ' + P.startTc + ' @ ' + P.tcRate +
    ' · Ebenen im Export: ' + (P.layers.filter((l) => l.export && l.visible).map((l) => l.name).join(', ') || 'keine');
  $('#exGo').disabled = true;
  $('#exMsg').innerHTML = ''; $('#exProg').hidden = true; dE.showModal();
  await loadCodecs();
};
$('#exClose').onclick = () => { if (exporting) { exporting.cancel = true; $('#exMsg').textContent = 'Wird abgebrochen …'; } else dE.close(); };
dE.addEventListener('cancel', (e) => { if (exporting) { e.preventDefault(); exporting.cancel = true; } });

const safeKey = (s) => String(s).normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'ebene';
async function postRaw(p, body) { return api(p, { method: 'POST', body, headers: { 'Content-Type': 'application/octet-stream' } }); }

async function preloadImages() {
  const srcs = new Set();
  for (const l of P.layers) for (const c of [{}, ...l.clips]) { const s = styleOf(l, c); if (l.type === 'bg' && s.image) srcs.add(s.image); }
  await Promise.all([...srcs].map(async (src) => { const i = new Image(); i.src = src; await i.decode().catch(() => {}); imgCache.set(src, i); }));
}

$('#exGo').onclick = async () => {
  const codecs = [...dE.querySelectorAll('fieldset input[type=checkbox][value]:checked')].map((i) => i.value);
  const msg = $('#exMsg'), prog = $('#exProg'), bar = $('#exBar');
  msg.className = 'hinweis';
  if (!codecs.length) { msg.textContent = 'Mindestens ein Format wählen.'; return; }
  const layers = P.layers.filter((l) => l.export && l.visible);
  if (!layers.length) { msg.textContent = 'Keine Ebene ist zum Export markiert.'; return; }
  const combined = $('#exCombined').checked, perLayer = $('#exPerLayer').checked;
  const tasks = [];
  if (combined) tasks.push({ key: 'ALLE', label: 'Alle Ebenen', codecs, layers });
  if (perLayer) layers.forEach((l, i) => tasks.push({ key: 'E' + String(layers.length - i).padStart(2, '0') + '_' + safeKey(l.name), label: l.name, codecs: codecs.filter((c) => c !== 'h264_preview'), layers: [l] }));
  const work = tasks.filter((x) => x.codecs.length);
  if (!work.length && !$('#exClipPngs').checked) { msg.textContent = 'Nichts zu exportieren: Aufteilung wählen.'; return; }
  $('#exGo').disabled = true; prog.hidden = false; bar.style.width = '0%';
  exporting = { cancel: false };
  if (playing) play();
  let id = null;
  try {
    msg.textContent = 'Schriften und Bilder laden …'; await ensureFontsUsed(); await preloadImages();
    if (!free() && codecs.includes('h264_preview') && !P.audio && audioFile) {
      msg.textContent = 'Audio speichern …';
      const r = await api('/media?name=' + encodeURIComponent(audioName || 'audio'), { method: 'POST', body: audioFile });
      P.audio = { id: r.id, name: audioName || 'audio' }; loadedAudioId = r.id;
    }
    const proj = JSON.parse(JSON.stringify(P));
    proj.layers.forEach((l) => l.clips.forEach((c) => { c.fadeIn = +c.fadeIn || 0; c.fadeOut = +c.fadeOut || 0; }));
    msg.textContent = 'Export wird vorbereitet …';
    const st = await postJSON('/export/start', { project: proj, audioId: free() ? null : P.audio?.id || null, clips: $('#exClipPngs').checked, tasks: work.map(({ key, label, codecs: c }) => ({ key, label, codecs: c })) });
    id = st.id;
    const W = P.width, H = P.height, fps = P.fps, n = st.frames;
    const oc = new OffscreenCanvas(W, H), ctx = oc.getContext('2d', { willReadFrequently: true });
    const loopCv = new OffscreenCanvas(W, H), loopCtx = loopCv.getContext('2d');
    const exportScroll = createScroller(renderClip);
    const scrollTracks = new Map(layers.filter(scrolls).map(l => [l, { rows: orderedRows(l), style: scrollStyle(l.style) }]));
    const full = new Map(); // Clip in voller Größe, nur solange er aktiv ist
    const fullClip = (l, c) => {
      const key = c.id + '|' + JSON.stringify(styleOf(l, c)) + '|' + (c.text || '');
      let e = full.get(c.id);
      if (!e || e.key !== key) { const cv = new OffscreenCanvas(W, H); renderClip(cv.getContext('2d'), W, H, l, c); e = { key, cv }; full.set(c.id, e); }
      return e.cv;
    };
    // Einzelne Segmente als PNG
    if ($('#exClipPngs').checked) {
      const used = new Set();
      for (const l of [...layers].reverse()) {
        const sorted = [...l.clips].sort((a, b) => a.start - b.start);
        for (let k = 0; k < sorted.length; k++) {
          if (exporting.cancel) throw new Error('abgebrochen');
          const c = sorted[k];
          ctx.clearRect(0, 0, W, H); renderClip(ctx, W, H, l, c, c.start);
          let name = safeKey(l.name) + '_' + String(k + 1).padStart(3, '0') + '_' + safeKey(c.text || 'bg').slice(0, 30);
          const stem = name;
          for (let suffix = 2; used.has(name); suffix++) name = stem + '_' + suffix;
          used.add(name);
          await postRaw('/export/' + id + '/clip?name=' + encodeURIComponent(name), await oc.convertToBlob({ type: 'image/png' }));
          msg.textContent = 'Segmente als PNG ' + (k + 1) + '/' + sorted.length + ' (' + l.name + ')';
        }
      }
    }
    const total = st.tasks.length * n;
    for (let ti = 0; ti < st.tasks.length; ti++) {
      const task = work[ti], key = st.tasks[ti];
      const bottomUp = [...task.layers].reverse();
      let prevKey = null, pending = 0, lastProgress = 0;
      const flush = async () => { if (pending) { await postRaw('/export/' + id + '/frame?task=' + encodeURIComponent(key) + '&repeat=' + pending, new Uint8Array(0)); pending = 0; } };
      for (let i = 0; i < n; i++) {
        if (exporting.cancel) throw new Error('abgebrochen');
        const tt = i / fps;
        const active = [];
        for (const l of bottomUp) {
          const track = scrollTracks.get(l);
          if (track) {
            const frame = scrollAt(track.rows, tt, track.style);
            if (frame?.alpha > 0) active.push([l, track.rows[frame.index], frame.alpha * l.opacity / 100, frame]);
            continue;
          }
          for (const c of l.clips) {
            if (c.start <= tt && tt < c.end) { const a = Math.round(clipAlpha(c, tt) * l.opacity / 100 * 1000) / 1000; if (a > 0) active.push([l, c, a]); }
          }
        }
        const anim = active.some(([l, c]) => isLoop(l, c));
        const fkey = anim ? null : active.map(([, c, a, frame]) => [c.id, a, frame?.position].join(':')).join('|');
        if (i > 0 && fkey !== null && fkey === prevKey) { pending++; continue; }
        await flush();
        ctx.clearRect(0, 0, W, H);
        for (const [l, c, a, frame] of active) {
          ctx.globalAlpha = a;
          if (frame) exportScroll.draw(ctx, l, frame);
          else if (isLoop(l, c)) { loopCtx.clearRect(0, 0, W, H); renderClip(loopCtx, W, H, l, c, tt); ctx.drawImage(loopCv, 0, 0); }
          else ctx.drawImage(fullClip(l, c), 0, 0);
        }
        ctx.globalAlpha = 1;
        for (const cid of full.keys()) if (!active.some(([, c]) => c.id === cid)) full.delete(cid);
        const img = ctx.getImageData(0, 0, W, H);
        await postRaw('/export/' + id + '/frame?task=' + encodeURIComponent(key), img.data);
        prevKey = fkey;
        if (performance.now() - lastProgress > 150) {
          lastProgress = performance.now();
          const done = ti * n + i;
          bar.style.width = (done / total * 100).toFixed(1) + '%';
          msg.textContent = task.label + ': Bild ' + (i + 1) + ' von ' + n + ' · Datei ' + (ti + 1) + ' von ' + st.tasks.length;
        }
      }
      await flush();
      msg.textContent = task.label + ': ffmpeg schließt die Dateien …';
      await postRaw('/export/' + id + '/task-end?task=' + encodeURIComponent(key), new Uint8Array(0));
      full.clear();
    }
    bar.style.width = '100%';
    msg.textContent = 'Cue-Liste, Projektdatei und Anleitung schreiben …';
    const r = await postRaw('/export/' + id + '/finish?zip=' + ($('#exZip').checked ? '1' : '0'), new Uint8Array(0));
    id = null;
    msg.innerHTML = '<b>Fertig.</b> ' + (r.files.length ? esc(r.files.join(', ')) : 'Nur Segmente und Cue-Liste') + '<br><span class="dim">Ordner: ' + esc(r.folder) + '</span><br>';
    msg.append(button('Im Ordner zeigen', () => postJSON('/reveal', { path: r.folder }).catch((e) => note('Ordner zeigen', e.message))));
    if (r.zip) { const a = document.createElement('a'); a.className = 'btn'; a.href = API + '/download?id=' + st.id; a.textContent = 'ZIP herunterladen'; a.download = r.zip; msg.append(a); }
  } catch (e) {
    if (id) await postRaw('/export/' + id + '/cancel', new Uint8Array(0)).catch(() => {});
    msg.className = 'melden fehler';
    msg.textContent = exporting.cancel ? 'Export abgebrochen – angefangene Dateien wurden gelöscht.' : 'Fehler: ' + e.message;
  }
  prog.hidden = true; $('#exGo').disabled = false; exporting = null;
};

// ======================================================================= System
$('#bSys').onclick = async () => {
  const d = $('#dSys'), out = $('#sysOut'); out.textContent = 'Prüfe …'; d.showModal();
  try {
    const r = await api('/diag');
    const rowh = (ok, label, val, fix) => '<tr><td class="zust' + (ok ? '' : ' fehlt') + '"></td><td>' + label + '</td><td>' + esc(val || 'fehlt') + (ok || !fix ? '' : '<div class="hint">' + fix + '</div>') + '</td></tr>';
    const c = r.codecs || {};
    out.innerHTML = '<table>' +
      rowh(r.ffmpeg, 'ffmpeg', r.ffmpeg ? 'vorhanden' : null, 'Die App bringt ffmpeg mit; im Browserbetrieb: <code>brew install ffmpeg</code>') +
      Object.entries(c).map(([, v]) => rowh(v.available, v.label, v.available ? (v.external ? 'lokal installiertes ffmpeg' : 'ja') : 'nein', v.hint ? esc(v.hint) : v.label.startsWith('HAP') ? 'ffmpeg ohne HAP (snappy) – ProRes 4444 und PNG gehen trotzdem' : '')).join('') +
      rowh(r.speech, 'Whisper · Audio-Timing', r.speech ? 'bereit' : null, 'whisper-cli und GGML-Modell unter ~/.cache/whisper-cpp einrichten') +
      rowh(!!r.yt_dlp, 'yt-dlp (YouTube)', r.yt_dlp, "<code>brew install yt-dlp</code> oder <code>pip install -U 'yt-dlp[default]'</code>") +
      rowh(!!r.deno, 'Deno (YouTube-JavaScript)', r.deno, 'für YouTube nötig: <code>brew install deno</code>') +
      rowh(!!r.tesseract, 'Tesseract (Texterkennung)', r.tesseract, 'optional: <code>brew install tesseract tesseract-lang</code>') +
      rowh(true, 'Datenordner', r.data) + '</table>';
    if(r.mcp){
      const config=document.createElement('textarea');
      config.readOnly=true;config.rows=5;config.setAttribute('aria-label','MCP-Konfiguration');
      config.value=JSON.stringify({mcpServers:{'lz-loops':r.mcp}},null,2);
      out.append(hint('<b>KI-Anbindung über MCP</b> · Node.js ab Version 22. Ein verbundener Client kann gespeicherte Songs lesen und Kopien anlegen.'),config,
        button('MCP-Konfiguration kopieren',async()=>{
          try{await navigator.clipboard.writeText(config.value);toast('Kopiert');}
          catch{config.focus();config.select();}
        }));
    }
  } catch (e) { out.innerHTML = '<p class="melden fehler">' + esc(e.message) + '</p>'; }
};
$('#sysClose').onclick = () => $('#dSys').close();
setInterval(() => fetch(API + '/ping', { cache: 'no-store' }).then((r) => setOnline(r.ok)).catch(() => setOnline(false)), 4000);
window.addEventListener('beforeunload', () => { try { localStorage.setItem('lyricstudio', JSON.stringify(P)); } catch { /* voll */ } });

setupSpeech({
  project:()=>P, selected:()=>sel.layer, api, postJSON, runJob, seek,
  renderClip,reference,position:()=>t,
  saveLead:(mode,value)=>{P.liveLead={...P.liveLead,[mode]:value};persist();},
  saveLines:lines=>{commit();P.liveLines=lines;persist();},
  pause:()=>{if(playing)play();},
  apply:(rows,original,sing,leadMs)=>{
    if(!rows.length)return;
    oneLineOnly=false;
    commit();
    const style={...original?.style};
    if(sing){if(!style.singleLine)style.size=TEXT_STYLE.size;style.singleLine=true;}
    const layer=songLayer(rows,style,sing?'Mitsingen':'Audio-Timing');
    layer.leadMs=leadMs;
    if(original){original.visible=false;original.export=false;}
    P.layers.unshift(layer);P.duration=Math.max(P.duration,rows.at(-1).end);
    sel={layer:layer.id,clip:layer.clips[0].id};tab='song';scrollX=Math.max(0,rows[0].start-1);
    seek(rows[0].start);changed(true);
    toast('Neue Spur übernommen. Rückgängig holt den vorherigen Stand zurück.');
  }
});

// ======================================================================= Start
applyTheme(localStorage.getItem('lz-loops-theme') || 'auto');
setOnline(true);
document.fonts.addEventListener('loadingdone', () => { clipCache.clear(); drawPreview(); });
setInterval(() => { ensureFontsUsed(); }, 3000);
window.LS = { get P() { return P; }, set P(v) { P = v; afterLoad(); layout(); }, seek, tap, play, renderClip, secToTc };
afterLoad(false); layout();
if(currentText()?.clips.some(c=>c.section))$('#songEdit').click();
document.fonts.ready.then(() => { clipCache.clear(); layout(); changed(true, false); });
