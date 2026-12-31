// LZ Loops – lokaler Server: liefert das Studio aus und schreibt Videos über ffmpeg.
// Läuft in der Desktop-App (electron/main.cjs) und für sich allein: node electron/server.cjs
// Der Browser rendert jedes Bild mit WebGL und schickt die rohen RGBA-Pixel; dieser
// Server reicht sie an einen ffmpeg-Prozess je Format weiter.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const images = require('./images.cjs');
const { createLyrics } = require('./lyrics.cjs');
const { resolveH264, encodeArgs, MISSING } = require('./h264.cjs');
const { createLicensePolicy, LicenseDenied, MAX_LICENSE } = require('./license-policy.cjs');

const VERSION = require('../package.json').version;

const COLOR_TAGS = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'];

// Format → ffmpeg-Encoder, Dateiendung, Argumente, Teilbarkeit der Bildgröße
const CODECS = {
  prores: { label: 'ProRes 422 HQ', encoder: 'prores_ks', ext: '.mov', mod: 2, yuv: true,
    args: ['-c:v', 'prores_ks', '-profile:v', '3', '-vendor', 'apl0', '-pix_fmt', 'yuv422p10le'] },
  hap: { label: 'HAP', encoder: 'hap', ext: '.mov', mod: 4, yuv: false,
    args: ['-c:v', 'hap', '-format', 'hap', '-chunks', '4'] },
  hap_q: { label: 'HAP Q', encoder: 'hap', ext: '.mov', mod: 4, yuv: false,
    args: ['-c:v', 'hap', '-format', 'hap_q', '-chunks', '4'] },
  dxv: { label: 'DXV 3 (Resolume)', encoder: 'dxv', ext: '.mov', mod: 4, yuv: false,
    args: ['-c:v', 'dxv', '-format', 'dxt1'] },
  // Encoder vom System (electron/h264.cjs): das mitgelieferte LGPL-ffmpeg hat kein libx264
  h264: { label: 'H.264 (MP4)', encoder: 'h264', ext: '.mp4', mod: 2, yuv: true, args: null },
};

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.ttf': 'font/ttf', '.otf': 'font/otf' };

function safeName(s) {
  const out = String(s ?? '').normalize('NFC').replace(/[^\p{L}\p{N}_\- ]+/gu, '').trim().replace(/ /g, '_');
  return out.slice(0, 80) || 'loop';
}

/** Nie überschreiben: stem_001.ext, stem_002.ext, … */
function uniquePath(folder, stem, ext) {
  for (let n = 1; ; n++) {
    const p = path.join(folder, `${stem}_${String(n).padStart(3, '0')}${ext}`);
    if (!fs.existsSync(p)) return p;
  }
}

function fpsArg(fps) {
  const f = Number(fps);
  for (const nominal of [24, 30, 60]) if (Math.abs(f - nominal * 1000 / 1001) < 0.01) return `${nominal * 1000}/1001`;
  return String(f);
}

function defaultOutDir() {
  return path.join(os.homedir(), process.platform === 'win32' ? 'Videos' : 'Movies', 'LZ Loops');
}

function createServer({ webDir = path.join(__dirname, '..', 'web'), outDir = defaultOutDir(), ffmpeg = 'ffmpeg', h264FallbackPaths, reveal, lyricsDir, licenseFile, licensePolicy = createLicensePolicy({ file:licenseFile, webDir }), displays = () => [] } = {}) {
  let encoders = null;
  function getEncoders() {
    if (encoders) return encoders;
    encoders = new Set();
    try {
      const r = spawnSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8', timeout: 20000, windowsHide: true });
      for (const line of (r.stdout || '').split(/\r?\n/)) {
        const parts = line.trim().split(/\s+/);
        if (parts.length >= 2 && parts[0].length === 6) encoders.add(parts[1]);
      }
    } catch { /* kein ffmpeg */ }
    return encoders;
  }
  /** Encodername eines Formats; 'h264' = der lauffähige H.264-Encoder dieses Rechners (oder null). */
  let h264Selection;
  const h264 = () => h264Selection === undefined ? (h264Selection = resolveH264(ffmpeg, getEncoders(), h264FallbackPaths)) : h264Selection;
  const encoderOf = (spec) => spec.encoder === 'h264' ? h264()?.encoder || null : spec.encoder;
  const canWrite = (spec) => spec.encoder === 'h264' ? Boolean(h264()) : getEncoders().has(spec.encoder);
  const ffmpegOf = (spec) => spec.encoder === 'h264' ? h264().ffmpeg : ffmpeg;

  function diag() {
    const enc = getEncoders();
    return {
      version: VERSION,
      ffmpeg: enc.size > 0,
      outDir,
      codecs: Object.fromEntries(Object.entries(CODECS).map(([k, c]) => [k, { label: c.label, available: canWrite(c), encoder: encoderOf(c), ...(c.encoder === 'h264' ? { external: h264()?.external || false, hint: h264() ? '' : MISSING } : {}) }])),
    };
  }

  const jobs = new Map();
  const lyrics = createLyrics({ dataDir: lyricsDir, ffmpeg, getEncoders, h264FallbackPaths, reveal, licenseFile, licensePolicy });

  function startJob(spec) {
    const w = Math.trunc(spec.width), h = Math.trunc(spec.height), frames = Math.trunc(spec.frames);
    if (!(w >= 16 && w <= 8192 && h >= 16 && h <= 8192)) throw new UserError('Bildgröße außerhalb 16–8192 px');
    if (!(frames >= 1 && frames <= 100000)) throw new UserError('Bildanzahl ungültig');
    const codecs = (spec.codecs || []).filter((c) => Object.hasOwn(CODECS,c));
    if (!codecs.length) throw new UserError('Kein Format gewählt');
    licensePolicy.dimensions(w,h);
    licensePolicy.look(spec.look);
    for (const codec of codecs) licensePolicy.codec(codec);
    const missing = codecs.filter((c) => !canWrite(CODECS[c])).map((c) => CODECS[c].label);
    if (missing.length) throw new UserError(`ffmpeg kann nicht schreiben: ${missing.join(', ')}${codecs.includes('h264') && !h264() ? '. ' + MISSING : ''}`);
    for (const c of codecs) {
      const m = CODECS[c].mod;
      if (w % m || h % m) throw new UserError(`${CODECS[c].label} braucht eine Bildgröße, die durch ${m} teilbar ist`);
    }
    fs.mkdirSync(outDir, { recursive: true });
    const stem = `${safeName(spec.name)}_${w}x${h}_${String(spec.fps).replace('.', ',')}fps`;
    const job = { watermark: licensePolicy.freeExport(), w, h, frames, frameBytes: w * h * 4, received: 0, procs: [], failed: null };
    for (const c of codecs) {
      const file = uniquePath(outDir, codecs.length === 1 ? stem : `${stem}_${c}`, CODECS[c].ext);
      fs.writeFileSync(file, ''); // Namen sofort belegen
      const vf = CODECS[c].yuv ? 'vflip,scale=out_color_matrix=bt709:out_range=tv' : 'vflip'; // WebGL liest von unten
      const args = ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', fpsArg(spec.fps),
        '-i', '-', '-vf', vf, ...(CODECS[c].args || encodeArgs(encoderOf(CODECS[c]), { width: w, height: h, fps: spec.fps })), ...COLOR_TAGS, file];
      const proc = spawn(ffmpegOf(CODECS[c]), args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
      const p = { codec: c, file, proc, err: '', exit: null };
      proc.stderr.on('data', (d) => { p.err = (p.err + d).slice(-2000); });
      p.done = new Promise((res) => proc.on('close', (code) => { p.exit = code; res(code); }));
      proc.on('error', (e) => { p.err += e.message; });
      proc.stdin.on('error', () => { /* Abbruch wird über den Exitcode gemeldet */ });
      job.procs.push(p);
    }
    const id = crypto.randomBytes(6).toString('hex');
    jobs.set(id, job);
    return { id, files: job.procs.map((p) => p.file) };
  }

  async function writeFrame(job, data) {
    if (data.length !== job.frameBytes) throw new UserError(`Bild hat ${data.length} statt ${job.frameBytes} Bytes`);
    if (job.received >= job.frames) throw new UserError('Mehr Bilder als angekündigt');
    if (job.watermark) require('./watermark.cjs').stamp(data, job.w, job.h, true);
    else licensePolicy.require('Export ohne Wasserzeichen');
    const abort = (p) => new Error(`ffmpeg (${CODECS[p.codec].label}) abgebrochen: ${p.err.slice(-600)}`);
    await Promise.all(job.procs.map(async (p) => {
      if (p.exit !== null) throw abort(p);
      if (!p.proc.stdin.write(data)) {
        await Promise.race([new Promise((r) => p.proc.stdin.once('drain', r)), p.done]);
        if (p.exit !== null) throw abort(p);
      }
    }));
    job.received++;
  }

  async function finish(job) {
    const files = [], errors = [];
    for (const p of job.procs) {
      p.proc.stdin.end();
      const code = await p.done;
      if (code === 0 && job.received === job.frames) files.push(p.file);
      else { errors.push(`${CODECS[p.codec].label}: ${p.err.trim() || 'unvollständig'}`); fs.rmSync(p.file, { force: true }); }
    }
    return { files, errors };
  }

  async function cancel(job) {
    for (const p of job.procs) { p.proc.kill(); await p.done; fs.rmSync(p.file, { force: true }); }
  }

  function readBody(req, limit) {
    return new Promise((res, rej) => {
      const chunks = []; let n = 0;
      req.on('data', (c) => { n += c.length; if (n > limit) { rej(new UserError('Zu groß')); req.destroy(); } else chunks.push(c); });
      req.on('end', () => res(Buffer.concat(chunks)));
      req.on('error', rej);
    });
  }

  const send = (res, code, obj) => {
    const body = Buffer.from(JSON.stringify(obj));
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
    res.end(body);
  };

  function serveStatic(req, res, pathname) {
    const rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
    const file = path.normalize(path.join(webDir, rel));
    if (!file.startsWith(path.normalize(webDir + path.sep))) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('Nicht gefunden'); }
      if (licensePolicy.required && ['index.html','lyrics.html','ausgabe.html'].includes(path.basename(file).toLowerCase())) data=Buffer.from(data.toString('utf8').replace('name="lz-loops-license-mode" content="legacy"','name="lz-loops-license-mode" content="paid-preview"'));
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  }

  const deck = require('./deck.cjs').createDeck();
  let activeWrites = 0;
  const server = http.createServer(async (req, res) => {
    const writing = req.method === 'POST';
    if (writing) activeWrites++;
    try {
      const host = req.headers.host;
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(host) ||
          (req.headers.origin && req.headers.origin !== 'http://' + host)) {
        return send(res, 403, { error: 'Nur lokale Anfragen aus dem Studio sind erlaubt' });
      }
      const url = new URL(req.url, 'http://x');
      await licensePolicy.ready;
      const pathname = path.posix.normalize(decodeURIComponent(url.pathname).replace(/\\/g,'/')).toLowerCase();
      if (pathname === '/api/license') {
        if (req.method === 'GET') return send(res,200,licensePolicy.status());
        if (req.headers.origin !== 'http://'+host) return send(res,403,{error:'Nur aus dem Studio möglich.'});
        if (req.method === 'DELETE') return send(res,200,await licensePolicy.remove());
        if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') return send(res,405,{error:'Methode nicht erlaubt'});
        let body; try { body=JSON.parse((await readBody(req, MAX_LICENSE*2)).toString('utf8')); } catch { throw new UserError('Ungültige Lizenzanfrage'); }
        if(typeof body?.license !== 'string' || Buffer.byteLength(body.license)>MAX_LICENSE) throw new UserError('Ungültige Lizenzdatei');
        return send(res,200,await licensePolicy.install(body.license));
      }
      // A license removed during an export must not prevent cancelling partial files or stopping hardware.
      const cleanup = req.method === 'POST' && req.headers.origin === 'http://'+host && (/^\/api\/lyrics\/export\/\w+\/cancel$/.test(pathname) || pathname === '/api/lyrics/deck/stop');
      const basicLyrics = /^\/api\/lyrics\/(ping|diag|fonts|projects|project|save|reveal|download|export\/(start|\w+\/(frame|clip|task-end|finish|cancel)))$/.test(pathname);
      if (!cleanup && ((pathname.startsWith('/api/lyrics/') && !basicLyrics) || pathname === '/captions.html'))
        licensePolicy.require('Lyrics Live, Audio und Medien');
      if (pathname === '/api/displays' || (pathname === '/ausgabe.html' && (url.searchParams.has('wall') || url.searchParams.has('display')))) licensePolicy.require('Videowand');
      if (url.pathname.startsWith('/api/lyrics/deck/')) {
        const action=url.pathname.split('/').pop();
        if(action==='list'&&req.method==='GET'){
          try {return send(res,200,await deck.request('list'));}
          catch(e){return send(res,400,{error:e.message});}
        }
        if(req.method!=='POST'||req.headers.origin!=='http://'+host)return send(res,403,{error:'Nur aus dem Studio möglich.'});
        try {
          const body=await readBody(req,action==='frame'?1920*1080*4:1024);
          return send(res,200,await deck.request(action,url.searchParams.get('id'),body));
        }catch(e){return send(res,400,{error:e.message});}
      }
      if (req.method === 'GET' && url.pathname === '/api/displays') return send(res, 200, displays());
      if (req.method === 'GET' && url.pathname === '/api/images') return send(res, 200, images.options());
      if (req.method === 'POST' && url.pathname === '/api/images') {
        if (req.headers.origin !== 'http://' + host || req.headers['content-type'] !== 'application/json')
          return send(res, 403, {error:'Nur aus dem Studio möglich.'});
        const controller = new AbortController();
        res.on('close', () => controller.abort());
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(180000)]);
        try {
          const spec = JSON.parse((await readBody(req, 8000000)).toString());
          const image = await images.generate(spec, fetch, signal);
          return send(res, 200, {image});
        } catch (e) {
          return send(res, 400, {error:signal.aborted ? 'Zeitlimit erreicht.' : e instanceof TypeError ? 'Anbieter nicht erreichbar. Verbindung prüfen.' : e instanceof SyntaxError ? 'Ungültige Antwort.' : e.message});
        }
      }
      if (url.pathname.startsWith('/api/lyrics/')) return await lyrics.handle(req, res, url);
      if (req.method === 'GET' && url.pathname === '/api/diag') return send(res, 200, diag());
      if (req.method === 'GET') return serveStatic(req, res, url.pathname);
      if (req.method !== 'POST') return send(res, 405, { error: 'Methode nicht erlaubt' });
      if (url.pathname === '/api/export/start') {
        let spec;
        try { spec = JSON.parse((await readBody(req, 1e6)).toString('utf8') || '{}'); } catch { throw new UserError('Ungültige Anfrage'); }
        return send(res, 200, startJob(spec));
      }
      const m = url.pathname.match(/^\/api\/export\/(\w+)\/(frame|finish|cancel)$/);
      if (m) {
        const job = jobs.get(m[1]);
        if (!job) return send(res, 404, { error: 'Export nicht gefunden' });
        if (m[2] === 'frame') {
          await writeFrame(job, await readBody(req, job.frameBytes + 1));
          return send(res, 200, { received: job.received });
        }
        jobs.delete(m[1]);
        if (m[2] === 'cancel') { await cancel(job); return send(res, 200, { ok: true }); }
        const r = await finish(job);
        return send(res, r.errors.length ? 500 : 200, r);
      }
      if (url.pathname === '/api/still') {
        let data = await readBody(req, licensePolicy.freeExport() ? 16 * 1024 * 1024 : 512 * 1024 * 1024);
        if (data.subarray(0, 4).toString('latin1') !== '\x89PNG') throw new UserError('Kein PNG');
        if (licensePolicy.required) {
          if (data.length < 33 || !data.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) || data.readUInt32BE(8)!==13 || data.toString('ascii',12,16)!=='IHDR') throw new UserError('Ungültiges PNG');
          const w = data.readUInt32BE(16), h = data.readUInt32BE(20);
          if (!(w>0 && h>0 && w<=8192 && h<=8192)) throw new UserError('Bildgröße ungültig');
          licensePolicy.dimensions(w,h);
          licensePolicy.look(url.searchParams.get('look'));
          if (licensePolicy.freeExport()) {
            try { data = require('./watermark.cjs').stampPng(data, licensePolicy); }
            catch { throw new UserError('Ungültiges PNG'); }
          }
        }
        fs.mkdirSync(outDir, { recursive: true });
        const file = uniquePath(outDir, safeName(url.searchParams.get('name') || 'standbild'), '.png');
        fs.writeFileSync(file, data);
        return send(res, 200, { file });
      }
      if (url.pathname === '/api/reveal') {
        fs.mkdirSync(outDir, { recursive: true });
        if (reveal) reveal(outDir);
        else spawn(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open', [outDir], { detached: true, stdio: 'ignore' }).unref();
        return send(res, 200, { ok: true });
      }
      send(res, 404, { error: 'unbekannt' });
    } catch (e) {
      if (!res.headersSent) send(res, e instanceof LicenseDenied ? 403 : e instanceof UserError ? 400 : 500, { error: e.message });
    } finally {
      if (writing) activeWrites--;
    }
  });
  server.licensePolicy = licensePolicy;
  server.busyForUpdates = () => activeWrites > 0 || jobs.size > 0 || deck.isActive() || lyrics.isBusy();
  server.outDir = outDir;
  server.lyricsDirs = lyrics.dirs;
  server.on('close', () => {deck.stop();lyrics.close();});
  return server;
}

class UserError extends Error {}

module.exports = { createServer, CODECS, safeName, uniquePath, fpsArg, defaultOutDir, VERSION };

if (require.main === module) {
  const port = Number(process.env.LZ_LOOPS_PORT || 4197);
  const outDir = process.env.LZ_LOOPS_OUT || defaultOutDir();
  const srv = createServer({ outDir, ffmpeg: process.env.LZ_LOOPS_FFMPEG || 'ffmpeg' });
  srv.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}/`;
    console.log(`LZ Loops ${VERSION} läuft: ${url}  (Ausgabe: ${outDir})`);
    if (!process.argv.includes('--no-browser')) {
      const opener = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
      spawn(opener[0], opener[1], { detached: true, stdio: 'ignore' }).unref();
    }
  });
}
