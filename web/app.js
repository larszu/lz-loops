import './ui.js';
import { setupWall } from './wall.js';
import { setupCreator, savedImage } from './create.js';
import { LOOKS, PALETTES, PARAMS, FINISHES, TEXTSTYLES } from './looks.js';
import { Renderer } from './renderer.js';
import { CAM_PARAMS, CAM_GROUPS, CAM_PRESETS, CAM_FORMATS, applyCamPreset, camDefaults } from './displaycam.js';
import * as Lizenz from './lizenz-app.js';
import { allowedLook, free, notifyEdition } from './edition.js';
import { SCREENS, defaultState, lookDefaults, sanitize, encodeCode, decodeCode, frameCount, drawText, textKey } from './state.js';

const $ = (s) => document.querySelector(s);
const STORE = 'lz-loops-state';
const DESIGNS = 'lz-loops-designs';
const LIVE = new BroadcastChannel('lz-loops');
const fmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

let state = load();
let playing = true;
let pausedPhase = 0;
let previewDirty = true;
let server = null; // Antwort von /api/diag oder null

// ---------- Darstellung (Auto/Hell/Dunkel) ----------
function applyTheme(t, persist = true) {
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = t;
  document.querySelectorAll('[data-theme-set]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeSet === t)));
  if (persist) {
    try { localStorage.setItem('lz-loops-theme', t); }
    catch { toast('Darstellung gilt nur für dieses Fenster.'); }
  }
}
document.querySelectorAll('[data-theme-set]').forEach((b) => {
  b.setAttribute('role', 'radio');
  b.onclick = () => applyTheme(b.dataset.themeSet);
});
try { applyTheme(localStorage.getItem('lz-loops-theme') || 'auto', false); }
catch { applyTheme('auto', false); }

// ---------- Zustand ----------
function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE));
    if (raw) return sanitize(raw);
  } catch { /* leer */ }
  return defaultState();
}
let saveTimer = 0;
function saveDraft() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  try { localStorage.setItem(STORE, JSON.stringify(state)); }
  catch { toast('Entwurf konnte nicht gespeichert werden. Bitte den Loop-Code kopieren.'); }
}
// Flush the last edit when the studio is closed or reloaded before the timer fires.
window.addEventListener('pagehide', () => { if (saveTimer) saveDraft(); });
function changed(rebuildThumbs = false) {
  previewDirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveDraft, 200);
  LIVE.postMessage({ state, playing, pausedPhase });
  syncUi();
  if (rebuildThumbs) queueThumbs();
}

// ---------- Vorschau ----------
const canvas = $('#vorschau');
let renderer;
try {
  renderer = new Renderer(canvas);
} catch (e) {
  $('#rahmen').innerHTML = `<p class="melden fehler">${e.message}</p>`;
}
const textCanvas = document.createElement('canvas');

function previewSize() {
  const box = $('#rahmen').getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const aspect = state.width / state.height;
  let w = box.width, h = box.width / aspect;
  if (h > box.height) { h = box.height; w = h * aspect; }
  const scale = Math.min(dpr, 1600 / Math.max(w, 1));
  canvas.style.width = `${Math.floor(w)}px`;
  canvas.style.height = `${Math.floor(h)}px`;
  return [Math.max(16, Math.round(w * scale)), Math.max(16, Math.round(h * scale))];
}

function currentPhase() {
  if (!playing) return pausedPhase;
  return (Date.now() / 1000 / state.duration) % 1; // gemeinsame Uhr mit dem Ausgabefenster
}

// Pausierte Looks brauchen nur bei Änderungen ein neues Bild. Ein laufendes
// Quellvideo und die Vorschau im Displays-Dialog werden weiterhin aktualisiert.
function invalidatePreview() { previewDirty = true; }
new ResizeObserver(invalidatePreview).observe($('#rahmen'));
window.addEventListener('resize', invalidatePreview);

function frame() {
  const video = state.source === 'media' && media instanceof HTMLVideoElement;
  if (renderer && !busy && (playing || previewDirty || video || $('#wall').open)) {
    previewDirty = false;
    const [w, h] = previewSize();
    const key = textKey(state, w, h);
    if (key !== renderer.textKey) renderer.setText(drawText(textCanvas, state.text, w, h, state.colors), key);
    const ph = currentPhase();
    try {
      renderer.draw(state, ph, w, h, Math.floor(ph * frameCount(state)));
      updateWall(canvas);
    } catch (e) {
      toast(e.message);
      console.error(e);
      renderer = null;
    }
    $('#phase').value = ph;
    $('#zeit').textContent = `${fmt.format(ph * state.duration)} / ${state.duration} s`;
  }
  requestAnimationFrame(frame);
}

$('#play').onclick = () => {
  if (playing) { pausedPhase = currentPhase(); playing = false; } else playing = true;
  previewDirty = true;
  $('#play').textContent = playing ? '❚❚' : '▶';
  LIVE.postMessage({state,playing,pausedPhase});
  $('#play').setAttribute('aria-label', playing ? 'Pause' : 'Abspielen');
};
$('#phase').oninput = (e) => {
  playing = false;
  pausedPhase = Number(e.target.value);
  previewDirty = true;
  $('#play').setAttribute('aria-label', 'Abspielen');
  LIVE.postMessage({state,playing,pausedPhase});
  $('#play').textContent = '▶';
};

// ---------- Schritte ----------
document.querySelectorAll('.schritte button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('.schritte button').forEach((x) => { x.classList.toggle('aktiv', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    document.querySelector('.seite').scrollTop = 0;
    document.querySelectorAll('.panel').forEach((p) => { p.hidden = p.dataset.panel !== b.dataset.step; });
    if (b.dataset.step === 'ausgeben') refreshServer();
  };
});

// ---------- Look-Galerie mit Vorschaubildern ----------
const thumbCanvas = document.createElement('canvas');
let thumbRenderer = null;
try { thumbRenderer = new Renderer(thumbCanvas, { preserve: true }); } catch { /* ohne Vorschaubilder */ }

for (const look of LOOKS) {
  const b = document.createElement('button');
  b.className = 'karte';
  b.dataset.look = look.id;
  b.innerHTML = `<canvas width="240" height="135"></canvas><span>${look.name}</span><small>${look.hint}</small>`;
  b.onclick = () => {
    if (!allowedLook(look.id)) return oeffneLizenz(look.name + ' ist ein Pro-Look. Free enthält Strom und Verlauf.');
    state.look = look.id;
    // Look-Regler kommen aus dem Look, Bildregler (Helligkeit usw.) bleiben
    const d = lookDefaults(look.id);
    for (const p of PARAMS) if (p.look) state.params[p.key] = d[p.key];
    changed();
  };
  $('#looks').append(b);
}
let thumbTimer = 0;
function queueThumbs() {
  clearTimeout(thumbTimer);
  thumbTimer = setTimeout(renderThumbs, 250);
}
function renderThumbs() {
  if (!thumbRenderer) return;
  thumbRenderer.setText(null, '');
  for (const look of LOOKS) {
    const d = lookDefaults(look.id);
    const params = { ...state.params };
    for (const p of PARAMS) if (p.look) params[p.key] = d[p.key];
    const s = { ...state, look: look.id, params, source: 'look', cam: { ...state.cam, on: false } };
    try {
      thumbRenderer.draw(s, 0.15, 240, 135);
      const c = document.querySelector(`.karte[data-look="${look.id}"] canvas`);
      c.getContext('2d').drawImage(thumbCanvas, 0, 0);
    } catch (e) { console.error(e); }
  }
}

// ---------- Regler ----------
function slider(container, p) {
  const label = document.createElement('label');
  label.className = 'regler';
  label.innerHTML = `<span>${p.label}</span><input type="range" min="${p.min}" max="${p.max}" step="${p.step}"><output></output>`;
  const input = label.querySelector('input');
  input.dataset.param = p.key;
  input.oninput = () => { state.params[p.key] = Number(input.value); changed(); };
  container.append(label);
}
for (const p of PARAMS) slider(p.look ? $('#look-regler') : $('#bild-regler'), p);

function bindRange(sel, get, set, show = (v) => v) {
  const el = $(sel);
  el.oninput = () => { set(Number(el.value)); changed(); };
  return () => { el.value = get(); el.nextElementSibling.textContent = show(get()); };
}

const syncers = [
  bindRange('#finish-amount', () => state.finishAmount, (v) => { state.finishAmount = v; }, (v) => Math.round(v * 100)),
  bindRange('#dauer', () => state.duration, (v) => { state.duration = v; }, (v) => `${v} s`),
  bindRange('#text-groesse', () => state.text.size, (v) => { state.text.size = v; }, (v) => Math.round(v * 100)),
  bindRange('#text-y', () => state.text.y, (v) => { state.text.y = v; }, (v) => Math.round(v * 100)),
  bindRange('#text-gewicht', () => state.text.weight, (v) => { state.text.weight = v; }),
];

// Finishes und Textstile als Chips
function chips(container, items, isOn, pick) {
  for (const it of items) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = it.name;
    b.onclick = () => { pick(it); changed(); };
    b._on = () => isOn(it);
    container.append(b);
  }
}
chips($('#finishes'), FINISHES, (f) => state.finish === f.id, (f) => { state.finish = f.id; });
chips($('#textstile'), TEXTSTYLES, (t) => state.text.style === t.id, (t) => { state.text.style = t.id; });
chips($('#screens'), SCREENS, (s) => s.w === state.width && s.h === state.height || (s.id === 'eigen' && !SCREENS.some((x) => x.w === state.width && x.h === state.height)),
  (s) => { if (s.w) { state.width = s.w; state.height = s.h; } });

$('#text-inhalt').oninput = (e) => { state.text.content = e.target.value; changed(); };
$('#text-farbe').oninput = (e) => { state.text.color = e.target.value; changed(); };
$('#name').oninput = (e) => { state.name = e.target.value; changed(); };
$('#fps').onchange = (e) => { state.fps = Number(e.target.value); changed(); };
for (const id of ['#breite', '#hoehe']) {
  $(id).onchange = () => {
    const w = Math.round(Number($('#breite').value) / 2) * 2;
    const h = Math.round(Number($('#hoehe').value) / 2) * 2;
    if (w >= 16 && h >= 16 && w <= 8192 && h <= 8192) { state.width = w; state.height = h; changed(); }
    else toast('Breite und Höhe zwischen 16 und 8192 Pixeln.');
  };
}
$('#led-uebernehmen').onclick = () => {
  const px = Number($('#led-px').value);
  const w = Number($('#led-mx').value) * px, h = Number($('#led-my').value) * px;
  if (w > 8192 || h > 8192) return toast(`${w} × ${h} ist größer als 8192 Pixel. Teile die Wand in mehrere Ausgänge.`);
  state.width = w; state.height = h; changed();
};
$('#wuerfeln').onclick = () => { state.seed = Math.floor(Math.random() * 1000); changed(true); };

// Farben
function renderColors() {
  const box = $('#farben');
  box.innerHTML = '';
  state.colors.forEach((c, i) => {
    const inp = document.createElement('input');
    inp.type = 'color';
    inp.value = c;
    inp.setAttribute('aria-label', `Farbe ${i + 1}`);
    inp.oninput = () => { state.colors[i] = inp.value; changed(); };
    inp.onchange = () => queueThumbs();
    box.append(inp);
  });
  $('#farbe-plus').disabled = state.colors.length >= 5;
  $('#farbe-minus').disabled = state.colors.length <= 2;
}
$('#farbe-plus').onclick = () => { state.colors.push(state.colors.at(-1)); renderColors(); changed(true); };
$('#farbe-minus').onclick = () => { state.colors.pop(); renderColors(); changed(true); };
$('#farbe-umkehren').onclick = () => { state.colors.reverse(); renderColors(); changed(true); };
for (const pal of PALETTES) {
  const b = document.createElement('button');
  b.className = 'palette';
  b.innerHTML = `<i>${pal.colors.map((c) => `<b style="background:${c}"></b>`).join('')}</i>${pal.name}`;
  b.onclick = () => { state.colors = [...pal.colors]; renderColors(); changed(true); };
  $('#paletten').append(b);
}

// ---------- Eigenes Bild oder Video ----------
let media = null; // HTMLImageElement oder HTMLVideoElement, nur auf diesem Rechner
window.lzLoopsMedia = () => media;
function setMedia(el, name) {
  if (media?.src) URL.revokeObjectURL(media.src);
  media = el;
  previewDirty = true;
  renderer?.setMedia(el);
  const info = $('#datei-info');
  info.hidden = !el;
  if (el) info.textContent = el instanceof HTMLVideoElement
    ? `${name}: Video, ${fmt.format(el.duration || 0)} s. Es läuft im Loop-Takt; Loop-Länge = Videolänge macht es nahtlos.`
    : `${name}: Bild`;
}
const updateWall=setupWall(()=>state, () => proZugang('wall', 'Displays'));
setupCreator(()=>state,(img,id)=>{
  setMedia(img,'Eigener Hintergrund');
  state.artId=id; state.drift=.55; state.source='media'; changed();
});
$('#drift').oninput=e=>{state.drift=+e.target.value;changed();};
async function restoreMedia(s) {
  if(!s.artId) { if(s.source==='media')s.source='look'; return; }
  try { const img=await savedImage(s.artId); if(state===s)setMedia(img,'Eigener Hintergrund'); }
  catch(e) { s.source='look';toast(e.message); }
}
$('#quelle-look').onclick = () => { state.source = 'look'; changed(); };
$('#quelle-datei').onclick = () => (media ? (state.source = 'media', changed()) : $('#datei').click());
$('#datei').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const url = URL.createObjectURL(f);
  try {
    let el;
    if (f.type.startsWith('video/')) {
      el = document.createElement('video');
      el.muted = true; el.loop = true; el.playsInline = true; el.src = url;
      await new Promise((ok, bad) => { el.onloadeddata = ok; el.onerror = () => bad(new Error('Dieses Video kann der Browser nicht abspielen.')); });
      el.play().catch(() => {});
    } else {
      el = new Image();
      el.src = url;
      await el.decode();
    }
    delete state.artId; state.drift=0;
    setMedia(el, f.name);
    state.source = 'media';
    changed();
  } catch (err) { URL.revokeObjectURL(url); toast(err.message); }
  e.target.value = '';
};
$('#datei-info').ondblclick = () => $('#datei').click();

/** Video auf die Stelle des Loops setzen, die zu phase gehört (für das Rendern Bild für Bild). */
async function seekMedia(el, phase, duration) {
  if (!(el instanceof HTMLVideoElement) || !el.duration) return;
  const t = (phase * duration) % el.duration;
  if (Math.abs(el.currentTime - t) < 1e-3) return;
  await new Promise((ok) => { el.onseeked = ok; el.currentTime = t; });
}

// ---------- Kamera (Display Cam) ----------
for (const f of CAM_FORMATS) $('#cam-format').add(new Option(f.name, f.id));
$('#cam-format').onchange = (e) => { state.cam.format = Number(e.target.value); changed(); };
$('#cam-an').onchange = (e) => { state.cam.on = e.target.checked; changed(); };
$('#cam-raum').oninput = (e) => { state.cam.roomColor = e.target.value; changed(); };
$('#cam-reset').onclick = () => { state.cam = { ...camDefaults(), on: state.cam.on }; changed(); };
chips($('#cam-presets'), CAM_PRESETS, (p) => state.cam.preset === p.id, (p) => { state.cam = applyCamPreset(state.cam, p.id); });
for (const g of CAM_GROUPS) {
  const d = document.createElement('details');
  if (g === 'Bildausschnitt' || g === 'Handkamera') d.open = true;
  d.innerHTML = `<summary>${g}</summary>`;
  for (const p of CAM_PARAMS.filter((x) => x.group === g)) {
    const label = document.createElement('label');
    label.className = 'regler';
    if (p.hint) label.title = p.hint;
    label.innerHTML = `<span>${p.label}</span><input type="range" min="${p.min}" max="${p.max}" step="${p.step}"><output></output>`;
    const input = label.querySelector('input');
    input.dataset.cam = p.key;
    input.oninput = () => { state.cam[p.key] = Number(input.value); changed(); };
    d.append(label);
  }
  $('#cam-regler').append(d);
}

function syncUi() {
  document.querySelectorAll('.karte').forEach((k) => k.setAttribute('aria-pressed', String(k.dataset.look === state.look)));
  document.querySelectorAll('.chip').forEach((c) => c._on && c.setAttribute('aria-pressed', String(c._on())));
  document.querySelectorAll('[data-param]').forEach((inp) => {
    const p = PARAMS.find((x) => x.key === inp.dataset.param);
    inp.value = state.params[p.key];
    inp.nextElementSibling.textContent = p.step >= 1 ? state.params[p.key] : Math.round(state.params[p.key] * 100) / 100;
  });
  syncers.forEach((s) => s());
  document.querySelectorAll('[data-cam]').forEach((inp) => {
    const p = CAM_PARAMS.find((x) => x.key === inp.dataset.cam);
    inp.value = state.cam[p.key];
    inp.nextElementSibling.textContent = p.step >= 1 ? state.cam[p.key] : Math.round(state.cam[p.key] * 100) / 100;
  });
  $('#cam-an').checked = state.cam.on;
  $('#cam-teil').setAttribute('aria-disabled', String(!state.cam.on));
  $('#cam-format').value = String(state.cam.format);
  $('#cam-raum').value = state.cam.roomColor;
  if (state.source === 'media' && !media) state.source = 'look';
  $('#drift-label').hidden = state.source !== 'media' || !(media instanceof HTMLImageElement);
  $('#drift').value=state.drift||0;
  $('#quelle-look').setAttribute('aria-pressed', String(state.source !== 'media'));
  $('#quelle-datei').setAttribute('aria-pressed', String(state.source === 'media'));
  canvas.hidden = !allowedLook(state.look);
  $('#look-gesperrt').hidden = !canvas.hidden;
  document.querySelectorAll('.karte').forEach((k) => { k.disabled = state.source === 'media'; });
  if (document.activeElement !== $('#name')) $('#name').value = state.name;
  if (document.activeElement !== $('#text-inhalt')) $('#text-inhalt').value = state.text.content;
  $('#text-farbe').value = state.text.color;
  $('#breite').value = state.width;
  $('#hoehe').value = state.height;
  $('#fps').value = String(state.fps);
  $('#seed-out').textContent = `#${state.seed}`;
  const n = frameCount(state);
  $('#meta').textContent = `${state.width} × ${state.height} · ${String(state.fps).replace('.', ',')} fps · ${state.duration} s · ${n} Bilder, Bild ${n + 1} ist wieder Bild 1`;
  updateExportInfo();
}

// ---------- Eigene Designs ----------
function designs() {
  try {
    const list = JSON.parse(localStorage.getItem(DESIGNS) ?? '[]');
    if (Array.isArray(list) && list.every(d => typeof d?.name === 'string')) return list;
  } catch { /* Leave unreadable records untouched. */ }
  return null;
}
function saveDesigns(list) {
  try { localStorage.setItem(DESIGNS, JSON.stringify(list)); }
  catch {
    toast('Designliste konnte nicht gespeichert werden. Bitte den Loop-Code kopieren.');
    return false;
  }
  renderDesigns();
  return true;
}
window.addEventListener('storage', event => {
  if (event.key === DESIGNS || event.key === null) renderDesigns();
});
function renderDesigns() {
  const ul = $('#designs');
  ul.innerHTML = '';
  const list = designs();
  $('#design-sichern').disabled = !list;
  if (!list) {
    ul.innerHTML = '<li class="meta">Die Designliste ist nicht lesbar. Die gespeicherten Daten bleiben erhalten.</li>';
    return;
  }
  if (!list.length) ul.innerHTML = '<li class="meta">Noch keine gesicherten Designs.</li>';
  list.forEach((d, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="grow"></span><button class="btn ghost">Laden</button><button class="btn ghost">Entfernen</button>`;
    li.querySelector('.grow').textContent = d.name;
    const [laden, weg] = li.querySelectorAll('button');
    laden.onclick = async () => {
      const design = sanitize(d);
      if (!allowedLook(design.look)) return oeffneLizenz('Dieses Design verwendet einen Pro-Look.');
      state = design; await restoreMedia(state); renderColors(); changed(true); toast(`„${d.name}“ geladen`); };
    weg.onclick = () => {
      const all = designs();
      if (!all || JSON.stringify(all[i]) !== JSON.stringify(d)) return renderDesigns();
      const [removed] = all.splice(i, 1);
      if (!saveDesigns(all)) return;
      toast(`„${removed.name}“ entfernt`, 'Rückgängig', () => {
        const back = designs();
        if (!back || back.some(item => item.name === removed.name)) return renderDesigns();
        back.splice(i, 0, removed);
        saveDesigns(back);
      });
    };
    ul.append(li);
  });
}
$('#design-sichern').onclick = () => {
  const current = designs();
  if (!current) return renderDesigns();
  const all = current.filter(d => d.name !== state.name);
  if (all.length >= 50 && all.length === current.length)
    return toast('50 Designs gespeichert. Bitte zuerst ein Design entfernen oder den Loop-Code kopieren.');
  all.unshift(structuredClone(state));
  if (!saveDesigns(all)) return;
  toast(`„${state.name}“ gesichert`);
};

// ---------- Loop-Code ----------
$('#code-kopieren').onclick = async () => {
  const code = encodeCode(state);
  try { await navigator.clipboard.writeText(code); toast('Loop-Code kopiert'); }
  catch { prompt('Loop-Code', code); }
};
$('#code-einfuegen').onclick = () => {
  $('#code-feld').value = '';
  $('#code-fehler').hidden = true;
  $('#code-dialog').showModal();
};
$('#code-laden').onclick = (e) => {
  try {
    const design = decodeCode($('#code-feld').value);
    if (!allowedLook(design.look)) throw Error('Dieser Code verwendet einen Pro-Look. Free enthält Strom und Verlauf.');
    state = design;
    renderColors();
    changed(true);
    toast(`„${state.name}“ geladen`);
  } catch (err) {
    e.preventDefault();
    $('#code-fehler').textContent = err.message;
    $('#code-fehler').hidden = false;
  }
};

// ---------- Ausgabefenster ----------
let lyricsWindow;
function proZugang(funktion, name) {
  if (!Lizenz.officialPreview() || Lizenz.darfFunktion(funktion)) return true;
  oeffneLizenz(`${name} ist in dieser Vorschau mit Pro verfügbar. Spiele hier deine Lizenzdatei ein.`);
  return false;
}
$('#lyrics').onclick = () => {
  saveDraft();
  if (!lyricsWindow || lyricsWindow.closed) lyricsWindow = window.open('lyrics.html', 'lz-loops-lyrics');
  lyricsWindow?.focus();
};
$('#ausgabe').onclick = () => {
  if (!allowedLook(state.look)) return oeffneLizenz('Dieser Look benötigt Pro. Wähle Strom oder Verlauf.');
  saveDraft();
  window.open('ausgabe.html', 'lz-loops-ausgabe', 'popup,width=960,height=540');
};
LIVE.onmessage = (e) => { if (e.data?.hello) LIVE.postMessage({ state, playing, pausedPhase }); };

// ---------- Ausgeben ----------
async function refreshServer() {
  try {
    const r = await fetch('/api/diag');
    server = r.ok ? await r.json() : null;
  } catch { server = null; }
  $('#lyrics').hidden = !server;
  const box = $('#formate');
  box.querySelectorAll('label').forEach((l) => l.remove());
  const hint = $('#server-hinweis');
  if (!server) {
    hint.hidden = false;
    hint.textContent = 'Videos schreibt die LZ-Loops-App (oder npm run serve). Ohne sie lädt der Browser nur Standbilder herunter.';
  } else if (!server.ffmpeg) {
    hint.hidden = false;
    hint.textContent = 'ffmpeg wurde nicht gefunden. Installiere es (Mac: brew install ffmpeg) und starte den Server neu.';
  } else hint.hidden = true;
  let chosen = ['prores'];
  try {
    const saved = JSON.parse(localStorage.getItem('lz-loops-codecs'));
    if (Array.isArray(saved)) chosen = saved;
  } catch { /* Start with the default if the stored preference is unreadable. */ }
  for (const [key, c] of Object.entries(server?.codecs || {})) {
    const l = document.createElement('label');
    const frei = Lizenz.codecErlaubt(key);
    const ok = c.available && frei;
    l.className = !c.available ? 'aus' : frei ? '' : 'pro-gesperrt';
    const zusatz = !c.available ? ' <small>– dieses ffmpeg kann es nicht schreiben</small>' : frei ? '' : ' <small>– mit Pro</small>';
    l.innerHTML = `<input type="checkbox" value="${key}" ${ok ? '' : 'disabled'} ${ok && chosen.includes(key) ? 'checked' : ''}> ${c.label}${zusatz}`;
    if (c.hint) { const note = l.querySelector('small'); if (note) note.textContent = '– ' + c.hint; }
    if (c.external) { const note = document.createElement('small'); note.textContent = ' – lokal installiertes ffmpeg'; l.append(note); }
    l.querySelector('input').onchange = () => {
      try { localStorage.setItem('lz-loops-codecs', JSON.stringify(selectedCodecs())); }
      catch { toast('Formatauswahl gilt nur für dieses Fenster.'); }
      updateExportInfo();
    };
    box.append(l);
  }
  if (Lizenz.officialPreview() && !Lizenz.pro() && !selectedCodecs().length) {
    const free=box.querySelector('input[value=h264]:not(:disabled)'); if(free) free.checked=true;
  }
  updateExportInfo();
}
function selectedCodecs() { return [...document.querySelectorAll('#formate input:checked')].map((i) => i.value); }

function maxSize() {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return 0;
  const v = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  return Math.min(v[0], v[1], gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
}
const MAX = maxSize();

function updateExportInfo() {
  const n = frameCount(state);
  const v = Number($('#varianten').value);
  const tooBig = state.width > MAX || state.height > MAX;
  const nurPro = !allowedLook(state.look) || !Lizenz.groesseErlaubt(state.width, state.height);
  $('#ausgabe-info').textContent = tooBig
    ? `Diese Grafikkarte rendert höchstens ${MAX} Pixel je Seite.`
    : nurPro
      ? `${state.width} × ${state.height} schreibt LZ Loops Pro. Free schreibt bis 1920 × 1080.`
      : `${v > 1 ? `${v} Loops à ` : ''}${n} Bilder in ${state.width} × ${state.height}. Ziel: ${server?.outDir || 'Downloads'}`;
  if (!allowedLook(state.look)) $('#ausgabe-info').textContent = 'Dieser Look benötigt Pro. In Free kannst du Strom oder Verlauf wählen.';
  else if (free() && !nurPro) $('#ausgabe-info').textContent += ' Free-Exporte enthalten ein LZ-Loops-Wasserzeichen.';
  $('#standbild').disabled = nurPro || (Lizenz.officialPreview() && !server);
  $('#rendern').disabled = !server?.ffmpeg || !selectedCodecs().length || tooBig || nurPro || busy;
}
$('#varianten').onchange = updateExportInfo;

let busy = false;
let cancel = false;
function variantStates() {
  const v = Number($('#varianten').value);
  return Array.from({ length: v }, (_, i) => ({
    ...structuredClone(state),
    seed: (state.seed + i * 137) % 1000,
    name: v > 1 ? `${state.name} V${String(i + 1).padStart(2, '0')}` : state.name,
  }));
}

async function post(url, body, json = true) {
  const r = await fetch(url, { method: 'POST', body: json ? JSON.stringify(body) : body, headers: json ? { 'Content-Type': 'application/json' } : {} });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || (data.errors || []).join('\n') || `Fehler ${r.status}`);
  return data;
}

$('#rendern').onclick = async () => {
  busy = true; cancel = false;
  updateExportInfo();
  $('#fortschritt').hidden = false;
  const codecs = selectedCodecs();
  const list = variantStates();
  const off = document.createElement('canvas');
  const tc = document.createElement('canvas');
  let r;
  try {
    r = new Renderer(off);
    r.setMedia(media);
    if (media instanceof HTMLVideoElement) media.pause();
    for (let vi = 0; vi < list.length && !cancel; vi++) {
      const st = list[vi];
      const w = st.width, h = st.height, n = frameCount(st);
      r.setText(drawText(tc, st.text, w, h, st.colors), textKey(st, w, h));
      const job = await post('/api/export/start', { name: st.name, look: st.look, width: w, height: h, fps: st.fps, frames: n, codecs });
      const bufs = [new Uint8Array(w * h * 4), new Uint8Array(w * h * 4)];
      const gl = r.gl;
      let pending = null;
      const t0 = performance.now();
      try {
        for (let i = 0; i < n; i++) {
          if (cancel) throw new Error('abgebrochen');
          if (st.source === 'media') await seekMedia(media, i / n, st.duration);
          r.draw(st, i / n, w, h, i);
          const buf = bufs[i % 2];
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
          if (pending) await pending;
          pending = post(`/api/export/${job.id}/frame`, buf, false);
          if (i % 4 === 0 || i === n - 1) {
            const done = (vi + (i + 1) / n) / list.length;
            $('#balken').style.width = `${done * 100}%`;
            const rate = (i + 1) / ((performance.now() - t0) / 1000);
            $('#fortschritt-text').textContent = `${st.name}: Bild ${i + 1} von ${n} · ${fmt.format(rate)} Bilder/s`;
          }
        }
        await pending;
      } catch (err) {
        await post(`/api/export/${job.id}/cancel`, {}).catch(() => {});
        throw err;
      }
      const res = await post(`/api/export/${job.id}/finish`, {});
      res.files.forEach(addResult);
    }
    if (!cancel) toast(list.length > 1 ? `${list.length} Loops fertig` : 'Loop fertig');
  } catch (err) {
    if (err.message !== 'abgebrochen') toast(err.message);
    else toast('Rendern abgebrochen');
  } finally {
    r?.gl.getExtension('WEBGL_lose_context')?.loseContext();
    if (media instanceof HTMLVideoElement) media.play().catch(() => {});
    busy = false;
    $('#fortschritt').hidden = true;
    updateExportInfo();
  }
};
$('#abbrechen').onclick = () => { cancel = true; };

function addResult(path) {
  const li = document.createElement('li');
  li.textContent = path.split(/[\\/]/).pop();
  li.title = path;
  $('#ergebnisse').prepend(li);
}

$('#standbild').onclick = async () => {
  const st = state;
  if (!Lizenz.groesseErlaubt(st.width,st.height)) return toast('Standbilder größer als 1920 × 1080 benötigen Pro.');
  if (Lizenz.officialPreview() && !server) return toast('Lokaler Exportserver nicht erreichbar.');
  const off = document.createElement('canvas');
  const r = new Renderer(off, { preserve: true });
  r.setText(drawText(document.createElement('canvas'), st.text, st.width, st.height, st.colors), 'x');
  r.setMedia(media);
  const ph = playing ? currentPhase() : pausedPhase;
  r.draw(st, ph, st.width, st.height, Math.floor(ph * frameCount(st)));
  const blob = await new Promise((res) => off.toBlob(res, 'image/png'));
  r.gl.getExtension('WEBGL_lose_context')?.loseContext();
  if (server) {
    try {
      const res = await post(`/api/still?name=${encodeURIComponent(st.name)}&look=${encodeURIComponent(st.look)}`, blob, false);
      addResult(res.file);
      return toast('Standbild gespeichert');
    } catch (e) { toast(e.message); return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${st.name}_${st.width}x${st.height}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$('#ordner').onclick = () => post('/api/reveal', {}).catch((e) => toast(e.message));

// ---------- Toast ----------
let toastTimer = 0;
function toast(msg, action, fn) {
  const t = $('#toast');
  t.innerHTML = '';
  t.append(msg);
  if (action) {
    const b = document.createElement('button');
    b.className = 'btn ghost';
    b.style.color = 'inherit';
    b.textContent = action;
    b.onclick = () => { t.hidden = true; fn(); };
    t.append(' ', b);
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, action ? 8000 : 3500);
}

// ---------- Tastatur ----------
document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || e.target.closest('input, textarea, select')) return;
  if (e.code === 'Space' && e.target.closest('button,a,summary')) return;
  if (e.code === 'Space') { e.preventDefault(); $('#play').click(); }
});

// Start
await restoreMedia(state);
await document.fonts.load('700 40px "Public Sans"').catch(() => {});
renderColors();
renderDesigns();
syncUi();

// ---------- Lizenz ----------
function zeigeLizenz(meldungText, art) {
  if (Lizenz.officialPreview()) {
    canvas.hidden = !allowedLook(state.look);
    $('#look-gesperrt').hidden = !canvas.hidden;
    updateExportInfo();
  }
  if (Lizenz.officialPreview()) for (const button of document.querySelectorAll('#wall-open, #looks .karte')) {
    const locked = button.dataset.look ? !allowedLook(button.dataset.look) : !Lizenz.darfFunktion('wall');
    button.querySelector('.pro-hinweis')?.remove();
    if (locked) {
      const badge = document.createElement('small');
      badge.className = 'pro-hinweis';
      badge.textContent = 'Pro';
      button.append(badge);
      button.setAttribute('aria-haspopup', 'dialog');
      button.title = 'Pro-Funktion · Lizenz einspielen';
    } else {
      button.removeAttribute('aria-haspopup');
      button.removeAttribute('title');
    }
  }
  const pro = Lizenz.pro();
  const knopf = $('#lizenz');
  knopf.textContent = pro ? 'Pro' : 'Free';
  knopf.dataset.edition = pro ? 'pro' : 'free';
  const stand = $('#lizenz-stand');
  stand.textContent = Lizenz.text();
  stand.dataset.edition = pro ? 'pro' : 'free';
  $('#lizenz-entfernen').hidden = !Lizenz.zustand();
  const vorteile = Lizenz.proVorteile();
  $('#lizenz-vorteile').replaceChildren(...vorteile.map((t) => Object.assign(document.createElement('li'), { textContent: t })));
  $('#lizenz-vorteile-block').hidden = !vorteile.length;
  $('#lizenz-alles-frei').hidden = vorteile.length > 0;
  const m = $('#lizenz-meldung');
  m.hidden = !meldungText;
  m.textContent = meldungText || '';
  m.className = 'melden' + (art ? ' ' + art : '');
}
async function lizenzEinspielen(inhalt) {
  let ergebnis;
  try { ergebnis = await Lizenz.einspielen(inhalt); } catch { return zeigeLizenz('Lokale Lizenzprüfung nicht erreichbar.','fehler'); }
  if (ergebnis.behalten) zeigeLizenz(`Diese Lizenzdatei ist älter als deine eingespielte. Die neuere (Updates bis ${ergebnis.lizenz.updatesBis}) bleibt.`, 'warn');
  else if (ergebnis.gueltig) {
    zeigeLizenz();
    $('#lizenz-dialog').close();
    toast(Lizenz.pro() ? 'LZ Loops Pro ist freigeschaltet' : Lizenz.text(ergebnis));
  } else zeigeLizenz(Lizenz.text(ergebnis), ergebnis.grund === 'updates-abgelaufen' ? 'warn' : 'fehler');
  notifyEdition();
  refreshServer();
}
$('#lizenz-kaufen').href = Lizenz.KAUFEN;
if(Lizenz.officialPreview()) $('#lizenz-kaufen').hidden = true; // Internal preview, never a live checkout.
function oeffneLizenz(hinweis) {
  $('#lizenz-feld').value = '';
  $('#lizenz-datei').value = '';
  zeigeLizenz(hinweis);
  $('#lizenz-dialog').showModal();
}
$('#lizenz').onclick = () => oeffneLizenz();
if (Lizenz.officialPreview()) {
  if (location.hash === '#lizenz') oeffneLizenz();
  window.addEventListener('message', event => {
    if (event.origin === location.origin && lyricsWindow && event.source === lyricsWindow && event.data === 'lz-open-license')
      oeffneLizenz();
  });
}
$('#lizenz-dialog').addEventListener('close', () => {
  $('#lizenz-feld').value = '';
  $('#lizenz-datei').value = '';
});
$('#lizenz-datei').onchange = async (e) => {
  const datei = e.target.files?.[0];
  if (datei) await lizenzEinspielen(await datei.text());
};
$('#lizenz-einspielen').onclick = async () => {
  const inhalt = $('#lizenz-feld').value.trim();
  if (!inhalt) return zeigeLizenz('Lizenzdatei wählen oder den Text der Lizenz einfügen.', 'warn');
  await lizenzEinspielen(inhalt);
};
$('#lizenz-entfernen').onclick = async () => {
  try { await Lizenz.removeOfficial(); } catch { return zeigeLizenz('Lokale Lizenzprüfung nicht erreichbar.','fehler'); }
  zeigeLizenz();
  refreshServer();
  notifyEdition();
  toast('Lizenz entfernt. LZ Loops läuft als Free.');
};
(Lizenz.officialPreview() ? Lizenz.syncOfficial() : Lizenz.ladeGespeicherte()).then(()=>zeigeLizenz()).catch(()=>zeigeLizenz('Lokale Lizenzprüfung nicht erreichbar.','fehler')).finally(refreshServer);
queueThumbs();
requestAnimationFrame(frame);
