import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createInterface } from 'node:readline';
import { songLayer, splitLine } from '../web/song.mjs';
import { timeLines } from '../web/timing.mjs';
test('Einzeilige Gesangsphrasen mit Vorlauf, Wiederholungen und Pausen', () => {
  const words = 'Heute sind wir hier Heute sind wir hier'
    .split(' ')
    .map((text, i) => ({ text, start: 2 + i + (i >= 4 ? 3 : 0), end: 3 + i + (i >= 4 ? 3 : 0) }));
  const rows = timeLines(words, [], { sing: true, lead: 0.6, max: 46 });
  assert.deepEqual(
    rows.map((r) => r.start),
    [1.4, 8.4],
  );
  assert.ok(rows[0].end < rows[1].start - 1);
  assert.equal(rows[1].section, 'Refrain');
  const layer = songLayer(rows);
  assert.equal(layer.style.singleLine, true);
  const [left, right] = splitLine(layer.clips[0], 6, 25, 'id2');
  assert.equal(left.end, right.start);
  assert.equal(left.text, 'Heute');
  assert.equal(right.text, 'sind wir hier');
  assert.equal(right.end, rows[0].end);
  assert.equal(right.section, 'Refrain');
  assert.equal(splitLine(left, 0, 25, 'id3'), undefined);
});
test('MCP über stdio erstellt Song, Loop, SRT und Formatkopie im Projektordner', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lz-mcp-'));
  const child = spawn(process.execPath, [process.env.LZ_TEST_MCP || 'mcp/server.mjs'], {
    env: { ...process.env, LZ_LOOPS_LYRICS_DATA: root, LZ_LOOPS_MCP_IMAGES: '0' },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  t.after(() => {
    child.kill();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let id = 0;
  const rpc = async (method, params) => {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n');
    const r = JSON.parse((await lines.next()).value);
    assert.equal(r.error, undefined, JSON.stringify(r.error));
    return r.result;
  };
  await rpc('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'tests', version: '1' },
  });
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const tools = (await rpc('tools/list', {})).tools;
  assert.equal(tools.length, 7);
  const call = async (name, args) => {
    const r = await rpc('tools/call', { name: 'lz_' + name, arguments: args });
    assert.ok(!r.isError, r.content[0].text);
    return JSON.parse(r.content[0].text);
  };
  const look = (await call('catalog', {})).looks[0].id;
  const { file } = await call('compose', {
    title: 'Test',
    loop: { look },
    cues: [{ start: 1, end: 3, text: 'Ein Test', section: 'Teil 1' }],
  });
  const p = JSON.parse(fs.readFileSync(path.join(root, 'Projekte', file)));
  assert.ok(p.layers[1].style.loop.startsWith('LZL1.'));
  assert.deepEqual((await call('list', {})).items, [file]);
  assert.match((await call('srt', { file })).srt, /Ein Test/);
  const copy = await call('compose', { title: 'Test', base: file, style: { size: 12 } });
  assert.notEqual(copy.file, file);
  assert.equal((await call('read', { file: copy.file })).style.size, 12);
  assert.equal((await call('read', { file })).style.size, 7);
  const bad = await rpc('tools/call', { name: 'lz_read', arguments: { file: '../' + file } });
  assert.ok(bad.isError);
});
