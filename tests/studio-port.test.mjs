import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { listenStudio } from '../electron/studio-port.cjs';
import { keepStudioOrigin } from '../electron/studio-origin.cjs';

const bind = (server, file) => new Promise(resolve => listenStudio(server,file,(actual,preferred) => resolve({actual,preferred})));
const stop = server => new Promise(resolve => server.close(resolve));

test('Ein belegter Studioport bleibt der bevorzugte Ursprung, bis er wieder frei ist', async t => {
  const temp = mkdtempSync(join(tmpdir(),'lz-port-'));
  t.after(() => rmSync(temp,{recursive:true,force:true}));
  const file = join(temp,'studio-port');
  const first = createServer(), second = createServer();
  t.after(async () => { for (const server of [first,second]) if(server.listening) await stop(server); });
  writeFileSync(file, 'invalid');
  const initial = await bind(first,file);
  assert.equal(initial.actual,initial.preferred);
  const fallback = await bind(second,file);
  assert.equal(fallback.preferred,initial.actual);
  assert.notEqual(fallback.actual,initial.actual);
  assert.equal(readFileSync(file,'utf8'), new URL(initial.actual).port);
  await stop(first);
  await stop(second);
  assert.deepEqual(await bind(first,file),initial);
});

test('Nur die feste Studio-Adresse wird lokal bedient, inklusive Audio-Teilabrufen und binären POSTs', async t => {
  const requests = [];
  const server = createServer(async (req,res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests.push({url:req.url,headers:req.headers,body:Buffer.concat(chunks)});
    res.writeHead(206, {'Content-Type':'application/octet-stream','Content-Range':'bytes 1-3/4','Set-Cookie':'unrelated=value'});
    res.end(Buffer.from([0,5,255]));
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => stop(server));
  const preferred = 'http://127.0.0.1:6789/';
  const actual = 'http://127.0.0.1:' + server.address().port + '/';
  let handler;
  const session = {
    protocol:{handle:(scheme,fn) => {assert.equal(scheme,'http');handler=fn;}},
    fetch:async (request,opts) => {assert.equal(opts.bypassCustomProtocolHandlers,true); return request.url;},
  };
  keepStudioOrigin(session,actual,actual);
  assert.equal(handler,undefined);
  assert.throws(()=>keepStudioOrigin(session,preferred,'http://other.invalid:1234/'));
  keepStudioOrigin(session,preferred,actual);
  assert.equal(await handler(new Request('http://other.invalid/')), 'http://other.invalid/');
  assert.equal((await handler(new Request(preferred, {headers:{origin:'https://other.invalid'}}))).status,403);
  assert.equal(requests.length,0);
  const bytes = Buffer.from([255,0,128,45]);
  const request = new Request(preferred+'api/lyrics/media?name=stille.wav',{
    method:'POST', body:bytes, headers:{'Content-Type':'audio/wav', Cookie:'test=1'},
  });
  assert.equal((await handler(request)).status,403);
  request.initiatorOrigin = 'null';
  assert.equal((await handler(request)).status,403);
  request.initiatorOrigin = new URL(preferred).origin;
  const response = await handler(request);
  assert.equal(response.status,206);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), Buffer.from([0,5,255]));
  assert.equal(response.headers.get('set-cookie'),null);
  assert.equal(requests[0].url,'/api/lyrics/media?name=stille.wav');
  assert.equal(requests[0].headers.origin,new URL(actual).origin);
  assert.equal(requests[0].headers.cookie,undefined);
  assert.deepEqual(requests[0].body,bytes);
  const range = await handler(new Request(preferred+'api/lyrics/media?id=abc',{headers:{range:'bytes=1-3'}}));
  assert.equal(range.headers.get('content-range'),'bytes 1-3/4');
  assert.equal(requests[1].headers.range,'bytes=1-3');
  await range.arrayBuffer();
});
