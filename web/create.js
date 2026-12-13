const $ = (s) => document.querySelector(s);
const image = async (src) => {
  const i = new Image();
  i.src = src;
  await i.decode();
  return i;
};
const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const database = new Promise((resolve, reject) => {
  const request = indexedDB.open('lz-backgrounds', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('images');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
async function store(method, ...args) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('images', 'readwrite');
    const req = tx.objectStore('images')[method](...args);
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
  });
}
export const savedSource = (id) => store('get', id);
export async function savedImage(id) {
  const data = await store('get', id);
  if (!data) throw Error('Hintergrund fehlt auf diesem Gerät.');
  return image(data);
}

export function setupCreator(getState, apply) {
  const dlg = $('#creator'),
    pad = $('#sketch'),
    pen = pad.getContext('2d'),
    preview = $('#art');
  const msg = $('#art-status'),
    provider = $('#provider'),
    model = $('#model'),
    secret = $('#secret');
  let strokes = [],
    undone = [],
    current,
    result,
    seed = 18,
    providers = [],
    abort;
  const keys = new Map();
  const palette = () => getState().colors;
  const ink = () => $('#ink').value;
  function line(ctx, stroke, w = 1) {
    ctx.beginPath();
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size * w;
    ctx.lineJoin = ctx.lineCap = 'round';
    const pts = stroke.points;
    ctx.moveTo(...pts[0]);
    if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.01, pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const [x, y] = pts[i],
        next = pts[i + 1] || pts[i];
      ctx.quadraticCurveTo(x, y, (x + next[0]) / 2, (y + next[1]) / 2);
    }
    ctx.stroke();
  }
  function paint() {
    pen.fillStyle = palette()[0];
    pen.fillRect(0, 0, pad.width, pad.height);
    strokes.forEach((s) => line(pen, s));
    $('#undo-art').disabled = !strokes.length;
    $('#redo-art').disabled = !undone.length;
    $('#pad-tip').hidden = !!strokes.length;
  }
  function point(e) {
    const r = pad.getBoundingClientRect();
    current.points.push([
      ((e.clientX - r.left) * pad.width) / r.width,
      ((e.clientY - r.top) * pad.height) / r.height,
    ]);
    paint();
  }
  pad.onpointerdown = (e) => {
    if (current || e.button !== 0) return;
    pad.setPointerCapture(e.pointerId);
    current = { color: ink(), size: +$('#brush').value, points: [], pointer: e.pointerId };
    strokes.push(current);
    undone = [];
    point(e);
  };
  pad.onpointermove = (e) => {
    if (current?.pointer === e.pointerId) point(e);
  };
  pad.onlostpointercapture = () => {
    current = null;
    refresh();
  };
  $('#undo-art').onclick = () => {
    if (strokes.length) undone.push(strokes.pop());
    refresh();
  };
  $('#redo-art').onclick = () => {
    if (undone.length) strokes.push(undone.pop());
    refresh();
  };
  $('#clear-art').onclick = () => {
    undone.push(...strokes.reverse());
    strokes = [];
    refresh();
  };
  function render(width) {
    const W = pad.width,
      H = pad.height;
    const c = makeCanvas(width, Math.round((width * H) / W)),
      g = c.getContext('2d');
    const scale = width / W;
    g.scale(scale, scale);
    let n = seed;
    const rand = () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296;
    const cols = palette(),
      style = $('#art-style').value;
    const grad = g.createLinearGradient(0, 0, W * 0.35, H);
    grad.addColorStop(0, cols[0]);
    grad.addColorStop(0.68, cols[1]);
    grad.addColorStop(1, cols[0]);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    const glow = (x, y, r, color, alpha) => {
      const v = g.createRadialGradient(x, y, 0, x, y, r);
      v.addColorStop(0, color);
      v.addColorStop(1, color + '00');
      g.globalAlpha = alpha;
      g.fillStyle = v;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    };
    g.globalCompositeOperation = 'screen';
    for (let i = 0; i < 7; i++)
      glow(W * rand(), H * rand(), H * (0.4 + rand()), cols[1 + (i % (cols.length - 1))], 0.14);
    const paths = strokes.length
      ? strokes
      : Array.from({ length: 3 }, (_, i) => {
          const a = rand() * 6;
          return {
            color: cols.at(-1 - (i % (cols.length - 1))),
            size: 10 + rand() * 22,
            points: Array.from({ length: 40 }, (_, k) => {
              const x = k / 37;
              return [
                (x - 0.03) * W,
                H * (0.35 + 0.14 * i + 0.19 * Math.sin(5 * x + a) + 0.05 * Math.cos(12 * x + a)),
              ];
            }),
          };
        });
    for (const s of paths) {
      const pts = s.points;
      if (style === 'hills') {
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 0.92;
        const fill = g.createLinearGradient(0, Math.min(...pts.map((p) => p[1])), 0, H);
        fill.addColorStop(0, s.color);
        fill.addColorStop(1, cols[0]);
        line(g, s, 0.11);
        g.lineTo(pts.at(-1)[0], H);
        g.lineTo(pts[0][0], H);
        g.closePath();
        g.fillStyle = fill;
        g.fill();
        continue;
      }
      if (style === 'cloud') {
        const step = Math.max(1, Math.floor(pts.length / 36));
        for (let i = 0; i < pts.length; i += step) glow(...pts[i], s.size * 3 + rand() * H * 0.36, s.color, 0.16);
      } else {
        g.shadowColor = s.color;
        g.shadowBlur = scale * 24;
        g.globalAlpha = 0.22;
        line(g, s, 1.3);
        g.shadowBlur = scale * 6;
        for (let j = 0; j < 14; j++) {
          g.globalAlpha = 0.16 + rand() * 0.32;
          const phase = rand() * 6.28,
            spread = (rand() - 0.5) * s.size * 2.7;
          line(
            g,
            {
              ...s,
              points: pts.map(([x, y], i) => [
                x + spread * Math.sin((i / pts.length) * 5 + phase),
                y + spread * Math.cos((i / pts.length) * 6 + phase),
              ]),
            },
            0.025 + rand() * 0.065,
          );
        }
        g.shadowBlur = 0;
        g.globalAlpha = 0.8;
        line(g, s, 0.065);
      }
    }
    g.globalCompositeOperation = 'screen';
    for (let i = 0; i < Math.round((W * H) / 3000); i++) {
      const x = rand() * W,
        y = rand() * H,
        r = 0.3 + rand() ** 5 * 2;
      if (style === 'cloud') glow(x, y, r * 9, cols.at(-1), 0.16);
      g.globalAlpha = 0.15 + rand() * 0.45;
      g.fillStyle = cols.at(-1);
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }
  function show(src) {
    $('#download-art').download =
      'Hintergrund.' +
      (src.startsWith('data:image/jpeg') ? 'jpg' : src.startsWith('data:image/webp') ? 'webp' : 'png');
    result = src;
    preview.src = src;
    preview.hidden = false;
    $('#empty-art').hidden = true;
    $('#take-art').disabled = false;
    $('#download-art').href = src;
    $('#download-art').hidden = false;
  }
  function refresh() {
    paint();
    msg.textContent = '';
    if (!provider.value) show(render(pad.width).toDataURL());
    else {
      result = null;
      preview.hidden = true;
      $('#empty-art').hidden = false;
      $('#take-art').disabled = true;
      $('#download-art').hidden = true;
    }
  }
  function mode() {
    const p = providers.find((v) => v.id === provider.value);
    $('#cloud-options').hidden = !p;
    $('#local-options').hidden = !!p;
    $('#create-art').textContent = p ? 'Bild generieren' : 'Neue Variante';
    if (p) {
      model.value = p.model;
      model.parentElement.hidden = !p.model;
      secret.value = keys.get(p.id) || '';
      secret.parentElement.hidden = !p.env;
      secret.placeholder = p.configured ? 'Auf dem Server eingerichtet' : p.env;
      $('#notice').textContent =
        p.id === 'sd'
          ? 'Lokale WebUI mit --api auf Port 7860 erforderlich.'
          : 'Erst „Bild generieren“ überträgt Beschreibung, Farben und ggf. Skizze an ' +
            p.label +
            '. Es können Kosten entstehen. Schlüssel bleiben nur bis zum Schließen des Studios im Arbeitsspeicher.';
    }
    refresh();
  }
  provider.onchange = mode;
  $('#art-style').onchange = refresh;
  $('#create-art').onclick = async () => {
    if (!provider.value) {
      seed++;
      refresh();
      return;
    }
    const id = provider.value,
      text = $('#idea').value.trim();
    if (!text && !strokes.length) {
      msg.textContent = 'Zeichne etwas oder beschreibe den Hintergrund.';
      return;
    }
    if (secret.value) keys.set(id, secret.value);
    else keys.delete(id);
    const aspect = pad.width / pad.height;
    const spec = {
      provider: id,
      key: secret.value,
      model: model.value,
      aspect: aspect > 1.2 ? '16:9' : aspect < 0.83 ? '9:16' : '1:1',
      prompt:
        'Create one full-bleed stage background, no lettering, no logo. Keep the center calm for lyrics. Palette: ' +
        palette().join(', ') +
        '. ' +
        (strokes.length ? 'Interpret the attached rough sketch as a composition guide. ' : '') +
        text,
    };
    if (strokes.length) spec.sketch = pad.toDataURL();
    abort = new AbortController();
    $('#tools').disabled = true;
    $('#take-art').disabled = true;
    msg.textContent = 'Bild wird generiert …';
    $('#stop-art').hidden = false;
    pad.inert = true;
    try {
      const res = await fetch('/api/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(spec),
        signal: abort.signal,
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error);
      await image(data.image);
      show(data.image);
      msg.textContent = 'Bereit zum Übernehmen.';
    } catch (e) {
      msg.textContent = abort.signal.aborted ? 'Abgebrochen.' : e.message;
    } finally {
      abort = null;
      $('#tools').disabled = false;
      $('#stop-art').hidden = true;
      pad.inert = false;
      $('#take-art').disabled = !result;
    }
  };
  $('#stop-art').onclick = () => abort?.abort();
  dlg.oncancel = (e) => {
    if (abort) {
      e.preventDefault();
      abort.abort();
    }
  };
  $('#close-art').onclick = () => {
    if (abort) abort.abort();
    else dlg.close();
  };
  $('#take-art').onclick = async () => {
    if (!result) return;
    const { width, height } = getState();
    const src = provider.value
      ? result
      : render(Math.max(1, Math.min(width, 4096, Math.round((4096 * width) / height)))).toDataURL();
    const img = await image(src),
      id = crypto.randomUUID();
    try {
      await store('put', src, id);
      apply(img, id);
    } catch {
      apply(img, null);
      alert('Lokaler Speicher voll. Bitte das Bild separat speichern.');
    }
    dlg.close();
  };
  $('#make-art').onclick = async () => {
    const s = getState(),
      ratio = s.width / s.height;
    const w = Math.max(1, Math.min(1000, Math.round(840 * ratio))),
      h = Math.max(1, Math.round(w / ratio));
    for (const stroke of strokes)
      for (const p of stroke.points) {
        p[0] *= w / pad.width;
        p[1] *= h / pad.height;
      }
    pad.width = w;
    pad.height = h;
    pad.style.width = 'min(100%, ' + (w / h) * 100 + 'cqh)';
    $('#swatches').replaceChildren(
      ...s.colors.map((color) => {
        const b = document.createElement('button');
        b.style.background = color;
        b.title = color;
        b.onclick = () => ($('#ink').value = color);
        return b;
      }),
    );
    $('#ink').value = s.colors.at(-1);
    dlg.showModal();
    mode();
    if (!providers.length) {
      try {
        providers = await (await fetch('/api/images')).json();
        for (const p of providers) provider.add(new Option(p.label, p.id));
      } catch {
        msg.textContent = 'KI-Anbieter sind in der Desktop-App und mit lokalem Server verfügbar.';
      }
    }
  };
}
