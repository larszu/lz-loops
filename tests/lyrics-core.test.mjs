import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tcToFrames, framesToTc, secToTc, tcToSec, parseLrc, parseSubs, readText, splitText, stripPunct, mergeOcr, cleanOcr, cueCsv, clipAlpha } from '../web/lyrics-core.mjs';

test('Timecode 25 fps hin und zurück', () => {
  assert.equal(tcToFrames('01:00:00:00', '25'), 90000);
  assert.equal(framesToTc(90000 + 25 * 61 + 3, '25'), '01:01:01:03');
  assert.equal(secToTc(1.4, '01:00:00:00', '25'), '01:00:01:10');
  assert.equal(tcToSec('01:00:02:00', '01:00:00:00', '25'), 2);
});

test('Drop-Frame 29,97 überspringt die Bildnummern 0 und 1', () => {
  // nach 00:00:59;29 folgt 00:01:00;02
  const n = tcToFrames('00:00:59;29', '29.97df');
  assert.equal(framesToTc(n + 1, '29.97df'), '00:01:00;02');
  // alle zehn Minuten wird nicht übersprungen
  assert.equal(framesToTc(tcToFrames('00:10:00;00', '29.97df'), '29.97df'), '00:10:00;00');
  for (const tc of ['00:00:10;00', '00:09:59;29', '01:23:45;12']) assert.equal(framesToTc(tcToFrames(tc, '29.97df'), '29.97df'), tc);
});

test('LRC mit Endzeiten aus der nächsten Zeile', () => {
  const l = parseLrc('[ti:Song]\n[00:01.00]Großer Gott\n[00:04.50]wir loben dich\n[00:07.25]');
  assert.deepEqual(l, [{ text: 'Großer Gott', start: 1, end: 4.5 }, { text: 'wir loben dich', start: 4.5, end: 7.25 }]);
  assert.equal(readText('[00:01.00]a\n[00:02.00]b').source, 'lrc');
});

test('SRT und VTT, rollende Untertitel zusammengefasst', () => {
  const srt = '1\n00:00:01,000 --> 00:00:02,000\n<i>Hallo</i> Welt\n\n2\n00:00:02,000 --> 00:00:03,500\nHallo Welt\n\n3\n00:00:04,000 --> 00:00:05,000\n[Musik]\n\n4\n00:00:05,000 --> 00:00:06,000\nZeile eins\nZeile zwei\n';
  assert.deepEqual(parseSubs(srt), [{ text: 'Hallo Welt', start: 1, end: 3.5 }, { text: 'Zeile zwei', start: 5, end: 6 }]);
  const vtt = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nEins\n';
  assert.equal(readText(vtt).source, 'subs');
  assert.equal(readText(vtt).lines[0].text, 'Eins');
});

test('Aufteilen: Halbsätze, Wörter, Zeilen, Zeit nach Zeichen verteilt', () => {
  const lines = [{ text: 'Großer Gott, wir loben dich, Herr, wir preisen deine Stärke', start: null, end: null }];
  assert.deepEqual(splitText(lines, 'half', 3, 28).map((s) => s.text), ['Großer Gott,', 'wir loben dich,', 'Herr,', 'wir preisen deine Stärke']);
  assert.deepEqual(splitText(lines, 'words', 4).map((s) => s.text), ['Großer Gott, wir loben', 'dich, Herr, wir preisen', 'deine Stärke']);
  assert.equal(splitText(lines, 'word').length, 10);
  assert.equal(splitText(lines, 'line').length, 1);
  const timed = splitText([{ text: 'aa bbbb', start: 0, end: 6 }], 'word');
  assert.deepEqual(timed, [{ text: 'aa', start: 0, end: 2 }, { text: 'bbbb', start: 2, end: 6 }]);
  // zu lang ohne Satzzeichen: halbieren, bis es passt
  assert.ok(splitText([{ text: 'eins zwei drei vier fünf sechs sieben acht neun zehn', start: null, end: null }], 'half', 3, 20).every((s) => s.text.length <= 20));
  assert.equal(splitText([{ text: '   ', start: null, end: null }]).length, 0);
});

test('Satzzeichen am Ende weg, aber nie leer', () => {
  assert.deepEqual(stripPunct([{ text: 'dich, –' }, { text: '...' }]).map((s) => s.text), ['dich', '...']);
});

test('Texterkennung: gleiche Bilder werden ein Bereich', () => {
  assert.equal(cleanOcr('| am the | light ~~ x'), 'I am the I light');
  const r = mergeOcr(['', 'Amazing grace', 'Amazing grace', 'Amazlng grace', '', 'How sweet the sound', 'How sweet the sound'], 2);
  assert.deepEqual(r.map((x) => [x.text, x.start, x.end]), [['Amazing grace', 0.5, 2], ['How sweet the sound', 2.5, 3.5]]);
});

test('Fades', () => {
  const c = { start: 1, end: 3, fadeIn: 0.5, fadeOut: 1 };
  assert.equal(clipAlpha(c, 1.25), 0.5);
  assert.equal(clipAlpha(c, 2), 1);
  assert.equal(clipAlpha(c, 2.5), 0.5);
});

test('Cue-Liste sortiert, an der Länge gekappt, mit Markern', () => {
  const P = { startTc: '01:00:00:00', tcRate: '25', duration: 10, markers: [{ t: 2, label: 'Refrain' }],
    layers: [{ name: 'Text; A', clips: [{ start: 5, end: 12, text: 'Sag "Ja"' }, { start: 1, end: 2, text: 'Eins' }, { start: 11, end: 12, text: 'weg' }] }] };
  const rows = cueCsv(P).replace('﻿', '').trim().split('\r\n');
  assert.equal(rows[0], 'Nr;Typ;Ebene;TC In;TC Out;Sek In;Sek Out;Text');
  assert.equal(rows[1], '1;Clip;"Text; A";01:00:01:00;01:00:02:00;1.000;2.000;Eins');
  assert.equal(rows[2], '2;Marker;;01:00:02:00;01:00:02:00;2.000;2.000;Refrain');
  assert.equal(rows[3], '3;Clip;"Text; A";01:00:05:00;01:00:10:00;5.000;10.000;"Sag ""Ja"""');
  assert.equal(rows.length, 4);
});
