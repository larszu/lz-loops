import { singPhrases, sections } from './song.mjs';
import { similar } from './lyrics-core.mjs';

export const key = (text) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]/gu, '');
export function wordsOf(parts) {
  const words = [];
  for (const part of parts) {
    const text = part.text.trim();
    if (!text || /^([[(].*[\])]|[♪♫]+)$/u.test(text)) continue;
    const tokens = text.split(/\s+/);
    const length = (part.end - part.start) / tokens.length;
    tokens.forEach((token, i) => {
      const end = part.start + length * (i + 1);
      const start = Math.max(
        part.start + i * length,
        (!words.length && part.start === 0) || length > 5 ? end - 0.6 : 0,
      );
      if (!key(token)) {
        if (words.length) words.at(-1).text += token;
        return;
      }
      if (end > 0) words.push({ text: token, start, end, key: key(token) });
    });
  }
  return words;
}
// Die Reihenfolge bleibt auch bei wiederholten Refrains erhalten. Lücken sind erlaubt.
function match(reference, words) {
  const n = reference.length,
    m = words.length;
  if ((n + 1) * (m + 1) > 16000000)
    throw Error('Zu viel Text für den Abgleich. Bitte einzelne Songs verwenden.');
  const direction = new Uint8Array((n + 1) * (m + 1));
  let prev = new Int32Array(m + 1),
    next = new Int32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    const a = reference[i - 1].key;
    next[0] = -i;
    for (let j = 1; j <= m; j++) {
      const b = words[j - 1].key;
      const close =
        a.length > 4 &&
        a.length < 32 &&
        Math.abs(a.length - b.length) <= 2 &&
        a[0] === b[0] &&
        similar(a, b) >= 0.78;
      const diag = prev[j - 1] + (a === b ? 5 : close ? 2 : -4);
      const skipText = prev[j] - 1,
        skipAudio = next[j - 1] - 1;
      const best = Math.max(diag, skipText, skipAudio);
      next[j] = best;
      direction[i * (m + 1) + j] = best === diag ? 1 : best === skipAudio ? 2 : 3;
    }
    [prev, next] = [next, prev];
  }
  let j = prev.indexOf(Math.max(...prev));
  for (let i = n; i && j;) {
    const op = direction[i * (m + 1) + j];
    if (op === 1) reference[--i].word = words[--j];
    else if (op === 2) j--;
    else i--;
  }
}
function phrases(words, max) {
  const lines = [];
  for (const w of words) {
    const row = lines.at(-1);
    if (
      !row ||
      w.start - row.end > 0.65 ||
      row.text.length + w.text.length + 1 > max ||
      w.start - row.start > 4.5 ||
      /[.!?]$/.test(row.text)
    ) {
      lines.push({ text: w.text, start: w.start, end: w.end, score: 1 });
    } else {
      row.text += ' ' + w.text;
      row.end = w.end;
    }
  }
  return lines;
}
export function timeLines(
  parts,
  lines = [],
  { lead = 0.12, tail = 0.28, max = 32, fps = 25, duration = Infinity, sing = false } = {},
) {
  const words = wordsOf(parts);
  if (!words.length) throw Error('Keine Wörter erkannt. Sprache und Audiospur prüfen.');
  const result = lines.length
    ? lines.map((text) => ({
        text,
        items: text
          .split(/\s+/)
          .map(key)
          .filter(Boolean)
          .map((key) => ({ key })),
      }))
    : sing
      ? singPhrases(words, max)
      : phrases(words, max);
  if (lines.length) {
    match(
      result.flatMap((r) => r.items),
      words,
    );
    for (const row of result) {
      const hits = row.items.filter((t) => t.word);
      row.score = hits.length / Math.max(1, row.items.length);
      if (hits.length) {
        row.start = hits[0].word.start;
        row.end = hits.at(-1).word.end;
      }
    }
    if (!result.some((r) => r.score > 0))
      throw Error('Keine Übereinstimmung. Sprache prüfen oder Text aus Audio verwenden.');
    for (let i = 0; i < result.length;) {
      if (result[i].score) {
        i++;
        continue;
      }
      let j = i + 1;
      while (j < result.length && !result[j].score) j++;
      const a = i ? result[i - 1].end : words[0].start,
        b = result[j]?.start ?? words.at(-1).end;
      const step = Math.max(0.12, (b - a) / (j - i));
      for (let k = i; k < j; k++) {
        result[k].start = a + step * (k - i);
        result[k].end = Math.min(result[k].start + 3.5, a + step * (k - i + 1));
      }
      i = j;
    }
  }
  const frame = (t) => Math.round(t * fps) / fps;
  const out = [];
  for (const row of result) {
    const start = Math.max(0, frame(row.start - lead), out.length ? frame(out.at(-1).start + 1 / fps) : 0);
    if (start >= duration) throw Error('Text passt nicht in die Projektlänge.');
    if (out.length) out.at(-1).end = Math.min(out.at(-1).end, start);
    out.push({
      text: row.text,
      start,
      end: Math.min(duration, frame(Math.max(start + 0.36, row.end + tail))),
      review: !!row.review || row.score < 0.55,
    });
  }
  if (!sing) return out;
  for (let i = 1; i < out.length; i++) {
    if (out[i].start - out[i - 1].end < 0.7) out[i - 1].end = out[i].start;
  }
  return sections(out);
}
export function joinLive(previous, next) {
  const a = previous.trim().split(/\s+/),
    b = next.trim().split(/\s+/);
  for (let k = Math.min(a.length, b.length, 12); k > 0; k--) {
    if (a.slice(-k).every((s, i) => key(s) === key(b[i]))) return b.slice(k).join(' ');
  }
  return next.trim();
}
export function srt(rows) {
  const stamp = (t) => new Date(Math.round(t * 1000)).toISOString().slice(11, 23).replace('.', ',');
  return (
    rows
      .map(({ start, end, text }, i) => [i + 1, stamp(start) + ' --> ' + stamp(end), text].join('\n'))
      .join('\n\n') + '\n'
  );
}
