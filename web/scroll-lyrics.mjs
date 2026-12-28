// Rollende Liedtexte für Timeline, Live-Bus und Export. Die Tiefenstaffelung und
// das Ausblenden der Nachbarzeilen basieren auf Worship Lyrics von Josh Nassar
// (https://github.com/JoshNassar94/propresenter-lyrics, MIT, licenses/propresenter-lyrics.txt).
import { clipAlpha } from './lyrics-core.mjs';

export const views = [
  ['single', 'Einzeltext'], ['scroll', 'Scrollen · Spotify'], ['space', 'Raum'], ['tunnel', 'Zoom-Tunnel'],
];
export const scrollFields = [
  ['lyricsView', 'Ansicht', 'select', views.map(v => v[0]), views.map(v => v[1])],
  ['aboveCount', 'Zeilen davor', 'range', 0, 6, 1],
  ['belowCount', 'Zeilen danach', 'range', 0, 6, 1],
  ['aboveOpacity', 'Davor (%)', 'range', 0, 100, 1],
  ['belowOpacity', 'Danach (%)', 'range', 0, 100, 1],
  ['rowGap', 'Abstand (% Höhe)', 'range', 0, 15, 0.5],
  ['scrollMs', 'Übergang (ms)', 'range', 0, 1500, 10],
  ['bridgeMs', 'Pausen bis (ms)', 'range', 0, 2000, 10],
  ['softness', 'Unschärfe (HD)', 'range', 0, 6, 0.25],
];
export const scrollDefaults = {
  lyricsView: 'single', aboveCount: 3, belowCount: 3, aboveOpacity: 38, belowOpacity: 56,
  rowGap: 5, scrollMs: 480, bridgeMs: 350, softness: 0.5,
};
export function scrollStyle(style) {
  const result = { ...scrollDefaults };
  if (views.some(([key]) => key === style.lyricsView)) result.lyricsView = style.lyricsView;
  for (const [k,, type, min, max, step] of scrollFields) {
    if (type !== 'range' || !Number.isFinite(style[k])) continue;
    result[k] = Math.max(min, Math.min(max, Math.round(style[k] / step) * step));
  }
  return result;
}
export function scrolls(layer) {
  return layer?.type === 'text' && ['scroll', 'space', 'tunnel'].includes(layer.style.lyricsView);
}
export function orderedRows(layer) {
  return layer.clips.filter(c => typeof c.text === 'string' && c.text.trim() && c.end > c.start).sort((a, b) => a.start - b.start);
}
export const ease = t => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;

// Der Abspielkopf bestimmt das Bild vollständig, auch beim Rückwärtsspringen.
// An einem direkten Anschluss ersetzt die Bewegung die beiden einzelnen Fades.
export function scrollAt(rows, time, style) {
  const connects = (a, b) => a && b && b.start - a.end <= style.bridgeMs / 1000 + 1e-6;
  const index = rows.findLastIndex((c, i) => c.start <= time &&
    (time < c.end || (time < rows[i + 1]?.start && connects(c, rows[i + 1]))));
  if (index < 0) return null;
  const c = rows[index], prev = rows[index - 1], next = rows[index + 1];
  const joined = connects(prev, c);
  const continuing = connects(c, next);
  const duration = Math.min(style.scrollMs / 1000, c.end - c.start, (next?.start ?? Infinity) - c.start);
  const position = joined && duration > 0 ? index - 1 + ease((time - c.start) / duration) : index;
  const alpha = clipAlpha({ ...c, fadeIn: joined ? 0 : c.fadeIn, fadeOut: continuing ? 0 : c.fadeOut }, time);
  return { rows, index, position, style, alpha };
}

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = x => Math.max(0, Math.min(1, x));
function opacity(d, style) {
  if (!d) return 1;
  const count = d < 0 ? style.aboveCount : style.belowCount;
  const strength = d < 0 ? style.aboveOpacity : style.belowOpacity;
  return Math.abs(d) > count ? 0 : strength / 100 * 0.69 ** (Math.abs(d) - 1);
}

// Nur die tatsächlich benötigten Textstreifen behalten. Schrift, Umbruch,
// Kontur, Schatten und Box werden mit demselben Renderer wie Einzeltexte gesetzt.
export function createScroller(renderClip) {
  const cache = new Map();
  let canvas;
  function sprite(layer, clip, w, h) {
    const style = { ...layer.style, ...clip.style };
    for (const key of Object.keys(scrollDefaults)) delete style[key];
    const key = JSON.stringify([w, h, style, clip.text]);
    if (cache.has(key)) {
      const hit = cache.get(key);
      cache.delete(key);
      cache.set(key, hit);
      return hit;
    }
    if (canvas?.width !== w || canvas?.height !== h) canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    const bounds = renderClip(ctx, w, h, layer, { ...clip, style: { ...style, y: 50 } });
    const height = bounds.bottom - bounds.top;
    const em = h * style.size / 100;
    const pad = em * (0.25 + (style.stroke + (style.box ? style.boxPad : 0) +
      (style.shadow ? style.shadowBlur * 2 + Math.abs(style.shadowY) : 0)) / 100);
    const top = Number.isFinite(pad) ? Math.max(0, Math.floor(bounds.top - pad)) : 0;
    const strip = new OffscreenCanvas(w, h - 2 * top);
    strip.getContext('2d').drawImage(canvas, 0, -top);
    const entry = { strip, bounds, height: height + (style.box ? em * style.boxPad * 0.012 : 0),
      x: w * style.x / 100, y: h * style.y / 100 };
    cache.set(key, entry);
    if (cache.size > 18) cache.delete(cache.keys().next().value);
    return entry;
  }

  function draw(ctx, layer, { rows, position, style }) {
    const { width: w, height: h } = ctx.canvas;
    const lo = Math.floor(position), hi = Math.ceil(position), frac = position - lo;
    const start = Math.max(0, lo - style.aboveCount);
    const end = Math.min(rows.length - 1, hi + style.belowCount);
    const items = [];
    let y = 0;
    for (let i = start; i <= end; i++) {
      const image = sprite(layer, rows[i], w, h);
      const prev = items.at(-1);
      if (prev) y += (prev.image.height + image.height) / 2 + h * style.rowGap / 100;
      items.push({ i, image, y });
    }
    const a = items[lo - start], b = items[hi - start];
    const focus = lerp(a.image.y, b.image.y, frac);
    const origin = lerp(a.y, b.y, frac);
    const hits = [];
    // Hinterste Zeile zuerst. Die aktuelle Zeile bleibt scharf und in Originalgröße.
    for (const { i, image, y } of items.reverse()) {
      const d = i - position, distance = Math.abs(d);
      let alpha = lerp(opacity(i - lo, style), opacity(i - hi, style), frac);
      let scale = 1 - 0.09 * Math.min(1, distance);
      let dx = 0, dy = y - origin;
      if (style.lyricsView !== 'scroll') {
        const tunnel = style.lyricsView === 'tunnel';
        const depth = d * (tunnel ? 0.76 : 0.23);
        const zoom = 1 / Math.max(0.35, 1 + depth);
        scale *= zoom;
        dy *= zoom * (tunnel ? 2.1 : 1.45);
        alpha *= clamp(1 + depth * 1.8);
        if (!tunnel) {
          const swing = n => Math.sin(n * 2.4) * w * 0.075;
          dx = (swing(i) - lerp(swing(lo), swing(hi), frac)) * zoom;
        }
      }
      const { x, strip, bounds } = image;
      const cy = focus + dy;
      const edge = Math.min(cy, h - cy) / (h * 0.14);
      alpha *= lerp(1, clamp(edge), Math.min(1, distance));
      if (alpha <= 0.001) continue;
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.translate(x + dx, cy);
      ctx.scale(scale, scale);
      const blur = style.softness * Math.min(3, distance) * h / 1080;
      if (blur >= 0.25) ctx.filter = 'blur(' + blur + 'px)';
      ctx.drawImage(strip, -x, -strip.height / 2);
      ctx.restore();
      hits.push({ clip: rows[i], left: x + dx + (bounds.left - x) * scale,
        right: x + dx + (bounds.right - x) * scale, top: cy - image.height * scale / 2,
        bottom: cy + image.height * scale / 2 });
    }
    return hits;
  }
  return { draw, clear() { cache.clear(); canvas = null; } };
}
