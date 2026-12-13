// Nearest-neighbour regression against the project's own recording. Each label is
// the end time of an 800 ms window, represented by 8 normalized short spectra.
const bands = 24,
  length = 8;
const coeff = Array.from(
  { length: bands },
  (_, i) => 2 * Math.cos((2 * Math.PI * (2 + i + i * i * 0.075)) / 256),
);
const hann = Float32Array.from({ length: 256 }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 255));
function spectrum(pcm, offset, rate) {
  const x = new Float32Array(256),
    v = new Float32Array(bands);
  for (let k = 0; k < 5; k++) {
    for (let i = 0; i < 256; i++)
      x[i] = hann[i] * (pcm[offset + Math.floor(((k * 320 + i) * rate) / 16000)] || 0);
    for (let b = 0; b < bands; b++) {
      let prev = 0,
        last = 0;
      const a = coeff[b];
      for (let j = 0; j < 256; j++) {
        const f = x[j] + a * last - prev;
        prev = last;
        last = f;
      }
      v[b] += Math.max(0, last * last + prev * prev - a * prev * last);
    }
  }
  let avg = 0,
    norm = 0;
  for (let b = 0; b < bands; b++) {
    v[b] = Math.log(v[b] + 1e-6);
    avg += v[b] / bands;
  }
  for (let b = 0; b < bands; b++) {
    v[b] -= avg;
    norm += v[b] * v[b];
  }
  if (norm > 0) for (let b = 0; b < bands; b++) v[b] /= Math.sqrt(norm);
  return v;
}
export async function trainRecording(pcm, rate, cancel = () => false) {
  const size = Math.floor((pcm.length * 10) / rate);
  if (size < length || size > 18000) return null;
  const data = new Float32Array(size * bands);
  for (let i = 0; i < size; i++) {
    if (i % 100 === 0) {
      if (cancel()) return null;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    data.set(spectrum(pcm, Math.round((i * rate) / 10), rate), i * bands);
  }
  return function tracker() {
    const query = new Float32Array(length * bands);
    let count = 0,
      last = -100,
      streak = 0;
    return (pcm) => {
      query.copyWithin(0, bands);
      query.set(spectrum(pcm, 0, 16000), (length - 1) * bands);
      if (++count < length) return null;
      let peak = -Infinity,
        runner = -Infinity,
        where = -1;
      for (let i = 0; i <= size - length; i++) {
        let sum = 0;
        for (let b = 0; b < query.length; b++) sum += data[i * bands + b] * query[b];
        if (sum > peak) {
          if (i - where > 4) runner = Math.max(runner, peak);
          peak = sum;
          where = i;
        } else if (i - where > 4) runner = Math.max(runner, sum);
      }
      const good = peak / length > 0.88 && (peak - runner) / length > 0.022;
      streak = good ? (Math.abs(where - last - 1) <= 1 ? streak + 1 : 1) : 0;
      last = where;
      return streak >= 3 ? (where + length) / 10 : null;
    };
  };
}
