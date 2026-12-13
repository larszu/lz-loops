'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

function tools(which, live = false) {
  const dir = path.join(os.homedir(), '.cache', 'whisper-cpp');
  const models = live
    ? ['base', 'small', 'tiny', 'large-v3-turbo', 'medium']
    : ['large-v3-turbo', 'large-v3', 'medium', 'small', 'base', 'tiny'];
  const model = [
    live && process.env.LZ_LOOPS_LIVE_MODEL,
    process.env.LZ_LOOPS_WHISPER_MODEL,
    ...models.flatMap((name) =>
      [dir, path.join(os.homedir(), 'Library', 'Application Support', 'lz-streamer', 'modelle')].map((folder) =>
        path.join(folder, 'ggml-' + name + '.bin'),
      ),
    ),
  ].find((f) => f && fs.statSync(f, { throwIfNoEntry: false })?.isFile());
  const cli = process.env.LZ_LOOPS_WHISPER || which('whisper-cli');
  return { cli, model };
}
function execute(cmd, args, signal, progress) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, signal });
    let stderr = '';
    child.stderr.on('data', (data) => {
      stderr = (stderr + data).slice(-2000);
      const m = String(data).match(/progress\s*=\s*(\d+)%/);
      if (m) progress(m[1]);
    });
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(stderr.slice(-300) || 'Erkennung unterbrochen')),
    );
  });
}
async function transcribe({ which, ffmpeg, work, file, pcm, lang, job, signal, accurate=false }) {
  const live = !!pcm;
  const { cli, model } = tools(which, live && !accurate);
  if (!cli || !model) throw Error('whisper-cli und ein GGML-Modell fehlen. Siehe System prüfen.');
  if (!/^(auto|de|en|fr|es|it|nl|pt|pl|uk|tr)$/.test(lang)) throw Error('Sprache ungültig.');
  const dir = fs.mkdtempSync(path.join(work, 'speech-'));
  const wav = path.join(dir, 'audio.wav'),
    out = path.join(dir, 'speech');
  const guard = AbortSignal.timeout(live ? 45000 : 3600000);
  signal = signal ? AbortSignal.any([signal, guard]) : guard;
  try {
    if (live) {
      if (pcm.length % 2 || pcm.length < 8000 || pcm.length > 320000) throw Error('Audioabschnitt ungültig.');
      const head = Buffer.alloc(44);
      head.write('RIFF');
      head.writeUInt32LE(36 + pcm.length, 4);
      head.write('WAVEfmt ', 8);
      head.writeUInt32LE(16, 16);
      head.writeUInt16LE(1, 20);
      head.writeUInt16LE(1, 22);
      head.writeUInt32LE(16000, 24);
      head.writeUInt32LE(32000, 28);
      head.writeUInt16LE(2, 32);
      head.writeUInt16LE(16, 34);
      head.write('data', 36);
      head.writeUInt32LE(pcm.length, 40);
      fs.writeFileSync(wav, Buffer.concat([head, pcm]));
    } else {
      job.progress = 'Tonspur vorbereiten …';
      await execute(
        ffmpeg,
        [
          '-nostdin',
          '-v',
          'error',
          '-vn',
          '-i',
          file,
          '-map',
          '0:a:0',
          '-ac',
          '1',
          '-ar',
          '16000',
          '-c:a',
          'pcm_s16le',
          wav,
        ],
        signal,
        () => {},
      );
      job.progress = 'Gesang und Sprache erkennen …';
    }
    const args = [
      '-m',
      model,
      '-l',
      lang,
      '-f',
      wav,
      '-of',
      out,
      '-ojf',
      '-t',
      '5',
      '-pp',
      ...(live ? ['-nf', '-bs', '1', '-bo', '1'] : ['-ml', '1', '-sow', '-bs', '2', '-bo', '2']),
    ];
    const report = (p) => {
      if (job) job.progress = 'Wörter erkennen · ' + p + ' %';
    };
    try {
      await execute(cli, args, signal, report);
    } catch (err) {
      if (signal.aborted || err.code === 'ENOENT') throw err;
      await execute(cli, [...args, '-ng'], signal, report);
    }
    const segments = JSON.parse(fs.readFileSync(out + '.json', 'utf8')).transcription;
    const words = segments
      .map((s) => ({ text: s.text.trim(), start: s.offsets.from / 1000, end: s.offsets.to / 1000 }))
      .filter((s) => s.text && !/^([[(].*[\])]|[♪♫]+)$/u.test(s.text));
    return { words, duration: Math.max(0, (fs.statSync(wav).size - 44) / 32000) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
module.exports = { tools, transcribe };
