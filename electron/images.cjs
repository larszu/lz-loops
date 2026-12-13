'use strict';
// Nur diese Ziele dürfen Schlüssel erhalten. Keine URL aus dem Browser übernehmen.
const providers = {
  openai: ['OpenAI', 'gpt-image-2', 'OPENAI_API_KEY'],
  gemini: ['Google Gemini', 'gemini-3.1-flash-image', 'GEMINI_API_KEY'],
  grok: ['xAI Grok', 'grok-imagine-image-2.0', 'XAI_API_KEY'],
  stability: ['Stability AI', '', 'STABILITY_API_KEY'],
  router: ['OpenRouter · FLUX und weitere', 'black-forest-labs/flux.2-pro', 'OPENROUTER_API_KEY'],
  sd: ['Stable Diffusion · lokal', '', ''],
};
if (process.env.LZ_LOOPS_IMAGE_BASE) providers.custom = ['OpenAI-kompatibel', 'gpt-image-2', 'LZ_LOOPS_IMAGE_KEY'];
function options() {
  return Object.entries(providers).map(([id, [label, model, env]]) => ({
    id,
    label,
    model,
    env,
    configured: !!process.env[env],
  }));
}
async function generate({ provider: id, model, prompt, sketch, key, aspect }, request = fetch, signal) {
  if (!Object.hasOwn(providers, id)) throw Error('Unbekannter Anbieter.');
  const [, defaultModel, env] = providers[id];
  const token = String(key || process.env[env] || '').trim();
  if (env && !token) throw Error('API-Schlüssel fehlt.');
  model = String(model || defaultModel).trim();
  if (!/^[\w.\-/:]{0,150}$/.test(model) || !['16:9', '9:16', '1:1'].includes(aspect))
    throw Error('Modell oder Format ungültig.');
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 4000)
    throw Error('Beschreibung fehlt oder ist zu lang.');
  if (sketch && !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(sketch))
    throw Error('Ungültige Skizze.');
  const image = sketch?.split(',')[1];
  const headers = {};
  if (id === 'gemini') headers['x-goog-api-key'] = token;
  else if (env) headers.Authorization = 'Bearer ' + token;
  let url, body;
  const form = (fields) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.set(k, v);
    if (image) f.set('image', new Blob([Buffer.from(image, 'base64')], { type: 'image/png' }), 'skizze.png');
    return f;
  };
  if (id === 'openai' || id === 'custom') {
    const base = id === 'openai' ? 'https://api.openai.com/v1' : process.env.LZ_LOOPS_IMAGE_BASE.replace(/\/$/, '');
    if (!/^https:\/\//.test(base) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(base))
      throw Error('API benötigt HTTPS.');
    url = base + '/images/' + (image ? 'edits' : 'generations');
    const data = { model, prompt, size: { '16:9': '1536x864', '9:16': '864x1536', '1:1': '1024x1024' }[aspect] };
    if (id === 'custom') data.response_format = 'b64_json';
    body = image ? form(data) : data;
  } else if (id === 'gemini') {
    url =
      'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
    const parts = [{ text: prompt }];
    if (image) parts.push({ inlineData: { mimeType: 'image/png', data: image } });
    body = {
      contents: [{ parts }],
      generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: aspect } },
    };
  } else if (id === 'grok') {
    url = 'https://api.x.ai/v1/images/' + (image ? 'edits' : 'generations');
    body = { model, prompt, response_format: 'b64_json', aspect_ratio: aspect };
    if (image) body.image = { url: sketch, type: 'image_url' };
  } else if (id === 'stability') {
    url = 'https://api.stability.ai/v2beta/stable-image/' + (image ? 'control/sketch' : 'generate/core');
    headers.Accept = 'application/json';
    body = form({
      prompt,
      output_format: 'png',
      ...(image ? { control_strength: '0.7' } : { aspect_ratio: aspect }),
    });
  } else if (id === 'router') {
    url = 'https://openrouter.ai/api/v1/chat/completions';
    const content = [{ type: 'text', text: prompt }];
    if (image) content.push({ type: 'image_url', image_url: { url: sketch } });
    body = {
      model,
      messages: [{ role: 'user', content }],
      modalities: /^google\//.test(model) ? ['image', 'text'] : ['image'],
      image_config: { aspect_ratio: aspect },
    };
  } else {
    url = 'http://127.0.0.1:7860/sdapi/v1/' + (image ? 'img2img' : 'txt2img');
    body = { prompt, width: aspect === '9:16' ? 576 : 1024, height: aspect === '16:9' ? 576 : 1024, steps: 24 };
    if (image) Object.assign(body, { init_images: [image], denoising_strength: 0.72 });
  }
  if (!(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const res = await request(url, { method: 'POST', headers, body, redirect: 'error', signal });
  if (!res.ok)
    throw Error(
      {
        401: 'API-Schlüssel ungültig.',
        403: 'Keine Berechtigung für das Modell.',
        429: 'Limit erreicht. Kontingent prüfen.',
        402: 'Guthaben fehlt.',
      }[res.status] || 'Anbieter meldet HTTP ' + res.status + '. Modell, Skizzenunterstützung und Eingabe prüfen.',
    );
  const data = await res.json();
  const part = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData || p.inline_data);
  const raw =
    data.data?.[0]?.b64_json ||
    data.image ||
    data.images?.[0] ||
    part?.inlineData?.data ||
    part?.inline_data?.data ||
    data.choices?.[0]?.message?.images?.[0]?.image_url?.url;
  const b64 = typeof raw === 'string' && raw.replace(/^data:image\/(png|jpe?g|webp);base64,/, '');
  if (!b64 || b64.length > 32000000 || !/^[A-Za-z0-9+/=]+$/.test(b64))
    throw Error('Keine Bilddaten erhalten. Prüfe Modell und Beschreibung.');
  const mime = b64.startsWith('iVBOR')
    ? 'png'
    : b64.startsWith('/9j/')
      ? 'jpeg'
      : b64.startsWith('UklG')
        ? 'webp'
        : null;
  if (!mime) throw Error('Unbekanntes Bildformat.');
  return 'data:image/' + mime + ';base64,' + b64;
}
module.exports = { generate, options };
