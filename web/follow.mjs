import { similar, fpsInfo, tcToSec } from './lyrics-core.mjs';

export function tokens(text) {
  return (
    String(text)
      .toLowerCase()
      .replace(/ß/g, 'ss')
      .normalize('NFKD')
      .replace(/[\p{M}’']/gu, '')
      .match(/[\p{L}\p{N}]+/gu)
      ?.map((w) => (w === 'oh' ? 'o' : w)) || []
  );
}

// Local alignment. A phrase may start anywhere in the reference, including earlier verses.
// Only matches reaching the most recent words count. The previous line is a tie-breaker.
const common = new Set(
  'a and of on for is are the to with you we who der die das den dem und mit ein eine in zu fur wir du ich'.split(
    ' ',
  ),
);
export function makeFollower(rows) {
  const ref = rows.map((r) => tokens(r.text));
  const freq = new Map();
  for (const line of ref) for (const w of new Set(line)) freq.set(w, (freq.get(w) || 0) + 1);
  let current = -1;
  function match(raw) {
    const words = tokens(raw).slice(-16);
    if (!words.length) return null;
    const cache = new Map(),
      rank = [];
    function likeness(a, b) {
      if (a === b) return 1;
      if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 2 || a.length > 32) return 0;
      const k = a + '/' + b;
      if (!cache.has(k)) cache.set(k, similar(a, b));
      return cache.get(k);
    }
    for (const [index, line] of ref.entries()) {
      let prev = Array(line.length + 1).fill(null),
        best = 0;
      for (let i = 0; i < words.length; i++) {
        const next = [null];
        for (let j = 1; j <= line.length; j++) {
          const w = line[j - 1],
            sim = likeness(words[i], w);
          const hit = sim >= 0.72;
          const weight = w.length < 3 ? 0.52 : 1;
          const diag = prev[j - 1];
          let v = {
            score: (diag?.score || 0) + (hit ? sim * weight : -0.6),
            hits: (diag?.hits || 0) + Number(hit),
            strong: (diag?.strong || 0) + Number(hit && w.length >= 3 && !common.has(w)),
          };
          for (const adj of [prev[j], next[j - 1]])
            if (adj && adj.score - 0.52 > v.score) v = { ...adj, score: adj.score - 0.52 };
          next.push(v.score > 0 ? v : null);
          if (!hit || !next[j] || i < words.length - 4) continue;
          const single = line.length === 1 && w.length >= 4 && sim >= 0.8;
          const distinctive =
            w.length >= 6 && sim === 1 && freq.get(w) === 1 && (words.length === 1 || line.length <= 2);
          if (
            !single &&
            !distinctive &&
            v.strong < 2 &&
            (words.length > v.hits + 1 || (v.hits < 3 && line.length > 3))
          )
            continue;
          if (
            !single &&
            !distinctive &&
            v.hits < 3 &&
            (v.strong < 1 || (v.strong === 1 && i !== words.length - 1))
          )
            continue;
          if (!single && !distinctive && !(v.hits >= 2 && v.strong >= 1 && v.score >= 1.42)) continue;
          const tail = words.length - 1 - i;
          if (tail && v.strong < 2 && v.hits < 4) continue;
          if (tail >= 2 && (v.hits < 3 || v.strong < 2)) continue;
          const strength = v.score + (0.42 * v.hits) / line.length - 0.48 * tail + (distinctive ? 0.44 : 0);
          best = Math.max(best, strength);
        }
        prev = next;
      }
      if (best > 0)
        rank.push({ index, best, bias: index === current ? 0.16 : index === current + 1 ? 0.12 : 0 });
    }
    rank.sort((a, b) => b.best + b.bias - (a.best + a.bias));
    const top = rank[0];
    if (!top || top.best < 1.17) return null;
    const other = rank.find((r) => ref[r.index].join(' ') !== ref[top.index].join(' '));
    if (other && top.best - other.best < 0.22) return null;
    current = top.index;
    return { index: current, row: rows[current] };
  }
  return {
    match,
    set(index) {
      current = index;
    },
    get index() {
      return current;
    },
  };
}
export function lineAt(rows, sec) {
  if (!Number.isFinite(sec)) return -1;
  return rows.findIndex((r) => r.start <= sec && sec < r.end);
}
export function ltcPosition(frame, project) {
  const rate = fpsInfo(project.tcRate);
  if (!frame || frame.ff >= rate.nom || frame.df !== rate.df || Math.abs(frame.fps - rate.real) > 1.1)
    return null;
  const tc = [frame.hh, frame.mm, frame.ss, frame.ff].map((n) => String(n).padStart(2, '0')).join(':');
  let sec = tcToSec(tc, project.startTc, project.tcRate);
  if (sec < 0 && sec + 86400 <= project.duration + 1)
    sec += tcToSec('24:00:00:00', '00:00:00:00', project.tcRate);
  return { sec, tc };
}

// More context than a single live audio chunk. Leave other languages to Whisper.
export function referenceLanguage(rows) {
  const words = tokens(rows.map((r) => r.text).join(' '));
  const count = (re) => words.filter((w) => re.test(w)).length;
  const en = count(/^(the|of|you|your|for|and|to|is|from|they|my|with|we|our)$/);
  const de = count(/^(der|die|das|mein|dein|fur|mit|wir|und|ist|einen|du|unser|ich|den|von)$/);
  return en >= 4 && en > de * 2 ? 'en' : de >= 4 && de > en * 2 ? 'de' : 'auto';
}
