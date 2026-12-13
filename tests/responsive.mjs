import assert from 'node:assert/strict';

export async function checkLayout(browser, base) {
  const page = await browser.newPage({ reducedMotion: 'reduce', hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Isolate layout from rendering. The full editor runs in browser.mjs.
  await page.route(/\/(app|lyrics)\.js$/, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: "import './ui.js'" }),
  );
  for (const file of ['index.html', 'lyrics.html']) {
    await page.goto(base + file);
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of [
      [1440, 900],
      [1024, 720],
      [768, 1024],
      [320, 640],
      [640, 360],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(
        () => document.querySelector('.kopf .tools-toggle')?.hidden === innerWidth > 1150,
      );
      const problems = await page.evaluate(() => {
        const issues = [];
        if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('Seite zu breit');
        for (const d of document.querySelectorAll('dialog')) {
          d.showModal();
          const x = d.querySelector('.close-control');
          if (!x || !x.getAttribute('aria-label') || !d.getAttribute('aria-labelledby')) throw Error(d.id);
          const body = d.querySelector('.dialog-content');
          body.scrollTop = body.scrollHeight;
          d.scrollTop = d.scrollHeight;
          const b = d.getBoundingClientRect(),
            r = x.getBoundingClientRect();
          if (
            r.width < 44 ||
            r.height < 44 ||
            b.right - r.right > 20 ||
            r.top - b.top > 20 ||
            r.top < b.top - 1 ||
            r.bottom > innerHeight ||
            !x.contains(document.elementFromPoint(r.x + 20, r.y + 20))
          )
            issues.push(d.id + ' Schließen');
          if (body.scrollWidth > body.clientWidth + 1 || d.scrollWidth > d.clientWidth + 1)
            issues.push(d.id + ' zu breit ' + body.scrollWidth + '/' + body.clientWidth);
          d.close();
        }
        return issues;
      });
      errors.push(...problems.map((p) => file + ' ' + width + ' ' + p));
      for (const button of await page.locator('.tools-toggle:visible').all()) {
        await button.scrollIntoViewIfNeeded();
        await button.focus();
        await page.keyboard.press('Enter');
        const rect = await page.locator('.tools:popover-open').boundingBox({ timeout: 3000 });
        if (
          !rect ||
          rect.x < 0 ||
          rect.y < 0 ||
          rect.x + rect.width > width + 1 ||
          rect.y + rect.height > height + 1
        )
          errors.push(file + ' ' + width + ' Menü ' + JSON.stringify(rect));
        await page.keyboard.press('Escape');
        if (await page.locator('.tools:popover-open').count()) errors.push('Escape');
      }
    }
  }
  await page.close();
  assert.deepEqual(errors, []);
  console.log('10 Dialoge, 5 Fenstergrößen und Tastaturmenüs geprüft');
}
