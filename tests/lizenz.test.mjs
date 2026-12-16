// Free/Pro-Schalter: echte Ed25519-Lizenzen mit einem Wegwerf-Schlüssel aus diesem Test.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import * as L from '../web/lizenz-app.js';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const roh = publicKey.export({ format: 'jwk' }).x; // base64url der 32 Rohbytes
const SCHLUESSEL = { 'test-1': roh };

function lizenz(inhalt, schluessel = privateKey) {
  const daten = Buffer.from(JSON.stringify({ v: 1, id: 'L-TEST', edition: 'pro', kaeufer: 'k_' + '0'.repeat(24), ausgestellt: '2026-12-01', ...inhalt })).toString('base64url');
  const signatur = sign(null, Buffer.from('lz-lizenz/1.' + daten), schluessel).toString('base64url');
  return JSON.stringify({ format: 'lz-lizenz/1', schluessel: 'test-1', daten, signatur });
}
function speicher() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}

let s;
beforeEach(() => { s = speicher(); L.entfernen({ speicher: s }); });

test('ohne Lizenz: Free – H.264 und 1080p ja, ProRes/HAP/DXV und 4K nein', async () => {
  assert.equal(await L.ladeGespeicherte({ speicher: s, schluessel: SCHLUESSEL }), undefined);
  assert.equal(L.pro(), false);
  assert.equal(L.codecErlaubt('h264'), true);
  for (const c of ['prores', 'hap', 'hap_q', 'dxv']) assert.equal(L.codecErlaubt(c), false, c);
  assert.equal(L.codecErlaubt('unbekannt'), false);
  assert.equal(L.groesseErlaubt(1920, 1080), true);
  assert.equal(L.groesseErlaubt(1080, 1920), true);
  assert.equal(L.groesseErlaubt(3840, 2160), false);
  assert.equal(L.groesseErlaubt(2000, 200), false);
});

test('gültige Lizenz schaltet Pro frei und wird gespeichert', async () => {
  const text = lizenz({ produkt: 'lz-loops', updatesBis: '2027-12-01' });
  const e = await L.einspielen(text, { speicher: s, schluessel: SCHLUESSEL });
  assert.equal(e.gueltig, true);
  assert.equal(L.pro(), true);
  assert.equal(L.codecErlaubt('prores'), true);
  assert.equal(L.groesseErlaubt(7680, 2160), true);
  assert.equal(s.getItem('lz-loops-lizenz'), text);
  // Neustart: aus dem Speicher wieder Pro
  L.entfernen({ speicher: speicher() });
  assert.equal(L.pro(), false);
  await L.ladeGespeicherte({ speicher: s, schluessel: SCHLUESSEL });
  assert.equal(L.pro(), true);
  assert.match(L.text(), /Pro/);
});

test('Updates abgelaufen vor diesem Release: läuft Free, Hinweis auf Verlängerung', async () => {
  const e = await L.einspielen(lizenz({ produkt: 'lz-loops', ausgestellt: '2025-01-01', updatesBis: '2026-01-01' }), { speicher: s, schluessel: SCHLUESSEL });
  assert.equal(e.gueltig, false);
  assert.equal(e.grund, 'updates-abgelaufen');
  assert.equal(L.pro(), false);
  assert.ok(s.getItem('lz-loops-lizenz'), 'bleibt gespeichert für den Verlängerungshinweis');
});

test('abgelehnt und nicht gespeichert: anderes Produkt, Fälschung, fremder Schlüssel, Unsinn', async () => {
  const fremd = generateKeyPairSync('ed25519').privateKey;
  const echt = JSON.parse(lizenz({ produkt: 'lz-loops', updatesBis: '2027-12-01' }));
  const manipuliert = JSON.stringify({ ...echt, daten: Buffer.from(Buffer.from(echt.daten, 'base64url').toString().replace('2027', '2099')).toString('base64url') });
  for (const [text, grund] of [
    [lizenz({ produkt: 'lz-scopes', updatesBis: '2027-12-01' }), 'produkt'],
    [manipuliert, 'signatur'],
    [lizenz({ produkt: 'lz-loops', updatesBis: '2027-12-01' }, fremd), 'signatur'],
    ['kein json', 'format'],
  ]) {
    const e = await L.einspielen(text, { speicher: s, schluessel: SCHLUESSEL });
    assert.equal(e.grund, grund);
    assert.equal(L.pro(), false);
    assert.equal(s.getItem('lz-loops-lizenz'), null);
  }
});

test('ausgelieferte App kennt noch keinen Schlüssel: jede Lizenz bleibt Free', async () => {
  const e = await L.einspielen(lizenz({ produkt: 'lz-loops', updatesBis: '2027-12-01' }), { speicher: s });
  assert.equal(e.grund, 'schluessel-unbekannt');
  assert.equal(L.pro(), false);
});

test('Release-Datum ist gesetzt', () => {
  assert.match(L.RELEASE_DATUM, /^\d{4}-\d{2}-\d{2}$/);
});
