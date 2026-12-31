import * as license from './lizenz-app.js';

// Changes in the other window only trigger a fresh local check. A broadcast
// never grants an entitlement and never contains a license or customer data.
const paid = document.querySelector('meta[name="lz-loops-license-mode"]')?.content === 'paid-preview';
license.setOfficialPreview(paid);
const channel = paid && new BroadcastChannel('lz-loops-edition');
export function notifyEdition() { if (channel) channel.postMessage('refresh'); }
export const free = () => paid && !license.pro();
export const allowedLook = id => !free() || license.BASIS_LOOKS.includes(id);

export async function watchEdition(changed) {
  if (!paid) return;
  async function refresh() {
    try { await license.syncOfficial({ speicher: null }); }
    catch { license.setOfficialPreview(true); }
  }
  await refresh();
  channel.onmessage = async () => { await refresh(); changed(); };
}
