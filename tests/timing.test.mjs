import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timeLines, joinLive, srt } from '../web/timing.mjs';
import { parseSubs } from '../web/lyrics-core.mjs';
const track = [
  { text: 'Gut', start: 1, end: 1.4 },
  { text: 'so', start: 1.4, end: 2 },
  { text: 'Gut', start: 9, end: 9.4 },
  { text: 'so', start: 9.4, end: 10 },
];
test('Wiederholungen behalten ihre Position und Pausen bleiben frei', () => {
  const rows = timeLines(track, ['Gut so!', 'Gut so!']);
  assert.deepEqual(
    rows.map((r) => r.start),
    [0.88, 8.88],
  );
  assert.ok(rows[0].end < 3);
  assert.ok(!rows.some((r) => r.review));
  assert.equal(parseSubs(srt(rows.slice(0, 1)))[0].text, 'Gut so!');
});
test('Unklare Zeile wird markiert und überlappt den nächsten Einsatz nicht', () => {
  const r = timeLines(track, ['Gut so', 'Noch mal', 'Gut so'], { lead: 0, tail: 0.5 });
  assert.equal(r[1].review, true);
  assert.equal(r[2].start, 9);
  assert.ok(r.every((v, i) => v.end > v.start && (!i || v.start >= r[i - 1].end)));
});
test('Einsätze erst nach Intro, auf dem Bildraster und bis maximal Projektende', () => {
  const r = timeLines(
    [
      { text: 'Hallo', start: 0, end: 10 },
      { text: 'Du', start: 10, end: 11 },
    ],
    [],
    { duration: 11, fps: 25 },
  );
  assert.equal(r[0].start, 9.28);
  assert.equal(r.at(-1).end, 11);
});
test('Live überlappende Wörter nur einmal zeigen', () => {
  assert.equal(joinLive('Hallo, guten Morgen', 'guten Morgen zusammen'), 'zusammen');
  assert.equal(joinLive('Hallo', 'Hallo!'), '');
  assert.equal(joinLive('Hallo', 'Guten Tag'), 'Guten Tag');
});
test('Fehler bei fehlenden Wörtern oder falschem Text', () => {
  assert.throws(() => timeLines([]), /Keine Wörter/);
  assert.throws(() => timeLines(track, ['Hier fehlt alles']), /Übereinstimmung/);
});

test('SRT-Dateien bewahren wiederholte Einblendungen und mehrzeilige Texte',async()=>{
  const {readText}=await import('../web/lyrics-core.mjs');
  const rows=[{start:1,end:3,text:'Ein\nTest'},{start:3,end:5,text:'Ein\nTest'}];
  assert.deepEqual(readText(srt(rows),'show.srt').lines,rows);
  assert.deepEqual(readText(srt(rows)).lines,rows);
});
