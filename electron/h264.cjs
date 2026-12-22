// H.264 ohne x264: Das mitgelieferte ffmpeg ist ein LGPL-Bau (kein libx264, GPL). H.264 kommt
// deshalb vom System – VideoToolbox (macOS), NVENC/AMF/Quick Sync (Grafikkarte), Media Foundation
// (Windows). Ein ffmpeg aus dem PATH mit libx264 (Entwicklung) wird weiter bevorzugt.
// Welcher Encoder hier wirklich läuft, zeigt nur ein Probelauf: ffmpeg listet h264_nvenc auch
// ohne NVIDIA-Karte. Ergebnis je ffmpeg-Pfad zwischengespeichert.
'use strict';
const { spawnSync } = require('node:child_process');

const CANDIDATES = ['libx264', 'h264_videotoolbox', 'h264_nvenc', 'h264_amf', 'h264_qsv', 'h264_mf'];
const cache = new Map();

/** Läuft der Encoder auf diesem Rechner? Ein Bild 256×144 in null. */
function works(ffmpeg, name) {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=black:s=256x144:r=25',
    '-frames:v', '2', ...encodeArgs(name, { width: 256, height: 144, fps: 25 }), '-f', 'null', '-'],
  { encoding: 'utf8', timeout: 20000, windowsHide: true });
  return r.status === 0;
}

/** Erster lauffähiger H.264-Encoder (Name) oder null. `encoders`: Set aus `ffmpeg -encoders`. */
function pickH264(ffmpeg, encoders) {
  if (cache.has(ffmpeg)) return cache.get(ffmpeg);
  const name = CANDIDATES.filter((c) => encoders.has(c)).find((c) => works(ffmpeg, c)) || null;
  cache.set(ffmpeg, name);
  return name;
}

/**
 * ffmpeg-Argumente für H.264. libx264 mit CRF wie bisher; die System-Encoder mit einer Bitrate,
 * die alle verstehen: `preview` ≈ 0,1 bit/Pixel, sonst ≈ 0,3 bit/Pixel (etwa x264 CRF 14 bei Grafik).
 */
function encodeArgs(name, { width, height, fps, preview = false }) {
  if (name === 'libx264') {
    return preview
      ? ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'veryfast', '-movflags', '+faststart']
      : ['-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
  }
  const bpp = preview ? 0.1 : 0.3;
  const kbps = Math.max(500, Math.round((width * height * (Number(fps) || 25) * bpp) / 1000));
  const args = ['-c:v', name, '-b:v', `${kbps}k`, '-maxrate', `${Math.round(kbps * 1.5)}k`, '-bufsize', `${kbps * 2}k`, '-pix_fmt', 'nv12'];
  if (name === 'h264_videotoolbox') args.push('-allow_sw', '1', '-profile:v', 'high');
  else if (name !== 'h264_mf') args.push('-profile:v', 'high');
  return [...args, '-movflags', '+faststart'];
}

module.exports = { CANDIDATES, pickH264, encodeArgs };
