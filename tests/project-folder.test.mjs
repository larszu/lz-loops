import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveFolder, loadFolder } from '../web/project-folder.mjs';

function directory() {
  const folders = new Map(), files = new Map();
  return {
    folders, files,
    async getDirectoryHandle(name, {create}) {
      assert.equal(create, true);
      assert.match(name, /^LZ-[\p{L}\p{N}_-]+$/u);
      assert.ok(!folders.has(name));
      const child = directory();
      folders.set(name, child);
      return child;
    },
    async getFileHandle(name, {create} = {}) {
      if (!files.has(name) && !create) throw Error('missing');
      return {
        async getFile() { return files.get(name); },
        async createWritable() {
          let pending;
          return {
            async write(contents) { pending = new File([contents], name); },
            async close() { files.set(name,pending); },
            async abort() {},
          };
        },
      };
    },
  };
}

function demo() {
  return { name:'../../Stück 1', width:1280, height:720, fps:25, duration:12,
    layers:[{type:'text', style:{}, clips:[{text:'Probe', start:0, end:2}]}], fonts:[], recoveryId:'old' };
}
test('Portable Projekte sind getrennte Kopien mit lokalen Hinweisen und keinen absoluten Medienpfaden', async () => {
  const parent = directory(), project = demo();
  for (let i=0;i<2;i++) {
    const name = await saveFolder(parent,project,null);
    const folder = parent.folders.get(name);
    assert.deepEqual((await loadFolder(folder)).project,project);
    assert.match(await folder.files.get('HINWEISE.txt').text(),/Rechteinhabern/);
    assert.equal(folder.files.size,3);
  }
  assert.equal(parent.folders.size,2);
});
test('Nur vollständige Projekte mit passendem Audio öffnen, auch über mehrere Prüfblöcke', async () => {
  const parent = directory(), project = {...demo(),audio:{id:'0123456789abcdef.wav',name:'Probe.wav'}};
  const bytes = new Uint8Array(8 * 1024 ** 2 + 1);
  bytes[bytes.length-1]=32;
  const name = await saveFolder(parent,project,new Blob([bytes]));
  const folder = parent.folders.get(name);
  const loaded = await loadFolder(folder);
  assert.deepEqual(loaded.project,project);
  assert.equal(loaded.audio.name,'Audio.wav');
  assert.deepEqual(new Uint8Array(await loaded.audio.arrayBuffer()),bytes);
  bytes[bytes.length-1]=33;
  folder.files.set('Audio.wav', new Blob([bytes]));
  await assert.rejects(loadFolder(folder),/verändert/);
  folder.files.delete('Audio.wav');
  await assert.rejects(loadFolder(folder),/Audio.wav fehlt/);
  folder.files.delete('Paket.json');
  await assert.rejects(loadFolder(folder),/Paket.json fehlt/);
});
test('Fehler beim Medienbezug, fremde Pfade und beschädigte Projektdateien bleiben sichtbar',async()=>{
  const parent=directory(), project=demo();
  for (const id of ['../probe.wav','0123456789abcdef.exe','0']) {
    await assert.rejects(saveFolder(parent,{...project,audio:{id}},new Blob(['abc'])),/Audioverweis/);
  }
  await assert.rejects(saveFolder(parent,{...project,audio:{id:'0123456789abcdef.wav'}},null),/Audio fehlt/);
  assert.equal(parent.folders.size,0);
  const folder=parent.folders.get(await saveFolder(parent,project,null));
  folder.files.set('Projekt.lyricstudio.json',new Blob(['{}']));
  await assert.rejects(loadFolder(folder),/verändert/);
});
