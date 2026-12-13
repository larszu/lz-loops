import { tokens } from './follow.mjs';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const leadLabel = (ms) =>
  ms === 0
    ? 'Aus'
    : (Math.abs(ms) / 1000).toFixed(2).replace('.', ',') + ' s ' + (ms < 0 ? 'später' : 'früher');

// Keep original boundaries so moving the slider back restores even a clipped intro.
// Edits made on the timeline become new anchors on the next adjustment.
export function setLead(layer, ms, fps) {
  const clips = [...layer.clips].sort((a, b) => a.start - b.start);
  const old = layer.leadMs || 0;
  const anchors = clips.map((c, i) => {
    const a = c.leadAnchor;
    if (a && a.shown === c.start && a.until === c.end && a.next === clips[i + 1]?.id) return a;
    const linked = !!clips[i + 1] && Math.abs(clips[i + 1].start - c.end) < 0.00001;
    return { start: c.start, end: c.end, base: old, linked, next: clips[i + 1]?.id };
  });
  const frame = (t) => Math.round(t * fps) / fps;
  for (let i = 0; i < clips.length; i++) {
    const a = anchors[i],
      c = clips[i];
    const delta = frame((ms - a.base) / 1000);
    c.start = Math.max(
      0,
      i ? Math.min(a.start, frame(clips[i - 1].start + 1 / fps)) : 0,
      Math.min(a.end - 1 / fps, Math.round((a.start - delta) * 1e9) / 1e9),
    );
    if (ms === a.base) c.start = a.start;
  }
  clips.forEach((c, i) => {
    const a = anchors[i],
      next = clips[i + 1];
    const overlap = next && a.end > anchors[i + 1].start + 0.00001;
    c.end = ms === a.base || !next || overlap ? a.end : a.linked ? next.start : Math.min(a.end, next.start);
    c.leadAnchor = { ...a, shown: c.start, until: c.end };
  });
  layer.leadMs = ms;
}

// Two-feature recursive least squares. The prior for a timed song is its recorded
// pace. Untimed lines start from a duration per syllable plus a breathing pause.
function regression(initial) {
  let w = initial.slice(),
    p = [0.65, 0, 0, 0.65],
    n = 0;
  return {
    get count() {
      return n;
    },
    estimate: ([x, y]) => w[0] * x + w[1] * y,
    learn([x, y], duration) {
      const u = p[0] * x + p[1] * y,
        v = p[2] * x + p[3] * y;
      const den = 0.91 + x * u + y * v;
      const residual = clamp(duration - (w[0] * x + w[1] * y), -1.6, 1.6);
      w[0] += (u * residual) / den;
      w[1] += (v * residual) / den;
      p = [
        (p[0] - (u * u) / den) / 0.91,
        (p[1] - (u * v) / den) / 0.91,
        (p[2] - (u * v) / den) / 0.91,
        (p[3] - (v * v) / den) / 0.91,
      ];
      n++;
    },
  };
}
export function predictor(rows) {
  const timed = rows.every((r) => Number.isFinite(r.start));
  const text = rows.map((r) => tokens(r.text));
  const model = regression(timed ? [1, 0] : [3, 0.8]);
  const features = rows.map((r, i) => {
    if (timed) return [(rows[i + 1]?.start ?? r.end) - r.start, 1];
    return [
      clamp(text[i].reduce((n, w) => n + Math.max(1, w.match(/[aeiouy]+/g)?.length || 0), 0) / 8, 0.35, 2.4),
      1,
    ];
  });
  let anchor = null,
    pending = null,
    issued = false;
  const duration = (i) => clamp(model.estimate(features[i]), 1.2, 12);
  function reset() {
    anchor = null;
    pending = null;
    issued = false;
  }
  return {
    reset,
    get count() {
      return model.count;
    },
    get pending() {
      return pending;
    },
    get confirmed() {
      return anchor?.index;
    },
    // The estimate is made in capture time, before inference and network latency.
    observe(index, at) {
      if (!rows[index] || !Number.isFinite(at) || index === anchor?.index) return false;
      if (anchor && index === anchor.index + 1) {
        const dt = at - anchor.at,
          expected = duration(anchor.index);
        if (dt > 0.5 * expected && dt < 1.6 * expected) model.learn(features[anchor.index], dt);
      }
      anchor = { index, at };
      pending = null;
      issued = false;
      const next = rows[index + 1],
        row = rows[index];
      if (!next || next.review || row.review) return true;
      if (timed && (next.start - row.end > 1.5 || next.start - row.start > 12 || next.start <= row.start))
        return true;
      if (!timed && model.count < 1) return true;
      pending = { index: index + 1, at: at + duration(index) };
      return true;
    },
    // Detect how far through the line this overlapping Whisper window ends.
    locate(index, raw, end, span) {
      const line = text[index],
        heard = tokens(raw);
      let pos = -1;
      for (const w of heard.slice(-4)) {
        const k = line.indexOf(w, pos + 1);
        if (k >= 0) pos = k;
      }
      const fraction = pos < 0 ? 0.55 : (pos + 0.55) / Math.max(line.length, 1);
      return end - Math.min(span + 0.35, Math.max(0.35, fraction * duration(index)));
    },
    take(now, ms) {
      if (!pending || issued || ms <= 0 || now < pending.at - ms / 1000) return null;
      issued = true;
      if (now >= pending.at) return null;
      return pending;
    },
  };
}
