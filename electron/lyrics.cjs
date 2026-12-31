// LZ Loops – Lyrics: Projekte, Medien, Import (YouTube, Texterkennung) und Export für Resolume.
// Der Browser setzt jedes Bild selbst zusammen (Text, Hintergründe, Loops) und schickt rohe RGBA-Pixel;
// gleiche Bilder hintereinander kommen nur einmal (repeat). Dieser Teil reicht sie an ffmpeg weiter.
'use strict';
const { resolveH264, encodeArgs, MISSING } = require('./h264.cjs');
const fs = require('node:fs');
const speech = require('./speech.cjs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { spawn, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

let corePromise = null;
const core = () => (corePromise ||= import(pathToFileURL(path.join(__dirname, '..', 'web', 'lyrics-core.mjs')).href));

const COLOR_TAGS = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'];

// Formate für Resolume. mod: Bildgröße wird rechts/unten (transparent) aufgefüllt.
const LCODECS = {
  hap_alpha: { label: 'HAP Alpha', encoder: 'hap', ext: '.mov', mod: 4, args: ['-c:v', 'hap', '-format', 'hap_alpha', '-chunks', '8'] },
  prores4444: { label: 'ProRes 4444 mit Alpha', encoder: 'prores_ks', ext: '.mov', mod: 2, yuv: true,
    args: ['-c:v', 'prores_ks', '-profile:v', '4', '-pix_fmt', 'yuva444p10le', '-vendor', 'apl0'] },
  hap: { label: 'HAP', encoder: 'hap', ext: '.mov', mod: 4, args: ['-c:v', 'hap', '-format', 'hap', '-chunks', '8'] },
  png_seq: { label: 'PNG-Sequenz', encoder: 'png', ext: '', mod: 1, args: ['-c:v', 'png', '-pix_fmt', 'rgba', '-compression_level', '3', '-start_number', '0'] },
  // Encoder vom System (electron/h264.cjs): das mitgelieferte LGPL-ffmpeg hat kein libx264
  h264_preview: { label: 'MP4-Vorschau mit Ton', encoder: 'h264', ext: '.mp4', mod: 2, preview: true, args: null },
};

const LIESMICH = ({ tc, rate, w, h, fps }) => `LZ LOOPS · LYRICS-EXPORT
Auflösung ${w}x${h} px, ${fps} fps, Start-Timecode ${tc} @ ${rate}

Dateien
  *_hap_alpha.mov     HAP Alpha – empfohlen für Resolume (Win+Mac, GPU-Decoding, Transparenz)
  *_hap.mov           HAP ohne Alpha (für deckende Hintergrund-Ebenen)
  *_prores4444.mov    ProRes 4444 mit Alpha (Win+Mac, mehr CPU-Last, höchste Qualität)
  *_png_seq/          PNG-Sequenz mit Alpha (universell)
  *_h264_preview.mp4  Vorschau mit Ton auf Schwarz (nur zum Prüfen)
  *_ALLE_*            alle Ebenen zusammen  |  *_E01_* … jede Ebene einzeln (auf eigene Resolume-Ebenen legen)
  clips_png/          jedes Segment als einzelnes PNG (zum Triggern von Hand)
  *_cues.csv          Cue-Liste mit Timecodes fürs Lichtpult (Semikolon-CSV)
  *.lyricstudio.json  Projektdatei (in LZ Loops unter Lyrics wieder öffnen)

Timecode-Sync in Resolume Arena
  1. Preferences > Timecode: Eingang wählen (LTC-Audio, Art-Net Timecode oder MIDI Timecode)
  2. Clip anwählen > Transport: „Timecode“ (bzw. „SMPTE“)
  3. Offset auf ${tc} setzen – der Clip läuft synchron zum Lichtpult.
Die .mov-Dateien enthalten zusätzlich eine Timecode-Spur mit ${tc}.
Hinweis: HAP braucht Breite und Höhe als Vielfaches von 4; falls nötig wurde rechts/unten transparent aufgefüllt.
`;

class UserError extends Error {}

function fpsArgOf(fps) {
  const f = Number(fps);
  for (const nominal of [24, 30, 60]) if (Math.abs(f - nominal * 1000 / 1001) < 0.01) return `${nominal * 1000}/1001`;
  return String(f);
}

const safe = (s, fallback = 'ebene', limit = 40) => String(s ?? '').normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, limit) || fallback;

function defaultDataDir() {
  return path.join(os.homedir(), 'Documents', 'LZ Loops', 'Lyrics');
}

function inside(p, base) {
  const a = path.resolve(p), b = path.resolve(base);
  return a === b || a.startsWith(b + path.sep);
}

// ------------------------------------------------------------------ Programme suchen
const EXTRA_PATH = [path.join(os.homedir(), '.deno', 'bin'), path.join(os.homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];
function toolEnv() {
  const parts = (process.env.PATH || '').split(path.delimiter);
  for (const p of EXTRA_PATH) if (!parts.includes(p)) parts.push(p);
  return { ...process.env, PATH: parts.join(path.delimiter) };
}
function which(cmd) {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const dir of toolEnv().PATH.split(path.delimiter)) {
    for (const e of exts) {
      const p = path.join(dir, cmd + e);
      try { if (fs.statSync(p).isFile()) return p; } catch { /* weiter */ }
    }
  }
  return null;
}
function version(exe, arg = '--version') {
  try {
    const r = spawnSync(exe, [arg], { encoding: 'utf8', timeout: 20000, env: toolEnv(), windowsHide: true });
    return ((r.stdout || r.stderr || '').split(/\r?\n/)[0] || exe).slice(0, 80);
  } catch (e) { return `${exe} (${e.message})`; }
}
/** yt-dlp als Programm oder als Python-Modul */
function ytdlp() {
  const exe = which('yt-dlp');
  if (exe) return [exe];
  for (const py of ['python3', 'python']) {
    const p = which(py);
    if (p && spawnSync(p, ['-c', 'import yt_dlp'], { timeout: 20000, env: toolEnv() }).status === 0) return [p, '-m', 'yt_dlp'];
  }
  return null;
}

function ytVersion(y) {
  try {
    const r = spawnSync(y[0], [...y.slice(1), '--version'], { encoding: 'utf8', timeout: 20000, env: toolEnv(), windowsHide: true });
    return (r.stdout || '').trim().split(/\r?\n/)[0] || 'vorhanden';
  } catch { return 'vorhanden'; }
}

function run(cmd, args, { timeout = 900000 } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { env: toolEnv(), windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err = (err + d).slice(-20000); });
    const timer = setTimeout(() => p.kill(), timeout);
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => { clearTimeout(timer); resolve({ code, out, err }); });
  });
}

function ytErr(r) {
  let t = (r.err || r.out || '').trim().split(/\r?\n/);
  t = t.filter((l) => l.includes('ERROR')).length ? t.filter((l) => l.includes('ERROR')) : t.slice(-3);
  let msg = t.join(' ').slice(-400);
  if (/JavaScript runtime|n challenge|Requested format is not available/.test(msg)) msg += ' – Deno fehlt oder ist zu alt (System prüfen).';
  return msg;
}

// ------------------------------------------------------------------ Schriften
function fontFamilies(file) {
  const buf = fs.readFileSync(file);
  const offsets = buf.toString('latin1', 0, 4) === 'ttcf' ? Array.from({ length: Math.min(buf.readUInt32BE(8), 64) }, (_, i) => buf.readUInt32BE(12 + i * 4)) : [0];
  const fams = [];
  for (const off of offsets) {
    const n = buf.readUInt16BE(off + 4);
    for (let i = 0; i < n; i++) {
      const rec = off + 12 + i * 16;
      if (buf.toString('latin1', rec, rec + 4) !== 'name') continue;
      const tbl = buf.readUInt32BE(rec + 8), count = buf.readUInt16BE(tbl + 2), strings = tbl + buf.readUInt16BE(tbl + 4);
      const found = {};
      for (let k = 0; k < count; k++) {
        const r = tbl + 6 + k * 12;
        const platform = buf.readUInt16BE(r), id = buf.readUInt16BE(r + 6), len = buf.readUInt16BE(r + 8), at = strings + buf.readUInt16BE(r + 10);
        if (id !== 1 && id !== 16) continue;
        let s;
        if (platform === 3 || platform === 0) { const b = Buffer.from(buf.subarray(at, at + len)); b.swap16(); s = b.toString('utf16le'); }
        else if (platform === 1) s = buf.toString('latin1', at, at + len);
        if (s && !found[id]) found[id] = s;
      }
      const f = found[16] || found[1];
      if (f) fams.push(f.trim());
    }
  }
  return fams;
}

function fontDirs() {
  const h = os.homedir();
  return ['/usr/share/fonts', '/usr/local/share/fonts', path.join(h, '.fonts'), path.join(h, '.local/share/fonts'), '/Library/Fonts',
    '/System/Library/Fonts', path.join(h, 'Library/Fonts'), path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts'),
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts') : ''].filter(Boolean);
}

let fontCache = null;
function listFonts() {
  if (fontCache) return fontCache;
  const set = new Set();
  const walk = (d, depth) => {
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory() && depth < 6) walk(p, depth + 1);
      else if (/\.(ttf|otf|ttc)$/i.test(e.name)) { try { for (const f of fontFamilies(p)) if (!f.startsWith('.')) set.add(f); } catch { /* defekte Datei */ } }
    }
  };
  for (const d of fontDirs()) walk(d, 0);
  fontCache = [...set].sort((a, b) => a.localeCompare(b, 'de'));
  return fontCache;
}

// ------------------------------------------------------------------ ZIP (ungepackt, wie Resolume es braucht: Dateien sind schon komprimiert)
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf, crc = 0) {
  if (zlib.crc32) return zlib.crc32(buf, crc);
  let c = ~crc >>> 0;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}
function fileCrc(file) {
  const fd = fs.openSync(file, 'r'), b = Buffer.alloc(1 << 20);
  let crc = 0, n;
  try { while ((n = fs.readSync(fd, b, 0, b.length, null)) > 0) crc = crc32(b.subarray(0, n), crc); } finally { fs.closeSync(fd); }
  return crc >>> 0;
}
function listFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p)); else out.push(p);
  }
  return out;
}
/** Ordner als ZIP (STORE) schreiben; Pfade beginnen mit dem Ordnernamen. Über 4 GB: Fehler. */
function zipFolder(folder, zipPath) {
  const files = listFiles(folder);
  const total = files.reduce((a, f) => a + fs.statSync(f).size, 0);
  if (total > 0xfffffffe - files.length * 200) throw new UserError('ZIP über 4 GB geht nicht – bitte den Ordner direkt verwenden.');
  const fd = fs.openSync(zipPath, 'wx');
  const central = [];
  let offset = 0;
  const write = (b) => { fs.writeSync(fd, b); offset += b.length; };
  try {
    for (const f of files) {
      const name = Buffer.from(path.relative(path.dirname(folder), f).split(path.sep).join('/'), 'utf8');
      const size = fs.statSync(f).size, crc = fileCrc(f), at = offset;
      const h = Buffer.alloc(30);
      h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8);
      h.writeUInt32LE(0, 10); h.writeUInt32LE(crc, 14); h.writeUInt32LE(size, 18); h.writeUInt32LE(size, 22);
      h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
      write(h); write(name);
      const rfd = fs.openSync(f, 'r'), b = Buffer.alloc(1 << 20);
      let n;
      try { while ((n = fs.readSync(rfd, b, 0, b.length, null)) > 0) write(b.subarray(0, n)); } finally { fs.closeSync(rfd); }
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0, 10);
      c.writeUInt32LE(0, 12); c.writeUInt32LE(crc, 16); c.writeUInt32LE(size, 20); c.writeUInt32LE(size, 24);
      c.writeUInt16LE(name.length, 28); c.writeUInt32LE(at, 42);
      central.push(Buffer.concat([c, name]));
    }
    const cd = Buffer.concat(central), start = offset;
    write(cd);
    const e = Buffer.alloc(22);
    e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10);
    e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(start, 16);
    write(e);
  } finally { fs.closeSync(fd); }
  return zipPath;
}

// Immer im Zielordner schreiben. So bleibt der bisherige Stand bis zum Umbenennen
// verfügbar und eine unterbrochene Datei kann nie als Projekt geöffnet werden.
async function replaceFile(target, bytes, beforeRename) {
  const temp = target + '.' + crypto.randomUUID() + '.tmp';
  const handle = await fs.promises.open(temp, 'wx', 0o600);
  try {
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally { await handle.close(); }
    if (beforeRename) await beforeRename();
    await fs.promises.rename(temp, target);
  } catch (error) {
    await fs.promises.rm(temp, { force: true });
    throw error;
  }
}

async function saveProject(target, project) {
  const { validProject } = await core();
  if (!validProject(project)) throw new UserError('Kein gültiges Projekt');
  const next = JSON.stringify(project);
  const old = await fs.promises.lstat(target).catch(e => {
    if (e.code !== 'ENOENT') throw e;
  });
  let backup;
  if (old) {
    if (!old.isFile() || old.size > 512 * 1024 ** 2) throw new UserError('Projekt kann nicht ersetzt werden. Bitte unter neuem Namen speichern.');
    const previous = await fs.promises.readFile(target, 'utf8');
    if (previous === next) return;
    let valid = false;
    try { valid = validProject(JSON.parse(previous)); } catch { /* beschädigte Datei */ }
    if (!valid) throw new UserError('Projektdatei beschädigt. Bitte unter neuem Namen speichern und die vorherige Fassung unter Öffnen prüfen.');
    backup = () => replaceFile(target + '.lz-prev', previous);
  }
  await replaceFile(target, next, backup);
  // Verzeichniseinträge nach den Umbenennungen sichern, soweit das Dateisystem es erlaubt.
  if (process.platform !== 'win32') {
    const dir = await fs.promises.open(path.dirname(target), 'r');
    try { await dir.sync(); }
    catch (e) { if (!['EINVAL', 'ENOTSUP'].includes(e.code)) throw e; }
    finally { await dir.close(); }
  }
}

// ------------------------------------------------------------------ Handler
function createLyrics({ dataDir = process.env.LZ_LOOPS_LYRICS_DATA || defaultDataDir(), templatesDir = path.join(__dirname, '..', 'vorlagen'), ffmpeg = 'ffmpeg', getEncoders, h264FallbackPaths, reveal, licenseFile, licensePolicy } = {}) {
  let h264Selection;
  const h264 = () => h264Selection === undefined ? (h264Selection = resolveH264(ffmpeg, getEncoders(), h264FallbackPaths)) : h264Selection;
  const encoderOf = (spec) => spec.encoder === 'h264' ? h264()?.encoder || null : spec.encoder;
  const canWrite = (spec) => spec.encoder === 'h264' ? Boolean(h264()) : getEncoders().has(spec.encoder);
  const ffmpegOf = (spec) => spec.encoder === 'h264' ? h264().ffmpeg : ffmpeg;
  const DIRS = { export: path.join(dataDir, 'Exporte'), projects: path.join(dataDir, 'Projekte'), media: path.join(dataDir, 'Medien') };
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'lz-lyrics-'));
  const ensure = () => { for (const d of Object.values(DIRS)) fs.mkdirSync(d, { recursive: true }); };
  const jobs = new Map(), exports = new Map(), downloads = new Map();

  let pendingSave = Promise.resolve();
  let recognizing = false;
  function startJob(fn) {
    const id = crypto.randomBytes(5).toString('hex');
    const job = { id, state: 'running', progress: 'Start' };
    jobs.set(id, job);
    Promise.resolve().then(() => fn(job)).then((result) => Object.assign(job, { state: 'done', result, progress: 'Fertig' }),
      (e) => Object.assign(job, { state: 'error', progress: e.message || String(e) }));
    return id;
  }

  function storeMedia(src, name) {
    ensure();
    const h = crypto.createHash('sha1').update(fs.readFileSync(src)).digest('hex').slice(0, 16);
    const id = h + path.extname(name).toLowerCase().replace(/[^.\w]/g, '');
    const dst = path.join(DIRS.media, id);
    if (!fs.existsSync(dst)) { try { fs.renameSync(src, dst); } catch { fs.copyFileSync(src, dst); fs.rmSync(src, { force: true }); } }
    else fs.rmSync(src, { force: true });
    return { id, name };
  }

  // ---------------- Import aus YouTube und Lyric-Videos
  async function ocrVideo(job, file, lang = 'eng') {
    const tess = which('tesseract');
    if (!tess) throw new UserError('Texterkennung braucht Tesseract (Mac: brew install tesseract tesseract-lang). Tipp: Liedtext stattdessen als Text einfügen.');
    const fd = fs.mkdtempSync(path.join(work, 'ocr-'));
    const extract = (exe, decoder = []) => run(exe, [
      '-loglevel', 'error', '-y', ...decoder, '-i', file, '-an',
      '-vf', "fps=2,scale=1280:-1,format=gray,lut=c0='if(gt(val,170),0,255)'", path.join(fd, '%05d.png'),
    ]);
    try {
      job.progress = 'Bilder aus dem Video holen …';
      let r = await extract(ffmpeg);
      if (r.code !== 0 && /\bav1\b/i.test(r.err)) {
        const system = which('ffmpeg');
        job.progress = 'AV1 mit dem System-ffmpeg lesen …';
        if (system) r = await extract(system, ['-c:v', 'libdav1d']);
        if (r.code !== 0) throw new UserError('AV1 konnte nicht gelesen werden. Bitte ein H.264-Video laden oder ffmpeg mit libdav1d installieren.');
      }
      if (r.code !== 0) throw new Error('ffmpeg: ' + r.err.slice(-400));
      const frames = fs.readdirSync(fd).filter(f => f.endsWith('.png')).sort();
      if (!frames.length) throw new UserError('Im Video wurden keine Bilder gefunden.');
      const texts = [];
      for (let i = 0; i < frames.length; i++) {
        if (i % 5 === 0) job.progress = `Texterkennung ${i}/${frames.length}`;
        const o = await run(tess, [path.join(fd, frames[i]), 'stdout', '-l', lang.replace(/[^\w+]/g, '') || 'eng', '--psm', '6'], { timeout: 60000 });
        if (o.code !== 0) throw new UserError('Tesseract: ' + o.err.slice(-400));
        texts.push(o.out);
      }
      return (await core()).mergeOcr(texts, 2);
    } finally {
      fs.rmSync(fd, { recursive: true, force: true });
    }
  }

  async function fromYoutube(job, url, lang = 'de,en') {
    const y = ytdlp();
    if (!y) throw new UserError("yt-dlp ist nicht installiert (pip install -U 'yt-dlp[default]' oder brew install yt-dlp).");
    const wd = fs.mkdtempSync(path.join(work, 'yt-'));
    const base = [...y.slice(1), '--no-playlist', '--no-warnings', '--ffmpeg-location', ffmpeg];
    const langs = lang.split(',').map((l) => l.trim()).filter(Boolean);
    job.progress = 'YouTube: Untertitel werden gesucht …';
    const r = await run(y[0], [...base, '--skip-download', '--write-subs', '--write-auto-subs', '--sub-langs', langs.map((l) => `${l}.*`).join(',') + ',.*',
      '--sub-format', 'vtt/srt/best', '--convert-subs', 'srt', '-o', path.join(wd, 'yt.%(ext)s'), url], { timeout: 300000 });
    const { parseSubs } = await core();
    const subs = fs.readdirSync(wd).filter((f) => f.startsWith('yt') && f.endsWith('.srt'))
      .sort((a, b) => (a.includes('.orig') - b.includes('.orig')) || (a.includes('-') - b.includes('-')) || a.localeCompare(b));
    for (const l of [...langs, '']) {
      for (const f of subs) {
        if (l && !f.includes(`.${l}`)) continue;
        const lines = parseSubs(fs.readFileSync(path.join(wd, f), 'utf8'));
        if (lines.length) return { lines, source: 'youtube-subs' };
      }
    }
    job.progress = 'Keine Untertitel – Video wird für die Texterkennung geladen …';
    const r2 = await run(y[0], [...base, '-f', 'bv*[height<=720][vcodec^=avc]/bv*[height<=720][vcodec^=vp9]/b[vcodec^=avc]/bv*[height<=720]/b', '-o', path.join(wd, 'video.%(ext)s'), url]);
    const vid = fs.readdirSync(wd).find((f) => /^video\.(mp4|webm|mkv|mov)$/i.test(f));
    if (r2.code !== 0 || !vid) throw new UserError('YouTube: keine Untertitel gefunden und Video nicht ladbar. ' + ytErr(r2.code ? r2 : r));
    return { lines: await ocrVideo(job, path.join(wd, vid)), source: 'ocr' };
  }

  async function ytAudio(job, url) {
    const y = ytdlp();
    if (!y) throw new UserError("yt-dlp ist nicht installiert (pip install -U 'yt-dlp[default]' oder brew install yt-dlp).");
    job.progress = 'YouTube: Audio wird geladen …';
    const stem = path.join(work, 'yta_' + crypto.randomBytes(3).toString('hex'));
    const r = await run(y[0], [...y.slice(1), '--no-playlist', '--no-warnings', '--ffmpeg-location', ffmpeg, '-f', 'bestaudio[ext=m4a]/bestaudio/best', '-x', '--audio-format', 'm4a',
      '--print', 'after_move:%(title)s', '-o', stem + '.%(ext)s', url]);
    const file = fs.readdirSync(work).find((f) => f.startsWith(path.basename(stem)));
    if (r.code !== 0 || !file) throw new UserError('YouTube-Audio: ' + ytErr(r));
    const title = r.out.trim().split(/\r?\n/).pop() || file;
    return { ...storeMedia(path.join(work, file), safe(title, 'audio') + '.m4a'), title };
  }

  // ---------------- Export
  function exportStart(spec) {
    const P = spec.project;
    if (!P || !Array.isArray(P.layers)) throw new UserError('Kein Projekt');
    const w = Math.trunc(P.width), h = Math.trunc(P.height), fps = Number(P.fps), dur = Number(P.duration);
    if (!(w >= 16 && w <= 16384 && h >= 16 && h <= 16384)) throw new UserError('Bildgröße außerhalb 16–16384 px');
    const frames = Math.round(dur * fps);
    if (!(frames >= 1 && frames <= 1e6)) throw new UserError('Länge ungültig');
    const tasks = (spec.tasks || []).map((t) => ({ key: safe(t.key, 'ALLE'), label: String(t.label || t.key), codecs: (t.codecs || []).filter((c) => Object.hasOwn(LCODECS,c)) })).filter((t) => t.codecs.length);
    const watermark = licensePolicy?.freeExport() || false;
    if (watermark) {
      licensePolicy.dimensions(w,h);
      if (tasks.some(task => task.codecs.some(c => !['png_seq','h264_preview'].includes(c))))
        licensePolicy.require('dieses Lyrics-Format');
      if (spec.audioId || P.layers.some(l => l.type !== 'text' && l.visible && l.export && l.clips?.length))
        licensePolicy.require('Lyrics mit Audio oder Hintergrund');
    }
    if (!tasks.length && !spec.clips) throw new UserError('Kein Format gewählt');
    if (new Set(tasks.map((t) => t.key)).size !== tasks.length) throw new UserError('Ausgaben mit gleichem Namen');
    const missing = [...new Set(tasks.flatMap((t) => t.codecs))].filter((c) => !canWrite(LCODECS[c])).map((c) => LCODECS[c].label);
    if (missing.length) throw new UserError(`ffmpeg kann nicht schreiben: ${missing.join(', ')}${tasks.some(t => t.codecs.includes('h264_preview')) && !h264() ? '. ' + MISSING : ''}`);
    ensure();
    const name = safe(P.name, 'lyrics');
    const d = new Date(), p2 = (x) => String(x).padStart(2, '0');
    let folder = path.join(DIRS.export, `${name}_${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`);
    for (let n = 1; fs.existsSync(folder); n++) folder = folder.replace(/(_\d{3})?$/, `_${String(n).padStart(3, '0')}`);
    fs.mkdirSync(folder, { recursive: true });
    let audio = null;
    if (spec.audioId) { const mp = path.join(DIRS.media, path.basename(spec.audioId)); if (fs.existsSync(mp)) audio = mp; }
    const id = crypto.randomBytes(6).toString('hex');
    const ex = { watermark, id, P, name, folder, w, h, fps, frames, frameBytes: w * h * 4, tasks, audio, open: new Map(), files: [], errors: [], zip: null };
    exports.set(id, ex);
    return { id, folder, frames, frameBytes: ex.frameBytes, tasks: tasks.map((t) => t.key) };
  }

  function openTask(ex, key) {
    if (ex.open.get(key)?.ended) throw new UserError('Ausgabe bereits abgeschlossen');
    if (ex.open.has(key)) return ex.open.get(key);
    const t = ex.tasks.find((x) => x.key === key);
    if (!t) throw new UserError('Unbekannte Ausgabe');
    const { w, h } = ex, fpsArg = fpsArgOf(ex.fps);
    const P = ex.P, startTc = /^\d\d[:;]\d\d[:;]\d\d[:;.]\d\d$/.test(P.startTc || '') ? P.startTc : '00:00:00:00';
    const procs = [];
    for (const c of t.codecs) {
      const spec = LCODECS[c], m = spec.mod, W2 = Math.ceil(w / m) * m, H2 = Math.ceil(h / m) * m;
      const base = path.join(ex.folder, `${ex.name}_${t.key}_${c}`);
      const args = ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', fpsArg, '-i', '-'];
      let out;
      const useAudio = spec.preview && ex.audio;
      if (useAudio) args.push('-i', ex.audio);
      if (spec.preview) {
        args.push('-filter_complex', `color=black:s=${W2}x${H2}:r=${fpsArg}[bg];[bg][0:v]overlay=shortest=1,pad=${W2}:${H2}:0:0:color=black,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]`, '-map', '[v]');
        if (useAudio) args.push('-map', '1:a');
      } else {
        const vf = [];
        if (W2 !== w || H2 !== h) vf.push(`pad=${W2}:${H2}:0:0:color=black@0`);
        if (spec.yuv) vf.push('scale=out_color_matrix=bt709:out_range=tv');
        if (vf.length) args.push('-vf', vf.join(','));
      }
      args.push(...(spec.args || encodeArgs(encoderOf(spec), { width: W2, height: H2, fps: ex.fps, preview: spec.preview })));
      if (useAudio) args.push('-c:a', 'aac', '-b:a', '192k', '-af', 'apad', '-shortest');
      if (c === 'png_seq') { fs.mkdirSync(base, { recursive: true }); out = base; args.push('-f', 'image2', path.join(base, 'frame_%06d.png')); }
      else { out = base + spec.ext; args.push(...COLOR_TAGS, '-timecode', startTc, out); }
      const proc = spawn(ffmpegOf(spec), args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
      const p = { codec: c, out, proc, err: '', exit: null };
      proc.stderr.on('data', (d) => { p.err = (p.err + d).slice(-2000); });
      p.done = new Promise((res) => proc.on('close', (code) => { p.exit = code; res(code); }));
      proc.on('error', (e) => { p.err += e.message; });
      proc.stdin.on('error', () => { /* über Exitcode gemeldet */ });
      procs.push(p);
    }
    const task = { t, procs, received: 0, last: null };
    ex.open.set(key, task);
    return task;
  }

  async function writeFrame(ex, task, data, repeat) {
    if (data.length) {
      if (data.length !== ex.frameBytes) throw new UserError(`Bild hat ${data.length} statt ${ex.frameBytes} Bytes`);
      if (ex.watermark) require('./watermark.cjs').stamp(data, ex.w, ex.h);
      task.last = data;
    } else if (!task.last) throw new UserError('Kein Bild zum Wiederholen');
    if (task.received + repeat > ex.frames) throw new UserError('Mehr Bilder als die Projektlänge');
    const abort = (p) => new Error(`ffmpeg (${LCODECS[p.codec].label}) abgebrochen: ${p.err.slice(-600)}`);
    for (let i = 0; i < repeat; i++) {
      await Promise.all(task.procs.map(async (p) => {
        if (p.exit !== null) throw abort(p);
        if (!p.proc.stdin.write(task.last)) {
          await Promise.race([new Promise((r) => p.proc.stdin.once('drain', r)), p.done]);
          if (p.exit !== null) throw abort(p);
        }
      }));
      task.received++;
    }
  }

  async function endTask(ex, key) {
    const task = ex.open.get(key);
    if (!task || task.ended) throw new UserError('Ausgabe nicht offen');
    task.ended = true;
    for (const p of task.procs) {
      p.proc.stdin.end();
      const code = await p.done;
      if (code === 0 && task.received === ex.frames) ex.files.push(path.relative(ex.folder, p.out));
      else { ex.errors.push(`${task.t.label} · ${LCODECS[p.codec].label}: ${p.err.trim() || `unvollständig (${task.received}/${ex.frames} Bilder)`}`); fs.rmSync(p.out, { recursive: true, force: true }); }
    }
    task.last = null;
    return { files: ex.files };
  }

  async function exportFinish(ex, wantZip) {
    for (const { key } of ex.tasks) {
      if (!ex.open.has(key)) ex.errors.push(key + ': Ausgabe nicht gestartet');
      else if (!ex.open.get(key).ended) await endTask(ex, key);
    }
    const P = ex.P, c = await core();
    fs.writeFileSync(path.join(ex.folder, `${ex.name}_cues.csv`), c.cueCsv(P), 'utf8');
    fs.writeFileSync(path.join(ex.folder, `${ex.name}.lyricstudio.json`), JSON.stringify(P), 'utf8');
    fs.writeFileSync(path.join(ex.folder, 'LIESMICH.txt'), LIESMICH({ tc: P.startTc, rate: P.tcRate, w: ex.w, h: ex.h, fps: ex.fps }), 'utf8');
    if (wantZip && !ex.errors.length) ex.zip = zipFolder(ex.folder, ex.folder + '.zip');
    return { folder: ex.folder, files: ex.files, errors: ex.errors, zip: ex.zip ? path.basename(ex.zip) : null };
  }

  async function exportCancel(ex) {
    for (const task of ex.open.values()) for (const p of task.procs) { p.proc.kill(); await p.done; }
    fs.rmSync(ex.folder, { recursive: true, force: true });
  }

  // ---------------- HTTP
  function readBody(req, limit) {
    return new Promise((res, rej) => {
      const chunks = []; let n = 0;
      req.on('data', (c) => { n += c.length; if (n > limit) { rej(new UserError('Zu groß')); req.destroy(); } else chunks.push(c); });
      req.on('end', () => res(Buffer.concat(chunks)));
      req.on('error', rej);
    });
  }
  function bodyToFile(req, file, limit = 8 * 1024 ** 3) {
    return new Promise((res, rej) => {
      const out = fs.createWriteStream(file); let n = 0;
      req.on('data', (c) => { n += c.length; if (n > limit) { req.destroy(); rej(new UserError('Zu groß')); } });
      req.pipe(out);
      out.on('finish', res); out.on('error', rej); req.on('error', rej);
    });
  }
  const json = async (req) => { try { return JSON.parse((await readBody(req, 512 * 1024 * 1024)).toString('utf8') || '{}'); } catch (e) { if (e instanceof UserError) throw e; throw new UserError('Ungültige Anfrage'); } };
  const send = (res, code, obj) => {
    const body = Buffer.from(JSON.stringify(obj));
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
    res.end(body);
  };
  function sendFile(req, res, fp, download) {
    const size = fs.statSync(fp).size;
    let start = 0, end = size - 1, code = 200;
    const headers = { 'Content-Type': ({ '.json': 'application/json; charset=utf-8', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.zip': 'application/zip' })[path.extname(fp).toLowerCase()] || 'application/octet-stream',
      'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && size > 0) {
      if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(size - 1, Number(m[2])); } else start = Math.max(0, size - Number(m[2]));
      if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
      code = 206; headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    }
    if (fp.endsWith('.lyricstudio.json.lz-prev')) headers['Content-Type'] = 'application/json; charset=utf-8';
    headers['Content-Length'] = end - start + 1;
    if (download) headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(download)}`;
    res.writeHead(code, headers);
    if (req.method === 'HEAD' || !size) return res.end();
    fs.createReadStream(fp, { start, end }).pipe(res);
  }

  function diag() {
    const enc = getEncoders();
    const y = ytdlp();
    return {
      ffmpeg: enc.size > 0,
      codecs: Object.fromEntries(Object.entries(LCODECS).map(([k, c]) => [k, { label: c.label, available: canWrite(c), encoder: encoderOf(c), ...(c.encoder === 'h264' ? { external: h264()?.external || false, hint: h264() ? '' : MISSING } : {}) }])),
      yt_dlp: y ? ytVersion(y) : null,
      deno: which('deno') && version(which('deno')),
      tesseract: which('tesseract') && version(which('tesseract')),
      speech: !!(speech.tools(which).model && speech.tools(which).cli),
      data: dataDir,
      mcp: {command: which('node') || 'node', args: [path.join(
        process.resourcesPath && __dirname.includes('app.asar') ? path.join(process.resourcesPath,'lz-mcp') : path.resolve(__dirname,'..'),
        'mcp','server.mjs')], env: {LZ_LOOPS_LYRICS_DATA: dataDir, ...(licenseFile ? {LZ_LOOPS_LICENSE_FILE:licenseFile}: {})}},
    };
  }

  /** true, wenn die Anfrage hier beantwortet wurde */
  async function handle(req, res, url) {
    const p = url.pathname.slice('/api/lyrics'.length);
    const q = (k, d = '') => url.searchParams.get(k) ?? d;
    try {
      if (req.method === 'GET' || req.method === 'HEAD') {
        if (p === '/ping') return send(res, 200, { ok: true });
        if (p === '/diag') return send(res, 200, diag());
        if (p === '/fonts') return send(res, 200, listFonts());
        if (p === '/job') return send(res, 200, jobs.get(q('id')) || { state: 'unknown', progress: 'Auftrag unbekannt (Server neu gestartet?)' });
        if (p === '/media') {
          const fp = path.join(DIRS.media, path.basename(q('id')));
          if (!q('id') || !fs.statSync(fp, { throwIfNoEntry: false })?.isFile()) return send(res, 404, { error: 'Audio nicht gefunden' });
          return sendFile(req, res, fp);
        }
        if (p === '/download') {
          const ex = downloads.get(q('id'));
          if (!ex || !ex.zip) return send(res, 404, { error: 'ZIP nicht bereit' });
          return sendFile(req, res, ex.zip, path.basename(ex.zip));
        }
        if (p === '/projects') {
          ensure();
          const items = [];
          for (const [base, kind] of [[DIRS.projects, 'projekt'], [templatesDir, 'vorlage']]) {
            if (!fs.existsSync(base)) continue;
            for (const f of fs.readdirSync(base).sort()) {
              const backup = kind === 'projekt' && f.endsWith('.lyricstudio.json.lz-prev');
              if (!backup && !f.endsWith('.json')) continue;
              const st = fs.lstatSync(path.join(base, f), { throwIfNoEntry: false });
              if (!st?.isFile()) continue;
              const file = backup ? f.slice(0, -'.lz-prev'.length) : f;
              items.push({ kind: backup ? 'sicherung' : kind, name: file.replace(/(\.lyricstudio)?\.json$/, ''), file, mtime: st.mtimeMs });
            }
          }
          return send(res, 200, { items, folder: DIRS.projects });
        }
        if (p === '/project') {
          const file = path.basename(q('file'));
          const backup = q('kind') === 'sicherung';
          const fp = path.join(q('kind') === 'vorlage' ? templatesDir : DIRS.projects, file + (backup ? '.lz-prev' : ''));
          if (!file.endsWith(backup ? '.lyricstudio.json' : '.json') || !fs.lstatSync(fp, { throwIfNoEntry: false })?.isFile()) return send(res, 404, { error: 'Projekt nicht gefunden' });
          return sendFile(req, res, fp);
        }
        return send(res, 404, { error: 'unbekannt' });
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'Methode nicht erlaubt' });
      if (p === '/transcribe') {
        const {id,lang} = await json(req);
        if (!/^[a-f0-9]{16}(?:\.\w+)?$/.test(id)) throw new UserError('Audio zuerst speichern.');
        const file = path.join(DIRS.media,id);
        if (!fs.statSync(file,{throwIfNoEntry:false})?.isFile()) throw new UserError('Audio bitte erneut laden.');
        if (recognizing) throw new UserError('Die Erkennung läuft bereits.');
        recognizing = true;
        const job = startJob(async j => {
          try { return await speech.transcribe({which,ffmpeg,work,file,lang,job:j}); }
          finally { recognizing=false; }
        });
        return send(res,200,{job});
      }
      if (p === '/live') {
        if (recognizing) throw new UserError('Bitte zuerst die laufende Erkennung abschließen.');
        const pcm = await readBody(req,320000);
        const controller = new AbortController();
        res.on('close',()=>controller.abort());
        return send(res,200,await speech.transcribe({which,ffmpeg,work,pcm,lang:q('lang'),accurate:q('quality')==='accurate',signal:controller.signal}));
      }
      if (p === '/upload') {
        const d = path.join(work, 'uploads'); fs.mkdirSync(d, { recursive: true });
        const fp = path.join(d, crypto.randomBytes(3).toString('hex') + '_' + safe(path.basename(q('name', 'datei')), 'datei'));
        await bodyToFile(req, fp);
        return send(res, 200, { path: fp });
      }
      if (p === '/media') {
        const tmp = path.join(work, 'up_' + crypto.randomBytes(4).toString('hex'));
        await bodyToFile(req, tmp, 4 * 1024 ** 3);
        return send(res, 200, storeMedia(tmp, path.basename(q('name', 'audio'))));
      }
      if (p === '/import') {
        const d = await json(req);
        if (d.kind === 'youtube') return send(res, 200, { job: startJob((job) => fromYoutube(job, String(d.value), d.lang || 'de,en')) });
        if (d.kind === 'video') {
          const fp = path.resolve(String(d.value));
          if (!inside(fp, work) || !fs.existsSync(fp)) throw new UserError('Video zuerst hochladen');
          return send(res, 200, { job: startJob(async (job) => ({ lines: await ocrVideo(job, fp, d.ocrLang || 'eng'), source: 'ocr' })) });
        }
        throw new UserError('Unbekannte Quelle');
      }
      if (p === '/yt_audio') { const d = await json(req); return send(res, 200, { job: startJob((job) => ytAudio(job, String(d.url))) }); }
      if (p === '/save') {
        const d = await json(req);
        if (!d?.project) throw new UserError('Kein Projekt');
        ensure();
        const raw = String(d.name || 'projekt');
        const fp = path.join(DIRS.projects, (raw.startsWith('_') ? '_' : '') + safe(raw, 'projekt') + '.lyricstudio.json');
        // Manuelles Speichern und Autosave dürfen sich beim Sichern nicht überholen.
        const write = pendingSave.then(() => saveProject(fp, d.project));
        pendingSave = write.catch(() => {});
        await write;
        return send(res, 200, { path: fp, file: path.basename(fp) });
      }
      if (p === '/reveal') {
        const d = await json(req);
        const target = path.resolve(String(d.path || dataDir));
        if (!(inside(target, dataDir) || inside(target, templatesDir))) return send(res, 403, { error: 'nicht erlaubt' });
        ensure();
        if (reveal) reveal(fs.statSync(target).isDirectory() ? target : path.dirname(target));
        else if (process.platform === 'darwin') spawn('open', fs.statSync(target).isFile() ? ['-R', target] : [target], { detached: true, stdio: 'ignore' }).unref();
        else spawn(process.platform === 'win32' ? 'explorer' : 'xdg-open', [fs.statSync(target).isDirectory() ? target : path.dirname(target)], { detached: true, stdio: 'ignore' }).unref();
        return send(res, 200, { ok: true });
      }
      if (p === '/export/start') return send(res, 200, exportStart(await json(req)));
      const m = p.match(/^\/export\/(\w+)\/(frame|clip|task-end|finish|cancel)$/);
      if (m) {
        const ex = exports.get(m[1]);
        if (!ex) return send(res, 404, { error: 'Export nicht gefunden' });
        if (!ex.watermark && m[2] !== 'cancel') licensePolicy?.require('Export ohne Wasserzeichen');
        if (m[2] === 'frame') {
          const task = openTask(ex, q('task'));
          const repeat = Math.max(1, Math.trunc(Number(q('repeat', '1'))) || 1);
          await writeFrame(ex, task, await readBody(req, ex.frameBytes + 1), repeat);
          return send(res, 200, { received: task.received });
        }
        if (m[2] === 'clip') {
          let data = await readBody(req, ex.watermark ? 16 * 1024 * 1024 : 256 * 1024 * 1024);
          if (data.subarray(0, 4).toString('latin1') !== '\x89PNG') throw new UserError('Kein PNG');
          if (ex.watermark) {
            try { data = require('./watermark.cjs').stampPng(data, licensePolicy); }
            catch (err) {
              if (err.name === 'LicenseDenied') throw err;
              throw new UserError('Ungültiges PNG');
            }
          }
          const d = path.join(ex.folder, 'clips_png'); fs.mkdirSync(d, { recursive: true });
          const fp = path.join(d, safe(q('name'), 'clip', 100) + '.png');
          if (fs.existsSync(fp)) throw new UserError('Clip-Name doppelt');
          fs.writeFileSync(fp, data);
          return send(res, 200, { ok: true });
        }
        if (m[2] === 'task-end') return send(res, 200, await endTask(ex, q('task')));
        if (m[2] === 'cancel') { exports.delete(m[1]); await exportCancel(ex); return send(res, 200, { ok: true }); }
        const r = await exportFinish(ex, q('zip') === '1');
        exports.delete(ex.id);
        if (ex.zip) downloads.set(ex.id, { zip: ex.zip });
        return send(res, r.errors.length ? 500 : 200, r);
      }
      return send(res, 404, { error: 'unbekannter Endpunkt' });
    } catch (e) {
      if (!res.headersSent) send(res, e.name === 'LicenseDenied' ? 403 : e instanceof UserError ? 400 : 500, { error: e.message });
    }
  }

  function close() { fs.rmSync(work, { recursive: true, force: true }); }

  const isBusy = () => recognizing || exports.size > 0 || [...jobs.values()].some(job => job.state === 'running');
  return { handle, close, dirs: DIRS, LCODECS, isBusy };
}

module.exports = { which, createLyrics, LCODECS, zipFolder, crc32, fontFamilies, safe, defaultDataDir };
