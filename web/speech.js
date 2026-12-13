import { leadLabel } from './anticipation.mjs';
import { setupLive } from './live.js';
import { timeLines, srt } from './timing.mjs';
const $ = (s) => document.querySelector(s);
function download(rows, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([srt(rows)], { type: 'text/plain;charset=utf-8' }));
  link.download = name + '.srt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
export function setupSpeech({
  project,
  selected,
  api,
  postJSON,
  runJob,
  apply,
  seek,
  pause,
  renderClip,
  position,
  saveLines,
  saveLead,
  reference,
}) {
  const d = $('#dTiming'),
    source = $('#timing-source'),
    input = $('#timing-lines'),
    lang = $('#timing-lang'),
    status = $('#timing-status');
  const results = $('#timing-results'),
    run = $('#timing-run');
  let words = [],
    rows = [],
    cacheKey = '',
    target,
    playing = false,
    stopPreview;
  const audio = $('#audio');
  function stop() {
    clearTimeout(stopPreview);
    if (playing) audio.pause();
    playing = false;
  }
  function preview(row) {
    stop();
    seek(row.start);
    playing = true;
    audio
      .play()
      .then(() => {
        stopPreview = setTimeout(stop, (row.end - row.start) * 1000);
      })
      .catch(() => {
        status.textContent = 'Audio nicht abspielbar.';
      });
  }
  function update() {
    stop();
    rows = [];
    results.replaceChildren();
    status.textContent = '';
    if (words.length && cacheKey === project().audio?.id + lang.value) {
      const lines =
        source.value === 'auto'
          ? []
          : input.value
              .split(/\r?\n/)
              .map((s) => s.trim())
              .filter(Boolean);
      try {
        if (!lines.length && source.value !== 'auto') throw Error('Eine Zeile pro Einblendung eingeben.');
        rows = timeLines(words, lines, {
          sing: $('#timing-mode').value === 'sing',
          fps: project().fps,
          duration: Math.max(project().duration, audio.duration || 0),
          lead: Math.max(-2, Math.min(4, +$('#timing-lead').value / 1000)),
          tail: Math.max(0, Math.min(3, +$('#timing-tail').value / 1000)),
          max: Math.max(10, Math.min(100, +$('#timing-max').value)),
        });
        const n = rows.filter((r) => r.review).length;
        status.textContent =
          rows.length +
          ' Einblendungen · ' +
          (n ? n + ' unsichere Zuordnungen · ' : '') +
          'Zum Anhören eine Zeile auswählen.';
        for (const row of rows) {
          const li = document.createElement('li'),
            b = document.createElement('button');
          b.className = 'btn' + (row.review ? ' review' : '');
          b.onclick = () => preview(row);
          b.textContent =
            (row.section ? row.section + ' · ' : '') +
            (row.review ? 'Prüfen · ' : '') +
            row.start.toFixed(2) +
            ' – ' +
            row.end.toFixed(2) +
            ' s   ' +
            row.text;
          li.append(b);
          results.append(li);
        }
      } catch (e) {
        status.textContent = e.message;
      }
    }
    $('#timing-use').disabled = $('#timing-srt').disabled = !rows.length;
  }
  source.onchange = () => {
    const p = project(),
      layer = p.layers.find((l) => l.id === source.value);
    target =
      layer ||
      p.layers.find(
        (l) => l.id === (source.value === 'queue' ? p.queueLayer : selected()) && l.type === 'text',
      ) ||
      p.layers.find((l) => l.type === 'text');
    input.hidden = source.value === 'auto';
    $('#timing-max').parentElement.hidden = !input.hidden;
    input.value = layer
      ? [...layer.clips]
          .sort((a, b) => a.start - b.start)
          .map((c) => c.text)
          .join('\n')
      : source.value === 'queue'
        ? p.queue.join('\n')
        : '';
    update();
  };
  $('#bTiming').onclick = () => {
    pause();
    const p = project();
    source.replaceChildren(new Option('Aus Audio transkribieren', 'auto'));
    if (p.queue.length) source.add(new Option('Warteschlange', 'queue'));
    for (const l of p.layers)
      if (l.type === 'text' && l.clips.length) source.add(new Option(l.name + ' · vorhandener Text', l.id));
    source.add(new Option('Text einfügen', 'custom'));
    if (p.queue.length) source.value = 'queue';
    source.onchange();
    d.showModal();
    if (!p.audio?.id) status.textContent = 'Zuerst Audio laden und warten, bis es gespeichert ist.';
  };
  for (const field of [input, lang, $('#timing-lead'), $('#timing-tail'), $('#timing-max')])
    field.onchange = update;
  const showLead = () => {
    $('#timing-lead-label').textContent = leadLabel(+$('#timing-lead').value);
  };
  $('#timing-lead').oninput = () => {
    showLead();
    update();
  };
  $('#timing-mode').onchange = () => {
    const sing = $('#timing-mode').value === 'sing';
    $('#timing-lead').value = sing ? 600 : 120;
    $('#timing-max').value = sing ? 46 : 32;
    showLead();
    update();
  };
  input.oninput = update;
  $('#timing-close').onclick = () => d.close();
  d.onclose = stop;
  $('#timing-srt').onclick = () => download(rows, project().name);
  $('#timing-use').onclick = () => {
    stop();
    apply(rows, target, $('#timing-mode').value === 'sing', +$('#timing-lead').value);
    d.close();
  };
  run.onclick = async () => {
    stop();
    const id = project().audio?.id;
    if (!id) {
      status.textContent = 'Bitte zuerst eine Audiodatei laden.';
      return;
    }
    const current = id + lang.value;
    run.disabled = lang.disabled = true;
    status.textContent = 'Analyse startet …';
    try {
      const { job } = await postJSON('/transcribe', { id, lang: lang.value });
      const data = await runJob(job, (text) => {
        if (d.open) status.textContent = text;
      });
      cacheKey = current;
      words = data.result.words;
      if (d.open) {
        update();
        if (!words.length) status.textContent = 'Keine Sprache erkannt.';
      }
    } catch (e) {
      status.textContent = e.message;
    } finally {
      run.disabled = lang.disabled = false;
    }
  };
  setupLive({
    api,
    pause,
    project,
    selected,
    renderClip,
    position,
    saveLines,
    saveLead,
    reference,
    download,
  });
}
