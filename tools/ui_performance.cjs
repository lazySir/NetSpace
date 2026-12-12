// Synthetic UI only. Every API is intercepted; the server serves local assets only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('../.tools/qa/node_modules/playwright');
const root = path.resolve(__dirname, '../web');
const output = path.resolve(process.env.NETSPACE_DOC_IMAGES || path.join(__dirname, '../docs/images'));

async function run() {
  fs.mkdirSync(output, { recursive: true });
  const failures = [], external = [], posts = [], reads = [];
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
    if (pathname.startsWith('/api/')) { failures.push('unintercepted API ' + pathname); response.writeHead(500).end(); return; }
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type': { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.NETSPACE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
    const context = await browser.newContext({ viewport: { width: 1600, height: 1100 }, reducedMotion: 'no-preference' });
    const page = await context.newPage();
    page.on('pageerror', error => failures.push(error.message));
    page.on('request', request => { if (/^https?:/.test(request.url()) && !request.url().startsWith(base + '/')) external.push(request.url()); });
    const monitor = { enabled: false, interfaceId: null, intervalSeconds: 300, nextScanAt: null, error: null, notificationsEnabled: false };
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (/^https?:$/.test(url.protocol) && url.origin !== base) return route.abort('blockedbyclient');
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (request.method() !== 'GET') { posts.push(url.pathname); return route.fulfill({ status: 500, json: { error: 'No write fixture allowed' } }); }
      reads.push(url.pathname);
      const payloads = {
        '/api/interfaces': { interfaces: [{ id: '9', alias: '虚构测试网卡', ip: '192.0.2.20', gateway: '192.0.2.1', cidr: '192.0.2.0/24', scanCidr: '192.0.2.0/24' }], error: null },
        '/api/state': { status: 'idle', progress: {}, result: null, error: null, monitor, dataRevision: 0 },
        '/api/monitor': monitor, '/api/networks': { networks: [] },
      };
      if (!(url.pathname in payloads)) { failures.push('unexpected fixture ' + url.pathname); return route.fulfill({ status: 500, json: {} }); }
      return route.fulfill({ json: payloads[url.pathname] });
    });
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !document.querySelector('#scene-demo-button').hidden);
    assert.equal(await page.locator('#scene-motion-status').innerText(), '动态视图');
    assert.equal(await page.locator('#rotate-button').getAttribute('aria-label'), '暂停动态效果');
    await page.locator('#scene-demo-button').click();
    await page.waitForFunction(() => document.querySelector('#stat-total').textContent === '12');
    await page.locator('#rotate-button').click();
    assert.equal(await page.locator('#scene-motion-status').innerText(), '静止省电');
    assert.equal(await page.locator('#rotate-button').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#rotate-button').getAttribute('aria-label'), '开启动态效果');
    await page.locator('#rotate-button').focus(); await page.keyboard.press('Enter');
    assert.equal(await page.locator('#scene-motion-status').innerText(), '动态视图');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => document.querySelector('#rotate-button').getAttribute('aria-pressed') === 'false');
    assert.equal(await page.locator('#scene-motion-status').innerText(), '静止省电');
    await page.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
    await page.screenshot({ path: path.join(output, 'netspace-static-view.png'), fullPage: true });
    await page.setViewportSize({ width: 320, height: 900 });
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, '320px has no horizontal page overflow');
    await page.locator('#scene-motion-status').scrollIntoViewIfNeeded();
    assert.equal(await page.locator('#scene-motion-status').isVisible(), true, 'static state stays readable on narrow screens');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(output, 'netspace-static-view-320.png'), fullPage: true });
    await page.waitForTimeout(3300);
    assert.ok(reads.filter(value => value === '/api/state').length >= 2, 'cross-window state still refreshes');
    assert.equal(reads.filter(value => value === '/api/monitor').length, 0, 'production state already includes monitor');
    assert.deepEqual(posts, [], 'motion controls and demo never start scans or checks');
    assert.deepEqual(failures, []); assert.deepEqual(external, []);
    console.log(JSON.stringify({ result: 'PASS', checks: ['dynamic and static wording', 'keyboard activation', 'system reduced motion', '320px layout', 'monitor reuse', 'periodic state refresh', 'no write/external requests'], stateReads: reads.filter(value => value === '/api/state').length }));
  } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
