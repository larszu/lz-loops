// Actual HTTP export and MCP entry points using ephemeral Ed25519 test signatures.
// Production key is unchanged and rejects test signatures. No real account/license/payment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url);
const appDir=process.env.LZ_LOOPS_TEST_APP_DIR||resolve('.');
const UI=await import(pathToFileURL(join(appDir,'web','lizenz-app.js')).href);
const {createLicensePolicy,REQUIRED}=require(join(appDir,'electron','license-policy.cjs'));
const {createServer}=require(join(appDir,'electron','server.cjs'));
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
const keys={'synthetic-paid':publicKey.export({format:'jwk'}).x};
const cutoff='2026-12-16';
const make=(updatesBis,product='lz-loops')=>{
  const daten=Buffer.from(JSON.stringify({v:1,id:'L-TEST',produkt:product,edition:'pro',kaeufer:'k_'+'0'.repeat(24),ausgestellt:'2026-01-01',updatesBis})).toString('base64url');
  return JSON.stringify({format:'lz-lizenz/1',schluessel:'synthetic-paid',daten,signatur:sign(null,Buffer.from('lz-lizenz/1.'+daten),privateKey).toString('base64url')});
};
const corrupt=(raw)=>{const j=JSON.parse(raw); j.daten=Buffer.from(Buffer.from(j.daten,'base64url').toString().replace('2027','2099')).toString('base64url');return JSON.stringify(j);};
const ffmpeg=process.env.LZ_LOOPS_TEST_FFMPEG||'ffmpeg';
const probe=process.env.LZ_LOOPS_TEST_FFPROBE||'ffprobe';
const frame=Buffer.alloc(64*36*4,100);
const {PNG}=require('pngjs');
const png=PNG.sync.write({width:64,height:36,data:frame});
function memory(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
async function using(policy,root,fn){
  const srv=createServer({licensePolicy:policy,outDir:join(root,'out'),lyricsDir:join(root,'lyrics'),ffmpeg});
  await new Promise((ok,fail)=>srv.once('error',fail).listen(0,'127.0.0.1',ok));
  const base=`http://127.0.0.1:${srv.address().port}`;
  try {return await fn(base);} finally {await new Promise(ok=>srv.close(ok));}
}
function call(base,url,method='GET',data,raw=false,origin=base){
  return fetch(base+url,{method,headers:{...(origin?{Origin:origin}:{}),...(data===undefined?{}:{'Content-Type':raw?'application/octet-stream':'application/json'})},...(data===undefined?{}:{body:raw?data:JSON.stringify(data)})});
}
async function exportVideo(base,codec){
  const st=await call(base,'/api/export/start','POST',{name:'Tiny',width:64,height:36,fps:25,frames:2,codecs:[codec]});
  assert.equal(st.status,200,await st.clone().text());const job=await st.json();
  for(let n=0;n<2;n++)assert.equal((await call(base,`/api/export/${job.id}/frame`,'POST',frame,true)).status,200);
  const fin=await call(base,`/api/export/${job.id}/finish`,'POST',{});assert.equal(fin.status,200,await fin.clone().text());
  const file=(await fin.json()).files[0]; const r=spawnSync(probe,['-v','error','-select_streams','v:0','-show_entries','stream=codec_name,nb_frames','-of','json',file],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);const stream=JSON.parse(r.stdout).streams[0];assert.equal(stream.codec_name,codec);assert.equal(Number(stream.nb_frames),2);
}
test('official policy is opt-in in the package, production key rejects synthetic signatures', async()=>{
  assert.equal(REQUIRED,process.env.LZ_LOOPS_EXPECT_PAID_PREVIEW==='1');
  const p=createLicensePolicy({required:true});await p.ready;
  assert.equal((await p.install(make('2027-12-01'))).attempt.grund,'schluessel-unbekannt');assert.equal(p.status().pro,false);
});
test('paid preview is Free without license; actual H.264 and PNG work, Pro/large/live/wall endpoints deny',async()=>{
  const root=mkdtempSync(join(tmpdir(),'lz-paid-')); const licence=join(root,'license.lzlizenz');
  try {
    const p=createLicensePolicy({required:true,file:licence,testKeys:keys,testReleaseDate:cutoff});
    await using(p,root,async base=>{
      assert.match(await (await call(base,'/')).text(), /name="lz-loops-license-mode" content="paid-preview"/);
      assert.equal((await (await call(base,'/api/license')).json()).required,true);
      assert.equal((await call(base,'/api/license','POST',{license:make('2027-12-01')},false,'https://foreign.example')).status,403);
      for(const codec of ['prores','hap','hap_q','dxv'])assert.equal((await call(base,'/api/export/start','POST',{width:64,height:36,frames:2,codecs:[codec]})).status,403);
      assert.equal((await call(base,'/api/export/start','POST',{width:2000,height:16,frames:2,codecs:['h264']})).status,403);
      for(const url of ['/lyrics.html','/%6cyrics.html','/x/%2e%2e/lyrics.html','/api/lyrics/diag'])assert.equal((await call(base,url)).status,200,url);
      for(const url of ['/captions.html','/api/lyrics/live','/api/lyrics/media','/api/lyrics/transcribe','/api/lyrics/deck/list','/api/displays','/ausgabe.html?wall=x'])assert.equal((await call(base,url)).status,403,url);
      const lyricsExport = (codec, width = 64) => call(base, '/api/lyrics/export/start', 'POST', {
        project: { name: 'Preview', width, height: 36, fps: 25, duration: .04, layers: [] },
        tasks: [{ key: 'A', codecs: [codec] }],
      });
      for (const codec of ['prores4444', 'hap_alpha']) assert.equal((await lyricsExport(codec)).status, 403);
      assert.equal((await lyricsExport('png_seq', 3840)).status, 403);
      assert.equal((await call(base, '/api/lyrics/deck/start', 'POST', {})).status, 403);
      assert.equal((await call(base,'/ausgabe.html')).status,200);
      assert.equal((await call(base,'/api/still','POST',png,true)).status,200);
      const large=Buffer.from(png);large.writeUInt32BE(2000,16);assert.equal((await call(base,'/api/still','POST',large,true)).status,403);
      await exportVideo(base,'h264');
      const wrong=await (await call(base,'/api/license','POST',{license:make('2027-12-01','lz-scopes')})).json();assert.equal(wrong.attempt.grund,'produkt');assert.equal(wrong.pro,false);
      const fake=await (await call(base,'/api/license','POST',{license:corrupt(make('2027-12-01'))})).json();assert.equal(fake.attempt.grund,'signatur');assert.equal(fake.pro,false);
      assert.equal(existsSync(licence),false);
      const covered=await (await call(base,'/api/license','POST',{license:make(cutoff)})).json();assert.equal(covered.pro,true);assert.equal(covered.result.lizenz.updatesBis,cutoff);assert.equal(covered.result.lizenz.kaeufer,undefined);
      assert.equal((await call(base,'/lyrics.html')).status,200);assert.equal((await call(base,'/api/displays')).status,200);
      const diag = await (await call(base, '/api/lyrics/diag')).json();
      for (const codec of ['prores4444', 'hap_alpha']) {
        const response = await lyricsExport(codec);
        if (!diag.codecs[codec].available) {
          assert.equal(response.status, 400, 'missing encoder must be reported separately');
          continue;
        }
        assert.equal(response.status, 200, await response.clone().text());
        const { id } = await response.json();
        assert.equal((await call(base, `/api/lyrics/export/${id}/cancel`, 'POST', {})).status, 200);
      }
      await exportVideo(base,'prores');
      const active=await call(base,'/api/lyrics/export/start','POST',{project:{name:'Cleanup',width:64,height:36,fps:25,duration:.04,layers:[]},tasks:[{key:'A',codecs:['png_seq']}]});
      assert.equal(active.status,200,await active.clone().text());const job=await active.json();
      assert.equal((await call(base,'/api/license','DELETE')).status,200);
      assert.equal((await call(base,`/api/lyrics/export/${job.id}/frame?task=A`,'POST',frame,true)).status,403);
      assert.equal((await call(base,`/api/lyrics/export/${job.id}/cancel`,'POST',{})).status,200);
      assert.equal((await call(base,'/api/license','POST',{license:make(cutoff)})).status,200);
    });
    const same=createLicensePolicy({required:true,file:licence,testKeys:keys,testReleaseDate:cutoff});await same.ready;assert.equal(same.status().pro,true,'covered version remains Pro after update period');
    const newer=createLicensePolicy({required:true,file:licence,testKeys:keys,testReleaseDate:'2026-12-17'});await newer.ready;assert.equal(newer.status().pro,false);assert.equal(newer.status().result.grund,'updates-abgelaufen');
    await newer.install(make('2027-12-01'));assert.equal(newer.status().pro,true);
    const retained=await newer.install(make(cutoff));assert.equal(retained.behalten,true);assert.equal(retained.pro,true);
    assert.equal(JSON.parse(readFileSync(licence,'utf8')).schluessel,'synthetic-paid');
    await newer.remove();assert.equal(newer.status().pro,false);assert.equal(newer.status().migrationAllowed,false);assert.equal(existsSync(licence),false);
  } finally {rmSync(root,{recursive:true,force:true});}
});
test('UI migration uses server authority once, removal is persistent across stale browser storage',async()=>{
  const root=mkdtempSync(join(tmpdir(),'lz-paid-ui-'));const licence=join(root,'license.lzlizenz');const storage=memory();
  try {
    const p=createLicensePolicy({required:true,file:licence,testKeys:keys,testReleaseDate:cutoff});
    await using(p,root,async base=>{
      const fetcher=(url,o={})=>fetch(base+url,{...o,headers:{...o.headers,Origin:base}});
      UI.setOfficialPreview(true);
      const legacy = make('2027-12-01');
      storage.setItem('lz-loops-lizenz', legacy);
      await UI.syncOfficial({speicher:storage,fetcher});assert.equal(UI.pro(),true);assert.equal(UI.codecErlaubt('prores'),true);
      await UI.removeOfficial({speicher:storage,fetcher});assert.equal(UI.pro(),false);assert.equal(UI.codecErlaubt('prores'),false);
      assert.equal(storage.getItem('lz-loops-lizenz'), legacy);
      await UI.syncOfficial({speicher:storage,fetcher});
      assert.equal(UI.pro(),false,'stale storage cannot resurrect a removed license');
      const replacement = make('2028-01-01');
      assert.equal((await UI.einspielen(replacement,{speicher:storage,fetcher})).gueltig,true);
      assert.equal(UI.pro(),true);
      assert.equal(storage.getItem('lz-loops-lizenz'), legacy, 'older versions keep their own license');
      assert.equal(readFileSync(licence, 'utf8'), replacement);
    });
  } finally {UI.setOfficialPreview(false);UI.entfernen({speicher:storage});rmSync(root,{recursive:true,force:true});}
});
test('MCP validates actual signed licence on every tool call, not just initialization',async(t)=>{
  const root=mkdtempSync(join(tmpdir(),'lz-paid-mcp-'));const licence=join(root,'license.lzlizenz');
  const policy=createLicensePolicy({required:true,file:licence,testKeys:keys,testReleaseDate:cutoff});await policy.ready;
  const source=`import {serveStdio} from '@modelcontextprotocol/server/stdio'; import {createServer} from './mcp/server.mjs'; import mod from './electron/license-policy.cjs'; serveStdio(()=>createServer({licensePolicy:mod.createLicensePolicy({required:true,file:process.env.LZ_TEST_LICENSE,testKeys:JSON.parse(process.env.LZ_TEST_KEYS),testReleaseDate:'${cutoff}'})}));`;
  const child=spawn(process.execPath,['--input-type=module','-e',source],{env:{...process.env,LZ_TEST_LICENSE:licence,LZ_TEST_KEYS:JSON.stringify(keys),LZ_LOOPS_LYRICS_DATA:root,LZ_LOOPS_MCP_IMAGES:'0'},stdio:['pipe','pipe','inherit']});
  t.after(()=>{child.kill();rmSync(root,{recursive:true,force:true});});const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();let id=0;
  async function rpc(method,params){child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:++id,method,params})+'\n');const r=JSON.parse((await lines.next()).value);assert.equal(r.error,undefined);return r.result;}
  await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'tests',version:'1'}});child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const callMcp=()=>rpc('tools/call',{name:'lz_catalog',arguments:{}});
  assert.equal((await callMcp()).isError,true);await policy.install(make('2027-12-01'));assert.ok(!(await callMcp()).isError);await policy.remove();assert.equal((await callMcp()).isError,true);
});

if (process.env.LZ_LOOPS_TEST_MCP_DIR) test('actual packaged MCP default requires a production signature', async(t)=>{
  const root=mkdtempSync(join(tmpdir(),'lz-paid-mcp-package-'));const licence=join(root,'license.lzlizenz');
  const policy=createLicensePolicy({required:true,file:licence,testKeys:keys,testReleaseDate:cutoff});await policy.ready;await policy.install(make('2027-12-01'));
  const child=spawn(process.execPath,[join(process.env.LZ_LOOPS_TEST_MCP_DIR,'mcp','server.mjs')],{env:{...process.env,LZ_LOOPS_LICENSE_FILE:licence,LZ_LOOPS_LYRICS_DATA:root,LZ_LOOPS_MCP_IMAGES:'0'},stdio:['pipe','pipe','inherit']});
  t.after(()=>{child.kill();rmSync(root,{recursive:true,force:true});});const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();let id=0;
  async function rpc(method,params){child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:++id,method,params})+'\n');const r=JSON.parse((await lines.next()).value);assert.equal(r.error,undefined);return r.result;}
  await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'tests',version:'1'}});child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  assert.equal((await rpc('tools/call',{name:'lz_catalog',arguments:{}})).isError,true,'production key must reject synthetic signed license');
});

test('Free marks only exported stills, clips, sequences and encoded frames. Pro and legacy keep the original pixels.', async () => {
  const root=mkdtempSync(join(tmpdir(),'lz-mark-'));
  const policy=createLicensePolicy({required:true,file:join(root,'local.lzlizenz'),testKeys:keys,testReleaseDate:cutoff});
  const project={name:'Test',width:64,height:36,fps:25,duration:.08,layers:[{type:'text',name:'Test',clips:[]}]};
  const tasks=[{key:'A',codecs:['png_seq','h264_preview']}];
  function verifyPng(path, marked) {
    const { data }=PNG.sync.read(readFileSync(path));
    assert.deepEqual(data.subarray(0,64*20*4),frame.subarray(0,64*20*4));
    if (marked) assert.ok(data.some(value=>value>200));
    else assert.deepEqual(data,frame);
  }
  function verifyVideo(path, marked) {
    const r=spawnSync('ffmpeg',['-v','error','-i',path,'-frames:v','1','-pix_fmt','gray','-f','rawvideo','-']);
    assert.equal(r.status,0,r.stderr.toString());
    assert.equal(r.stdout.length,64*36);
    assert.ok(Math.max(...r.stdout.subarray(0,64*18))<130);
    assert.equal(Math.max(...r.stdout.subarray(64*18))>155,marked);
  }
  async function check(base,marked) {
    const post=async(path,data,raw=false)=>{
      const r=await call(base,path,'POST',data,raw);
      assert.equal(r.status,200,await r.clone().text());
      return r.json();
    };
    verifyPng((await post('/api/still?look=strom',png,true)).file,marked);
    const loop=await post('/api/export/start',{name:'Tiny',look:'verlauf',width:64,height:36,fps:25,frames:1,codecs:['h264']});
    await post('/api/export/'+loop.id+'/frame',frame,true);
    verifyVideo((await post('/api/export/'+loop.id+'/finish',{})).files[0],marked);
    const start=await post('/api/lyrics/export/start',{project,tasks,clips:true});
    const prefix='/api/lyrics/export/'+start.id;
    await post(prefix+'/frame?task=A&repeat=2',frame,true);
    await post(prefix+'/clip?name=Test',png,true);
    verifyPng(join(start.folder,'clips_png','Test.png'),marked);
    const result=await post(prefix+'/finish',{});
    const seq=result.files.find(name=>name.endsWith('png_seq'));
    for (const n of [0,1]) verifyPng(join(start.folder,seq,'frame_00000'+n+'.png'),marked);
    verifyVideo(join(start.folder,result.files.find(name=>name.endsWith('.mp4'))),marked);
  }
  try {
    await using(policy,root,async base=>{
      for (const spec of [{audioId:'x'}, {project:{...project,layers:[{type:'bg',visible:true,export:true,clips:[{}]}]}}]) {
        assert.equal((await call(base,'/api/lyrics/export/start','POST',{project,tasks,...spec})).status,403);
      }
      assert.equal((await call(base,'/api/still?look=schleier','POST',png,true)).status,403);
      assert.equal((await call(base,'/api/still','POST',png.subarray(0,40),true)).status,400);
      assert.doesNotThrow(()=>policy.dimensions(1080,1920));
      assert.throws(()=>policy.dimensions(1081,1920));
      await check(base,true);
      assert.equal((await policy.install(make(cutoff))).pro,true);
      await check(base,false);
    });
    await using(createLicensePolicy({required:false}),root,base=>check(base,false));
  } finally { rmSync(root,{recursive:true,force:true}); }
});
