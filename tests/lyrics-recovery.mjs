import assert from 'node:assert/strict';

// Only call this with a temporary studio data directory.
export async function checkRecovery(browser, base) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(base + 'lyrics.html');
    await page.waitForFunction(() => window.LS);
    const original = await page.evaluate(() => ({
      ...window.LS.P, name: 'Wiederanlauf', recoveryId: 'ursprung', duration: 12,
    }));
    const current = { ...original, duration: 24 };
    const api = base + 'api/lyrics/';
    for (const project of [original, current]) {
      const response = await page.request.post(api + 'save', { data: { name: project.name, project } });
      assert.equal(response.status(), 200);
    }
    await page.click('#bOpen');
    await page.click('#oRecovery summary');
    const entry = page.locator('#oPrevious li').filter({ hasText: original.name });
    await entry.press('Enter');
    await page.waitForFunction(() => window.LS.P.name.startsWith('Kopie-'));
    const restored = await page.evaluate(() => window.LS.P);
    assert.equal(restored.duration, 12);
    assert.notEqual(restored.recoveryId, original.recoveryId);
    const saved = page.waitForResponse(r => r.url() === api + 'save' &&
      r.request().postDataJSON().name === restored.name);
    await page.click('#bSave');
    assert.equal((await saved).status(), 200);
    const file = 'Wiederanlauf.lyricstudio.json';
    const get = kind => page.request.get(api + 'project?kind=' + kind + '&file=' + file).then(r => r.json());
    assert.deepEqual(await get('projekt'), current);
    assert.deepEqual(await get('sicherung'), original);
    console.log('Vorherige Lyrics-Fassung per Tastatur als neue Kopie wiederhergestellt');
  } finally { await page.close(); }
}
