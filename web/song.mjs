// Gemeinsames Datenmodell für den Editor und den lokalen MCP-Server.
export const TEXT_STYLE = {
  font: 'Poppins',
  weight: '700',
  italic: false,
  size: 7,
  singleLine: true,
  color: '#ffffff',
  opacity: 100,
  stroke: 0,
  strokeColor: '#000000',
  shadow: true,
  shadowColor: '#000000',
  shadowBlur: 8,
  shadowX: 1,
  shadowY: 4,
  box: false,
  boxColor: '#000000',
  boxOpacity: 60,
  boxPad: 25,
  boxRadius: 15,
  x: 50,
  y: 50,
  align: 'center',
  maxWidth: 90,
  lineHeight: 1.15,
  letterSpacing: 0,
  textCase: 'none',
  fadeIn: 0.1,
  fadeOut: 0.1,
};
export const BG_STYLE = {
  bgType: 'color',
  color: '#000000',
  color2: '#3a1060',
  angle: 90,
  image: '',
  fit: 'cover',
  loop: '',
  opacity: 100,
  fadeIn: 0.3,
  fadeOut: 0.3,
};

const weak = new Set(
  'a an the of to with for in on from at and or my your is are we du er ich wir mein meine dein deine der die das ein eine einem einen den dem des im am zu von mit fur und oder auf'.split(
    ' ',
  ),
);
const title = (w) => /^\p{Lu}/u.test(w?.text || '');

// Optimiere ganze Phrasen, statt beim ersten Zeichenlimit abzubrechen.
export function singPhrases(words, max) {
  const count = words.length,
    cost = new Float64Array(count + 1),
    next = new Uint32Array(count);
  const pairs = new Map();
  const pair = (i) => words[i].key + ' ' + words[i + 1]?.key;
  for (let i = 0; i < count - 1; i++) pairs.set(pair(i), (pairs.get(pair(i)) || 0) + 1);
  for (let i = count - 1; i >= 0; i--) {
    cost[i] = Infinity;
    let length = 0;
    for (let j = i; j < count; j++) {
      const w = words[j],
        after = words[j + 1];
      length += w.text.length + (j > i ? 1 : 0);
      if (j > i && (length > max || w.start - words[i].start > 11)) break;
      const duration = w.end - words[i].start;
      const gap = after ? after.start - w.end : Infinity;
      const stop = gap >= 0.85 || /[.!?…]$/.test(w.text);
      let score = 5 + Math.max(0, 1.8 - duration) * 3 + Math.max(0, duration - 6) * 0.7;
      if (j === i && duration < 2.2) score += 4;
      if (j > i && i > 0 && !title(words[i]) && /^(of|in|to|von|vom|fur|mit)$/.test(words[i].key)) score += 4;
      if (after && !stop) {
        if (weak.has(w.key)) score += 8;
        if (gap > 0.22) score -= 2;
        if (/[,;:]$/.test(w.text)) score -= 2;
        if (title(after)) score -= 3;
        if (weak.has(w.key) && title(after) && !weak.has(after.key)) score += 1;
        if (pairs.get(pair(j + 1)) > 1) score -= 1.5;
      }
      score += cost[j + 1];
      if (score < cost[i]) {
        cost[i] = score;
        next[i] = j + 1;
      }
      if (stop) break;
    }
  }
  const lines = [];
  for (let i = 0; i < count; i = next[i]) {
    const chunk = words.slice(i, next[i]);
    lines.push({
      text: chunk.map((w) => w.text).join(' '),
      start: chunk[0].start,
      end: chunk.at(-1).end,
      score: 1,
      review: chunk.length > 4 && chunk.at(-1).end - chunk[0].start < 1.6,
    });
  }
  return lines;
}
export function sections(rows) {
  const keys = rows.map((r) => r.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));
  const repeated = new Set(), seen = new Set();
  for(const k of keys){
    if(k.length>=8 && seen.has(k)) repeated.add(k);
    seen.add(k);
  }
  let part = 0,
    last = -1,
    label = '',
    chorus = false;
  return rows.map((r, i) => {
    const hook = repeated.has(keys[i]);
    if (r.section) {
      label = r.section;
      last = i;
    } else if (!i || hook !== chorus || i - last >= 4 || r.start - rows[i - 1].end > 2) {
      label = hook ? 'Refrain' : 'Teil ' + ++part;
      last = i;
    }
    chorus = hook;
    return { ...r, section: label };
  });
}
export function songLayer(rows, style = {}, name = 'Mitsingen') {
  return {
    id: crypto.randomUUID(),
    type: 'text',
    name,
    visible: true,
    export: true,
    opacity: 100,
    style: { ...TEXT_STYLE, ...style },
    clips: sections(rows).map((r) => ({ ...r, id: crypto.randomUUID(), fadeIn: 0, fadeOut: 0 })),
  };
}
export function splitLine(c, pos, fps, id) {
  const left = c.text.slice(0, pos).trim(),
    right = c.text.slice(pos).trim();
  if (!left || !right || c.end - c.start < 2 / fps) return;
  const mid =
    Math.round((c.start + ((c.end - c.start) * left.length) / (left.length + right.length)) * fps) / fps;
  if (mid <= c.start || mid >= c.end) return;
  return [
    { ...c, text: left, end: mid, fadeOut: 0 },
    { ...structuredClone(c), id, text: right, start: mid, fadeIn: 0 },
  ];
}
