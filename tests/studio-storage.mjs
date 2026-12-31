import assert from 'node:assert/strict';

export async function checkStudioStorage(browser, base) {
  const page = await browser.newPage({ viewport:{ width:840, height:640 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.addInitScript(() => {
      if (!localStorage.getItem('lz-loops-state'))
        localStorage.setItem('lz-loops-state', JSON.stringify({look:'verlauf', name:'Neu'}));
      if (!localStorage.getItem('lz-loops-designs'))
        localStorage.setItem('lz-loops-designs', JSON.stringify(Array.from({length:50}, (_,i) => ({name:'Design '+i}))));
    });
    const ready = () => page.waitForFunction(() => !!document.querySelector('#design-sichern').onclick);
    await page.goto(base);
    await ready();
    const save = () => page.locator('#design-sichern').evaluate(el => el.click());
    const designs = () => page.evaluate(() => localStorage.getItem('lz-loops-designs'));
    const original = await designs();
    await save();
    assert.match(await page.textContent('#toast'), /50 Designs/);
    assert.equal(await designs(),original);
    await page.fill('#name','Design 19');
    await save();
    const current = await designs();
    assert.equal(JSON.parse(current)[0].look,'verlauf');
    assert.equal(JSON.parse(current)[0].name,'Design 19');
    assert.deepEqual(JSON.parse(current).map(d => d.name).sort(),JSON.parse(original).map(d => d.name).sort());

    await page.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === 'lz-loops-designs') throw new DOMException('Test','QuotaExceededError');
        set.call(this, key, value);
      };
      try { document.querySelector('#designs li button:last-child').click(); }
      finally { Storage.prototype.setItem = set; }
    });
    assert.match(await page.textContent('#toast'), /nicht gespeichert/);
    assert.equal(await designs(),current);
    await page.evaluate(() => {
      localStorage.setItem('lz-loops-designs','broken');
      localStorage.setItem('lz-wall-v1','[{}]');
      localStorage.setItem('lz-loops-codecs','broken');
    });
    // Edit and reload in the same task, before the regular autosave timer.
    const reloaded = page.waitForEvent('load');
    await page.evaluate(() => {
      const name = document.querySelector('#name');
      name.value = 'Letzte Änderung';
      name.dispatchEvent(new Event('input'));
      location.reload();
    });
    await reloaded;
    await ready();
    assert.equal(await page.inputValue('#name'),'Letzte Änderung');
    assert.ok(await page.isDisabled('#design-sichern'));
    assert.match(await page.textContent('#designs'), /nicht lesbar/);
    assert.equal(await designs(),'broken');
    await page.waitForSelector('#formate input[value=h264]',{state:'attached'});
    const click = selector => page.locator(selector).evaluate(el => el.click());
    await click('#wall-open');
    await page.waitForSelector('#wall-storage');
    assert.match(await page.textContent('#wall-storage'),/nicht lesbar/);
    assert.equal(page.context().pages().length,1);
    await click('#blackout');
    const opened = page.waitForEvent('popup');
    await click('#start-one');
    const output = await opened;
    output.on('pageerror', e => errors.push(e.message));
    await output.waitForFunction(() => document.title.endsWith('Display 1'));
    assert.equal(await output.isVisible('#plane'),false);
    await click('#test-grid');
    await click('#blackout');
    await output.waitForSelector('#test');
    await click('#blackout');
    await output.waitForSelector('#plane',{state:'hidden'});
    assert.equal(await page.evaluate(() => localStorage.getItem('lz-wall-v1')),'[{}]');
    const closed = output.waitForEvent('close');
    await click('#stop-all');
    await closed;
    assert.deepEqual(errors,[]);
    console.log('Studio behält die letzte Änderung und schützt volle oder unlesbare Designlisten');
  } finally { await page.close(); }
}
