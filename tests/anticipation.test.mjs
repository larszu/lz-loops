import test from 'node:test';
import assert from 'node:assert/strict';
import { setLead, predictor } from '../web/anticipation.mjs';
import { trainRecording } from '../web/listen.mjs';
const rows = [0, 4, 8, 12].map((start, id) => ({ start, end: start + 4, id, text: 'Zeile ' + id }));
test('Vorlauf ersetzt eingebauten Versatz und bleibt nach Speichern umkehrbar', () => {
  const layer = { clips: structuredClone(rows), leadMs: 600 };
  setLead(layer, 1200, 25);
  assert.equal(layer.clips[1].start, 3.4);
  assert.equal(layer.clips[0].end, 3.4);
  setLead(layer, 4000, 25);
  setLead(layer, 600, 25);
  assert.deepEqual(
    layer.clips.map(({ leadAnchor, ...rest }) => rest),
    rows,
  );
});
test('Prognose lernt Tempo, reagiert auf Wiederholung und läuft nie allein weiter', () => {
  const p = predictor(rows);
  p.observe(0, 0);
  assert.equal(p.take(2.9, 1000), null);
  assert.equal(p.take(3, 0), null);
  assert.equal(p.take(3, 1000).index, 1);
  assert.equal(p.take(3.1, 1000), null);
  p.observe(1, 3);
  assert.ok(p.pending.at < 6.5);
  p.observe(0, 7);
  assert.equal(p.count, 1);
  assert.equal(p.pending.index, 1);
  p.reset();
  assert.equal(p.pending, null);
});
test('Keine Prognose in langen Pausen, nach verpasstem Einsatz oder ohne Anhaltspunkt', () => {
  const p = predictor([rows[0], rows[3]]);
  p.observe(0, 0);
  assert.equal(p.pending, null);
  const q = predictor(rows.map(({ text }) => ({ text })));
  q.observe(0, 0);
  assert.equal(q.pending, null);
  q.observe(1, 3);
  assert.equal(q.pending.index, 2);
  assert.equal(q.take(10, 1000), null);
});
test('Referenz erkennt wiederholte Passage und verwirft Stille', async () => {
  const pcm = Float32Array.from(
    { length: 16000 * 6 },
    (_, i) => 0.4 * Math.sin(i * 0.012 * (10 + (Math.floor(i / 1600) ** 2 % 89))),
  );
  const read = (await trainRecording(pcm, 16000))();
  let at;
  for (const start of [25, 5, 25]) {
    for (let i = start; i < start + 15; i++) at = read(pcm.subarray(i * 1600, (i + 1) * 1600));
    assert.equal(at, (start + 15) / 10);
  }
  for (let i = 0; i < 10; i++) at = read(new Float32Array(1600));
  assert.equal(at, null);
});
