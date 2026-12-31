'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createInterface } = require('node:readline');
const bytes = 1920 * 1080 * 4;
function createDeck(
  helper = process.env.LZ_LOOPS_DECK_OUT ||
    path.join(process.resourcesPath || path.join(__dirname, '..', 'vendor'), 'bin', 'lz-deck-out'),
) {
  let active;
  function stop(s = active) {
    if (!s || active !== s) return;
    active = null;
    clearTimeout(s.guard);
    s.reject?.(Error('DeckLink beendet.'));
    s.proc.stdin.end();
    const kill = setTimeout(() => s.proc.kill(), 1500);
    kill.unref();
    s.proc.once('close', () => clearTimeout(kill));
  }
  function heartbeat(s) {
    clearTimeout(s.guard);
    s.guard = setTimeout(() => stop(s), 6000);
  }
  function expect(s, label) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => stop(s), 5000);
      function done() {
        clearTimeout(timer);
        s.receive = s.reject = null;
      }
      s.receive = (line) => {
        if (line === label) {
          done();
          resolve();
        }
      };
      s.reject = (e) => {
        done();
        reject(e);
      };
    });
  }
  async function start({ fill, key, mode }) {
    if (active) throw Error('DeckLink ist bereits aktiv.');
    if (
      !Number.isInteger(fill) ||
      fill < 0 ||
      !Number.isInteger(key) ||
      key < -1 ||
      fill === key ||
      !/^1080(p(24|25|29\.97|30|50|59\.94|60)|i(50|59\.94))$/.test(mode)
    )
      throw Error('DeckLink-Ausgänge oder Format ungültig.');
    const proc = spawn(helper, [String(fill), String(key), mode], { stdio: ['pipe', 'pipe', 'pipe'] });
    const s = (active = { id: randomUUID(), proc });
    let message = '';
    proc.stderr.on('data', (d) => (message = (message + d).slice(-600)));
    const fail = () => {
      if (active !== s) return;
      s.reject?.(
        Error(message.split('LZ: ')[1]?.trim() || 'DeckLink nicht verfügbar. Karte und Treiber prüfen.'),
      );
      stop(s);
    };
    proc.stdin.on('error', fail);
    proc.on('error', fail);
    proc.on('close', fail);
    createInterface({ input: proc.stdout }).on('line', (line) => s.receive?.(line));
    await expect(s, 'ready');
    heartbeat(s);
    return { id: s.id };
  }
  async function request(action, id, body) {
    if (action === 'list') {
      if (!fs.existsSync(helper)) throw Error('Dieser Build enthält keinen DeckLink-Ausgabehelfer.');
      const { stdout } = await promisify(execFile)(helper, ['--list'], { timeout: 5000 });
      return { devices: JSON.parse(stdout) };
    }
    if (action === 'start') return start(JSON.parse(body.toString()));
    const s = active;
    if (!s || s.id !== id) throw Error('Keine aktive DeckLink-Verbindung.');
    if (action === 'stop') {
      stop(s);
      return {};
    }
    heartbeat(s);
    if (action === 'ping') return {};
    if (action !== 'frame' || body.length !== bytes || s.receive) throw Error('Ungültiges DeckLink-Bild.');
    const ack = expect(s, 'frame');
    s.proc.stdin.write(body);
    await ack;
    return {};
  }
  return { request, stop, isActive: () => Boolean(active) };
}
module.exports = { createDeck, bytes };
