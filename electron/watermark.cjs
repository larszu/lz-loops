'use strict';
// Pixel lettering on a translucent dark backing. No system font or FFmpeg
// drawtext dependency. Input rows are bottom-up only for the studio's WebGL.
const letters = {
  L: [16,16,16,16,16,16,31],
  Z: [31,1,2,4,8,16,31],
  O: [14,17,17,17,17,17,14],
  P: [30,17,17,30,16,16,16],
  S: [15,16,16,14,1,1,30],
};
const word = 'LZ LOOPS';
function stamp(data, width, height, bottomUp = false) {
  const scale = Math.max(1, Math.round(Math.min(width, height) / 270));
  const w = Math.min(51 * scale, width), h = Math.min(11 * scale, height);
  const x0 = Math.max(0, width - w - 4 * scale), y0 = Math.max(0, height - h - 4 * scale);
  for (let y = 0; y < h; y++) {
    const row = bottomUp ? height - 1 - y0 - y : y0 + y;
    const gy = Math.floor(y * 11 / h) - 2;
    for (let x = 0; x < w; x++) {
      const gx = Math.floor(x * 51 / w) - 2;
      const bits = letters[word[Math.floor(gx / 6)]]?.[gy] || 0;
      const ink = (bits & (16 >> (gx % 6))) !== 0;
      const i = (row * width + x0 + x) * 4;
      const alpha = ink ? 230 : 132, color = ink ? 255 : 16;
      const old = data[i + 3] * (1 - alpha / 255);
      for (let k = 0; k < 3; k++) data[i+k] = Math.round((color * alpha + data[i+k] * old) / (alpha + old));
      data[i+3] = Math.round(alpha + old);
    }
  }
  return data;
}

function stampPng(bytes, policy) {
  if (bytes.length < 33 || bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR')
    throw Error('Ungültiges PNG');
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  if (!width || !height) throw Error('Ungültige Bildgröße');
  policy.dimensions(width, height);
  // Only decode a single, bounded canvas image. Reject duplicate headers.
  for (let i = 33; i < bytes.length; i += 12 + bytes.readUInt32BE(i)) {
    if (i + 12 > bytes.length || bytes.toString('ascii', i+4, i+8) === 'IHDR') throw Error('Ungültiges PNG');
  }
  const { PNG } = require('pngjs');
  const image = PNG.sync.read(bytes);
  stamp(image.data, width, height);
  return PNG.sync.write(image);
}
module.exports = { stamp, stampPng };
