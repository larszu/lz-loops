import test from 'node:test';
import assert from 'node:assert/strict';
import { lineAt, ltcPosition, makeFollower, referenceLanguage } from '../web/follow.mjs';
import { LtcReader, encodeLtcWord, biphaseMark } from '../web/ltc.mjs';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import deck from '../electron/deck.cjs';

const rows = [
  'Unter dem weiten Himmel',
  'Wir singen für den Frieden!',
  'Heute strahlen tausend Sterne',
  'Zum Schluss meine Freunde',
].map((text, i) => ({ text, start: 5 * i, end: 5 * i + 4 }));
test('Sprache springt zurück und liefert ausschließlich die Originalzeile', () => {
  const f = makeFollower(rows);
  for (const i of [0, 1, 2, 1, 2, 3, 0]) {
    const result = f.match(i === 1 ? 'wir singen fur den friden' : rows[i].text);
    assert.equal(result?.row, rows[i]);
  }
  assert.equal(f.match('♪'), null);
  assert.equal(f.match('Das Konzert beginnt'), null);
  assert.equal(f.match('für den'), null);
  assert.equal(f.index, 0);
});
test('Gemeinsamer Anfang bleibt offen, identische Refrains sind zulässig', () => {
  const f = makeFollower(
    [
      'Heute leuchten helle Sterne',
      'Heute leuchten helle Kerzen',
      'Unsere bunte Erde',
      'Unsere bunte Erde',
    ].map((text) => ({ text })),
  );
  assert.equal(f.match('heute leuchten helle'), null);
  assert.equal(f.match('helle kerzen')?.index, 1);
  assert.equal(f.match('Unsere bunte Erde')?.row.text, 'Unsere bunte Erde');
  assert.equal(f.match('Heute leuchten helle Sterne')?.index, 0);
});
test('LTC aus Audioblöcken folgt Startzeit, Rücksprung, Lücken und Signalausfall', () => {
  const r = new LtcReader(48000),
    p = { tcRate: '25', startTc: '01:00:00:00', duration: 30 };
  for (const [ss, i] of [
    [11, 2],
    [6, 1],
    [9, -1],
  ]) {
    const words = Array.from({ length: 15 }, (_, ff) => encodeLtcWord({ hh: 1, mm: 0, ss, ff }, 25));
    const pcm = biphaseMark(words, 24);
    for (let n = 0; n < pcm.length; n += 480) r.process(pcm.subarray(n, n + 480));
    const pos = ltcPosition(r.latest(), p);
    assert.equal(lineAt(rows, pos.sec), i);
    assert.equal(ltcPosition(r.latest(), { ...p, tcRate: '30' }), null);
  }
  r.process(new Float32Array(48000));
  assert.equal(r.latest(), null);
  assert.equal(lineAt(rows, 4), -1);
  assert.equal(lineAt(rows, 5), 1);
});
test(
  'DeckLink-Helfer quittiert Bilder und gibt beim Stoppen beide Ports frei',
  { skip: process.platform === 'win32' },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'lz-deck-')),
      file = join(dir, 'helper');
    writeFileSync(
      file,
      '#!/usr/bin/env node\n' +
        `
 if(process.argv[2]==='--list'){console.log('[{"id":0,"name":"Test","external":true}]');process.exit(0);}
 console.log('ready');let size=0;
 process.stdin.on('data',d=>{size+=d.length;if(size===1920*1080*4){console.log('frame');size=0;}});
 `,
      { mode: 0o755 },
    );
    const d = deck.createDeck(file);
    t.after(() => {
      d.stop();
      rmSync(dir, { recursive: true, force: true });
    });
    assert.equal((await d.request('list')).devices.length, 1);
    const spec = (key) => Buffer.from(JSON.stringify({ fill: 0, key, mode: '1080p25' }));
    await assert.rejects(d.request('start', '', spec(0)));
    for (const key of [-1, 1]) {
      const { id } = await d.request('start', '', spec(key));
      await assert.rejects(d.request('frame', id, Buffer.alloc(10)));
      await d.request('frame', id, Buffer.alloc(deck.bytes));
      await d.request('stop', id);
      await assert.rejects(d.request('ping', id));
    }
  },
);

test('Sprache aus der Vorlage hilft bei kurzen Audiofenstern', () => {
  assert.equal(referenceLanguage([{ text: 'We sing for the morning and the evening' }]), 'en');
  assert.equal(referenceLanguage([{ text: 'Wir hören die Musik und wir singen für dich' }]), 'de');
  assert.equal(referenceLanguage([{ text: 'Alleluia' }]), 'auto');
});
