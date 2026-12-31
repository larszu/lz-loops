'use strict';
const http = require('node:http');
const { Readable } = require('node:stream');

// During a port conflict only, Chromium must keep the original origin for
// localStorage AND IndexedDB. Never connect to the process holding that port.
function keepStudioOrigin(session, preferred, actual) {
  if (actual === preferred) return;
  const source = new URL(preferred), target = new URL(actual);
  for (const url of [source, target]) {
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || url.href !== url.origin + '/')
      throw Error('Ungültige Studio-Adresse');
  }
  const agent = new http.Agent({ keepAlive:true });
  session.protocol.handle('http', async request => {
    const url = new URL(request.url);
    if (url.origin !== source.origin)
      return session.fetch(request, { bypassCustomProtocolHandlers:true });
    // Electron supplies the initiator separately, even when Chromium has not
    // populated the Origin header yet. A browser navigation can have no initiator.
    const initiator = request.initiatorOrigin;
    const origin = request.headers.get('origin');
    const writing = !['GET','HEAD'].includes(request.method);
    if ((origin !== null && origin !== source.origin) ||
        ((writing || initiator !== undefined) && initiator !== source.origin))
      return new Response(null, {status:403});
    const headers = {};
    for (const key of ['content-type','range','accept']) {
      const value = request.headers.get(key);
      if (value) headers[key] = value;
    }
    if (origin || writing) headers.origin = target.origin;
    // Fixed loopback destination. No proxies, redirects, cookies or credentials.
    // Forward binary streams without collecting a whole audio file in memory.
    return new Promise(resolve => {
      const req = http.request({
        agent, hostname:'127.0.0.1', port:target.port, method:request.method,
        path:url.pathname + url.search, headers, signal:request.signal,
      }, incoming => {
        const responseHeaders = new Headers();
        for (const key of ['content-type','content-length','content-range','accept-ranges','cache-control','content-disposition']) {
          if (incoming.headers[key]) responseHeaders.set(key,incoming.headers[key]);
        }
        const status = incoming.statusCode;
        const empty = request.method === 'HEAD' || [204,205,304].includes(status);
        if (empty) incoming.resume();
        resolve(new Response(empty ? null : Readable.toWeb(incoming), {status, headers:responseHeaders}));
      });
      req.on('error', () => resolve(new Response('Studio nicht erreichbar', {status:503})));
      if (request.body) {
        const stream = Readable.fromWeb(request.body);
        stream.on('error', err => req.destroy(err));
        req.once('close', () => stream.destroy());
        stream.pipe(req);
      } else req.end();
    });
  });
}
module.exports = { keepStudioOrigin };
