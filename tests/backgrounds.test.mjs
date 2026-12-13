import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, options } from '../electron/images.cjs';
import { matrix, square, layout, convex } from '../web/geometry.js';
import { defaultState, encodeCode, decodeCode } from '../web/state.js';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==';
const sketch = 'data:image/png;base64,' + png;
const spec = { prompt: 'Leuchtende Wolken', aspect: '16:9', key: 'test-key' };
const responses = {
  openai: { data: [{ b64_json: png }] },
  grok: { data: [{ b64_json: png }] },
  custom: { data: [{ b64_json: png }] },
  gemini: { candidates: [{ content: { parts: [{ inlineData: { data: png } }] } }] },
  stability: { image: png },
  router: { choices: [{ message: { images: [{ image_url: { url: sketch } }] } }] },
  sd: { images: [png] },
};
for (const { id } of options())
  for (const withImage of [false, true]) {
    test(id + (withImage ? ' mit Skizze' : ' ohne Skizze'), async () => {
      let calls = 0;
      const actual = await generate(
        { ...spec, provider: id, ...(withImage ? { sketch } : {}) },
        async (url, req) => {
          calls++;
          assert.ok(!url.includes(spec.key));
          assert.equal(req.redirect, 'error');
          const multipart = req.body instanceof FormData;
          assert.equal(multipart ? req.body.has('image') : req.body.includes(png), withImage);
          assert.equal(JSON.stringify(req.headers).includes(spec.key), id !== 'sd');
          return Response.json(responses[id]);
        },
      );
      assert.equal(calls, 1);
      assert.equal(actual, sketch);
    });
  }
test('Keine fremden Ziele oder unlesbaren Bildantworten', async () => {
  await assert.rejects(generate({ ...spec, provider: 'https://example.com' }), /Anbieter/);
  await assert.rejects(
    generate({ ...spec, provider: 'openai' }, async () => Response.json({})),
    /Bilddaten/,
  );
});
test('Loop-Code überträgt Bewegung ohne lokale Bild-ID', () => {
  const state = decodeCode(encodeCode({ ...defaultState(), artId: 'abc', drift: 0.6 }));
  assert.equal(state.artId, undefined);
  assert.equal(state.drift, 0.6);
});
test('Reihe, Hochkant und Raster teilen die Bildfläche', () => {
  assert.equal(layout(3, 3)[2].x, 2 / 3);
  assert.equal(layout(2, 1)[1].y, 0.5);
  assert.deepEqual(layout(4, 2)[3], { x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
  assert.equal(layout(3, 1, true)[2].w, 1);
});
test('Eckenprojektion trifft alle vier Zielpunkte ohne Überschlag', () => {
  assert.ok(
    !convex([
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1],
    ]),
  );
  for (const corners of [
    square(),
    [
      [0.2, 0.1],
      [0.85, 0.02],
      [1, 0.99],
      [0.05, 0.8],
    ],
  ]) {
    assert.ok(convex(corners));
    const W = 1920,
      H = 1080,
      m = matrix(corners, W, H);
    square().forEach(([u, v], i) => {
      const x = u * W,
        y = v * H,
        w = m[3] * x + m[7] * y + 1;
      assert.ok(Math.abs((x * m[0] + y * m[4] + m[12]) / w / W - corners[i][0]) < 1e-8);
      assert.ok(Math.abs((x * m[1] + y * m[5] + m[13]) / w / H - corners[i][1]) < 1e-8);
    });
  }
});

test('Server lässt Bildanfragen nur aus dem eigenen Studio zu', async () => {
  const { createServer } = await import('../electron/server.cjs');
  const server = createServer({ displays: () => [{ id: '12', name: 'Projektor' }] });
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const providers = await (await fetch(base + '/api/images')).json();
    assert.ok(providers.some((p) => p.id === 'openai'));
    assert.deepEqual(await (await fetch(base + '/api/displays')).json(), [{ id: '12', name: 'Projektor' }]);
    for (const origin of ['', 'https://example.com', base]) {
      const res = await fetch(base + '/api/images', {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
        body: '{}',
      });
      assert.equal(res.status, origin === base ? 400 : 403);
    }
  } finally {
    server.close();
  }
});
