/**
 * Makes the icons and the cover picture in public/ from the game's own drawing code.
 *   node tests/visual/brand.mjs [directory]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch, root, serve } from './browser.mjs';

const out = resolve(process.argv[2] ?? join(root, 'public'));
mkdirSync(out, { recursive: true });
const { url, close } = await serve();
const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  page.on('pageerror', (e) => { throw e; });
  await page.goto(`${url}render-lab.html?page=none`);
  await page.waitForFunction('window.labReady');
  for (const [name, px, bleed] of [['icon-32', 32, false], ['icon-192', 192, false], ['icon-512', 512, false], ['icon-maskable-512', 512, true], ['apple-touch-icon', 180, true]]) {
    const data = await page.evaluate(([s, b]) => window.icon(s, b), [px, bleed]);
    writeFileSync(join(out, `${name}.png`), Buffer.from(data.split(',')[1], 'base64'));
  }
  // The title scene, in the breath when the draught takes the flame and the stones remember.
  await page.goto(`${url}render-lab.html?page=title&manual=1&from=8.2`);
  await page.waitForFunction('window.labReady');
  await page.evaluate(() => {
    // The canvas gets its size once everything is painted.
    const canvas = document.querySelector('canvas');
    for (let i = 0; canvas.width === 300; i++) window.r.frame(i / 1000);
    for (let i = 1; i <= 9; i++) window.r.frame(i * 100);
    const box = document.createElement('div');
    box.innerHTML = '<b>Vesperstone</b><i></i><span>Light holds them.<br>Only darkness lets you end them.</span>';
    box.style.cssText = 'position:fixed;left:64px;top:188px;color:#f3e6cc;font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;text-shadow:0 2px 22px #000,0 0 4px #000';
    const [name, rule, line] = box.children;
    name.style.cssText = 'display:block;font-size:94px;font-weight:400;letter-spacing:.01em;line-height:1.1';
    rule.style.cssText = 'display:block;width:420px;height:2px;margin:18px 0 22px;background:linear-gradient(90deg,#c99a4c,transparent)';
    line.style.cssText = 'font-size:32px;font-style:italic;line-height:1.35;color:#e6cfa0';
    document.body.append(box);
  });
  await page.screenshot({ path: join(out, 'cover.jpg'), type: 'jpeg', quality: 88 });
} finally {
  await browser.close();
  await close();
}
