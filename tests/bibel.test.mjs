import test from 'node:test'
import assert from 'node:assert/strict'
import { leseVerweis, verse, folien } from '../web/bibel.mjs'

const bibel = { Johannes: { 3: { 16: 'Sechzehn.', 17: 'Siebzehn.', 18: 'Achtzehn.' } } }

test('liest Verweise in vielen Schreibweisen', () => {
  assert.deepEqual(leseVerweis('Joh 3,16-18'), { buch: 'Johannes', kapitel: 3, von: 16, bis: 18 })
  assert.deepEqual(leseVerweis('johannes 3:16'), { buch: 'Johannes', kapitel: 3, von: 16, bis: 16 })
  assert.deepEqual(leseVerweis('1. Mose 1,2'), { buch: '1. Mose', kapitel: 1, von: 2, bis: 2 })
  assert.deepEqual(leseVerweis('1Kor 13'), { buch: '1. Korinther', kapitel: 13, von: null, bis: null })
  assert.equal(leseVerweis('Roemer 8,1').buch, 'Roemer')
  assert.equal(leseVerweis('Römer 8,1').buch, 'Roemer')
})

test('lehnt Unsinn ab', () => {
  assert.equal(leseVerweis('Foo 3,1'), null)
  assert.equal(leseVerweis('Joh 3,18-16'), null)
  assert.equal(leseVerweis('Joh'), null)
})

test('Verse und Folien', () => {
  assert.equal(verse(bibel, leseVerweis('Joh 3,17-18')).length, 2)
  assert.equal(verse(bibel, leseVerweis('Joh 3')).length, 3)
  assert.deepEqual(verse(bibel, leseVerweis('Joh 4,1')), [])
  const f = folien(bibel, leseVerweis('Joh 3'))
  assert.equal(f.length, 2)
  assert.equal(f[0].stelle, 'Johannes 3,16-17')
  assert.equal(f[1].stelle, 'Johannes 3,18')
})

import { findeVerweisImText, zahlWort } from '../web/bibel.mjs'

test('gesprochene Zahlen', () => {
  assert.equal(zahlWort('sechzehn'), 16)
  assert.equal(zahlWort('dreiundzwanzig'), 23)
  assert.equal(zahlWort('hundertfuenfzig'), 150)
  assert.equal(zahlWort('Haus'), null)
})

test('Stelle im Transkript finden', () => {
  assert.deepEqual(findeVerweisImText('Wir lesen heute Johannes drei sechzehn.'), { buch: 'Johannes', kapitel: 3, von: 16, bis: 16 })
  assert.deepEqual(findeVerweisImText('schlagt auf Römer 8 Vers 1 bis 4'), { buch: 'Roemer', kapitel: 8, von: 1, bis: 4 })
  assert.deepEqual(findeVerweisImText('Psalm dreiundzwanzig'), { buch: 'Psalm', kapitel: 23, von: null, bis: null })
  assert.equal(findeVerweisImText('guten Morgen zusammen'), null)
  assert.equal(findeVerweisImText('Joh 3,16').buch, 'Johannes')
})
