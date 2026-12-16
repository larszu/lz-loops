// Bibelstellen (Issue #4): Verweis lesen ("1. Mose 1,2-4", "Joh 3:16", "Ps 23") und
// Verse aus einer eigenen Bibeldatei als Folientexte liefern.
// Bibeltexte werden nicht mitgeliefert (Urheberrecht der Uebersetzungen): die Datei
// kommt von der Gemeinde, Format { "Johannes": { "3": { "16": "Denn also hat ..." } } }.

export const BUECHER = [
  ['1. Mose', '1mo', 'gen', '1mose', 'genesis'], ['2. Mose', '2mo', 'exo', '2mose', 'exodus'],
  ['3. Mose', '3mo', 'lev', '3mose', 'levitikus'], ['4. Mose', '4mo', 'num', '4mose', 'numeri'],
  ['5. Mose', '5mo', 'deu', '5mose', 'deuteronomium'], ['Josua', 'jos'], ['Richter', 'ri', 'rich'],
  ['Rut', 'rut'], ['1. Samuel', '1sam', '1sa'], ['2. Samuel', '2sam', '2sa'],
  ['1. Koenige', '1koe', '1kon', '1koenige', '1kg'], ['2. Koenige', '2koe', '2kon', '2koenige', '2kg'],
  ['1. Chronik', '1chr', '1ch'], ['2. Chronik', '2chr', '2ch'], ['Esra', 'esr'], ['Nehemia', 'neh'],
  ['Ester', 'est'], ['Hiob', 'hi', 'hiob', 'ijob'], ['Psalm', 'ps', 'psalmen'], ['Sprueche', 'spr'],
  ['Prediger', 'pred', 'koh'], ['Hohelied', 'hld', 'hl'], ['Jesaja', 'jes'], ['Jeremia', 'jer'],
  ['Klagelieder', 'klgl', 'klag'], ['Hesekiel', 'hes', 'hez'], ['Daniel', 'dan'], ['Hosea', 'hos'],
  ['Joel', 'joe'], ['Amos', 'am'], ['Obadja', 'obd'], ['Jona', 'jon'], ['Micha', 'mi'],
  ['Nahum', 'nah'], ['Habakuk', 'hab'], ['Zefanja', 'zef'], ['Haggai', 'hag'], ['Sacharja', 'sach'],
  ['Maleachi', 'mal'], ['Matthaeus', 'mt', 'matt', 'matthaeus'], ['Markus', 'mk', 'mar'],
  ['Lukas', 'lk', 'luk'], ['Johannes', 'joh', 'jo'], ['Apostelgeschichte', 'apg'],
  ['Roemer', 'roem', 'roe', 'roemer', 'roe'], ['1. Korinther', '1kor', '1ko'], ['2. Korinther', '2kor', '2ko'],
  ['Galater', 'gal'], ['Epheser', 'eph'], ['Philipper', 'phil'], ['Kolosser', 'kol'],
  ['1. Thessalonicher', '1thess', '1th'], ['2. Thessalonicher', '2thess', '2th'],
  ['1. Timotheus', '1tim', '1ti'], ['2. Timotheus', '2tim', '2ti'], ['Titus', 'tit'],
  ['Philemon', 'phlm', 'phm'], ['Hebraeer', 'hebr', 'heb'], ['Jakobus', 'jak'],
  ['1. Petrus', '1petr', '1pt', '1pe'], ['2. Petrus', '2petr', '2pt', '2pe'],
  ['1. Johannes', '1joh', '1jo'], ['2. Johannes', '2joh', '2jo'], ['3. Johannes', '3joh', '3jo'],
  ['Judas', 'jud'], ['Offenbarung', 'offb', 'off', 'apk'],
]

const norm = (s) => s.toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[.\s]/g, '')

const INDEX = new Map()
for (const eintrag of BUECHER) for (const name of [eintrag[0], ...eintrag.slice(1)]) INDEX.set(norm(name), eintrag[0])

/** "Joh 3,16-18", "1. Mose 1:2", "Ps 23" → { buch, kapitel, von, bis } oder null. */
export function leseVerweis(text) {
  const m = String(text).trim().match(/^((?:[1-5]\s*\.?\s*)?[A-Za-zÄÖÜäöüß.]+)\s*(\d+)(?:\s*[,:]\s*(\d+)(?:\s*[-–]\s*(\d+))?)?$/)
  if (!m) return null
  const buch = INDEX.get(norm(m[1]))
  if (!buch) return null
  const kapitel = Number(m[2])
  const von = m[3] ? Number(m[3]) : null
  const bis = m[4] ? Number(m[4]) : von
  if (von !== null && bis < von) return null
  return { buch, kapitel, von, bis }
}

/** Verse einer Stelle aus der Bibeldatei; ohne Versangabe das ganze Kapitel. */
export function verse(bibel, verweis) {
  const kap = bibel?.[verweis.buch]?.[String(verweis.kapitel)]
  if (!kap) return []
  const nummern = Object.keys(kap).map(Number).sort((a, b) => a - b)
  const von = verweis.von ?? nummern[0]
  const bis = verweis.bis ?? nummern[nummern.length - 1]
  return nummern.filter((n) => n >= von && n <= bis).map((n) => ({ nr: n, text: kap[String(n)] }))
}

/** Folien: je `proFolie` Verse, Kopf "Johannes 3,16-17". */
export function folien(bibel, verweis, proFolie = 2) {
  const alle = verse(bibel, verweis)
  const aus = []
  for (let i = 0; i < alle.length; i += proFolie) {
    const teil = alle.slice(i, i + proFolie)
    const a = teil[0].nr
    const b = teil[teil.length - 1].nr
    aus.push({
      stelle: `${verweis.buch} ${verweis.kapitel},${a}${b > a ? '-' + b : ''}`,
      text: teil.map((v) => v.text).join(' '),
    })
  }
  return aus
}

// ---------------------------------------------------------------- Gesprochene Stellen
// Schnittstelle fuer die Spracherkennung: ein Transkriptausschnitt ("Johannes drei sechzehn",
// "lesen wir Roemer 8 Vers 1 bis 4") geht rein, ein Verweis oder null kommt raus.

const EINER = { null: 0, ein: 1, eins: 1, eine: 1, zwei: 2, drei: 3, vier: 4, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwoelf: 12, dreizehn: 13, vierzehn: 14, fuenfzehn: 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19 }
const ZEHNER = { zwanzig: 20, dreissig: 30, vierzig: 40, fuenfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90 }

/** "sechzehn", "dreiundzwanzig", "hundertfuenfzig", "12" → Zahl oder null. */
export function zahlWort(w) {
  const t = norm(w)
  if (/^\d+$/.test(t)) return Number(t)
  if (t in EINER) return EINER[t]
  if (t in ZEHNER) return ZEHNER[t]
  const u = t.match(/^(\w+?)und(\w+)$/)
  if (u && u[1] in EINER && u[2] in ZEHNER) return ZEHNER[u[2]] + EINER[u[1]]
  const h = t.match(/^(?:ein)?hundert(\w*)$/)
  if (h) return 100 + (h[1] ? (zahlWort(h[1]) ?? NaN) : 0) || null
  return null
}

/** Sucht im Text die erste Bibelstelle; versteht Ziffern und gesprochene Zahlen. */
export function findeVerweisImText(text) {
  const direkt = leseVerweis(String(text).trim())
  if (direkt) return direkt
  const w = String(text).replace(/[,.;:!?]/g, ' ').split(/\s+/).filter(Boolean)
  for (let i = 0; i < w.length; i++) {
    let buchTeil = w[i], j = i + 1
    if (/^[1-5]\.?$/.test(w[i]) && w[i + 1]) { buchTeil = w[i] + ' ' + w[i + 1]; j = i + 2 }
    else if (zahlWort(w[i]) >= 1 && zahlWort(w[i]) <= 5 && w[i + 1] && INDEX.has(norm(zahlWort(w[i]) + w[i + 1]))) { buchTeil = zahlWort(w[i]) + ' ' + w[i + 1]; j = i + 2 }
    const buch = INDEX.get(norm(buchTeil))
    if (!buch) continue
    const rest = w.slice(j).filter((x) => !/^(kapitel|vers|verse|ab|ff?)$/i.test(x))
    const zahlen = []
    let k = 0
    while (k < rest.length && zahlen.length < 3) {
      if (/^(bis|-|–)$/i.test(rest[k])) { k++; continue }
      const z = zahlWort(rest[k])
      if (z === null || Number.isNaN(z)) break
      zahlen.push(z); k++
    }
    if (!zahlen.length) continue
    const [kapitel, von = null, bis = von] = zahlen
    if (von !== null && bis < von) continue
    return { buch, kapitel, von, bis }
  }
  return null
}
