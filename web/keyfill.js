const $ = (s) => document.querySelector(s);
export function createBus(api) {
  const ch = new BroadcastChannel('lz-captions');
  const type = $('#kf-type'),
    fill = $('#kf-fill'),
    key = $('#kf-key'),
    format = $('#kf-format'),
    status = $('#kf-status'),
    toggle = $('#kf-toggle'),
    test = $('#kf-test'),
    refresh = $('#kf-refresh'),
    overlay = $('#live-overlay');
  let windows = [],
    popup,
    deck,
    active = false,
    busy = false,
    pattern = false,
    current = null,
    displayed = null,
    devices = [],
    version = 0,
    refreshNo = 0;
  const setStatus = (text) => (status.textContent = text);
  function post() {
    ch.postMessage({
      image: displayed?.png || '',
      overlay: overlay.checked,
      pair: active && type.value === 'display',
      test: pattern,
      version,
    });
  }
  ch.onmessage = (e) => {
    if (e.data.hello && $('#dLive').open) post();
  };
  overlay.onchange = post;
  const request = (command, id = '', body) =>
    api('/deck/' + command + '?id=' + id, { method: 'POST', body, keepalive: command === 'stop' });
  async function pump(s) {
    if (s.sending) return;
    s.sending = true;
    try {
      while (deck === s && s.sent !== version) {
        const seq = version;
        const pixels = displayed?.ctx.getImageData(0, 0, 1920, 1080).data || new Uint8Array(1920 * 1080 * 4);
        await request('frame', s.id, pixels);
        s.sent = seq;
      }
    } catch (e) {
      if (deck === s) stop(e.message);
    } finally {
      s.sending = false;
    }
  }
  function publish() {
    if (pattern) {
      const canvas = document.createElement('canvas');
      canvas.width = 1920;
      canvas.height = 1080;
      const ctx = canvas.getContext('2d');
      ctx.textAlign = 'center';
      ctx.font = 'bold 90px sans-serif';
      ctx.fillStyle = 'white';
      ctx.fillText('KEY  /  FILL', 960, 300);
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = ['#ff3030', '#30ff90', '#307aff', '#ffffff80'][i];
        ctx.fillRect(320 + 320 * i, 420, 290, 300);
      }
      displayed = { ctx, png: canvas.toDataURL() };
    } else displayed = current;
    version++;
    post();
    if (deck) pump(deck);
  }
  function controls() {
    for (const el of [type, fill, key, format, refresh]) el.disabled = active || busy;
    toggle.disabled = busy;
    toggle.textContent = active ? 'Key & Fill stoppen' : 'Key & Fill starten';
    test.disabled = !active;
    test.textContent = pattern ? 'Zurück zum Text' : 'Testbild';
  }
  function stop(message = 'Key und Fill aus.') {
    if (deck) request('stop', deck.id).catch(() => {});
    deck = null;
    active = false;
    pattern = false;
    for (const w of windows) w?.close();
    windows = [];
    controls();
    setStatus(message);
    publish();
  }
  function keys() {
    key.replaceChildren();
    if (type.value === 'display') key.add(new Option('Verschiebbares Fenster', ''));
    else if (devices.find((d) => String(d.id) === fill.value)?.external)
      key.add(new Option('External Keyer · auf Fill-Karte', '-1'));
    for (const d of devices) if (String(d.id) !== fill.value) key.add(new Option(d.name, d.id));
  }
  async function scan() {
    const n = ++refreshNo,
      isDeck = type.value === 'deck';
    $('#kf-format-label').hidden = !isDeck;
    fill.replaceChildren();
    key.replaceChildren();
    devices = [];
    busy = true;
    controls();
    setStatus('Suche Ausgänge …');
    try {
      const list = isDeck ? (await api('/deck/list')).devices : await (await fetch('/api/displays')).json();
      if (n !== refreshNo) return;
      devices = list;
      if (!isDeck) fill.add(new Option('Verschiebbares Fenster', ''));
      for (const d of list) fill.add(new Option(d.name, d.id));
      keys();
      setStatus(
        isDeck && !list.length
          ? 'Kein DeckLink-Wiedergabeausgang gefunden. Desktop Video und Kartenprofil prüfen.'
          : isDeck
            ? 'Karte mit External Keyer oder zwei getrennte Ausgänge wählen.'
            : 'Zwei verschiedene Displays wählen. Esc schließt das Paar.',
      );
    } catch (e) {
      if (n === refreshNo) setStatus(e.message);
    } finally {
      if (n === refreshNo) {
        busy = false;
        controls();
      }
    }
  }
  type.onchange = refresh.onclick = scan;
  fill.onchange = keys;
  test.onclick = () => {
    pattern = !pattern;
    controls();
    publish();
  };
  toggle.onclick = async () => {
    if (active) return stop();
    if (!fill.selectedOptions.length || !key.selectedOptions.length)
      return setStatus('Zwei Ausgänge oder einen External Keyer wählen.');
    if (fill.value && fill.value === key.value)
      return setStatus('Key und Fill benötigen verschiedene Ausgänge.');
    busy = true;
    controls();
    try {
      if (type.value === 'deck') {
        const d = await request(
          'start',
          '',
          JSON.stringify({ fill: +fill.value, key: +key.value, mode: format.value }),
        );
        if (!$('#dLive').open) {
          await request('stop', d.id);
          return;
        }
        deck = { id: d.id, sent: -1 };
      } else {
        windows = [
          ['fill', fill],
          ['key', key],
        ].map(([role, el], i) =>
          window.open(
            'captions.html?role=' + role + '&display=' + encodeURIComponent(el.value),
            'lz-' + role,
            'popup,width=720,height=405,left=' + (30 + 90 * i) + ',top=' + (50 + 100 * i),
          ),
        );
        if (windows.some((w) => !w || w.closed))
          throw Error('Ausgabefenster blockiert. Beide Fenster zulassen.');
      }
      active = true;
      setStatus('Key und Fill aktiv · ' + (deck ? format.value : 'zwei Fenster'));
      publish();
    } catch (e) {
      stop(e.message);
    } finally {
      busy = false;
      controls();
    }
  };
  const timer = setInterval(() => {
    if (!$('#dLive').open) return;
    if (windows.some((w) => w.closed)) return stop('Ausgabefenster geschlossen.');
    if (deck) {
      const d = deck;
      request('ping', d.id).catch((e) => {
        if (d === deck) stop(e.message);
      });
    }
    if (displayed) ch.postMessage({ heartbeat: true, version });
  }, 1500);
  $('#live-window').onclick = () => {
    popup = window.open('captions.html', 'lz-captions', 'popup,width=960,height=540');
    popup?.focus();
  };
  function close() {
    refreshNo++;
    current = null;
    stop();
    popup?.close();
  }
  window.addEventListener('pagehide', () => {
    clearInterval(timer);
    close();
    queueMicrotask(() => ch.close());
  });
  return {
    scan,
    close,
    show(ctx) {
      current = ctx ? { ctx, png: ctx.canvas.toDataURL() } : null;
      if (!pattern) publish();
    },
    resetTest() {
      if (pattern) {
        pattern = false;
        controls();
        publish();
      }
    },
  };
}
