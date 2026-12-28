import test from 'node:test';
import assert from 'node:assert/strict';
import { readLook } from '../web/lyrics-core.mjs';
import { TEXT_STYLE } from '../web/song.mjs';
import { createScroller, orderedRows, scrollAt, scrollStyle, scrolls, scrollFields } from '../web/scroll-lyrics.mjs';

const style = scrollStyle({ lyricsView: 'scroll', scrollMs: 500 });
const line = (text, start, end) => ({ text, start, end, fadeIn: 0.1, fadeOut: 0.1 });
const rows = [line('A', 1, 2), line('B', 2, 3), line('A', 3.2, 4), line('C', 5, 6)];

test('Alte Spuren bleiben Einzeltext, Ansichten und Grenzen überstehen einen Preset-Import', () => {
  assert.equal(scrolls({ type: 'text', style: TEXT_STYLE }), false);
  assert.equal(scrolls({ type: 'bg', style }), false);
  assert.deepEqual(readLook({ lyricsLook: style }, scrollFields), style);
  const loaded = scrollStyle({ lyricsView: 'bad', aboveCount: 900, belowCount: -1, scrollMs: NaN });
  assert.equal(loaded.lyricsView, 'single');
  assert.equal(loaded.aboveCount, 6);
  assert.equal(loaded.belowCount, 0);
  assert.equal(loaded.scrollMs, 480);
});

test('Leere Zeilen auslassen, Wiederholungen und Originalreihenfolge der Spur erhalten', () => {
  const clips = [rows[2], line('  ', 0, 1), rows[1], rows[0], line('kurz', 1, 1)];
  assert.deepEqual(orderedRows({ clips }), rows.slice(0, 3));
  assert.equal(clips[0], rows[2]);
});

test('Die Übergänge bleiben beim Springen reproduzierbar, ohne doppelte Clip-Fades', () => {
  const at = time => scrollAt(rows, time, style);
  assert.equal(at(0.9), null);
  assert.ok(Math.abs(at(1.05).alpha - 0.5) < 1e-6);
  assert.equal(at(1.99).alpha, 1);
  assert.equal(at(2).alpha, 1);
  assert.equal(at(2).index, 1);
  assert.equal(at(2).position, 0);
  assert.equal(at(2.5).position, 1);
  assert.equal(at(2.25).position, 0.875);
  assert.equal(at(3.1).index, 1);
  assert.equal(at(3.2).position, 1);
  assert.equal(at(3.8).position, 2);
  assert.equal(at(4.5), null);
  assert.equal(at(5).position, 3);
  assert.equal(at(6), null);
  assert.equal(scrollAt(rows, 3.1, { ...style, bridgeMs: 0 }), null);
  assert.equal(scrollAt(rows, 2, { ...style, scrollMs: 0 }).position, 1);
});

test('Schnelle Wechsel und Überlappungen wählen den jüngsten Einsatz', () => {
  const fast = [line('A', 0, 2), line('B', 1, 1.1), line('C', 1.1, 3)];
  assert.ok(scrollAt(fast, 1.09, style).position > 0.99);
  assert.equal(scrollAt(fast, 1.1, style).index, 2);
});

test('Mehrzeilige Clips, Treffflächen, Tiefenstaffelung und Cache', t => {
  const original = globalThis.OffscreenCanvas;
  t.after(() => {
    if (original) globalThis.OffscreenCanvas = original;
    else delete globalThis.OffscreenCanvas;
  });
  globalThis.OffscreenCanvas = class {
    constructor(width, height) { Object.assign(this, { width, height }); }
    getContext() { return { drawImage() {}, clearRect() {} }; }
  };
  let renders = 0;
  const renderer = createScroller((ctx, w, h, l, c) => {
    renders++;
    const half = c.text === 'B' ? 100 : 50;
    return { top: h / 2 - half, bottom: h / 2 + half, left: 100, right: w - 100 };
  });
  const layer = { style: { ...TEXT_STYLE, ...style } };
  const ctx = { canvas: { width: 1920, height: 1080 }, globalAlpha: 1,
    save() {}, restore() {}, translate() {}, scale() {}, drawImage() {} };
  const draw = lyricsView => renderer.draw(ctx, layer, { rows, position: 1, style: { ...style, lyricsView } });
  const hits = draw('scroll');
  const current = hits.find(h => h.clip === rows[1]);
  assert.equal(current.top, 440);
  assert.ok(hits.find(h => h.clip === rows[0]).bottom < current.top);
  assert.ok(hits.find(h => h.clip === rows[2]).top > current.bottom);
  assert.equal(draw('tunnel').some(h => h.clip === rows[0]), false);
  assert.ok(draw('space').length >= 2);
  assert.equal(renders, 3);
  renderer.clear();
  draw('scroll');
  assert.equal(renders, 6);
});
