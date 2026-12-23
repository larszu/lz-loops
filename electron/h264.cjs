// LGPL-ffmpeg bleibt für alle anderen Formate zuständig. H.264 kann ein separat vom
// Benutzer installiertes ffmpeg nutzen; dieses wird nicht heruntergeladen/vertrieben.
'use strict';
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const CANDIDATES = ['libx264', 'libopenh264', 'h264_videotoolbox', 'h264_nvenc', 'h264_amf', 'h264_qsv', 'h264_mf'];
const cache = new Map();
const MISSING = 'Kein lauffähiger H.264-Encoder: kompatibles ffmpeg mit CPU-H.264 installieren, bin-Ordner zum PATH hinzufügen (oder LZ_LOOPS_H264_FFMPEG auf den absoluten Programmpfad setzen) und LZ Loops neu starten.';
function encodersFor(ffmpeg) {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8', timeout: 20000, windowsHide: true });
  const names = new Set();
  for (const line of (r.stdout || '').split(/\r?\n/)) {
    const [flags, name] = line.trim().split(/\s+/);
    if (flags.length === 6 && name) names.add(name);
  }
  return names;
}
function works(ffmpeg, name) {
  // Tatsächliches MP4-Muxing, nicht nur Encoder-Registrierung oder null-Ausgabe.
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=black:s=256x144:r=25',
    '-frames:v', '2', ...encodeArgs(name, { width: 256, height: 144, fps: 25 }).slice(0, -2), '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', '-'],
  { timeout: 20000, windowsHide: true });
  return r.status === 0 && r.stdout?.includes(Buffer.from('ftyp')) && r.stdout.includes(Buffer.from('mdat'));
}
function pickH264(ffmpeg, encoders) {
  if (cache.has(ffmpeg)) return cache.get(ffmpeg);
  const name = CANDIDATES.filter((c) => encoders.has(c)).find((c) => works(ffmpeg, c)) || null;
  cache.set(ffmpeg, name);
  return name;
}
function externalPaths() {
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const explicit = process.env.LZ_LOOPS_H264_FFMPEG;
  const dirs = [...(process.env.PATH || '').split(path.delimiter), ...(process.platform !== 'win32' ? ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'] : [])];
  return [explicit, ...dirs.filter((p) => path.isAbsolute(p)).map((p) => path.join(p, exe))].filter((p) => p && path.isAbsolute(p));
}
function resolveH264(ffmpeg, encoders, fallbackPaths = externalPaths()) {
  const local = pickH264(ffmpeg, encoders);
  if (local) return { ffmpeg, encoder: local, external: false };
  const seen = new Set();
  try { seen.add(fs.realpathSync(ffmpeg)); } catch {}
  for (const candidate of fallbackPaths) {
    let actual;
    try { actual = fs.realpathSync(candidate); if (!fs.statSync(actual).isFile()) continue; } catch { continue; }
    if (seen.has(actual)) continue;
    seen.add(actual);
    const encoder = pickH264(actual, encodersFor(actual));
    if (encoder) return { ffmpeg: actual, encoder, external: true };
  }
  return null;
}
function encodeArgs(name, { width, height, fps, preview = false }) {
  if (name === 'libx264') {
    return preview
      ? ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'veryfast', '-movflags', '+faststart']
      : ['-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
  }
  const kbps = Math.max(500, Math.round((width * height * (Number(fps) || 25) * (preview ? 0.1 : 0.3)) / 1000));
  const args = ['-c:v', name, '-b:v', `${kbps}k`, '-maxrate', `${Math.round(kbps * 1.5)}k`, '-bufsize', `${kbps * 2}k`, '-pix_fmt', name === 'libopenh264' ? 'yuv420p' : 'nv12'];
  if (name === 'h264_videotoolbox') args.push('-allow_sw', '1', '-profile:v', 'high');
  else if (name !== 'h264_mf' && name !== 'libopenh264') args.push('-profile:v', 'high');
  return [...args, '-movflags', '+faststart'];
}
module.exports = { CANDIDATES, MISSING, pickH264, resolveH264, encodersFor, encodeArgs };
