// Fictitious fixtures only: this server cannot discover or contact LAN devices.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('../.tools/qa/node_modules/playwright');
const root = path.resolve(__dirname, '..');

async function run() {
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    let target = path.join(root, 'web', pathname === '/' ? 'index.html' : pathname);
    if (pathname.startsWith('/demo/')) {
      const relative = pathname.slice('/demo/'.length);
      target = relative === '' ? path.join(root, 'static_demo/index.html')
        : relative.startsWith('assets/static-demo.') ? path.join(root, 'static_demo', relative.slice('assets/'.length))
          : path.join(root, 'web', relative);
    }
    if (!fs.existsSync(target)) { response.writeHead(404).end(); return; }
    const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css' };
    response.writeHead(200, { 'Content-Type': mime[path.extname(target)] || 'application/octet-stream' });
    let data = fs.readFileSync(target);
    if (pathname === '/') data = data.toString().replace('<script type="module" src="/app.js"></script>', '');
    response.end(data);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.NETSPACE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage({ viewport: { width: 1100, height: 950 } });
    const screenshotRoot = path.join(root, 'artifacts/camera-check'); fs.mkdirSync(screenshotRoot, { recursive: true });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:' + server.address().port);
    assert.equal(await page.locator('#camera-check-open').count(), 1, 'device detail exposes a camera clue entry');
    await page.evaluate(async () => {
      const { createCameraCheck } = await import('/camera-check.js');
      document.querySelector('#detail-content').hidden = false;
      window.cameraPosts = [];
      window.cameraContext = { result: { networkId: 'fixture-A', scanId: 4, scannedAt: new Date().toISOString() }, device: { ip: '192.0.2.58', deviceKey: 'camera-fixture', kind: 'device', hostname: '<img src=x onerror=alert(1)>' }, current: true };
      window.cameraState = { status: 'idle', completed: 0, total: 2, results: [], networkId: null, deviceKey: null, scanId: null, runId: null };
      const api = async (url, options = {}) => {
        if (options.method === 'POST') {
          const body = JSON.parse(options.body); window.cameraPosts.push({ url, body });
          if (url.endsWith('/cancel')) { window.cameraState = { ...window.cameraState, status: 'cancelled' }; return { cancelled: true }; }
          window.cameraState = { ...window.cameraState, status: 'checking', completed: 0, results: [], ...body, runId: 'a'.repeat(32) };
          return { ...window.cameraState };
        }
        const value = { ...window.cameraState, results: [...window.cameraState.results] };
        if (window.cameraHoldRead) { window.cameraHoldRead = false; await new Promise(resolve => { window.cameraReleaseRead = resolve; }); }
        return value;
      };
      const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(element => [element.id, element]));
      window.cameraController = createCameraCheck({ ui, api, readContext: () => window.cameraContext, rerender: () => {} });
      window.cameraController.sync();
    });
    assert.equal(await page.locator('#camera-check-open').isEnabled(), true);
    assert.equal(await page.evaluate(() => cameraPosts.length), 0, 'selection never starts a probe');
    await page.locator('#camera-check-open').click();
    const dialog = page.locator('#camera-check-dialog');
    assert.equal(await dialog.isVisible(), true);
    assert.equal(await page.locator('#camera-check-target-name img').count(), 0, 'device names remain text');
    assert.equal(await page.locator('#camera-check-start').isDisabled(), true);
    await page.locator('#camera-check-consent').check();
    await page.keyboard.press('Escape');
    assert.equal(await dialog.isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'camera-check-open');
    await page.locator('#camera-check-open').click();
    assert.equal(await page.locator('#camera-check-consent').isChecked(), false, 'every opening clears consent');
    await page.locator('#camera-check-consent').check();
    await page.locator('#camera-check-start').click();
    assert.deepEqual(await page.evaluate(() => cameraPosts[0]), { url: '/api/camera-check', body: { networkId: 'fixture-A', deviceKey: 'camera-fixture', scanId: 4, authorized: true } });
    await page.evaluate(() => { cameraState = { ...cameraState, status: 'complete', completed: 2, results: [{ port: 554, status: 'rtsp_detected', banner: '<script>bad()</script>' }, { port: 8554, status: 'open_unidentified' }] }; });
    await page.waitForFunction(() => document.querySelector('#camera-check-results').textContent.includes('观察到 RTSP'));
    assert.match(await page.locator('#camera-check-meaning').textContent(), /不能确认|不代表/);
    assert.equal(await page.locator('#camera-check-results script').count(), 0);
    assert.doesNotMatch(await page.locator('#camera-check-results').textContent(), /bad()/);
    await page.screenshot({ path: path.join(screenshotRoot, 'windows-camera-dialog.png') });
    await page.evaluate(() => {
      cameraState = { ...cameraState, status: 'checking', completed: 0, results: [], runId: 'b'.repeat(32) };
      cameraController.observe(cameraState); cameraHoldRead = true;
    });
    await page.waitForFunction(() => typeof window.cameraReleaseRead === 'function');
    await page.locator('#camera-check-cancel').click();
    await page.waitForFunction(() => document.querySelector('#camera-check-status').textContent.includes('已停止'));
    await page.evaluate(() => cameraReleaseRead());
    await page.waitForTimeout(100);
    assert.match(await page.locator('#camera-check-status').textContent(), /已停止/, 'a late progress response cannot resurrect a cancelled run');
    assert.match(await page.locator('#camera-check-meaning').textContent(), /不代表没有摄像头/);
    await page.evaluate(() => cameraController.observe({ ...cameraState, status: 'checking' }));
    assert.match(await page.locator('#camera-check-status').textContent(), /已停止/, 'a late global snapshot cannot resurrect a cancelled run');
    await page.evaluate(() => {
      cameraState = { ...cameraState, runId: 'c'.repeat(32), status: 'complete', completed: 2, results: [] };
      cameraController.observe(cameraState);
      cameraController.observe({ ...cameraState, runId: 'b'.repeat(32), status: 'checking', completed: 0 });
    });
    assert.match(await page.locator('#camera-check-status').textContent(), /观察完成/, 'a previous run cannot replace the terminal state of a newer run');
    await page.evaluate(() => {
      const clock = Date.now.bind(Date); Date.now = () => clock() + 350000;
      cameraController.sync();
    });
    assert.equal(await dialog.isVisible(), true, 'expiry preserves the existing result dialog');
    await page.locator('#camera-check-close').click();
    await page.locator('#camera-check-open').click();
    assert.match(await page.locator('#camera-check-status').textContent(), /观察完成/, 'the same expired record can display completed findings');
    assert.equal(await page.locator('#camera-check-consent').isDisabled(), true, 'expired records cannot authorize a new run');
    assert.equal(await page.locator('#camera-check-start').isDisabled(), true);
    await page.evaluate(() => { const clock = Date.now.bind(Date); Date.now = () => clock() - 350000; });
    await page.evaluate(() => { cameraContext.result.scanId = 5; cameraController.sync(); });
    assert.equal(await dialog.isVisible(), false, 'a new discovery record clears the previous dialog');
    await page.locator('#camera-check-open').click();
    assert.equal(await page.locator('#camera-check-results li').count(), 0, 'a new scan cannot reuse the previous camera findings');
    await page.evaluate(() => { cameraContext = { ...cameraContext, device: { ...cameraContext.device, deviceKey: 'other-fixture' } }; cameraController.sync(); });
    assert.equal(await dialog.isVisible(), false, 'changing target clears the dialog');
    await page.evaluate(() => { cameraContext.demo = true; cameraController.sync(); });
    assert.equal(await page.locator('#camera-check-open').isDisabled(), true, 'demo cannot launch real checks');
    await page.evaluate(() => { cameraContext.demo = false; cameraContext.result.scannedAt = '2000-01-01T00:00:00Z'; cameraController.sync(); });
    assert.equal(await page.locator('#camera-check-open').isDisabled(), true, 'stale records cannot launch checks');
    await page.evaluate(() => { cameraContext.result.scannedAt = new Date().toISOString(); cameraController.sync(); });
    await page.setViewportSize({ width: 320, height: 760 });
    await page.locator('#camera-check-open').click();
    assert.equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth), true, 'dialog fits 320px');
    assert.match(await dialog.textContent(), /4G/);
    assert.match(await dialog.textContent(), /隔离网络/);
    await page.screenshot({ path: path.join(screenshotRoot, 'windows-camera-320.png') });
    await page.evaluate(() => cameraController.destroy());
    await page.setViewportSize({ width: 1440, height: 1050 });
    const requests = []; page.on('request', request => requests.push(request.url()));
    await page.goto('http://127.0.0.1:' + server.address().port + '/demo/', { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(screenshotRoot, 'static-camera-card.png'), fullPage: true });
    const requestCount = requests.length;
    await page.locator('#camera-demo-open').click();
    assert.equal(await page.locator('#camera-demo-dialog').isVisible(), true);
    assert.equal(await page.locator('#camera-demo-results li').count(), 3);
    assert.match(await page.locator('#camera-demo-dialog').textContent(), /固定虚构结果/);
    await page.screenshot({ path: path.join(screenshotRoot, 'static-camera-dialog.png') });
    assert.equal(requests.length, requestCount, 'the fixed demonstration makes no detection or API request');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'camera-demo-open');
    await page.setViewportSize({ width: 320, height: 760 });
    await page.locator('#camera-demo-open').click();
    assert.equal(await page.locator('#camera-demo-dialog').evaluate(element => element.scrollWidth <= element.clientWidth), true);
    await page.screenshot({ path: path.join(screenshotRoot, 'static-camera-320.png') });
    assert.deepEqual(errors, []);
    console.log('PASS: explicit consent, fixed targets, safe findings, stale/demo guards, poll/global snapshot races, expired result viewing, new-scan isolation, focus return, 320px dialogs, static demonstration without detection requests');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
