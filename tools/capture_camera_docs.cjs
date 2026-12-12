// Capture README screenshots from fictional local fixtures only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('../.tools/qa/node_modules/playwright');

const root = path.resolve(__dirname, '..');
const out = path.resolve(root, 'docs/images');
fs.mkdirSync(out, { recursive: true });
const adapter = { id: '9', alias: '虚构测试网络', ip: '192.0.2.20', gateway: '192.0.2.1', cidr: '192.0.2.0/24', scanCidr: '192.0.2.0/24' };
const networkId = 'a'.repeat(32), peerKey = 'b'.repeat(32), runId = 'c'.repeat(32);
const monitor = { enabled: false, interfaceId: null, intervalSeconds: 300, nextScanAt: null, error: null, notificationsEnabled: true };
function discovery() {
  const devices = [
    { id: adapter.gateway, ip: adapter.gateway, deviceKey: 'd'.repeat(32), kind: 'gateway', hostname: '虚构网关', status: 'resolved', evidence: ['arp'], profile: {} },
    { id: adapter.ip, ip: adapter.ip, deviceKey: 'e'.repeat(32), kind: 'self', hostname: '虚构本机', status: 'online', evidence: ['self'], profile: {} },
    { id: '192.0.2.30', ip: '192.0.2.30', deviceKey: peerKey, kind: 'device', hostname: '示例流媒体设备（虚构）', status: 'resolved', evidence: ['arp'], profile: {} },
    { id: '192.0.2.44', ip: '192.0.2.44', deviceKey: 'f'.repeat(32), kind: 'device', hostname: '示例打印设备（虚构）', status: 'cached', evidence: ['neighbor-cache'], profile: {} },
  ];
  return { networkId, scanId: 1, interface: adapter, devices, links: [], scannedAt: new Date().toISOString(), durationMs: 12, scope: { cidr: adapter.cidr, scanCidr: adapter.scanCidr, targetCount: 253 }, warnings: [] };
}
const live = discovery();
let camera = { status: 'idle', completed: 0, total: 2, results: [], networkId: null, deviceKey: null, scanId: null, runId: null };
const idle = (total = 0) => ({ status: 'idle', completed: 0, total, results: [], networkId: null, deviceKey: null, scanId: null, runId: null });
const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  const pathname = decodeURIComponent(url.pathname);
  if (pathname.startsWith('/api/')) { response.writeHead(500); response.end('API must be intercepted'); return; }
  const file = path.resolve(root, 'web', pathname === '/' ? 'index.html' : pathname.slice(1));
  if (!file.startsWith(path.resolve(root, 'web') + path.sep) || !fs.existsSync(file)) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'Content-Type': { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(response);
});
const staticRoot = path.resolve(root, 'dist/static-site');
const staticServer = http.createServer((request, response) => {
  let pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
  if (pathname === '/NetSpace') pathname = '/';
  else if (pathname.startsWith('/NetSpace/')) pathname = pathname.slice('/NetSpace'.length);
  const file = path.resolve(staticRoot, pathname === '/' ? 'index.html' : pathname.slice(1));
  if (!file.startsWith(staticRoot + path.sep) || !fs.existsSync(file)) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'Content-Type': { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(response);
});

async function main() {
  execFileSync(process.env.PYTHON || 'python', [path.join(root, 'tools/build_static_demo.py')], { cwd: root, stdio: 'pipe' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  await new Promise(resolve => staticServer.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const staticBase = 'http://127.0.0.1:' + staticServer.address().port;
  const browser = await chromium.launch({ executablePath: process.env.NETSPACE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1050 }, reducedMotion: 'reduce' });
    const errors = [], external = [], unexpected = [], apiRequests = [];
    await context.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin !== base) { external.push(req.url()); return route.abort(); }
      if (!url.pathname.startsWith('/api/')) return route.continue();
      apiRequests.push({ path: url.pathname, method: req.method() });
      const reply = (json, status = 200) => route.fulfill({ status, json });
      if (url.pathname === '/api/interfaces') return reply({ interfaces: [adapter], error: null });
      if (url.pathname === '/api/state') return reply({ status: 'complete', result: live, progress: {}, error: null, monitor, maintenance: false, dataRevision: 0, deviceCheck: idle(7), webHeaderCheck: idle(), cameraCheck: camera });
      if (url.pathname === '/api/monitor') return reply(monitor);
      if (url.pathname === '/api/networks') return reply({ networks: [{ id: networkId, label: adapter.alias, cidr: adapter.cidr }] });
      if (url.pathname === '/api/history') return reply({ scans: [] });
      if (url.pathname === '/api/devices') return reply({ devices: live.devices });
      if (url.pathname === '/api/events') return reply({ events: [], unreadCount: 0, notificationsEnabled: true });
      if (url.pathname === '/api/data-cleanup' && req.method() === 'GET') return reply({ networks: [{ id: networkId, label: adapter.alias, cidr: adapter.cidr, deviceCount: 4, scanCount: 1, eventCount: 0 }] });
      if (url.pathname === '/api/camera-check' && req.method() === 'GET') return reply(camera);
      if (url.pathname === '/api/camera-check' && req.method() === 'POST') {
        assert.deepEqual(req.postDataJSON(), { networkId, deviceKey: peerKey, scanId: 1, authorized: true });
        camera = { status: 'complete', completed: 2, total: 2, results: [{ port: 554, status: 'rtsp_detected' }, { port: 8554, status: 'open_unidentified' }], networkId, deviceKey: peerKey, scanId: 1, runId };
        return reply(camera, 202);
      }
      unexpected.push(req.method() + ' ' + url.pathname);
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.locator('#device-list button[data-device-id="192.0.2.30"]').click();
    await page.waitForFunction(() => document.querySelector('#camera-check-open') && !document.querySelector('#camera-check-open').disabled);
    await page.locator('.camera-check-entry').scrollIntoViewIfNeeded();
    await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
    await page.locator('.network-workspace').screenshot({ path: path.join(out, 'netspace-camera-entry.png') });
    await page.locator('#camera-check-open').click();
    await page.locator('#camera-check-consent').check();
    await page.locator('#camera-check-start').click();
    await page.waitForFunction(() => document.querySelector('#camera-check-status').textContent.includes('完成'));
    await page.evaluate(() => document.activeElement?.blur());
    await page.screenshot({ path: path.join(out, 'netspace-camera-check.png') });
    await page.setViewportSize({ width: 320, height: 1100 });
    await page.locator('#camera-check-dialog').evaluate(element => { element.scrollTop = 0; });
    assert.equal(await page.locator('#camera-check-dialog').evaluate(element => element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight + 1), true, 'The 320-pixel dialog must show all results without clipping.');
    await page.screenshot({ path: path.join(out, 'netspace-camera-check-320.png') });
    assert.deepEqual(errors, [], 'The full interface must have no browser errors.');
    assert.deepEqual(external, [], 'Only loopback assets may be requested.');
    assert.deepEqual(unexpected, [], 'Every API request must have a fictional fixture.');
    assert.equal(apiRequests.filter(request => request.path === '/api/camera-check' && request.method === 'POST').length, 1);
    assert.equal(apiRequests.filter(request => request.path === '/api/scan').length, 0);
    await context.close();

    const demoContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
    const demoErrors = [], demoForbidden = [];
    await demoContext.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== staticBase || url.pathname.startsWith('/api/')) { demoForbidden.push(url.href); return route.abort(); }
      return route.continue();
    });
    const demo = await demoContext.newPage();
    demo.on('pageerror', error => demoErrors.push(error.message));
    await demo.goto(staticBase + '/', { waitUntil: 'networkidle' });
    await demo.locator('#camera-demo-open').click();
    await demo.waitForSelector('#camera-demo-dialog[open]');
    await demo.evaluate(() => document.activeElement?.blur());
    await demo.screenshot({ path: path.join(out, 'netspace-camera-demo.png') });
    assert.deepEqual(demoErrors, [], 'The static demonstration must have no browser errors.');
    assert.deepEqual(demoForbidden, [], 'The static demonstration must use only local assets and no APIs.');
    await demoContext.close();
    console.log('Captured README camera screenshots from loopback fictional fixtures only.');
    for (const name of ['netspace-camera-entry.png', 'netspace-camera-check.png', 'netspace-camera-demo.png', 'netspace-camera-check-320.png']) {
      const png = fs.readFileSync(path.join(out, name));
      console.log(name + ': ' + png.readUInt32BE(16) + ' × ' + png.readUInt32BE(20) + ', ' + png.length + ' bytes');
    }
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); await new Promise(resolve => staticServer.close(resolve)); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
