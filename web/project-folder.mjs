// User-selected, portable folder. Only fixed relative filenames are read or
// written. The manifest is written last so an interrupted copy cannot open.
import { validProject } from './lyrics-core.mjs';

const PROJECT = 'Projekt.lyricstudio.json', MANIFEST = 'Paket.json';
const CHUNK = 8 * 1024 ** 2;
const notes = `LZ Loops · Lyrics

Den gesamten Ordner kopieren. In Lyrics unter Öffnen → Projektpaket den Ordner auswählen.
Die Projektdatei enthält Texte, Layouts, eingebettete Bilder und importierte Schriften.
Systemschriften müssen auf dem Zielgerät separat installiert sein.
Die referenzierte Audiodatei liegt, sofern vorhanden, im selben Ordner.

Die Rechte an Texten, Bildern, Audio und Schriften verbleiben bei den jeweiligen
Rechteinhabern. Nur Material weitergeben, dessen Nutzung und Weitergabe erlaubt ist.
Das Paket überträgt keine Softwarelizenz. Prüfsummen erkennen Kopierfehler,
belegen aber nicht die Herkunft. Nur eigene oder vertrauenswürdige Pakete öffnen.
`;

function audioName(project) {
  if (!project.audio) return null;
  const match = /^([a-f0-9]{16})(\.(?:wav|aif|aiff|mp3|m4a|aac|ogg|opus|flac|mp4|mov|webm|mkv|m4v|oga|caf|wma|weba))?$/.exec(project.audio.id);
  if (!match) throw Error('Audioverweis ungültig. Bitte Audio neu laden.');
  return 'Audio' + (match[2] || '');
}

async function hashes(blob) {
  const values = [];
  for (let offset = 0; offset < blob.size; offset += CHUNK) {
    const bytes = await blob.slice(offset, offset + CHUNK).arrayBuffer();
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    values.push(Array.from(hash, b => b.toString(16).padStart(2, '0')).join(''));
  }
  return { bytes: blob.size, sha256: values };
}
async function write(folder, name, contents) {
  const file = await folder.getFileHandle(name, { create: true });
  const output = await file.createWritable();
  try {
    await output.write(contents);
    await output.close();
  } catch (error) {
    await output.abort().catch(() => {});
    throw error;
  }
}
async function read(folder, name, max) {
  let file;
  try { file = await (await folder.getFileHandle(name)).getFile(); }
  catch { throw Error(name + ' fehlt oder ist nicht lesbar. Bitte den vollständigen Paketordner wählen.'); }
  if (!file.size || file.size > max) throw Error(name + ' hat eine ungültige Dateigröße.');
  return file;
}
async function checked(folder, name, max, expected) {
  const file = await read(folder, name, max);
  if (file.size !== expected?.bytes || JSON.stringify((await hashes(file)).sha256) !== JSON.stringify(expected.sha256))
    throw Error(name + ' wurde verändert oder unvollständig kopiert.');
  return file;
}

export async function saveFolder(parent, project, audio) {
  if (!validProject(project)) throw Error('Ungültiges Projekt.');
  const track = audioName(project);
  if (Boolean(track) !== Boolean(audio) || (track && (!audio.size || audio.size > 4 * 1024 ** 3)))
    throw Error('Audio fehlt oder ist noch nicht gespeichert. Bitte erneut laden.');
  const data = new Blob([JSON.stringify(project)], {type:'application/json'});
  if (data.size > 512 * 1024 ** 2) throw Error('Projekt ist zu groß.');
  const title = String(project.name || 'Lyrics').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 50);
  const name = 'LZ-' + title + '-' + crypto.randomUUID();
  const folder = await parent.getDirectoryHandle(name, {create:true});
  const manifest = { format:'lz-loops-folder/1', project:await hashes(data) };
  await write(folder, PROJECT, data);
  if (track) {
    manifest.audio = await hashes(audio);
    await write(folder, track, audio);
  }
  await write(folder, 'HINWEISE.txt', notes);
  await write(folder, MANIFEST, JSON.stringify(manifest));
  return name;
}

export async function loadFolder(folder) {
  const meta = JSON.parse(await (await read(folder, MANIFEST, 128 * 1024)).text());
  if (meta?.format !== 'lz-loops-folder/1') throw Error('Unbekanntes Paketformat.');
  const data = await checked(folder, PROJECT, 512 * 1024 ** 2, meta.project);
  const project = JSON.parse(await data.text());
  if (!validProject(project)) throw Error('Ungültiges Projekt.');
  const track = audioName(project);
  if (Boolean(track) !== Boolean(meta.audio)) throw Error('Audioangaben im Paket sind widersprüchlich.');
  const audio = track ? await checked(folder, track, 4 * 1024 ** 3, meta.audio) : null;
  return { project, audio };
}
