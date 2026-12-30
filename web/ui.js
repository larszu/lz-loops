// One control per action. Compact layouts move the secondary toolbar into
// the browser's top layer, retaining focus handling, shortcuts and listeners.
import { setupUpdates } from './updates.js';
const $ = (selector) => document.querySelector(selector);
const paths = {
  close: 'M6 6l12 12M18 6L6 18',
  look: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  finish: 'M4 7h10m4 0h2M4 17h2m4 0h10M14 4v6M10 14v6',
  farbe: 'M12 3a9 9 0 1 0 0 18c4 0-2-6 4-6h1a5 5 0 0 0 4-5c0-4-5-7-9-7ZM7 11h.5M10 7h.5M15 8h.5',
  bewegung: 'M3 12h4l3-9 4 18 3-9h4',
  text: 'M4 7V4h16v3M12 4v16m-4 0h8',
  kamera: 'M3 6h12v12H3zM15 10l6-4v12l-6-4',
  bildschirm: 'M3 4h18v13H3zM12 17v3m-4 0h8',
  ausgeben: 'M12 15V3m-5 5 5-5 5 5M4 14v6h16v-6',
  live: 'M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M6 6a9 9 0 0 0 0 12M18 6a9 9 0 0 1 0 12',
  save: 'M4 3h12l4 4v14H4zM8 3v6h8V3M8 21v-7h8v7',
  more: 'M5 12h.6m6.1 0h.6m6.1 0h.6',
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('glyph');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}

function prepareDialog(dialog) {
  const box = dialog.querySelector('form') || dialog;
  const title = box.querySelector('h2');
  title.id ||= dialog.id + '-title';
  dialog.setAttribute('aria-labelledby', title.id);
  const header = box.querySelector('header') || document.createElement('header');
  const close = box.querySelector('[data-close]') || document.createElement('button');
  if (!close.hasAttribute('data-close')) close.onclick = () => dialog.close('');
  close.type = 'button';
  close.className = 'close-control';
  close.title = 'Schließen (Esc)';
  close.setAttribute('aria-label', 'Schließen');
  close.replaceChildren(icon('close'));
  header.className = 'dialog-head';
  header.append(title, close);
  const footer = box.querySelector('.dialog-aktionen,footer');
  header.remove();
  footer?.remove();
  const body = document.createElement('div');
  body.className = 'dialog-content';
  body.append(...box.childNodes);
  box.append(header, body);
  if (footer?.children.length) box.append(footer);
  dialog.addEventListener('beforetoggle', (e) => {
    if (e.newState === 'open') body.scrollTop = 0;
  });
}
const updates = setupUpdates();
for (const dialog of document.querySelectorAll('dialog')) prepareDialog(dialog);

function compactTools(toolbar, items, label, query) {
  const toggle = document.createElement('button');
  toggle.className = 'btn tools-toggle';
  toggle.append(icon('more'), label);
  const tools = document.createElement('div');
  tools.className = 'tools';
  tools.setAttribute('role', 'group');
  tools.setAttribute('aria-label', label);
  toolbar.append(toggle, tools);
  tools.append(...items);
  const mq = matchMedia(query);
  function sync() {
    toggle.hidden = !mq.matches;
    if (mq.matches) {
      tools.popover = 'auto';
      toggle.popoverTargetElement = tools;
    } else {
      tools.removeAttribute('popover');
      toggle.popoverTargetElement = null;
    }
  }
  mq.addEventListener('change', sync);
  sync();
  tools.addEventListener(
    'click',
    (e) => {
      if (tools.matches(':popover-open') && e.target.closest('button,a') && !e.target.closest('.segment'))
        tools.hidePopover();
    },
    true,
  );
}
const lyrics = document.body.classList.contains('lyrics');
const bar = $('.kopf-aktionen');
if (lyrics) {
  bar.insertBefore($('#bLive'), $('#bExport'));
  compactTools(
    $('.ly-tlbar'),
    [$('#bYtAudio'), $('#bAddText'), $('#bAddBg'), $('#bLoop')],
    'Hinzufügen',
    '(max-width: 1330px)',
  );
}
compactTools(
  bar,
  lyrics
    ? [$('#bNew'), $('#bOpen'), $('.kopf-aktionen a'), $('#bSys'), $('#conn'), $('.segment')]
    : [$('#code-kopieren'), $('#code-einfuegen'), $('#lizenz'), updates, $('.segment')].filter(Boolean),
  'Mehr',
  updates ? '(max-width: 1330px)' : '(max-width: 1150px)',
);
for (const button of document.querySelectorAll('[data-step]')) {
  button.prepend(icon(button.dataset.step));
  button.setAttribute('aria-pressed', String(button.classList.contains('aktiv')));
}
for (const [id, name] of Object.entries({
  bLive: 'live',
  bExport: 'ausgeben',
  bSave: 'save',
  'wall-open': 'bildschirm',
  lyrics: 'text',
})) {
  $('#' + id)?.prepend(icon(name));
}
