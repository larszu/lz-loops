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

const GESPERRT = new Set(); // so sähe es ohne Bestandsschutz aus

test('ohne Lizenz: Free läuft – alles aus 0.2.0 bleibt frei (Bestandsschutz)', async () => {
  assert.equal(await L.ladeGespeicherte({ speicher: s, schluessel: SCHLUESSEL }), undefined);
  assert.equal(L.pro(), false);
  for (const c of ['h264', 'prores', 'hap', 'hap_q', 'dxv']) assert.equal(L.codecErlaubt(c), true, c);
  assert.equal(L.codecErlaubt('unbekannt'), false);
  assert.equal(L.groesseErlaubt(1920, 1080), true);
  assert.equal(L.groesseErlaubt(3840, 2160), true);
  assert.deepEqual(L.proVorteile(), [], 'der Dialog verspricht nichts, was Free schon kann');
  assert.match(L.text(), /^Free/);
});

test('Gate ohne Bestandsschutz: Free – H.264 und 1080p ja, ProRes/HAP/DXV und 4K nein', () => {
  assert.equal(L.codecErlaubt('h264', GESPERRT), true);
  for (const c of ['prores', 'hap', 'hap_q', 'dxv']) assert.equal(L.codecErlaubt(c, GESPERRT), false, c);
  assert.equal(L.groesseErlaubt(1920, 1080, GESPERRT), true);
  assert.equal(L.groesseErlaubt(1080, 1920, GESPERRT), true);
  assert.equal(L.groesseErlaubt(3840, 2160, GESPERRT), false);
  assert.equal(L.groesseErlaubt(2000, 200, GESPERRT), false);
  assert.equal(L.proVorteile(GESPERRT).length, 4);
});

test('Funktionsnamen kommen aus dem Katalog: Tippfehler werfen, Bestandsschutz nennt nur Pro-Funktionen', () => {
  assert.throws(() => L.darfFunktion('export-prorez'));
  for (const f of L.NOCH_FREI) assert.equal(L.darfFunktion(f, GESPERRT), false, `${f} ist laut Katalog Pro`);
  for (const f of Object.keys(L.PRO_TEXTE)) assert.doesNotThrow(() => L.darfFunktion(f));
});

test('gültige Lizenz schaltet Pro frei und wird gespeichert', async () => {
  const text = lizenz({ produkt: 'lz-loops', updatesBis: '2027-12-01' });
  const e = await L.einspielen(text, { speicher: s, schluessel: SCHLUESSEL });
  assert.equal(e.gueltig, true);
  assert.equal(L.pro(), true);
  assert.equal(L.codecErlaubt('prores', GESPERRT), true);
  assert.equal(L.groesseErlaubt(7680, 2160, GESPERRT), true);
  assert.equal(s.getItem('lz-loops-lizenz'), text);
  assert.match(L.text(), /Pro ist aktiv/);
  // Neustart: aus dem Speicher wieder Pro
  L.entfernen({ speicher: speicher() });
  assert.equal(L.pro(), false);
  await L.ladeGespeicherte({ speicher: s, schluessel: SCHLUESSEL });
  assert.equal(L.pro(), true);
  // Entfernen löscht den Speicher, danach startet die App als Free
  L.entfernen({ speicher: s });
  assert.equal(s.getItem('lz-loops-lizenz'), null);
  assert.equal(await L.ladeGespeicherte({ speicher: s, schluessel: SCHLUESSEL }), undefined);
  assert.equal(L.pro(), false);
});

test('Update-Zeitraum vorbei, diese Version aber älter: bleibt Pro mit Verlängerungshinweis', async () => {
  const e = await L.einspielen(lizenz({ produkt: 'lz-loops', ausgestellt: '2025-12-01', updatesBis: L.RELEASE_DATUM }), { speicher: s, schluessel: SCHLUESSEL });
  assert.equal(e.gueltig, true);
  assert.equal(L.pro(), true);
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

test('ausgelieferte App kennt nur den Produktivschlüssel: Testlizenzen bleiben Free', async () => {
  const e = await L.einspielen(lizenz({ produkt: 'lz-loops', updatesBis: '2027-12-01' }), { speicher: s });
  assert.equal(e.grund, 'schluessel-unbekannt');
  assert.match(L.text(e), /nicht aus dem LZ-Lizenzdienst/);
  assert.equal(L.pro(), false);
  assert.equal(s.getItem('lz-loops-lizenz'), null);
});

test('Meldungen: manipuliert und abgelaufen verständlich', async () => {
  const echt = JSON.parse(lizenz({ produkt: 'lz-loops', updatesBis: '2027-12-01' }));
  const kaputt = JSON.stringify({ ...echt, signatur: echt.signatur.slice(0, -2) + (echt.signatur.endsWith('AA') ? 'Ag' : 'AA') });
  assert.match(L.text(await L.einspielen(kaputt, { speicher: s, schluessel: SCHLUESSEL })), /verändert oder beschädigt/);
  const alt = await L.einspielen(lizenz({ produkt: 'lz-loops', ausgestellt: '2025-01-01', updatesBis: '2026-01-01' }), { speicher: s, schluessel: SCHLUESSEL });
  assert.match(L.text(alt), /verlängere die Updates/);
});

test('Release-Datum ist gesetzt', () => {
  assert.match(L.RELEASE_DATUM, /^\d{4}-\d{2}-\d{2}$/);
});

test('Release-Sperre: ausgelieferter Schlüssel ok, leer oder Testschlüssel scheitert', async () => {
  const { pruefeSchluessel } = await import('../scripts/lizenz-schluessel.mjs');
  assert.deepEqual(pruefeSchluessel(), []);
  assert.equal(Object.keys(L.SCHLUESSEL).some((id) => id in L.TESTSCHLUESSEL), false);
  assert.match(pruefeSchluessel({}).join(), /leer/);
  assert.match(pruefeSchluessel(L.TESTSCHLUESSEL).join(), /Testschlüssel/);
  assert.match(pruefeSchluessel({ 'lz-x': L.TESTSCHLUESSEL['test-1'] }).join(), /Testschlüssel/);
  assert.match(pruefeSchluessel({ 'lz-x': 'kurz' }).join(), /kein öffentlicher/);
});
