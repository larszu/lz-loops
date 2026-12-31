import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from '../electron/server.cjs';

// One second of silence, no real user material.
const wav = Buffer.alloc(16044);
wav.write('RIFF'); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8);
wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
wav.writeUInt32LE(8000,24); wav.writeUInt32LE(16000,28); wav.writeUInt16LE(2,32);
wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(wav.length-44,40);
const root = mkdtempSync(join(tmpdir(),'lz-portable-'));
const server = createServer({ lyricsDir:join(root,'lyrics'), outDir:join(root,'out') });
let browser;
try {
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
  browser = await chromium.launch({ args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport:{ width:1440,height:900 } });
  page.on('pageerror', err => console.error(err.message));
  // The actual File System Access handles come from an isolated origin-private
  // directory. Only the native directory chooser is replaced.
  await page.addInitScript(() => {
    window.showDirectoryPicker = async ({mode}) => {
      const root = await navigator.storage.getDirectory();
      if (mode === 'readwrite') return root;
      for await (const child of root.values()) if (child.kind === 'directory') return child;
      throw Error('Paket fehlt');
    };
  });
  const url = 'http://127.0.0.1:' + server.address().port;
  await page.goto(url + '/lyrics.html');
  await page.waitForFunction(()=>window.LS);
  const posted=await page.request.post(url+'/api/lyrics/media?name=stille.wav',{data:wav});
  assert.equal(posted.status(),200);
  const audio=await posted.json();
  await page.evaluate(audio=>{
    window.LS.P = { ...window.LS.P, name:'Testpaket', duration:1, audio, recoveryId:'alt' };
  },audio);
  await page.waitForFunction(()=>document.querySelector('#audio').readyState>=1);
  await page.click('#bOpen');
  await page.click('#oBundle summary');
  await page.click('#oBundleSave');
  await page.waitForFunction(()=>document.querySelector('#oBundleStatus').textContent.startsWith('Gespeichert'));
  const stored = join(server.lyricsDirs.media,audio.id);
  unlinkSync(stored);
  await page.evaluate(()=>{
    const next = { ...window.LS.P, name:'Danach', recoveryId:'neu' };
    delete next.audio;
    window.LS.P=next;
  });
  await page.click('#oBundleOpen');
  await page.waitForFunction(()=>window.LS.P.name.startsWith('Kopie-'));
  assert.deepEqual(readFileSync(stored),wav);
  const loaded=await page.evaluate(()=>window.LS.P);
  assert.notEqual(loaded.recoveryId,'alt');
  assert.equal(loaded.audio.id,audio.id);
  await page.evaluate(async () => {
    const folder = await window.showDirectoryPicker({mode:'read'});
    await folder.removeEntry('Audio.wav');
  });
  await page.click('#bOpen');
  await page.click('#oBundleOpen');
  await page.waitForFunction(()=>document.querySelector('#oBundleStatus').textContent.includes('Audio.wav fehlt'));
  assert.equal(await page.evaluate(()=>window.LS.P.recoveryId),loaded.recoveryId);
  console.log('Projektkopie mit Audio wiederhergestellt, fehlendes Medium lässt den Stand unangetastet.');
} finally {
  await browser?.close();
  await new Promise(ok=>server.close(ok));
  rmSync(root,{recursive:true,force:true});
}
