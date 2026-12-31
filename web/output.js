import { savedImage } from './create.js';
import { sanitize } from './state.js';
import { matrix } from './geometry.js';
export function setupOutput(canvas) {
  const params = new URLSearchParams(location.search);
  const id = params.get('wall');
  if (!id) return { visible: () => true };
  const output = { visible: () => visible };
  const wall = new BroadcastChannel('lz-wall-' + params.get('session'));
  const box = document.querySelector('#plane'),
    crop = document.querySelector('#crop'),
    test = document.querySelector('#test');
  // Stay black until the opening studio has supplied its current blackout state.
  let config = { list: [], black:true },
    visible = false;
  const fade = (a, b, dir) =>
    'linear-gradient(to ' + dir + ',transparent 0%,black ' + a + '%,black ' + (100 - b) + '%,transparent 100%)';
  function update() {
    const i = config.list.findIndex((v) => v.id === id),
      v = config.list[i];
    visible = !!v && !config.black && !config.test;
    box.hidden = !v || config.black;
    if (!v) return;
    const prev = output.pinned?.artId;
    output.pinned = v.pinned ? sanitize(v.pinned) : null;
    const next = output.pinned?.artId;
    if (next !== prev) {
      output.media = null;
      if (next)
        savedImage(next)
          .then((img) => {
            if (output.pinned?.artId === next) output.media = img;
          })
          .catch(() => {});
    }
    document.title = 'LZ Loops · Display ' + (i + 1);
    const W = innerWidth,
      H = innerHeight;
    box.style.transform = 'matrix3d(' + matrix(v.corners, W, H).join(',') + ')';
    box.style.filter = 'brightness(' + v.brightness + '%)';
    const [l, r, t, b] = v.blend;
    box.style.maskImage = fade(l, r, 'right') + ',' + fade(t, b, 'bottom');
    box.style.maskComposite = 'intersect';
    const swap = v.rotation % 180 !== 0;
    Object.assign(crop.style, {
      position: 'absolute',
      overflow: 'hidden',
      left: '50%',
      top: '50%',
      width: (swap ? H : W) + 'px',
      height: (swap ? W : H) + 'px',
      transform: 'translate(-50%,-50%) rotate(' + v.rotation + 'deg)',
    });
    Object.assign(canvas.style, {
      position: 'absolute',
      objectFit: 'fill',
      left: (-100 * v.x) / v.w + '%',
      top: (-100 * v.y) / v.h + '%',
      width: 100 / v.w + '%',
      height: 100 / v.h + '%',
    });
    test.hidden = !config.test;
    test.textContent = String(i + 1);
  }
  wall.onmessage = (e) => {
    if (e.data.list) {
      config = e.data;
      update();
    }
  };
  wall.postMessage({ hello: true });
  update();
  addEventListener('resize', update);
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') window.close();
  });
  return output;
}
