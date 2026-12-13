import { timeLines, joinLive, srt } from './timing.mjs';
const $ = (s) => document.querySelector(s);
function download(rows, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([srt(rows)], { type: 'text/plain;charset=utf-8' }));
  link.download = name + '.srt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
export function setupSpeech({ project, selected, api, postJSON, runJob, apply, seek, pause }) {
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
          fps: project().fps,
          duration: Math.max(project().duration, audio.duration || 0),
          lead: Math.max(-2, Math.min(2, +$('#timing-lead').value / 1000)),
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
      p.layers.find((l) => l.id === (source.value === 'queue' ? p.queueLayer : selected()) && l.type === 'text') ||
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
  input.oninput = update;
  $('#timing-close').onclick = () => d.close();
  d.onclose = stop;
  $('#timing-srt').onclick = () => download(rows, project().name);
  $('#timing-use').onclick = () => {
    stop();
    apply(rows, target);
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
  setupLive(api, pause);
}

function setupLive(api, pause) {
  const d = $('#dLive'),
    btn = $('#live-start'),
    devices = $('#live-device'),
    meter = $('#live-meter'),
    status = $('#live-status'),
    lang = $('#live-lang');
  const ch = new BroadcastChannel('lz-captions');
  let session,
    transcript = [],
    subtitle = '',
    clearTimer,
    popup;
  lang.innerHTML = $('#timing-lang').innerHTML;
  lang.value = 'de';
  const send = () => ch.postMessage({ text: subtitle, overlay: $('#live-overlay').checked });
  ch.onmessage = ({ data }) => {
    if (data.hello) send();
  };
  $('#live-overlay').onchange = send;
  function show(text) {
    clearTimeout(clearTimer);
    subtitle = text;
    $('#live-text').textContent = text || '…';
    send();
    if (text) clearTimer = setTimeout(() => show(''), 5500);
  }
  async function devicesList() {
    const items = await navigator.mediaDevices.enumerateDevices(),
      prev = devices.value;
    devices.replaceChildren(new Option('Standardmikrofon', ''));
    for (const dev of items)
      if (dev.kind === 'audioinput' && dev.deviceId && dev.deviceId !== 'default')
        devices.add(new Option(dev.label || 'Eingang ' + devices.length, dev.deviceId));
    devices.value = prev;
  }
  $('#bLive').onclick = () => {
    pause();
    d.showModal();
    devicesList().catch(() => {
      status.textContent = 'Keine Audioeingänge verfügbar.';
    });
  };
  $('#live-window').onclick = () => {
    popup = window.open('captions.html', 'lz-captions', 'popup,width=960,height=540');
    popup?.focus();
  };
  $('#live-save').onclick = () => download(transcript, 'Live-Untertitel');
  $('#live-close').onclick = () => d.close();
  d.onclose = () => {
    stop();
    popup?.close();
  };
  function stop() {
    const s = session;
    session = null;
    s?.controller.abort();
    s?.stream?.getTracks().forEach((t) => t.stop());
    s?.ctx?.close();
    show('');
    meter.value = 0;
    btn.textContent = 'Starten';
    devices.disabled = lang.disabled = false;
    status.textContent = 'Mikrofon aus.';
  }
  window.addEventListener('pagehide', stop);
  async function flush(s) {
    if (session !== s || s.busy || s.frames.length < 20) return;
    const batch = s.frames.splice(0, 65),
      start = s.cursor / 10;
    s.cursor += batch.length;
    const end = s.cursor / 10;
    const previous = s.overlap;
    s.overlap = batch.slice(-6);
    if (!batch.some((f) => f.level > 0.009)) {
      s.previous = '';
      return;
    }
    s.busy = true;
    const parts = [...previous, ...batch];
    const pcm = new Int16Array(parts.length * 1600);
    parts.forEach(({ samples }, i) => {
      for (let k = 0; k < samples.length; k++)
        pcm[i * 1600 + k] = Math.round(32767 * Math.max(-1, Math.min(1, samples[k])));
    });
    try {
      const data = await api('/live?lang=' + lang.value, {
        method: 'POST',
        body: pcm,
        signal: s.controller.signal,
      });
      if (session !== s) return;
      const text = data.words.map((w) => w.text).join(' ');
      const next = joinLive(s.previous, text);
      s.previous = text;
      if (next) {
        transcript.push({ text: next, start, end });
        show(next);
        $('#live-save').disabled = false;
      }
      status.textContent =
        'Mikrofon aktiv · ' +
        transcript.length +
        ' Einblendungen · ' +
        (s.frames.length / 10).toFixed(1) +
        ' s im Puffer';
    } catch (e) {
      if (session === s) {
        stop();
        status.textContent = e.message;
      }
    } finally {
      s.busy = false;
      if (session === s && s.frames.length >= 26) flush(s);
    }
  }
  btn.onclick = async () => {
    if (session) return stop();
    const s = (session = {
      frames: [],
      overlap: [],
      cursor: 0,
      previous: '',
      busy: false,
      controller: new AbortController(),
    });
    btn.textContent = 'Stoppen';
    devices.disabled = lang.disabled = true;
    status.textContent = 'Audioeingang wird geöffnet …';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, ...(devices.value ? { deviceId: { exact: devices.value } } : {}) },
      });
      if (session !== s) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      s.stream = stream;
      devicesList().catch(() => {});
      s.ctx = new AudioContext({ sampleRate: 16000 });
      await s.ctx.audioWorklet.addModule('capture.js');
      if (session !== s) return;
      s.node = new AudioWorkletNode(s.ctx, 'caption-input');
      s.node.port.onmessage = ({ data }) => {
        if (session !== s) return;
        const level = Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length);
        meter.value = Math.min(1, level * 8);
        s.frames.push({ samples: data, level });
        if (s.frames.length > 90) {
          s.frames.shift();
          s.cursor++;
          status.textContent = 'Erkennung zu langsam. Kleineres Modell wählen.';
        }
        if (s.frames.length >= 26 || (level < 0.004 && s.frames.length >= 20)) flush(s);
      };
      transcript = [];
      $('#live-save').disabled = true;
      s.ctx.createMediaStreamSource(stream).connect(s.node).connect(s.ctx.destination);
      stream.getAudioTracks()[0].onended = () => {
        if (session === s) stop();
      };
      await s.ctx.resume();
      if (session === s) status.textContent = 'Mikrofon aktiv · Sprache wird lokal erkannt.';
    } catch (e) {
      if (session === s) {
        stop();
        status.textContent = 'Mikrofon konnte nicht gestartet werden. ' + e.message;
      }
    }
  };
}
