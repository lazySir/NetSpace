// Loopback browser fixtures only. No scanner, target connection or persistent store is used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('../.tools/qa/node_modules/playwright');
const webRoot = path.resolve(__dirname, '../web');
const images = path.resolve(process.env.NETSPACE_DOC_IMAGES || path.join(__dirname, '../docs/images'));
const networkA = 'a'.repeat(32), networkB = 'b'.repeat(32);
const peerKey = 'c'.repeat(32), missingKey = 'd'.repeat(32), emptyKey = 'e'.repeat(32);
const adapters = [
  { id: '9', alias: '虚构家庭网络', ip: '192.0.2.20', gateway: '192.0.2.1', cidr: '192.0.2.0/24', scanCidr: '192.0.2.0/24' },
  { id: '10', alias: '虚构办公网络', ip: '198.51.100.20', gateway: '198.51.100.1', cidr: '198.51.100.0/24', scanCidr: '198.51.100.0/24' },
];
function device(key, overrides = {}) {
  return { id: '192.0.2.30', ip: '192.0.2.30', deviceKey: key, kind: 'device', hostname: '示例工作电脑（虚构）', mac: '02:00:00:00:00:30', status: 'resolved', evidence: ['arp'], present: true, firstSeen: '2026-12-01T02:00:00Z', lastSeen: '2026-12-12T02:00:00Z', profile: { alias: '', group: '家庭', notes: '', known: true, ignored: false }, ...overrides };
}
const peer = device(peerKey);
const missing = device(missingKey, { id: '192.0.2.60', ip: '192.0.2.60', hostname: '示例打印机（虚构）', mac: '02:00:00:00:00:60', present: false, lastSeen: '2026-12-10T02:00:00Z' });
const empty = device(emptyKey, { id: '192.0.2.44', ip: '192.0.2.44', hostname: '首次记录的示例设备（虚构）', mac: '02:00:00:00:00:44' });
const records = new Map([[peerKey, peer], [missingKey, missing], [emptyKey, empty]]);
function result() {
  const adapter = adapters[0];
  const gateway = device('f'.repeat(32), { id: adapter.gateway, ip: adapter.gateway, kind: 'gateway', hostname: '虚构网关' });
  const self = device('1'.repeat(32), { id: adapter.ip, ip: adapter.ip, kind: 'self', hostname: '虚构本机', status: 'online' });
  return { networkId: networkA, scanId: 7, interface: adapter, devices: [gateway, self, peer, empty], links: [{ source: gateway.id, target: peer.id }, { source: gateway.id, target: empty.id }], scannedAt: new Date().toISOString(), durationMs: 12, warnings: [], scope: { cidr: adapter.cidr, scanCidr: adapter.scanCidr, targetCount: 253 } };
}
const monitor = { enabled: false, interfaceId: null, intervalSeconds: 300, nextScanAt: null, error: null, notificationsEnabled: true };
const idle = (total = 0) => ({ status: 'idle', completed: 0, total, results: [], networkId: null, deviceKey: null, scanId: null, runId: null });
function event(id, kind, key = peerKey, overrides = {}) {
  return { id, networkId: networkA, deviceKey: key, scanId: id, kind, ip: key === missingKey ? missing.ip : peer.ip, previousIp: null, name: records.get(key).hostname, occurredAt: '2026-12-12T02:00:00Z', read: false, notify: false, ...overrides };
}
const illustrated = [
  event(120, 'ip_changed', peerKey, { previousIp: '192.0.2.18' }),
  event(115, 'returned', peerKey, { occurredAt: '2026-12-11T02:00:00Z' }),
  event(110, 'not_seen', peerKey, { ip: '192.0.2.18', occurredAt: '2026-12-10T02:00:00Z' }),
  event(100, 'new', peerKey, { ip: '192.0.2.18', occurredAt: '2026-12-01T02:00:00Z' }),
];
async function run() {
  fs.mkdirSync(images, { recursive: true });
  const requests = [], unexpected = [], external = [], errors = [], plans = [], held = [];
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    if (pathname.startsWith('/api/')) { unexpected.push(pathname); response.writeHead(500).end('Fixture APIs must be intercepted'); return; }
    const file = path.resolve(webRoot, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(webRoot + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type': { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser, mode = 'illustrated', revision = 0, live = result(), reads = 0;
  function planRead(options = {}) {
    let release, started;
    const plan = { ...options, gate: new Promise(resolve => { release = resolve; }), started: new Promise(resolve => { started = resolve; }) };
    plan.release = release; plan.signal = started; plans.push(plan); held.push(plan); return plan;
  }
  async function started(plan) {
    let timer;
    try { await Promise.race([plan.started, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Expected timeline request did not start')), 5000); })]); }
    finally { clearTimeout(timer); }
  }
  function payload(key, before) {
    let events = [];
    if (key === peerKey) events = mode === 'paginated' ? Array.from({ length: 52 }, (_, i) => event(1000 - i, ['ip_changed', 'returned', 'not_seen', 'new'][i % 4], peerKey, { previousIp: i % 4 === 0 ? '192.0.2.18' : null })) : illustrated;
    if (key === missingKey) events = [event(130, 'not_seen', missingKey), event(125, 'returned', missingKey, { occurredAt: '2026-12-10T02:00:00Z' }), event(90, 'new', missingKey, { occurredAt: '2026-12-01T02:00:00Z' })];
    if (before) events = events.filter(item => item.id < Number(before));
    const page = events.slice(0, 50);
    return { networkId: networkA, deviceKey: key, device: records.get(key), events: page, nextBefore: events.length > 50 ? page.at(-1).id : null, retention: { eventsPerNetwork: 2000, snapshotsPerNetwork: 500 } };
  }
  try {
    browser = await chromium.launch({ executablePath: process.env.NETSPACE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url()), method = request.method();
      if (url.origin !== base) { external.push(url.href); return route.abort('blockedbyclient'); }
      if (!url.pathname.startsWith('/api/')) return route.continue();
      requests.push({ path: url.pathname, method, query: Object.fromEntries(url.searchParams) });
      const reply = (json, status = 200) => route.fulfill({ status, json });
      if (method !== 'GET') { unexpected.push(method + ' ' + url.pathname); return reply({ error: 'Read-only fixture' }, 405); }
      if (url.pathname === '/api/interfaces') return reply({ interfaces: adapters, error: null });
      if (url.pathname === '/api/state') return reply({ status: live ? 'complete' : 'idle', result: live, progress: {}, error: null, monitor, dataRevision: revision, maintenance: false, deviceCheck: idle(7), cameraCheck: idle(2), webHeaderCheck: idle() });
      if (url.pathname === '/api/monitor') return reply(monitor);
      if (url.pathname === '/api/networks') return reply({ networks: live ? [{ id: networkA, label: adapters[0].alias, cidr: adapters[0].cidr }] : [] });
      if (url.pathname === '/api/devices') return reply({ devices: live ? [...records.values()] : [] });
      if (url.pathname === '/api/history') return reply({ scans: [] });
      if (url.pathname === '/api/events') return reply({ events: [], unreadCount: 0, notificationsEnabled: true });
      if (url.pathname === '/api/device-timeline') {
        reads++;
        assert.equal(url.searchParams.get('networkId'), networkA);
        assert.equal(url.searchParams.get('limit'), '50');
        const key = url.searchParams.get('deviceKey');
        assert.ok(records.has(key), 'Timeline reads must select a stable fictional device key');
        const data = structuredClone(payload(key, url.searchParams.get('before')));
        const index = plans.findIndex(plan => !plan.deviceKey || plan.deviceKey === key);
        if (index >= 0) {
          const plan = plans.splice(index, 1)[0]; plan.signal();
          if (plan.hold) await plan.gate;
          return reply(plan.json === undefined ? data : plan.json, plan.status || 200);
        }
        return reply(data);
      }
      if (['/api/device-check', '/api/camera-check', '/api/web-header-check'].includes(url.pathname)) return reply(idle());
      unexpected.push(method + ' ' + url.pathname); return reply({ error: 'Unexpected fixture API' }, 500);
    });
    await page.goto(base, { waitUntil: 'networkidle' });
    const dialog = page.locator('#device-timeline-dialog');
    const list = page.locator('#timeline-list > li');
    const entry = page.locator('#device-timeline-open');
    async function screenshotDialog(name) {
      const box = await dialog.boundingBox();
      await page.screenshot({ path: path.join(images, name), clip: { x: box.x - 20, y: Math.max(0, box.y - 20), width: box.width + 40, height: Math.min(1100 - Math.max(0, box.y - 20), box.height + 40) } });
    }
    async function select(key = peerKey) {
      const item = records.get(key);
      await page.locator('#device-list button[data-device-id="' + item.id + '"]').click();
      await page.waitForFunction(() => !document.querySelector('#device-timeline-open').disabled);
    }
    async function open(key = peerKey) { await select(key); await entry.click(); await dialog.waitFor(); await page.waitForFunction(() => !document.querySelector('#timeline-refresh').disabled); }
    await select();
    await page.waitForTimeout(250);
    assert.equal(reads, 0, 'Selecting a device never reads its timeline until requested');
    await entry.scrollIntoViewIfNeeded();
    await page.evaluate(() => document.activeElement?.blur());
    await page.locator('.network-workspace').screenshot({ path: path.join(images, 'netspace-device-timeline-entry.png') });
    await entry.click();
    await page.waitForFunction(() => document.querySelectorAll('#timeline-list > li').length === 4);
    assert.match(await page.locator('#timeline-target-name').innerText(), /示例工作电脑/);
    assert.match(await page.locator('#timeline-list').innerText(), /192\.0\.2\.18/);
    assert.match(await page.locator('#timeline-list').innerText(), /192\.0\.2\.30/);
    assert.equal(await page.locator('#timeline-first-seen').innerText() === '—', false);
    assert.equal(await page.locator('#timeline-last-seen').innerText() === '—', false);
    assert.equal(await page.locator('#timeline-more').isVisible(), false);
    for (const kind of ['new', 'returned', 'not_seen', 'ip_changed']) assert.equal(await page.locator('#timeline-list > li[data-event-kind="' + kind + '"]').count(), 1);
    await page.evaluate(() => document.activeElement?.blur());
    await screenshotDialog('netspace-device-timeline.png');
    await page.setViewportSize({ width: 320, height: 1500 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Timeline page fits 320 px');
    assert.equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth), true, 'Timeline controls and facts wrap without horizontal clipping');
    await dialog.evaluate(element => { element.scrollTop = 0; });
    await page.screenshot({ path: path.join(images, 'netspace-device-timeline-320.png') });
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => document.activeElement.id), 'device-timeline-open', 'Escape restores focus to the actual entry');
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.locator('#archive-open').click();
    const archivedEntry = page.locator('.archive-timeline-open[data-device-key="' + missingKey + '"]');
    await archivedEntry.click();
    await page.waitForFunction(() => document.querySelectorAll('#timeline-list > li').length === 3);
    assert.match(await page.locator('#timeline-target-name').innerText(), /示例打印机/);
    assert.match(await page.locator('#timeline-presence').innerText(), /未见/);
    await page.evaluate(() => document.activeElement?.blur());
    await screenshotDialog('netspace-device-timeline-archive.png');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#device-archive-dialog').isVisible(), true, 'Closing an archive timeline preserves its parent archive');
    assert.equal(await archivedEntry.evaluate(element => element === document.activeElement), true, 'Nested dialog restores archive button focus');
    await page.locator('#archive-close').click();

    // Stable cursor pagination: a new event inserted above the loaded page is absent until refresh.
    mode = 'paginated';
    await open();
    await page.waitForFunction(() => document.querySelectorAll('#timeline-list > li').length === 50);
    const pageFailure = planRead({ status: 503, json: { error: '虚构更早记录读取失败' } });
    await page.locator('#timeline-more').click(); await started(pageFailure);
    await page.locator('#timeline-error').waitFor();
    assert.equal(await list.count(), 50, 'A failed next page preserves previously loaded events');
    assert.equal(await page.locator('#timeline-more').isVisible(), true, 'The same cursor remains available to retry');
    await page.locator('#timeline-more').click();
    await page.waitForFunction(() => document.querySelectorAll('#timeline-list > li').length === 52);
    assert.equal(requests.filter(item => item.path === '/api/device-timeline').at(-1).query.before, '951');
    const ids = await list.evaluateAll(elements => elements.map(element => element.dataset.eventId));
    assert.equal(new Set(ids).size, 52, 'Loaded cursor pages contain no duplicate event IDs');
    assert.equal(await page.locator('#timeline-more').isVisible(), false);
    mode = 'illustrated';
    await page.locator('#timeline-refresh').click();
    await page.waitForFunction(() => document.querySelectorAll('#timeline-list > li').length === 4);
    assert.equal(requests.filter(item => item.path === '/api/device-timeline').at(-1).query.before, undefined, 'Refresh returns to the first page');
    await page.locator('#timeline-close').click();

    // The quiet baseline is not rewritten as a made-up first-discovery event.
    await open(emptyKey);
    assert.equal(await list.count(), 0);
    assert.equal(await page.locator('#timeline-empty').isVisible(), true);
    await page.locator('#timeline-close').click();
    const failure = planRead({ status: 503, json: { error: '虚构读取失败，请重试' } });
    await open(); await started(failure);
    await page.locator('#timeline-error').waitFor();
    assert.match(await page.locator('#timeline-error').innerText(), /虚构读取失败/);
    await page.locator('#timeline-refresh').click();
    await page.waitForFunction(() => document.querySelectorAll('#timeline-list > li').length === 4);
    assert.equal(await page.locator('#timeline-error').isVisible(), false);
    await page.locator('#timeline-close').click();

    // Older pending openings must not overwrite a fresh read for the same identity.
    const late = planRead({ hold: true });
    await select(); await entry.click(); await started(late);
    await page.locator('#timeline-close').click();
    await entry.click();
    await page.waitForFunction(() => document.querySelectorAll('#timeline-list > li').length === 4);
    late.release(); await page.waitForTimeout(100);
    assert.equal(await list.count(), 4);
    await page.locator('#timeline-close').click();

    // All untrusted display strings remain literal text. Screenshots above use clean fixtures.
    const hostile = '<img src=x onerror="window.timelineInjected=1">虚构文本';
    const unsafe = payload(peerKey); unsafe.device = { ...unsafe.device, hostname: hostile }; unsafe.events = [{ ...illustrated[0], name: hostile }];
    planRead({ json: unsafe });
    await open();
    assert.equal(await page.locator('#timeline-target-name').innerText(), hostile);
    assert.equal(await dialog.locator('img[src=x], [onerror], script').count(), 0);
    assert.equal(await page.evaluate(() => window.timelineInjected), undefined);
    await page.locator('#timeline-close').click();

    // A context switch invalidates pending data; no old result may open itself again.
    const switched = planRead({ hold: true });
    await select(); await entry.click(); await started(switched);
    await page.locator('#device-list button[data-device-id="' + empty.id + '"]').evaluate(element => element.click());
    await dialog.waitFor({ state: 'hidden' }); switched.release(); await page.waitForTimeout(100);
    assert.equal(await dialog.isVisible(), false);
    await select();
    const changedNetwork = planRead({ hold: true });
    await entry.click(); await started(changedNetwork);
    await page.locator('#interface-select').evaluate(element => { element.value = '10'; element.dispatchEvent(new Event('change')); });
    await dialog.waitFor({ state: 'hidden' }); changedNetwork.release(); await page.waitForTimeout(100);
    assert.equal(await dialog.isVisible(), false, 'Changing networks cannot retain another network’s timeline');
    await page.locator('#interface-select').selectOption('9');
    await select();
    const cleaned = planRead({ hold: true });
    await entry.click(); await started(cleaned);
    revision++; live = null;
    await dialog.waitFor({ state: 'hidden', timeout: 10000 });
    cleaned.release(); await page.waitForTimeout(100);
    assert.equal(await list.count(), 0, 'A newer cleanup revision clears retained timeline rows');
    const beforeDemo = reads;
    await page.locator('#demo-toggle').click();
    await page.locator('#device-list button').first().click();
    assert.equal(await entry.isDisabled(), true, 'Fictional demo never reads real local history');
    assert.equal(reads, beforeDemo);
    assert.equal(requests.filter(item => item.method !== 'GET').length, 0, 'Timeline actions never scan, probe, delete, edit or acknowledge');
    assert.equal(requests.filter(item => ['/api/scan', '/api/events/read'].includes(item.path)).length, 0);
    assert.deepEqual(external, []); assert.deepEqual(unexpected, []); assert.deepEqual(errors, []);
    console.log('Device timeline UI passed: manual read-only entry, saved missing device, stable cursor pagination, refresh, quiet baseline, failure/retry, late opening and selection isolation, cleanup invalidation, text safety, Escape focus, demo isolation and 320 px layout.');
    for (const name of ['netspace-device-timeline-entry.png', 'netspace-device-timeline.png', 'netspace-device-timeline-archive.png', 'netspace-device-timeline-320.png']) {
      const png = fs.readFileSync(path.join(images, name)); console.log(name + ': ' + png.readUInt32BE(16) + ' × ' + png.readUInt32BE(20));
    }
  } finally { for (const plan of held) plan.release(); if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
