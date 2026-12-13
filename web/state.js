// Zustand eines Designs, Loop-Code (zum Weitergeben) und Titel-Ebene.
import { LOOKS, PALETTES, PARAMS } from './looks.js';
import { camDefaults, sanitizeCam } from './displaycam.js';

export const SCREENS = [
  { id: 'hd', name: 'Full HD', w: 1920, h: 1080 },
  { id: 'uhd', name: '4K UHD', w: 3840, h: 2160 },
  { id: 'hoch', name: 'Hochkant', w: 1080, h: 1920 },
  { id: 'breit', name: 'Ultrabreit 21:9', w: 2560, h: 1080 },
  { id: 'band', name: 'LED-Band 32:9', w: 3840, h: 1080 },
  { id: 'eigen', name: 'Eigene Größe', w: 0, h: 0 },
];

export function lookDefaults(lookId) {
  const look = LOOKS.find((l) => l.id === lookId) || LOOKS[0];
  const params = {};
  for (const p of PARAMS) params[p.key] = p.look ? look.defaults[p.key] : p.def;
  return params;
}

export function defaultState() {
  return {
    v: 1,
    name: 'Mein Loop',
    look: LOOKS[0].id,
    finish: 0,
    finishAmount: 0.5,
    colors: [...PALETTES[0].colors],
    params: lookDefaults(LOOKS[0].id),
    seed: 7,
    duration: 12,
    fps: 30,
    width: 1920,
    height: 1080,
    text: { content: '', style: 'klar', size: 0.09, y: 0.5, color: '#ffffff', weight: 700 },
    source: 'look',
    cam: camDefaults(),
  };
}

const B64 = { '+': '-', '/': '_' };
export function encodeCode(state) {
  const {artId, ...shareable} = state;
  const json = JSON.stringify(shareable);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return 'LZL1.' + btoa(bin).replace(/[+/]/g, (c) => B64[c]).replace(/=+$/, '');
}

/** Loop-Code lesen. Fehlende Felder kommen aus der Voreinstellung, Unbekanntes fällt weg. */
export function decodeCode(code) {
  const m = String(code).trim().match(/^LZL1\.([A-Za-z0-9_-]+)$/);
  if (!m) throw new Error('Das ist kein Loop-Code (er beginnt mit „LZL1.“).');
  let b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const raw = JSON.parse(new TextDecoder().decode(bytes));
  return sanitize(raw);
}

export function sanitize(raw) {
  const d = defaultState();
  const s = { ...d, ...raw };
  if (!LOOKS.some((l) => l.id === s.look)) s.look = d.look;
  s.params = { ...lookDefaults(s.look), ...(raw.params || {}) };
  for (const p of PARAMS) {
    const v = Number(s.params[p.key]);
    s.params[p.key] = Number.isFinite(v) ? Math.min(p.max, Math.max(p.min, v)) : d.params[p.key];
  }
  s.colors = (Array.isArray(raw.colors) ? raw.colors : d.colors)
    .filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 5);
  if (s.colors.length < 2) s.colors = d.colors;
  s.text = { ...d.text, ...(raw.text || {}) };
  s.width = clampInt(s.width, 16, 8192, d.width);
  s.height = clampInt(s.height, 16, 8192, d.height);
  s.duration = Math.min(120, Math.max(2, Number(s.duration) || d.duration));
  s.fps = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60].includes(Number(s.fps)) ? Number(s.fps) : d.fps;
  s.finish = clampInt(s.finish, 0, 8, 0);
  s.finishAmount = Math.min(1, Math.max(0, Number(s.finishAmount) || 0));
  s.seed = clampInt(s.seed, 0, 999, d.seed);
  // Eigenes Bild/Video steckt nicht im Code (nur auf diesem Rechner), daher fällt die Quelle beim Weitergeben auf den Look zurück
  s.source = s.source === 'media' ? 'media' : 'look';
  s.drift=Math.max(0,Math.min(1,Number(raw.drift)||0));
  s.cam = sanitizeCam(raw.cam);
  return s;
}

function clampInt(v, min, max, fallback) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

/** Bildanzahl eines Loops: ganze Bilder, damit Bild N wieder Bild 0 ist. */
export function frameCount(state) {
  return Math.max(2, Math.round(state.duration * state.fps));
}

/** Titel in ein Canvas der Zielgröße zeichnen (vormultipliziert über WebGL hochgeladen). */
export function drawText(canvas, text, w, h, colors) {
  const content = (text.content || '').trim();
  if (!content) return null;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  const size = Math.max(8, text.size * h);
  const style = text.style;
  const lines = (style === 'gesperrt' ? content.toUpperCase() : content).split('\n');
  const weight = style === 'gesperrt' ? 300 : text.weight;
  ctx.font = `${weight} ${size}px "Public Sans", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) ctx.letterSpacing = style === 'gesperrt' ? `${size * 0.28}px` : `${-size * 0.01}px`;
  const lh = size * 1.15;
  const y0 = text.y * h - ((lines.length - 1) * lh) / 2;
  if (style === 'band') {
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const pad = size * 0.6;
    ctx.fillStyle = hexA(colors[0], 0.6);
    roundRect(ctx, w / 2 - widest / 2 - pad, y0 - lh / 2 - pad * 0.4, widest + pad * 2, lh * lines.length + pad * 0.8, size * 0.3);
    ctx.fill();
  }
  lines.forEach((line, i) => {
    const y = y0 + i * lh;
    ctx.save();
    if (style === 'schein') {
      ctx.shadowColor = hexA(text.color, 0.85);
      ctx.shadowBlur = size * 0.45;
      ctx.fillStyle = text.color;
      ctx.fillText(line, w / 2, y);
      ctx.shadowBlur = size * 0.15;
    } else if (style === 'schatten') {
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = size * 0.25;
      ctx.shadowOffsetY = size * 0.06;
    }
    if (style === 'kontur') {
      ctx.lineWidth = Math.max(1, size * 0.035);
      ctx.strokeStyle = text.color;
      ctx.strokeText(line, w / 2, y);
    } else {
      ctx.fillStyle = text.color;
      ctx.fillText(line, w / 2, y);
    }
    ctx.restore();
  });
  return canvas;
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function textKey(state, w, h) {
  return JSON.stringify([state.text, w, h, state.colors[0]]);
}
