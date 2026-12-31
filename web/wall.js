import { layout, square, convex } from './geometry.js';
const $ = (s) => document.querySelector(s);
const key = 'lz-wall-v1';
const make = () => ({
  id: crypto.randomUUID(),
  ...layout(1, 1)[0],
  corners: square(),
  rotation: 0,
  blend: [0, 0, 0, 0],
  monitor: '',
  brightness: 100,
});
const session = crypto.randomUUID();
const channel = new BroadcastChannel('lz-wall-' + session);
let storageError = false;
function readWall() {
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      const wall = JSON.parse(raw);
      if (Array.isArray(wall) && wall.length && wall.every(v =>
        typeof v?.id === 'string' && v.id && typeof v.monitor === 'string' &&
        [v.x,v.y,v.w,v.h,v.rotation,v.brightness].every(Number.isFinite) && v.w > 0 && v.h > 0 &&
        Array.isArray(v.blend) && v.blend.length === 4 && v.blend.every(Number.isFinite) &&
        Array.isArray(v.corners) && v.corners.length === 4 &&
        v.corners.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) && convex(v.corners)
      )) return wall;
      storageError = true;
    }
  } catch { storageError = true; }
  return layout(2, 2).map(rect => ({ ...make(), ...rect }));
}
const list = readWall();
let selected = 0,
  displays = [],
  handles = new Map(),
  drag;
const active = () => list[selected];
export function setupWall(getState, canOpen) {
  const dlg = $('#wall'),
    map = $('#wall-map'),
    warp = $('#warp'),
    monitor = $('#monitor');
  const thumb = $('#wall-preview');
  function publish() {
    const note = $('#wall-storage');
    if (storageError) note.textContent = 'Gespeicherte Display-Einstellungen sind nicht lesbar. Änderungen gelten nur für diese Sitzung. Die bisherigen Daten bleiben erhalten.';
    else {
      try { localStorage.setItem(key, JSON.stringify(list)); note.textContent = ''; }
      catch { note.textContent = 'Display-Einstellungen konnten nicht gespeichert werden. Änderungen gelten nur für diese Sitzung.'; }
    }
    note.hidden = !note.textContent;
    channel.postMessage({ list, test: $('#test-grid').checked, black: $('#blackout').checked });
  }
  channel.onmessage = (e) => {
    if (e.data.hello) publish();
  };
  function draw() {
    const { width, height } = getState(),
      aspect = width / height;
    map.style.aspectRatio = String(aspect);
    map.style.width = 'min(100%, ' + Math.round(325 * aspect) + 'px)';
    map.replaceChildren(thumb);
    list.forEach((v, i) => {
      const b = document.createElement('button');
      b.textContent = i + 1;
      b.dataset.index = i;
      b.title = 'Ausgang ' + (i + 1);
      Object.assign(b.style, {
        left: v.x * 100 + '%',
        top: v.y * 100 + '%',
        width: v.w * 100 + '%',
        height: v.h * 100 + '%',
      });
      b.classList.toggle('selected', i === selected);
      b.onkeydown = (e) => {
        if (e.key === 'Enter') {
          selected = i;
          sync();
        }
      };
      const grip = document.createElement('i');
      b.append(grip);
      map.append(b);
    });
    const v = active();
    for (const k of ['x', 'y', 'w', 'h']) $('#wall-' + k).value = +(100 * v[k]).toFixed(2);
    $('#wall-size').textContent =
      Math.round(width * v.w) + ' × ' + Math.round(height * v.h) + ' px aus ' + width + ' × ' + height;
    const c = warp.getContext('2d'),
      W = warp.width,
      H = warp.height;
    c.clearRect(0, 0, W, H);
    c.strokeStyle = '#435369';
    c.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      c.beginPath();
      c.moveTo((i * W) / 10, 0);
      c.lineTo((i * W) / 10, H);
      c.moveTo(0, (i * H) / 10);
      c.lineTo(W, (i * H) / 10);
      c.stroke();
    }
    const coords = v.corners.map(([x, y]) => [14 + x * (W - 28), 14 + y * (H - 28)]);
    c.beginPath();
    coords.forEach((p) => c.lineTo(...p));
    c.closePath();
    c.fillStyle = '#57c6ed33';
    c.fill();
    c.strokeStyle = '#92e3ff';
    c.lineWidth = 3;
    c.stroke();
    for (const p of coords) {
      c.beginPath();
      c.arc(...p, 11, 0, Math.PI * 2);
      c.fillStyle = '#fff';
      c.fill();
    }
  }
  function sync() {
    const v = active();
    $('#outputs').replaceChildren(
      ...list.map((o, i) => {
        const b = document.createElement('button');
        b.className = 'chip';
        b.textContent = 'Display ' + (i + 1);
        b.setAttribute('aria-pressed', i === selected);
        b.onclick = () => {
          selected = i;
          sync();
        };
        return b;
      }),
    );
    $('#pinned').textContent = v.pinned ? 'Fest zugewiesen · ' + v.pinned.name : 'Live · folgt dem Studio';
    monitor.value = v.monitor;
    $('#rotation').value = v.rotation;
    $('#brightness').value = v.brightness;
    $('#remove-screen').disabled = list.length === 1;
    v.blend.forEach((n, i) => ($('#edge' + i).value = n));
    draw();
    publish();
  }
  function arrange(type) {
    const count = list.length;
    const cols = type === 'row' ? count : type === 'column' ? 1 : Math.ceil(Math.sqrt(count));
    layout(count, cols, type === 'mirror').forEach((r, i) => Object.assign(list[i], r));
    sync();
  }
  dlg.querySelectorAll('[data-arrange]').forEach((b) => (b.onclick = () => arrange(b.dataset.arrange)));
  $('#add-screen').onclick = () => {
    list.push(make());
    selected = list.length - 1;
    arrange('row');
  };
  function stop(v) {
    handles.get(v.id)?.close();
    handles.delete(v.id);
  }
  $('#remove-screen').onclick = () => {
    if (list.length > 1) {
      stop(active());
      list.splice(selected, 1);
      selected = 0;
      sync();
    }
  };
  const clamp = (n, min = 0, max = 1) => Math.min(max, Math.max(min, n));
  function rect(v) {
    v.w = clamp(v.w, 0.01);
    v.h = clamp(v.h, 0.01);
    v.x = clamp(v.x, 0, 1 - v.w);
    v.y = clamp(v.y, 0, 1 - v.h);
    draw();
    publish();
  }
  for (const k of ['x', 'y', 'w', 'h'])
    $('#wall-' + k).onchange = (e) => {
      active()[k] = +e.target.value / 100;
      rect(active());
    };
  map.onpointerdown = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    map.setPointerCapture(e.pointerId);
    selected = +b.dataset.index;
    drag = { x: e.clientX, y: e.clientY, start: { ...active() }, size: e.target.tagName === 'I' };
    sync();
  };
  map.onpointermove = (e) => {
    if (!map.hasPointerCapture(e.pointerId) || !drag) return;
    const dx = (e.clientX - drag.x) / map.clientWidth,
      dy = (e.clientY - drag.y) / map.clientHeight,
      v = active(),
      a = drag.start;
    if (drag.size) {
      v.w = clamp(a.w + dx, 0.01, 1 - v.x);
      v.h = clamp(a.h + dy, 0.01, 1 - v.y);
    } else {
      v.x = a.x + dx;
      v.y = a.y + dy;
    }
    rect(v);
  };
  const pos = (e) => {
    const r = warp.getBoundingClientRect();
    return [
      clamp((((e.clientX - r.left) * warp.width) / r.width - 14) / (warp.width - 28)),
      clamp((((e.clientY - r.top) * warp.height) / r.height - 14) / (warp.height - 28)),
    ];
  };
  let corner;
  warp.onpointerdown = (e) => {
    const [x, y] = pos(e);
    const dist = active().corners.map(([a, b]) => Math.hypot(x - a, y - b));
    if (Math.min(...dist) > 0.16) return;
    corner = dist.indexOf(Math.min(...dist));
    warp.setPointerCapture(e.pointerId);
  };
  warp.onpointermove = (e) => {
    if (!warp.hasPointerCapture(e.pointerId)) return;
    const points = active().corners.slice();
    points[corner] = pos(e);
    if (convex(points)) {
      active().corners = points;
      draw();
      publish();
    }
  };
  $('#reset-warp').onclick = () => {
    active().corners = square();
    sync();
  };
  $('#pin-look').onclick = () => {
    const s = getState();
    if (s.source === 'media' && !s.artId) {
      $('#wall-note').textContent =
        'Lokale Dateien benötigen „Studio folgen“. Für feste Inhalte einen Look oder einen generierten Hintergrund auswählen.';
      return;
    }
    active().pinned = structuredClone(s);
    sync();
  };
  $('#live-look').onclick = () => {
    delete active().pinned;
    sync();
  };
  $('#full-look').onclick = () => {
    Object.assign(active(), layout(1, 1)[0]);
    sync();
  };
  $('#rotation').onchange = (e) => {
    active().rotation = +e.target.value;
    publish();
  };
  $('#brightness').oninput = (e) => {
    active().brightness = +e.target.value;
    publish();
  };
  for (let i = 0; i < 4; i++)
    $('#edge' + i).oninput = (e) => {
      active().blend[i] = clamp(+e.target.value, 0, 50);
      publish();
    };
  $('#test-grid').onchange = $('#blackout').onchange = publish;
  monitor.onchange = () => {
    if (monitor.value && list.some((v) => v !== active() && v.monitor === monitor.value)) {
      monitor.value = active().monitor;
      $('#wall-note').textContent = 'Dieser Bildschirm ist bereits belegt.';
      return;
    }
    if (active().monitor !== monitor.value) stop(active());
    active().monitor = monitor.value;
    publish();
  };
  function start(v) {
    try { localStorage.setItem('lz-loops-state', JSON.stringify(getState())); }
    catch { $('#wall-note').textContent = 'Entwurf konnte nicht gespeichert werden. Bitte den Loop-Code kopieren.'; }
    const old = handles.get(v.id);
    if (old && !old.closed) {
      old.focus();
      return;
    }
    if (v.monitor && !displays.some(d => d.id === v.monitor)) {
      $('#wall-note').textContent = 'Ziel getrennt. Bitte Bildschirm oder verschiebbares Fenster wählen.';
      return;
    }
    const w = window.open(
      'ausgabe.html?' + new URLSearchParams({wall:v.id, display:v.monitor, session}),
      'wall-' + v.id,
      'popup,width=960,height=540',
    );
    if (w) handles.set(v.id, w);
    else $('#wall-note').textContent = 'Fenster blockiert. Ausgänge einzeln starten oder Pop-ups erlauben.';
  }
  $('#start-one').onclick = () => start(active());
  $('#start-all').onclick = () => list.forEach(start);
  const stopAll = () => list.forEach(stop);
  $('#stop-all').onclick = stopAll;
  window.addEventListener('pagehide', stopAll);
  $('#wall-close').onclick = () => dlg.close();
  $('#wall-open').onclick = async () => {
    if (!canOpen()) return;
    const s = getState();
    thumb.width = 600;
    thumb.height = Math.min(1000, Math.max(1, Math.round((600 * s.height) / s.width)));
    dlg.showModal();
    sync();
    try {
      displays = await (await fetch('/api/displays')).json();
    } catch {
      displays = [];
    }
    monitor.replaceChildren(new Option('Verschiebbares Fenster', ''));
    for (const d of displays) monitor.add(new Option(d.name, d.id));
    if (active().monitor && !displays.some((d) => d.id === active().monitor))
      monitor.add(new Option('Getrennt · Ziel neu wählen', active().monitor));
    monitor.value = active().monitor;
    $('#wall-note').textContent = 'Doppelklick für Vollbild · Esc schließt den Ausgang. Änderungen wirken sofort.';
  };
  return (canvas) => {
    if (dlg.open) thumb.getContext('2d').drawImage(canvas, 0, 0, thumb.width, thumb.height);
  };
}
