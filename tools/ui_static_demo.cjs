// Verify the public static site with fictitious fixtures and local assets only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('../.tools/qa/node_modules/playwright');

const root = path.resolve(process.argv[2] || 'artifacts/static-site');
const screenshots = path.resolve(process.env.NETSPACE_DOC_IMAGES || 'docs/images');
const failures = [];
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const forbidden = ['/api/', 'app.js', 'api.js', 'device-check.js', 'workspace.js', 'fetch(', 'XMLHttpRequest', 'WebSocket'];

async function run() {
  fs.mkdirSync(screenshots, { recursive: true });
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'assets/static-demo.js'), 'utf8');
  assert.equal(fs.existsSync(path.join(root, 'THREE-LICENSE.txt')), true, 'redistributed Three.js assets include their license');
  const brief = fs.readFileSync(path.join(root,'assets/brief.js'),'utf8');
  for (const marker of forbidden) assert.equal((html + app + brief + fs.readFileSync(path.join(root,'assets/day-details.js'),'utf8')).includes(marker), false, 'static demo must not include ' + marker);
  const server = http.createServer((request, response) => {
    let pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    pathname = pathname.replace(/^\/NetSpace(?=\/|$)/, '') || '/';
    if (pathname === '/') pathname = '/index.html';
    if (pathname.includes('/api/')) failures.push('API request ' + pathname);
    const candidate = path.resolve(root, '.' + pathname);
    if (!candidate.startsWith(root + path.sep) || !fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) {
      response.writeHead(404).end(); return;
    }
    response.writeHead(200, { 'Content-Type': mime[path.extname(candidate)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(candidate).pipe(response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.NETSPACE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1050 }, reducedMotion: 'reduce' });
    const requests = [];
    page.on('pageerror', error => failures.push(error.message));
    page.on('request', request => requests.push(request.url()));
    await page.goto(base + '/NetSpace/', { waitUntil: 'networkidle' });
    assert.equal(await page.locator('#get-windows').getAttribute('href'), 'https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Setup-x64.msi');
    assert.ok(await page.locator('a[href$="NetSpace-Windows-x64.zip"]').count());
    assert.ok(await page.locator('a[href$="docs/guide.md"]').count());
    await page.click('#try-brief');
    await page.locator('#sample-brief').screenshot({path:path.join(screenshots,'netspace-brief-sample.png')});
    await page.locator('#sample-brief [data-bar][aria-pressed=true]').press('Home');
    assert.match(await page.locator('#sample-brief [data-detail]').textContent(),/12\/08/);
    await page.keyboard.press('ArrowRight');
    assert.match(await page.locator('#sample-brief [data-detail]').textContent(),/12\/09/);
    await page.click('#sample-close');
    await page.click('#try-demo');
    assert.equal(new URL(page.url()).hash, '#demo');
    assert.equal(await page.locator('#device-total').textContent(), '09');
    assert.equal(await page.locator('#link-total').textContent(), '08');
    assert.equal(await page.locator('#device-list li').count(), 9);
    assert.equal(await page.locator('#scene-canvas canvas').count(), 1, '3D scene renders from local modules');
    assert.equal(await page.locator('#scene-error').isVisible(), false);
    await page.locator('#device-list button').nth(2).click();
    assert.equal(await page.locator('#device-list button').nth(2).getAttribute('aria-pressed'), 'true');
    await page.locator('#search').fill('192.0.2.44');
    assert.equal(await page.locator('#device-list li').count(), 1);
    assert.equal(await page.locator('#device-list button').getAttribute('aria-pressed'), 'false');
    await page.locator('#search').fill('does-not-exist');
    assert.equal(await page.locator('#empty-state').isVisible(), true);
    await page.locator('#search').fill('');
    assert.equal(await page.locator('#motion-toggle').getAttribute('aria-pressed'), 'false', 'reduced-motion preference starts with animation paused');
    await page.locator('#motion-toggle').click();
    assert.equal(await page.locator('#motion-toggle').getAttribute('aria-pressed'), 'true');
    await page.locator('#motion-toggle').click();
    assert.equal(await page.locator('#motion-toggle').getAttribute('aria-pressed'), 'false');
    await page.locator('#reset-view').click();
    const requestCount = requests.length;
    await page.locator('#camera-demo-open').click();
    assert.equal(await page.locator('#camera-demo-dialog').isVisible(), true);
    assert.match(await page.locator('#camera-demo-dialog').textContent(), /固定虚构结果/);
    assert.equal(await page.locator('#camera-demo-results li').count(), 3);
    assert.equal(requests.length, requestCount, 'camera examples make no detection requests');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'camera-demo-open');
    for (const view of ['activity','groups']) {
      await page.click(`[data-preview="${view}"]`);
      const figure = page.locator(`#preview-${view}`);
      assert.ok(await figure.isVisible());
      await figure.locator('img').evaluate(img => img.decode());
    }
    await page.evaluate(()=>window.scrollTo(0, 0));
    await page.screenshot({path:path.join(screenshots,'netspace-site.png')});
    await page.screenshot({ path: path.join(screenshots, 'netspace-static-demo.png'), fullPage: true });
    await page.setViewportSize({ width: 320, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, '320px has no horizontal overflow');
    await page.waitForFunction(()=>document.getElementById('scene-canvas').clientWidth===document.querySelector('canvas').clientWidth);
    const pageBounds = await page.evaluate(() => ({
      height: document.documentElement.scrollHeight,
      bottom: document.querySelector('footer').getBoundingClientRect().bottom + scrollY,
    }));
    assert.ok(pageBounds.height <= pageBounds.bottom+5,JSON.stringify(pageBounds));
    await page.screenshot({ path: path.join(screenshots, 'netspace-static-demo-320.png'), fullPage: true });
    assert.equal(requests.every(url => url.startsWith(base + '/')), true, 'all loaded resources stay same-origin');
    const offlinePath = path.join(root, 'NetSpace-Demo.html');
    assert.match(fs.readFileSync(offlinePath, 'utf8'), /Permission is hereby granted/);
    const offline = await browser.newPage({viewport:{width:1100,height:820}, reducedMotion:'reduce'});
    offline.on('pageerror', error => failures.push(error.message));
    await offline.route(/^https?:/, route => {failures.push(route.request().url()); return route.abort();});
    await offline.goto(pathToFileURL(offlinePath).href, {waitUntil:'load'});
    await offline.waitForSelector('#scene-canvas canvas',{timeout:10000});
    await offline.fill('#search','192.0.2.44');
    assert.equal(await offline.locator('#device-list li').count(),1);
    await offline.click('[data-preview="activity"]');
    await offline.locator('#preview-activity img').evaluate(img => img.decode());
    await offline.click('#try-brief');
    const sample = offline.locator('#sample-brief');
    assert.match(await sample.textContent(), /虚构示例/);
    assert.match(await sample.textContent(), /较上期多 6 条/);
    assert.equal(await sample.locator('[data-bar]').count(),7);
    await sample.locator('[data-details]').click();
    const events = offline.locator('#day-details[open]');
    await events.locator('[data-event-id]').first().waitFor();
    assert.equal(await events.locator('[data-event-id]').count(),7);
    assert.match(await events.textContent(),/虚构示例/);
    assert.equal(await events.locator('[data-timeline],[data-snapshot]').count(),0);
    await events.screenshot({path:path.join(screenshots,'netspace-day-sample.png')});
    const search = events.locator('input[type=search]');
    await search.fill('192.0.2.63');
    await events.locator('[data-kind=ip_changed]').waitFor();
    assert.equal(await events.locator('[data-event-id]').count(),1);
    await search.fill('');
    await events.locator('[data-event-id]').nth(6).waitFor();
    await events.locator('[data-filter="ip_changed"]').click();
    await events.locator('[data-kind="ip_changed"]').first().waitFor();
    await offline.keyboard.press('Escape');
    await events.waitFor({state:'detached'});
    await sample.locator('[data-bar]').nth(4).click();
    await sample.locator('[data-details]').click();
    assert.match(await events.textContent(),/没有变化/);
    await events.locator('[data-back]').click();
    await sample.locator('[data-bar]').first().click();
    assert.match(await sample.locator('[data-detail]').textContent(),/12\/08/);
    await sample.locator('[data-days="30"]').click();
    assert.equal(await sample.locator('[data-bar]').count(),30);
    assert.match(await sample.textContent(),/记录不全/);
    const [file] = await Promise.all([
      offline.waitForEvent('download',{timeout:30000}),
      sample.locator('[data-export]').click(),
    ]);
    assert.equal(file.suggestedFilename(),'NetSpace-Sample-30d-2026-12-14.png');
    const pngPath = path.join(screenshots,'netspace-brief-sample-30d.png');
    await file.saveAs(pngPath);
    const bytes = fs.readFileSync(pngPath);
    assert.equal(bytes.subarray(1,4).toString(), 'PNG');
    assert.equal(bytes.readUInt32BE(16),1600);
    assert.equal(bytes.readUInt32BE(20),1000);
    await offline.setViewportSize({width:320,height:800});
    assert.ok(await sample.evaluate(el=>el.scrollWidth<=el.clientWidth));
    await sample.screenshot({path:path.join(screenshots,'netspace-brief-mobile.png')});
    await offline.keyboard.press('Escape');
    assert.equal(await offline.evaluate(()=>document.activeElement.id),'try-brief');
    await offline.close();
    assert.deepEqual(failures, []);
    console.log(JSON.stringify({ result: 'PASS', checks: ['download links', 'feature previews', 'interactive change brief', 'filtered daily details', 'quiet day', 'PNG download', 'offline file', 'synthetic devices and links', 'three-dimensional scene', 'search and selection', 'motion and reset controls', 'fixed camera examples', '320px layout', 'no API or external requests'], loadedResources: requests.map(url => new URL(url).pathname) }));
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
