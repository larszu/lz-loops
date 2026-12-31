// Lyrics – reine Funktionen ohne DOM: Timecode, Textquellen lesen, Aufteilen, Texterkennung zusammenfassen.
// Läuft im Browser (lyrics.js) und im Server (electron/lyrics.cjs) und wird in tests/lyrics-core.test.mjs geprüft.

// Dieselbe Prüfung vor dem Öffnen und vor dem Ersetzen einer Projektdatei.
export function validProject(p) {
  return p && [p.width, p.height].every(n => Number.isInteger(n) && n >= 16 && n <= 16384) &&
    Number.isFinite(p.duration) && p.duration > 0 && Number.isFinite(p.fps) && p.fps > 0 &&
    Array.isArray(p.layers) && p.layers.length && p.layers.every(l => l?.style && ['text', 'bg'].includes(l.type) &&
      Array.isArray(l.clips) && l.clips.every(c => Number.isFinite(c?.start) && Number.isFinite(c.end))) &&
    ['fonts', 'queue', 'markers', 'guides'].every(k => p[k] == null || Array.isArray(p[k]));
}

// ------------------------------------------------------------------ Timecode
/** '24','25','29.97df','29.97','30','50','59.94','60' → nominal, echte Rate, Drop-Frame */
export function fpsInfo(rate) {
  rate = String(rate);
  const df = rate.endsWith('df');
  const r = parseFloat(rate);
  const nom = Math.round(r);
  return { nom, real: Math.abs(r - nom) > 0.001 ? nom * 1000 / 1001 : nom, df };
}

export function tcToFrames(tc, rate) {
  const { nom, df } = fpsInfo(rate);
  const [h, m, s, f] = String(tc).split(/[:;.]/).map(Number);
  let n = ((h * 60 + m) * 60 + s) * nom + f;
  if (df) { const d = nom === 30 ? 2 : 4, mins = h * 60 + m; n -= d * (mins - Math.floor(mins / 10)); }
  return n;
}

export function framesToTc(n, rate) {
  const { nom, df } = fpsInfo(rate);
  if (df) {
    const d = nom === 30 ? 2 : 4, p10 = nom * 600 - d * 9, p1 = nom * 60 - d;
    const D = Math.floor(n / p10), M = n % p10;
    n += d * 9 * D + (M > d ? d * Math.floor((M - d) / p1) : 0);
  }
  const p = (x) => String(x).padStart(2, '0');
  return p(Math.floor(n / (nom * 3600)) % 24) + ':' + p(Math.floor(n / (nom * 60)) % 60) + ':' + p(Math.floor(n / nom) % 60) + (df ? ';' : ':') + p(n % nom);
}

/** Sekunden ab Projektbeginn → Timecode */
export function secToTc(sec, startTc, rate) {
  return framesToTc(tcToFrames(startTc, rate) + Math.round(sec * fpsInfo(rate).real), rate);
}

export function tcToSec(tc, startTc, rate) {
  return (tcToFrames(tc, rate) - tcToFrames(startTc, rate)) / fpsInfo(rate).real;
}

export const TC_PATTERN = /^\d\d[:;]\d\d[:;]\d\d[:;.]\d\d$/;

// ------------------------------------------------------------------ Quellen
const ts = (x) => { const [h, m, s] = x.replace(',', '.').split(':'); return Number(h) * 3600 + Number(m) * 60 + parseFloat(s); };

/** SRT/VTT → [{text,start,end}]; rollende Auto-Untertitel werden zusammengefasst. */
export function parseSubs(raw, rolling = true) {
  const res = [];
  for (const block of String(raw).replace(/\r/g, '').split(/\n\s*\n/)) {
    const m = block.match(/(\d+:\d\d:\d\d[.,]\d+)\s*-->\s*(\d+:\d\d:\d\d[.,]\d+)/);
    if (!m) continue;
    const rest = block.slice(m.index + m[0].length);
    let body = rest.includes('\n') ? rest.slice(rest.indexOf('\n') + 1) : '';
    body = body.replace(/<[^>]+>/g, '').replace(/\[.*?\]|\u266a/g, '');
    const lines = body.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    res.push({ text: rolling ? lines[lines.length - 1] : lines.join('\n'), start: ts(m[1]), end: ts(m[2]) });
  }
  if (!rolling) return res;
  const merged = [];
  for (const r of res) {
    const last = merged[merged.length - 1];
    if (last && last.text === r.text && r.start <= last.end + 0.05) last.end = Math.max(last.end, r.end);
    else if (r.end - r.start > 0.05) merged.push({ ...r });
  }
  return merged;
}

export function parseLrc(text) {
  const res = [];
  for (const l of String(text).split(/\r?\n/)) {
    const m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)/);
    if (m) res.push({ text: m[3].trim(), start: Number(m[1]) * 60 + parseFloat(m[2]), end: null });
  }
  res.forEach((r, i) => { r.end = i + 1 < res.length ? res[i + 1].start : r.start + 4; });
  return res.filter((r) => r.text);
}

export const isLrc = (text) => /^\[\d+:\d+/m.test(String(text));

/** Text, LRC, SRT oder VTT erkennen und lesen → {lines, source} */
export function readText(text, fileName = '') {
  if (/\.(srt|vtt)$/i.test(fileName) || /^\s*(WEBVTT|\d+\s*\n\d+:\d\d:\d\d[.,]\d+\s*-->)/.test(text)) return { lines: parseSubs(text, /\.vtt$/i.test(fileName) || /^\s*WEBVTT/.test(text)), source: 'subs' };
  if (isLrc(text)) return { lines: parseLrc(text), source: 'lrc' };
  return { lines: String(text).split(/\r?\n/).map((t) => ({ text: t, start: null, end: null })), source: 'text' };
}

// ------------------------------------------------------------------ Aufteilen
/** mode: word | words (n Wörter) | half (Halbsätze, max. Zeichen) | line. Zeiten werden nach Zeichenlänge verteilt. */
export function splitText(lines, mode = 'half', n = 3, maxChars = 28) {
  const out = [];
  n = Math.max(1, Math.trunc(n) || 1);
  for (const { text: raw, start: s, end: e } of lines) {
    const text = String(raw).split(/\s+/).filter(Boolean).join(' ');
    if (!text) continue;
    let parts;
    if (mode === 'line') parts = [text];
    else if (mode === 'word') parts = text.split(' ');
    else if (mode === 'words') { const w = text.split(' '); parts = []; for (let i = 0; i < w.length; i += n) parts.push(w.slice(i, i + n).join(' ')); }
    else {
      parts = [];
      for (const p of text.split(/(?<=[,;:.!?\u2013\u2014-])\s+/)) {
        const stack = [p];
        while (stack.length) {
          const q = stack.shift(), w = q.split(' ');
          if (q.length > maxChars && w.length > 1) { const m = Math.floor(w.length / 2); stack.unshift(w.slice(0, m).join(' '), w.slice(m).join(' ')); }
          else parts.push(q);
        }
      }
    }
    if (s != null && e != null) {
      const total = parts.reduce((a, p) => a + p.length, 0) || 1;
      let t = s;
      for (const p of parts) { const d = (e - s) * p.length / total; out.push({ text: p, start: t, end: t + d }); t += d; }
    } else for (const p of parts) out.push({ text: p, start: null, end: null });
  }
  return out;
}

export function stripPunct(segs) {
  return segs.map((s) => ({ ...s, text: s.text.replace(/[\s,;:.\u2013\u2014-]+$/, '') || s.text }));
}

// ------------------------------------------------------------------ Texterkennung
/** Ähnlichkeit 0…1 (Levenshtein, ohne Groß/klein) */
export function similar(a, b) {
  a = a.toLowerCase(); b = b.toLowerCase();
  if (!a.length && !b.length) return 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length);
}

export function cleanOcr(txt) {
  txt = String(txt).replace(/(?<!\S)\|(?!\S)/g, 'I');
  return (txt.match(/[\p{L}\p{N}_'’!?,.-]+/gu) || []).filter((w) => w.length > 1 || 'ia'.includes(w.toLowerCase())).join(' ');
}

/** Erkannten Text je Bild (Abstand 1/fps) zu Zeitbereichen zusammenfassen. */
export function mergeOcr(texts, fps = 2) {
  const res = [];
  texts.forEach((raw, i) => {
    const txt = cleanOcr(raw), t = i / fps, last = res[res.length - 1];
    if (last && similar(last.text, txt) > 0.7) last.end = t + 1 / fps;
    else if (txt.length >= 3) res.push({ text: txt, start: t, end: t + 1 / fps });
  });
  return res.filter((r) => r.end - r.start >= 0.5);
}

// ------------------------------------------------------------------ Export-Hilfen
export function clipAlpha(c, t) {
  let a = 1;
  if (c.fadeIn > 0 && t < c.start + c.fadeIn) a = Math.min(a, (t - c.start) / c.fadeIn);
  if (c.fadeOut > 0 && t > c.end - c.fadeOut) a = Math.min(a, (c.end - t) / c.fadeOut);
  return Math.max(0, Math.min(1, a));
}

/** Cue-Liste fürs Lichtpult (Semikolon, mit BOM für Excel) */
export function cueCsv(P) {
  const rows = [];
  for (const l of P.layers) for (const c of l.clips) rows.push(['Clip', l.name, c.start, c.end, c.text || '']);
  for (const m of P.markers || []) rows.push(['Marker', '', m.t, m.t, m.label || '']);
  const dur = Number(P.duration);
  const q = (v) => (/[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  const out = [['Nr', 'Typ', 'Ebene', 'TC In', 'TC Out', 'Sek In', 'Sek Out', 'Text'].join(';')];
  rows.filter((r) => r[2] < dur).map((r) => [r[0], r[1], r[2], Math.min(r[3], dur), r[4]])
    .sort((a, b) => a[2] - b[2])
    .forEach(([typ, ln, s, e, t], i) => out.push([i + 1, typ, q(ln), secToTc(s, P.startTc, P.tcRate), secToTc(e, P.startTc, P.tcRate), s.toFixed(3), e.toFixed(3), q(t)].join(';')));
  return '\ufeff' + out.join('\r\n') + '\r\n';
}

// Tk-Generator speichert Pixelwerte, der Studio-Renderer relative Maße.
export function readLook(data, fields) {
  let style = data?.lyricsLook;
  if (!style && data?.res && +data.size > 0) {
    const height = Number(data.res.split(/x/i)[1]);
    const margin = Number(data.margin);
    const size = 100 * data.size / height;
    style = {
      font: data.font, weight: '400', italic: false, size, singleLine: false,
      lineHeight: data.line_height, letterSpacing: 0, color: data.color, opacity: data.opacity,
      align: data.align === 'Links' ? 'left' : data.align === 'Rechts' ? 'right' : 'center',
      x: data.align === 'Links' ? margin : data.align === 'Rechts' ? 100-margin : 50,
      y: data.position === 'Oben' ? margin+size/2 : data.position === 'Unten' ? 100-margin-size/2 : 50,
      maxWidth: 100-2*margin, textCase: data.case === 'GROSS' ? 'upper' : data.case === 'klein' ? 'lower' : 'none',
      stroke: 100*data.stroke/data.size, strokeColor: data.stroke_color,
      shadow: data.shadow, shadowColor: data.shadow_color, shadowBlur: 100*data.shadow_blur/data.size,
      shadowX: data.shadow_offset, shadowY: data.shadow_offset,
      box: data.box, boxColor: data.box_color, boxOpacity: data.box_opacity, boxRadius: 15, boxPad: 20,
    };
  }
  const result = {};
  for (const [key,,type,min,max] of fields) {
    const v = style?.[key];
    if (type === 'range' && Number.isFinite(v)) result[key] = Math.min(max, Math.max(min, v));
    if (type === 'select' && min.includes(v)) result[key] = v;
    if (type === 'check' && typeof v === 'boolean') result[key] = v;
    if (type === 'color' && typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) result[key] = v;
    if (type === 'font' && typeof v === 'string' && v.trim()) result[key] = v;
  }
  if (!Object.keys(result).length) throw new Error('Kein gültiges Text-Preset.');
  return result;
}
