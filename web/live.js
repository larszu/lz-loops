import { createScroller, ease, scrollAt, scrollStyle, views } from './scroll-lyrics.mjs';
import { predictor, setLead, leadLabel } from './anticipation.mjs';
import { makeFollower, lineAt, ltcPosition, referenceLanguage } from './follow.mjs';
import { LtcReader } from './ltc.mjs';
import { joinLive } from './timing.mjs';
import { secToTc, tcToSec, TC_PATTERN, fpsInfo } from './lyrics-core.mjs';
import { TEXT_STYLE } from './song.mjs';
import { createBus } from './keyfill.js';

const $ = (s) => document.querySelector(s);
export function setupLive({
  api,
  pause,
  project,
  selected,
  position,
  renderClip,
  saveLines,
  saveLead,
  reference,
  download,
}) {
  const dialog = $('#dLive'),
    mode = $('#live-mode'),
    source = $('#live-source'),
    mic = $('#live-device'),
    lang = $('#live-lang'),
    channel = $('#live-channel'),
    model = $('#live-model'),
    meter = $('#live-meter'),
    custom = $('#live-custom'),
    jump = $('#live-jump'),
    clock = $('#live-clock'),
    status = $('#live-status'),
    btn = $('#live-start'),
    save = $('#live-save'),
    audio = $('#audio');
  const bus = createBus(api);
  const view = $('#live-view');
  for (const [value, name] of views) view.add(new Option(name, value));
  const scroller = createScroller(renderClip);
  let animation, liveCtx, focus = -1;
  function liveStyle() {
    const style = scrollStyle(layer?.style || {});
    if (view.value) style.lyricsView = view.value;
    return style;
  }
  function paint(row, i) {
    cancelAnimationFrame(animation);
    if (!row?.text) {
      focus = -1;
      return bus.show(null);
    }
    if (!liveCtx) {
      const canvas = document.createElement('canvas');
      canvas.width = 1920;
      canvas.height = 1080;
      liveCtx = canvas.getContext('2d');
    }
    const style = liveStyle();
    if (i < 0 || style.lyricsView === 'single') {
      focus = -1;
      liveCtx.clearRect(0, 0, 1920, 1080);
      renderClip(liveCtx, 1920, 1080, layer || fallback, row, 0);
      return bus.show(liveCtx);
    }

    // Bei spontanen Einsätzen ab der gerade sichtbaren Position weiterfahren.
    // Große Sprünge direkt zeigen, ohne die halbe Strophe durchlaufen zu lassen.
    const from = focus >= 0 && Math.abs(focus - i) <= 3 ? focus : i;
    const start = performance.now();
    const track = layer || { type: 'text', style: TEXT_STYLE };
    function frame(now) {
      const progress = style.scrollMs && from !== i ? ease((now - start) / style.scrollMs) : 1;
      focus = from + (i - from) * progress;
      liveCtx.clearRect(0, 0, 1920, 1080);
      liveCtx.globalAlpha = (track.opacity ?? 100) / 100;
      scroller.draw(liveCtx, track, { rows, position: focus, style });
      liveCtx.globalAlpha = 1;
      bus.show(liveCtx);
      if (progress < 1) animation = requestAnimationFrame(frame);
    }
    frame(start);
  }
  view.onchange = () => {
    if (index >= 0) paint(rows[index], index);
  };
  const advance = $('#advance'),
    prediction = $('#prediction'),
    useRef = $('#use-reference');
  let shifted = [];
  function updateLead() {
    const ms = +advance.value;
    $('#advance-label').textContent = leadLabel(ms);
    const copy = { leadMs: layer?.leadMs || 0, clips: rows.map((c) => ({ ...c })) };
    if (layer) setLead(copy, ms, project().fps);
    shifted = copy.clips;
    prediction.textContent =
      mode.value === 'follow' && ms ? 'Lernt das Tempo und schätzt die nächste Zeile.' : '';
  }
  advance.oninput = () => {
    updateLead();
    if (session && mode.value === 'follow' && session.suggested >= 0 && !+advance.value) {
      show(session.ml.confirmed ?? -1);
      session.suggested = -1;
    }
  };
  advance.onchange = () => saveLead(mode.value, +advance.value);
  let session,
    rows = [],
    layer,
    index = -1,
    log = [],
    last = '',
    clearTimer;
  const fallback = { type: 'text', style: { ...TEXT_STYLE, y: 82, size: 6 } };
  const say = (t) => (status.textContent = t);
  lang.innerHTML = $('#timing-lang').innerHTML;
  lang.value = 'auto';
  function controls(running) {
    for (const el of [mode, source, mic, lang, channel, model, custom, clock, useRef]) el.disabled = running;
    btn.textContent = running ? 'Stoppen' : 'Starten';
  }
  function show(i, freeText = '') {
    // Only free-caption mode may pass speech recognition text to the renderer or transcript.
    const row = mode.value === 'free' ? { text: freeText } : rows[i];
    const text = row?.text || '';
    if (i === index && last === text) return;
    if (session) {
      const sec = (performance.now() - session.epoch) / 1000;
      if (log.length && last) log.at(-1).end = sec;
      if (text) {
        log.push({ start: sec, end: sec, text });
        save.disabled = false;
      }
    }
    last = text;
    index = i;
    jump.value = String(i);
    $('#live-text').textContent = text || '…';
    paint(row, i);
  }
  function resetRows() {
    const p = project(),
      free = mode.value === 'free',
      typed = source.value === 'custom';
    show(-1);
    layer = free ? null : p.layers.find((l) => l.type === 'text' && l.id === source.value);
    const lines = typed ? custom.value.split(/\r?\n/) : source.value === 'queue' ? p.queue : [];
    rows = free
      ? []
      : layer
        ? [...layer.clips].sort((a, b) => a.start - b.start).filter((c) => c.text?.trim())
        : lines.map((text) => ({ text: text.trim() })).filter((c) => c.text);
    const follow = mode.value === 'follow';
    $('#advance-panel').hidden = free;
    $('#advance-name').textContent = follow ? 'Live-Vorlauf' : 'Timecode-Vorlauf';
    $('#ref-option').hidden = !(follow && layer && p.audio);
    advance.value = p.liveLead?.[mode.value] ?? (follow ? 1000 : Math.max(0, layer?.leadMs || 0));
    updateLead();
    custom.hidden = !typed || free;
    jump.replaceChildren(new Option('Direkt zu einer Zeile …', '-1'));
    rows.forEach((r, i) =>
      jump.add(new Option(i + 1 + ' · ' + (r.section ? r.section + ' · ' : '') + r.text, i)),
    );
    jump.parentElement.hidden = free;
    say(
      free
        ? 'Freie Erkennung aktivierbar.'
        : rows.length
          ? rows.length + ' Originalzeilen bereit.'
          : 'Bitte zuerst Songtext hinterlegen.',
    );
  }
  function configure() {
    const p = project(),
      follow = mode.value === 'follow',
      free = mode.value === 'free',
      internal = mode.value === 'clock',
      ltc = mode.value === 'ltc';
    const keep = source.value;
    source.replaceChildren();
    const options = p.layers
      .filter((l) => l.type === 'text' && l.clips.length)
      .sort((a, b) => Number(b.visible) - Number(a.visible));
    for (const l of options)
      source.add(new Option(l.name + ' · ' + l.clips.length + (l.visible ? '' : ' (ausgeblendet)'), l.id));
    if (follow) {
      if (p.queue.length) source.add(new Option('Warteschlange', 'queue'));
      source.add(new Option('Originaltext eingeben', 'custom'));
    }
    const preferred = options.find((l) => l.visible && l.id === selected())?.id;
    if ([...source.options].some((o) => o.value === keep)) source.value = keep;
    else if (preferred) source.value = preferred;
    $('#live-source-label').hidden = $('#live-view-label').hidden = free;
    $('#live-mic-label').hidden = $('#live-channel-label').hidden = meter.hidden = internal;
    $('#live-language-label').hidden = $('#live-model-label').hidden = internal || ltc;
    $('#live-clock-label').hidden = !internal;
    $('#live-help').textContent = follow
      ? 'Die Erkennung sucht im ganzen Song, auch rückwärts. Nur hinterlegte Zeilen erscheinen. Bei Unsicherheit bleibt die Ausgabe kurz stehen. Die Erkennung braucht einige Sekunden.'
      : free
        ? 'Whisper gibt den erkannten Wortlaut direkt aus. Der Eingang öffnet sich erst beim Start.'
        : internal
          ? 'Start an der gewählten Projektzeit. Mit Projektaudio, falls vorhanden. Die Zeilenauswahl springt im Song.'
          : 'LTC über einen eigenen Audiokanal. Projektstart ' +
            p.startTc +
            ' bei ' +
            p.tcRate +
            ' fps. Bei Signalverlust wird die Ausgabe schwarz.';
    resetRows();
  }
  mode.onchange = configure;
  source.onchange = resetRows;
  custom.oninput = resetRows;
  custom.onchange = () => saveLines(custom.value);
  async function devices() {
    const list = await navigator.mediaDevices.enumerateDevices(),
      prev = mic.value;
    mic.replaceChildren(new Option('Standardmikrofon', ''));
    for (const d of list)
      if (d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default')
        mic.add(new Option(d.label || 'Eingang ' + mic.length, d.deviceId));
    if ([...mic.options].some((o) => o.value === prev)) mic.value = prev;
  }
  $('#bLive').onclick = () => {
    pause();
    const p = project();
    source.replaceChildren();
    custom.value = p.liveLines || '';
    clock.value = secToTc(position(), p.startTc, p.tcRate);
    mode.value = 'follow';
    view.value = '';
    configure();
    dialog.showModal();
    devices().catch(() => say('Eingänge nicht verfügbar.'));
    bus.scan();
  };
  function manual(i) {
    if (i < 0 || i >= rows.length) return;
    if (mode.value !== 'ltc') clearTimeout(clearTimer);
    bus.resetTest();
    if (session) {
      session.generation++;
      session.ml.reset();
      session.suggested = -1;
      session.follow.set(i);
      session.frames = [];
      session.overlap = [];
      session.manualUntil = performance.now() + 1200;
    }
    if (mode.value === 'clock') {
      const p = project(),
        sec = shifted[i].start;
      clock.value = secToTc(sec, p.startTc, p.tcRate);
      if (session) {
        session.origin = performance.now() - sec * 1000;
        if (session.useAudio) audio.currentTime = sec;
      }
    }
    show(i);
    say('Manuell · Zeile ' + (i + 1));
    if (session && mode.value === 'ltc') {
      clearTimeout(clearTimer);
      clearTimer = setTimeout(() => show(-1), 1500);
    }
  }
  jump.onchange = () => manual(+jump.value);
  $('#live-prev').onclick = () => manual(Math.max(0, index - 1));
  $('#live-next').onclick = () => manual(index + 1);
  $('#live-clear').onclick = () => {
    if (mode.value !== 'ltc') clearTimeout(clearTimer);
    bus.resetTest();
    if (session) {
      session.generation++;
      session.ml.reset();
      session.suggested = -1;
      session.frames = [];
      session.overlap = [];
      session.manualUntil = performance.now() + 1500;
    }
    show(-1);
    say('Ausgeblendet.');
  };
  save.onclick = () => {
    if (session && last && log.length) log.at(-1).end = (performance.now() - session.epoch) / 1000;
    download(
      log.filter((r) => r.end > r.start),
      'Live-Ausgabe',
    );
  };
  $('#live-close').onclick = () => dialog.close();
  function stop(message = 'Gestoppt.') {
    const s = session;
    clearTimeout(clearTimer);
    show(-1);
    session = null;
    if (s) {
      clearInterval(s.timer);
      s.controller.abort();
      s.stream?.getTracks().forEach((t) => t.stop());
      s.ctx?.close().catch(() => {});
      if (s.useAudio) {
        audio.pause();
        audio.currentTime = position();
      }
    }
    meter.value = 0;
    controls(false);
    say(message);
  }
  dialog.onclose = () => {
    stop();
    bus.close();
    scroller.clear();
    liveCtx = null;
  };
  window.addEventListener('pagehide', () => stop(), { capture: true });
  function timed(s, sec, tc) {
    if (performance.now() < s.manualUntil) return;
    const style = liveStyle();
    const i = style.lyricsView === 'single' ? lineAt(shifted, sec) : (scrollAt(shifted, sec, style)?.index ?? -1);
    show(i);
    say(tc + ' · ' + (i < 0 ? 'Pause' : 'Zeile ' + (i + 1) + ' / ' + rows.length));
  }
  async function startClock(s) {
    const p = project();
    const [h, m, ss, f] = clock.value.split(/[:;.]/).map(Number);
    const sec = tcToSec(clock.value, p.startTc, p.tcRate);
    if (
      !TC_PATTERN.test(clock.value) ||
      h >= 24 ||
      m >= 60 ||
      ss >= 60 ||
      f >= fpsInfo(p.tcRate).nom ||
      sec < 0 ||
      sec >= p.duration
    )
      throw Error('Start-Timecode außerhalb des Projekts. Beginn ' + p.startTc);
    s.origin = performance.now() - sec * 1000;
    s.useAudio = !!audio.src;
    if (s.useAudio) {
      audio.currentTime = sec;
      await audio.play();
    }
    if (session !== s) return;
    s.timer = setInterval(() => {
      const at = s.useAudio ? audio.currentTime : (performance.now() - s.origin) / 1000;
      if (at >= p.duration || (s.useAudio && audio.ended)) return stop('Projektende.');
      timed(s, at, secToTc(at, p.startTc, p.tcRate));
    }, 15);
  }
  function consumeLtc(s, data) {
    const before = s.reader.count;
    s.reader.process(data);
    if (before === s.reader.count) return;
    const pos = ltcPosition(s.reader.latest(), project());
    if (!pos) {
      show(-1);
      say('Timecode-Rate und Drop-Frame im Projekt prüfen.');
      return;
    }
    clearTimeout(clearTimer);
    clearTimer = setTimeout(() => {
      if (session === s) {
        show(-1);
        say('LTC-Signal verloren.');
      }
    }, 300);
    timed(s, pos.sec, pos.tc);
  }
  async function recognize(s) {
    const follow = mode.value === 'follow',
      min = follow ? 14 : 23;
    if (s.busy || session !== s || s.frames.length < min) return;
    const gen = s.generation;
    const fresh = s.frames.splice(0),
      parts = [...s.overlap, ...fresh].slice(-44);
    s.overlap = parts.slice(follow ? -23 : -6);
    if (!fresh.some((f) => f.level > 0.006)) {
      s.previous = '';
      s.overlap = [];
      return;
    }
    s.busy = true;
    const pcm = new Int16Array(parts.length * 1600);
    parts.forEach(({ samples }, i) => {
      for (let k = 0; k < samples.length; k++)
        pcm[i * 1600 + k] = Math.round(32767 * Math.max(-1, Math.min(1, samples[k])));
    });
    try {
      const result = await api('/live?lang=' + s.language + '&quality=' + model.value, {
        method: 'POST',
        body: pcm,
        signal: s.controller.signal,
      });
      if (session !== s || s.generation !== gen || performance.now() < s.manualUntil) return;
      const raw = result.words.map((w) => w.text).join(' ');
      if (follow) {
        const hit = s.follow.match(raw);
        if (!hit) {
          say('Kein eindeutiger Treffer · höre weiter …');
          return;
        }
        if (hit.index === s.ml.confirmed && s.suggested >= 0) return;
        s.ml.observe(hit.index, s.ml.locate(hit.index, raw, fresh.at(-1).at, parts.length * 0.1));
        s.suggested = -1;
        prediction.textContent = +advance.value ? 'Tempo · ' + s.ml.count + ' gelernte Wechsel' : '';
        show(hit.index);
        say((hit.row.section || 'Originaltext') + ' · Zeile ' + (hit.index + 1) + ' / ' + rows.length);
      } else {
        const next = joinLive(s.previous, raw);
        s.previous = raw;
        if (!next) return;
        show(-1, next);
        say('Freie Live-Untertitel · Mikrofon aktiv');
      }
      clearTimeout(clearTimer);
      clearTimer = setTimeout(
        () => {
          s.ml.reset();
          s.suggested = -1;
          show(-1);
        },
        follow ? 7500 : 5500,
      );
    } catch (e) {
      if (session === s && gen === s.generation) stop(e.message);
    } finally {
      s.busy = false;
      if (session === s && s.frames.length >= min) recognize(s);
    }
  }
  async function startInput(s) {
    const ltc = mode.value === 'ltc',
      right = channel.value === '1';
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        autoGainControl: false,
        noiseSuppression: false,
        channelCount: { ideal: 2 },
        ...(mic.value ? { deviceId: { exact: mic.value } } : {}),
      },
    });
    if (session !== s) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    s.stream = stream;
    const track = stream.getAudioTracks()[0];
    if (right && track.getSettings().channelCount === 1)
      throw Error('Mono-Eingang. Bitte Links / Mono auswählen.');
    track.onended = () => {
      if (session === s) stop('Audioquelle getrennt.');
    };
    devices().catch(() => {});
    s.ctx = new AudioContext({ sampleRate: ltc ? 48000 : 16000 });
    if (ltc) s.reader = new LtcReader(s.ctx.sampleRate);
    await s.ctx.audioWorklet.addModule('capture.js');
    if (session !== s) return;
    s.node = new AudioWorkletNode(s.ctx, 'caption-input', {
      processorOptions: { channel: +channel.value, ltc },
    });
    if (mode.value === 'follow') {
      if (useRef.checked && layer && project().audio) {
        prediction.textContent = 'Lerne Projektaufnahme …';
        reference()
          .catch(() => null)
          .then((factory) => {
            if (session !== s) return;
            if (factory) s.track = factory();
            prediction.textContent = factory
              ? 'Aufnahme gelernt · höre zu …'
              : 'Keine Referenz verfügbar · nutze Sprachtempo.';
          });
      }
      s.timer = setInterval(() => {
        const now = performance.now() / 1000;
        if (session !== s || now * 1000 < s.manualUntil) return;
        if (now - s.lastSound > 2) {
          s.ml.reset();
          s.suggested = -1;
          return;
        }
        if (now - s.lastSound > 0.8 || index !== s.ml.confirmed) return;
        const ahead = s.ml.take(now, +advance.value);
        if (!ahead) return;
        s.suggested = ahead.index;
        show(ahead.index);
        say('Prognose · Zeile ' + (ahead.index + 1));
        clearTimeout(clearTimer);
        clearTimer = setTimeout(() => {
          s.ml.reset();
          s.suggested = -1;
          show(-1);
        }, 7500);
      }, 30);
    }
    s.node.port.onmessage = ({ data }) => {
      if (session !== s) return;
      const level = Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length);
      meter.value = Math.min(1, level * 8);
      if (ltc) return consumeLtc(s, data);
      const now = performance.now() / 1000;
      if (level > 0.006) s.lastSound = now;
      if (s.track) {
        const at = s.track(data);
        if (at != null && now * 1000 >= s.manualUntil && +advance.value) {
          const i = lineAt(shifted, at);
          s.generation++;
          s.frames = [];
          s.overlap = [];
          s.ml.reset();
          s.suggested = -1;
          s.follow.set(Math.max(0, i));
          show(i);
          say(i < 0 ? 'Pause' : 'Aufnahme · Zeile ' + (i + 1));
          prediction.textContent = 'Projektaufnahme erkannt';
          clearTimeout(clearTimer);
          clearTimer = setTimeout(() => {
            show(-1);
            prediction.textContent = 'Höre auf Sprache …';
          }, 3000);
          return;
        }
      }
      s.frames.push({ samples: data, level, at: now });
      if (s.frames.length > 42) {
        s.frames.shift();
        s.overlap = [];
        say('Erkennung zu langsam · auf Schnell wechseln.');
      }
      recognize(s);
    };
    s.ctx.createMediaStreamSource(stream).connect(s.node).connect(s.ctx.destination);
    await s.ctx.resume();
    if (session === s) say(ltc ? 'Warte auf LTC …' : 'Audioeingang aktiv · lokale Erkennung läuft.');
  }
  btn.onclick = async () => {
    if (session) return stop();
    if (mode.value !== 'free' && !rows.length)
      return say('Zuerst Originaltext oder eine Textspur auswählen.');
    if (['ltc', 'clock'].includes(mode.value) && !layer)
      return say('Für Timecode ist eine zeitlich platzierte Textspur nötig.');
    if (source.value === 'custom' && project().liveLines !== custom.value) saveLines(custom.value);
    bus.resetTest();
    show(-1);
    log = [];
    save.disabled = true;
    controls(true);
    const s = (session = {
      language: mode.value === 'follow' && lang.value === 'auto' ? referenceLanguage(rows) : lang.value,
      follow: makeFollower(rows),
      ml: predictor(rows),
      lastSound: -Infinity,
      suggested: -1,
      controller: new AbortController(),
      frames: [],
      overlap: [],
      previous: '',
      generation: 0,
      manualUntil: 0,
      epoch: performance.now(),
    });
    say('Starte …');
    try {
      if (mode.value === 'clock') await startClock(s);
      else await startInput(s);
    } catch (e) {
      if (session === s) stop('Start fehlgeschlagen. ' + e.message);
    }
  };
}
