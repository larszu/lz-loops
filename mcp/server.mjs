import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import lyrics from '../electron/lyrics.cjs';
import speech from '../electron/speech.cjs';
import images from '../electron/images.cjs';
import policyModule from '../electron/license-policy.cjs';
import { timeLines, srt } from '../web/timing.mjs';
import { songLayer, BG_STYLE } from '../web/song.mjs';
import { LOOKS, PARAMS } from '../web/looks.js';
import { sanitize, encodeCode } from '../web/state.js';

const root = process.env.LZ_LOOPS_LYRICS_DATA || lyrics.defaultDataDir();
const dir = path.join(root, 'Projekte'),
  ext = '.lyricstudio.json';
const name = z.string().trim().min(1).max(60);
const file = z
  .string()
  .max(200)
  .endsWith(ext)
  .refine((v) => !/[\\/:\0]/.test(v) && !v.startsWith('_') && !v.startsWith('.'));
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const percent = z.number().min(0).max(100);
const style = z
  .strictObject({
    font: name,
    weight: z.enum(['400', '500', '600', '700', '800', '900']),
    size: z.number().min(1).max(100).describe('Prozent der Bildhöhe'),
    x: percent,
    y: percent,
    align: z.enum(['left', 'center', 'right']),
    color,
    italic: z.boolean(),
    shadow: z.boolean(),
    box: z.boolean(),
    boxColor: color,
    boxOpacity: percent,
    maxWidth: z.number().min(5).max(100),
    singleLine: z.boolean(),
    stroke: z.number().min(0).max(30),
    strokeColor: color,
    textCase: z.enum(['none', 'upper', 'lower']),
  })
  .partial();
const loop = z.strictObject({
  look: z.enum(LOOKS.map((l) => l.id)),
  colors: z.array(color).min(2).max(5).optional(),
  duration: z.number().min(2).max(120).optional(),
  seed: z.int().min(0).max(999).optional(),
  params: z
    .strictObject(Object.fromEntries(PARAMS.map((p) => [p.key, z.number().min(p.min).max(p.max).optional()])))
    .optional(),
});
const seconds = z.number().min(0).max(86400);
const cue = z.strictObject({
  text: z.string().trim().min(1).max(500),
  start: seconds,
  end: seconds,
  section: name.optional(),
  style: style.optional(),
});
const page = { offset: z.int().nonnegative().default(0), limit: z.int().min(1).max(200).default(50) };
function slice(list, { offset, limit }) {
  const more = offset + limit < list.length;
  return {
    items: list.slice(offset, offset + limit),
    total: list.length,
    has_more: more,
    next_offset: more ? offset + limit : null,
  };
}
function regular(folder, id) {
  const fp = path.join(folder, id);
  if (!fs.lstatSync(fp, { throwIfNoEntry: false })?.isFile())
    throw Error('Datei fehlt. Zuerst lz_list aufrufen.');
  return fp;
}
function read(id) {
  const fp = regular(dir, id);
  if (fs.statSync(fp).size > 64000000) throw Error('Projekt zu groß.');
  const p = JSON.parse(fs.readFileSync(fp, 'utf8'));
  if (!Array.isArray(p.layers)) throw Error('Projekt ungültig.');
  return p;
}
function track(p) {
  return p.layers.find((l) => l.type === 'text' && l.visible && l.clips.length);
}
function write(p, title) {
  const stem = title.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-+|-+$/g, '') || 'Song';
  const id = stem.slice(0, 31) + '-' + crypto.randomUUID().slice(0, 8);
  fs.mkdirSync(dir, { recursive: true });
  p.name = id;
  p.recoveryId = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, id + ext), JSON.stringify(p), { flag: 'wx', mode: 0o600 });
  return { file: id + ext, lines: track(p)?.clips.length || 0, duration: p.duration };
}
function blank() {
  return {
    layers: [],
    width: 1920,
    height: 1080,
    duration: 0,
    fps: 25,
    tcRate: '25',
    startTc: '01:00:00:00',
    bpm: 0,
    beatOffset: 0,
    markers: [],
    fonts: [],
    queue: [],
    queueLayer: null,
    guides: [],
  };
}
function background(p, settings) {
  for (const l of p.layers) if (l.type === 'bg') l.visible = l.export = false;
  p.layers.push({
    id: crypto.randomUUID(),
    name: 'Hintergrund',
    type: 'bg',
    visible: true,
    export: true,
    opacity: 100,
    style: { ...BG_STYLE, ...settings },
    clips: [{ id: crypto.randomUUID(), start: 0, end: p.duration, fadeIn: 0, fadeOut: 0 }],
  });
}
function insert(p, rows, format) {
  const old = track(p);
  if (old) old.visible = old.export = false;
  p.layers.unshift(
    songLayer(rows, {
      ...old?.style,
      ...(!old?.style.singleLine ? { size: 7, singleLine: true } : {}),
      ...format,
    }),
  );
  p.duration = Math.max(p.duration, rows.at(-1).end);
}
export function createServer({ licensePolicy = policyModule.createLicensePolicy({ file:process.env.LZ_LOOPS_LICENSE_FILE }) } = {}) {
  const server = new McpServer({ name: 'lz-loops-mcp-server', version: '1.0.0' });
  function tool(key, description, fields, fn, readOnlyHint = false, openWorldHint = false) {
    server.registerTool(
      'lz_' + key,
      {
        description,
        inputSchema: z.strictObject(fields),
        annotations: { readOnlyHint, destructiveHint: false, openWorldHint, idempotentHint: readOnlyHint },
      },
      async (data, ctx) => {
        try {
          await licensePolicy.ready;
          if (licensePolicy.required) await licensePolicy.reload();
          licensePolicy.require('MCP');
          return { content: [{ type: 'text', text: JSON.stringify(await fn(data, ctx)) }] };
        } catch (e) {
          return { isError: true, content: [{ type: 'text', text: e.message }] };
        }
      },
    );
  }
  tool(
    'list',
    'Gespeicherte Projekte oder importierte Audiodateien auflisten.',
    { kind: z.enum(['projects', 'audio']).default('projects'), ...page },
    (q) => {
      const media = q.kind === 'audio',
        folder = media ? path.join(root, 'Medien') : dir;
      const files = fs.existsSync(folder)
        ? fs
            .readdirSync(folder, { withFileTypes: true })
            .filter(
              (f) =>
                f.isFile() &&
                (media ? /^[\da-f]{16}\.[a-z0-9]+$/i.test(f.name) : file.safeParse(f.name).success),
            )
            .map((f) => f.name)
            .sort()
        : [];
      return slice(files, q);
    },
    true,
  );
  tool(
    'read',
    'Sichtbare Gesangszeilen mit Zeit, Abschnitt und Format lesen.',
    { file, ...page },
    (q) => {
      const p = read(q.file),
        l = track(p);
      return {
        name: p.name,
        audio: p.audio,
        duration: p.duration,
        style: l?.style,
        ...slice(
          (l?.clips || []).map(({ start, end, text, section, style, review }) => ({
            start,
            end,
            text,
            section,
            style,
            review,
          })),
          q,
        ),
      };
    },
    true,
  );
  tool(
    'catalog',
    'Verfügbare Loop-Looks, Parameter und Bildanbieter.',
    {},
    () => ({
      looks: LOOKS.map(({ id, name }) => ({ id, name })),
      params: PARAMS.map(({ key, min, max }) => ({ key, min, max })),
      providers: images.options().map(({ id, model, configured }) => ({ id, model, configured })),
    }),
    true,
  );
  tool(
    'loop',
    'Animierten Loop-Code für „Code einfügen“ erzeugen.',
    { loop },
    (q) => ({ code: encodeCode(sanitize(q.loop)) }),
    true,
  );
  tool(
    'compose',
    'Neues Projekt aus KI-Text und Zeiten erstellen oder vorhandenes Projekt als Kopie umgestalten. Zeiten in Sekunden. Optional Hintergrund-Loop und Typografie.',
    {
      title: name,
      base: file.optional(),
      cues: z.array(cue).min(1).max(3000).optional(),
      style: style.optional(),
      loop: loop.optional(),
      duration: seconds.optional(),
      width: z.int().min(16).max(8192).optional(),
      height: z.int().min(16).max(8192).optional(),
    },
    (q) => {
      const p = q.base ? read(q.base) : blank();
      if (q.cues) {
        if (q.cues.some((r, i) => r.start >= r.end || (i && q.cues[i - 1].end > r.start)))
          throw Error('Zeiten müssen aufsteigend sein und dürfen sich nicht überschneiden.');
        insert(p, q.cues, q.style);
      } else if (q.style) {
        const l = track(p);
        if (!l) throw Error('Zuerst Gesangszeilen angeben.');
        Object.assign(l.style, q.style);
        for (const c of l.clips) if (c.style) for (const k of Object.keys(q.style)) delete c.style[k];
      }
      p.duration = Math.max(p.duration, q.duration || 0) || q.loop?.duration || 12;
      p.width = q.width ?? p.width;
      p.height = q.height ?? p.height;
      if (q.loop) background(p, { bgType: 'loop', loop: encodeCode(sanitize(q.loop)) });
      if (!p.layers.length) throw Error('Mindestens cues, loop oder base angeben.');
      return write(p, q.title);
    },
  );
  tool(
    'align',
    'Lokales Whisper auf importiertem Audio. Optional eine Textzeile pro Phrase. Erzeugt ein neues Song-Projekt.',
    {
      title: name,
      audio: z.string().regex(/^[\da-f]{16}\.[a-z0-9]{1,10}$/i),
      language: z.enum(['auto', 'de', 'en', 'fr', 'es', 'it', 'nl', 'pt', 'pl', 'uk', 'tr']).default('auto'),
      lines: z.array(z.string().trim().min(1).max(500)).max(3000).default([]),
      leadMs: z.int().min(0).max(4000).default(600),
      style: style.optional(),
    },
    async (q, ctx) => {
      const fp = regular(path.join(root, 'Medien'), q.audio);
      const bundled = fileURLToPath(
        new URL('../../ffmpeg/' + (process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'), import.meta.url),
      );
      const { words, duration } = await speech.transcribe({
        file: fp,
        ffmpeg: fs.existsSync(bundled) ? bundled : 'ffmpeg',
        which: lyrics.which,
        work: os.tmpdir(),
        lang: q.language,
        job: {},
        signal: ctx.signal,
      });
      const rows = timeLines(words, q.lines, { sing: true, max: 46, lead: q.leadMs / 1000 });
      const p = blank();
      p.audio = { id: q.audio, name: q.title };
      p.duration = duration || words.at(-1)?.end || 0;
      insert(p, rows, q.style);
      p.layers[0].leadMs=q.leadMs;
      return { ...write(p, q.title), review: rows.filter((r) => r.review).length };
    },
  );
  tool(
    'srt',
    'Untertitel als SRT-Text ausgeben.',
    { file },
    (q) => {
      const l = track(read(q.file));
      if (!l) throw Error('Keine sichtbare Textspur.');
      return { srt: srt(l.clips) };
    },
    true,
  );
  if (process.env.LZ_LOOPS_MCP_IMAGES === '1')
    tool(
      'image',
      'Bild aus Prompt über den gewählten Anbieter generieren. Externe Dienste können Kosten verursachen. Nur mit Freigabe verwenden.',
      {
        title: name,
        base: file,
        provider: z.enum(images.options().map((p) => p.id)),
        prompt: z.string().min(1).max(4000),
        model: name.optional(),
      },
      async (q, ctx) => {
        const p = read(q.base);
        const image = await images.generate(
          { ...q, aspect: p.width === p.height ? '1:1' : p.width > p.height ? '16:9' : '9:16' },
          fetch,
          ctx.signal,
        );
        background(p, { bgType: 'image', image });
        return write(p, q.title);
      },
      false,
      true,
    );
  return server;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  serveStdio(createServer);
