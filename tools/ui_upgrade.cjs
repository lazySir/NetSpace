// Isolated browser fixtures verify local history and device workflows without discovering the LAN.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('../.tools/qa/node_modules/playwright');
let base = process.env.NETSPACE_URL || '';
let fixtureServer = null;
const webRoot = path.resolve(__dirname, '../web');
const output = path.resolve(__dirname, '../artifacts');
const images = process.env.NETSPACE_DOC_IMAGES ? path.resolve(process.env.NETSPACE_DOC_IMAGES) : path.resolve(__dirname, '../docs/images');
const adapters = [
  { id: '9', alias: 'Ethernet', ip: '192.168.50.20', gateway: '192.168.50.1', cidr: '192.168.50.0/24', scanCidr: '192.168.50.0/24' },
  { id: '10', alias: 'Wi-Fi', ip: '192.168.60.20', gateway: '192.168.60.1', cidr: '192.168.60.0/24', scanCidr: '192.168.60.0/24' },
];
const blank = () => ({ alias: '', notes: '', group: '', known: false, ignored: false });
function snapshot(adapter, networkId, scanId, historical = false) {
  const devices = [
    { id: adapter.gateway, deviceKey: 'gateway', ip: adapter.gateway, hostname: 'ROUTER-FACTUAL', kind: 'gateway', mac: '02:00:00:00:00:01', status: 'resolved', profile: blank(), firstSeen: '2026-11-18T09:00:00Z', lastSeen: '2026-11-19T02:00:00Z', evidence: ['arp'] },
    { id: adapter.ip, deviceKey: 'workstation', ip: adapter.ip, hostname: historical ? 'HISTORICAL-PC' : 'WORKSTATION', kind: 'self', mac: '02:00:00:00:00:20', status: 'online', profile: blank(), firstSeen: '2026-11-18T09:00:00Z', lastSeen: '2026-11-19T02:00:00Z', evidence: ['self'] },
  ];
  return { networkId, scanId, interface: adapter, devices, links: [{ source: devices[0].id, target: devices[1].id }], scannedAt: historical ? '2026-11-18T09:00:00Z' : '2026-11-19T02:00:00Z', durationMs: 120, scope: { cidr: adapter.cidr, scanCidr: adapter.cidr }, warnings: [] };
}
function parseCsv(text) {
  const rows = [[]], quotedRows = []; let value = '', quoted = false, afterQuote = false, fieldStarted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') { value += '"'; index++; }
      else if (character === '"') { quoted = false; afterQuote = true; }
      else value += character;
    } else {
      if (afterQuote && character !== ',' && !(character === '\r' && text[index + 1] === '\n')) throw new Error('Invalid characters after CSV quote');
      if (character === '"') { if (value) throw new Error('Quote inside unquoted CSV field'); quoted = true; afterQuote = false; fieldStarted = true; quotedRows[rows.length - 1] = true; }
      else if (character === ',') { rows.at(-1).push(value); value = ''; afterQuote = false; fieldStarted = false; }
      else if (character === '\r' && text[index + 1] === '\n') { rows.at(-1).push(value); rows.push([]); value = ''; afterQuote = false; fieldStarted = false; index++; }
      else if (character === '\n') { rows.at(-1).push(value); rows.push([]); value = ''; afterQuote = false; fieldStarted = false; }
      else { value += character; fieldStarted = true; }
    }
  }
  if (quoted) throw new Error('Unterminated quoted CSV field');
  if (fieldStarted || rows.at(-1).length) rows.at(-1).push(value);
  return rows.filter((row, index) => row.length && !(row.length === 1 && row[0] === '' && !quotedRows[index]));
}
async function run() {
  fs.mkdirSync(output, { recursive: true });
  fs.mkdirSync(images, { recursive: true });
  if (!base) {
    fixtureServer = http.createServer((request, response) => {
      const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
      if (pathname.startsWith('/api/')) { response.writeHead(500); response.end('API calls must use Playwright fixtures'); return; }
      const file = path.resolve(webRoot, '.' + (pathname === '/' ? '/index.html' : pathname));
      if (!file.startsWith(webRoot + path.sep) || !fs.existsSync(file)) { response.writeHead(404); response.end(); return; }
      response.writeHead(200, { 'Content-Type': { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(response);
    });
    await new Promise(resolve => fixtureServer.listen(0, '127.0.0.1', resolve));
    base = 'http://127.0.0.1:' + fixtureServer.address().port;
  }
  assert.deepEqual(parseCsv('"edge""quote",,"multi\r\nline"\r\n'), [['edge"quote', '', 'multi\r\nline']], 'CSV parsing should retain escaped quotes, empty trailing fields and embedded CRLF');
  assert.deepEqual(parseCsv('""'), [['']], 'CSV parsing should retain a quoted single empty field');
  assert.throws(() => parseCsv('"closed"x'), /Invalid characters after CSV quote/);
  assert.throws(() => parseCsv('un"quoted'), /Quote inside unquoted CSV field/);
  assert.throws(() => parseCsv('"unterminated'), /Unterminated quoted CSV field/);
  const browser = await chromium.launch({ executablePath: process.env.NETSPACE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1100 }, reducedMotion: 'reduce', acceptDownloads: true });
    await context.addInitScript(() => {
      let permission = 'default';
      window.desktopNotifications = [];
      window.notificationPermissionRequests = 0;
      window.setNotificationPermission = value => { permission = value; };
      window.Notification = class {
        static get permission() { return permission; }
        static requestPermission() {
          window.notificationPermissionRequests++;
          permission = window.notificationPermissionOutcome || 'granted';
          return Promise.resolve(permission);
        }
        constructor(title, options = {}) {
          if (permission !== 'granted') throw new Error('notifications are not permitted');
          window.desktopNotifications.push({ title, body: options.body || '', tag: options.tag || '' });
          this.close = () => {};
        }
      };
    });
    const page = await context.newPage();
    const errors = [], external = [], posts = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (/^https?:/.test(request.url()) && !request.url().startsWith(base + '/')) external.push(request.url()); });
    const a = snapshot(adapters[0], 'network-A', 2), b = snapshot(adapters[1], 'network-B', 3), old = snapshot(adapters[0], 'network-A', 1, true);
    const comparisonBefore = snapshot(adapters[0], 'network-A', 4);
    comparisonBefore.devices.push({ id: '192.168.50.44', deviceKey: 'printer', ip: '192.168.50.44', hostname: 'PRINTER', kind: 'device', mac: '02:00:00:00:00:44', status: 'cached', profile: blank(), evidence: ['neighbor-cache'] });
    const comparisonAfter = snapshot(adapters[0], 'network-A', 5);
    comparisonAfter.devices = [comparisonAfter.devices[0], { ...comparisonAfter.devices[1], id: '192.168.50.21', ip: '192.168.50.21' }, { id: '192.168.50.45', deviceKey: 'nas', ip: '192.168.50.45', hostname: 'LAB-NAS', kind: 'device', mac: '02:00:00:00:00:45', status: 'resolved', profile: blank(), evidence: ['arp'] }];
    delete comparisonBefore.devices[1].deviceKey;
    delete comparisonAfter.devices[1].deviceKey;
    comparisonAfter.devices[1].mac = '0200.0000.0020';
    const comparisonSame = { ...comparisonAfter, scanId: 7, scannedAt: '2026-11-19T03:00:00Z' };
    const comparisonForeign = snapshot(adapters[1], 'network-B', 6);
    let live = a, failSave = false, stateReads = 0, delayHistory = false, availableAdapters = adapters, networkCatalogue = [a, b], availableHistoryIds = null;
    let pollScanFixture = false, scanAwaitingPoll = false, scanCompletion = null, releaseScanCompletion = null;
    let releaseEvents = null, releaseMonitor = null, releaseOldState = null, releaseComparison = null, releaseCleanupReplay = null, holdCleanupReplay = false, holdNextEvents = false, holdNextMonitor = false, holdNextState = false, delayComparison = false, crossNetworkComparison = false;
    const cleanupIdA = 'a'.repeat(32), cleanupIdB = 'b'.repeat(32);
    let dataRevision = 0;
    let cleanupCatalogue = [
      { id: cleanupIdA, label: 'Ethernet 测试网络', cidr: '192.168.50.0/24', lastSeen: a.scannedAt, deviceCount: 2, scanCount: 3, eventCount: 5 },
      { id: cleanupIdB, label: 'Wi-Fi 测试网络', cidr: '192.168.60.0/24', lastSeen: b.scannedAt, deviceCount: 2, scanCount: 1, eventCount: 0 },
    ];
    let monitor = { enabled: false, interfaceId: null, intervalSeconds: 300, nextScanAt: null, error: null, notificationsEnabled: true };
    const events = [
      { id: 11, networkId: 'network-A', scanId: 2, deviceKey: 'workstation', kind: 'new', ip: a.interface.ip, previousIp: null, name: '工作站', occurredAt: a.scannedAt, read: false, notify: true },
      { id: 10, networkId: 'network-A', scanId: 2, deviceKey: 'gateway', kind: 'returned', ip: a.interface.gateway, previousIp: null, name: '路由器', occurredAt: a.scannedAt, read: true, notify: false },
      { id: 9, networkId: 'network-A', scanId: 2, deviceKey: 'printer', kind: 'ip_changed', ip: '192.168.50.31', previousIp: '192.168.50.30', name: '客厅网络打印机', occurredAt: a.scannedAt, read: true, notify: false },
      { id: 7, networkId: 'network-A', scanId: 2, deviceKey: 'printer-2', kind: 'ip_changed', ip: '192.168.50.130', previousIp: '192.168.50.129', name: '书房打印机', occurredAt: a.scannedAt, read: true, notify: false },
      { id: 8, networkId: 'network-A', scanId: 2, deviceKey: 'camera', kind: 'not_seen', ip: '192.168.50.32', previousIp: null, name: '摄像头', occurredAt: a.scannedAt, read: true, notify: false },
      { id: 1002, networkId: 'network-B', scanId: 3, deviceKey: 'foreign-device', kind: 'new', ip: '192.168.60.45', previousIp: null, name: '其他网络设备', occurredAt: b.scannedAt, read: false, notify: true },
    ];
    await context.route('**/api/**', async route => {
      const req = route.request(), url = new URL(req.url()), body = req.method() === 'POST' ? req.postDataJSON() : null;
      if (url.pathname === '/api/history/1' && holdCleanupReplay) { holdCleanupReplay = false; await new Promise(resolve => { releaseCleanupReplay = resolve; }); }
      else if (url.pathname === '/api/history/1' && delayHistory) await new Promise(resolve => setTimeout(resolve, 900));
      if (url.pathname === '/api/history/4' && delayComparison) await new Promise(resolve => { releaseComparison = resolve; });
      if (body) posts.push({ path: url.pathname, body });
      let json;
      if (url.pathname === '/api/interfaces') json = { interfaces: availableAdapters, error: null };
      else if (url.pathname === '/api/state') {
        stateReads++;
        if (scanAwaitingPoll) { await scanCompletion; scanAwaitingPoll = false; json = { status: 'complete', progress: { phase: 'complete', completed: 2, total: 2, message: '发现完成' }, result: live, error: null, monitor, dataRevision }; }
        else json = { status: 'complete', result: live, error: null, monitor, dataRevision };
        // Exercise the legacy settings fallback only while its stale-read fixture is armed.
        if (holdNextMonitor) { json = { ...json }; delete json.monitor; }
        if (holdNextState) {
          holdNextState = false;
          json = { ...json, result: { ...live, devices: live.devices.map(device => device.deviceKey === 'gateway' ? { ...device, profile: blank() } : device) } };
          await new Promise(resolve => { releaseOldState = resolve; });
        }
      }
      else if (url.pathname === '/api/networks') json = { networks: networkCatalogue.map(result => ({ id: result.networkId, label: result.interface.alias, cidr: result.interface.cidr, gateway: result.interface.gateway, lastSeen: result.scannedAt, deviceCount: 2 })) };
      else if (url.pathname === '/api/data-cleanup' && req.method() === 'GET') json = { networks: cleanupCatalogue };
      else if (url.pathname === '/api/data-cleanup' && req.method() === 'POST') {
        const target = cleanupCatalogue.find(item => item.id === body.networkId);
        if (!target || body.confirmed !== true || Object.keys(body).sort().join(',') !== 'confirmed,networkId') return route.fulfill({ status: 400, json: { error: '确认字段无效' } });
        const deletedNetworkId = body.networkId === cleanupIdA ? 'network-A' : 'network-B';
        cleanupCatalogue = cleanupCatalogue.filter(item => item.id !== body.networkId);
        networkCatalogue = networkCatalogue.filter(result => result.networkId !== deletedNetworkId);
        availableHistoryIds = new Set(deletedNetworkId === 'network-A' ? [3] : [1, 2, 4, 5, 6, 7]);
        if (live?.networkId === deletedNetworkId) live = null;
        dataRevision++; json = { deleted: true, counts: { deviceCount: target.deviceCount, scanCount: target.scanCount, eventCount: target.eventCount }, dataRevision };
      }
      else if (url.pathname === '/api/history') { const networkId = url.searchParams.get('networkId') || 'network-A'; json = { scans: (networkId === 'network-A' ? [a, old, comparisonBefore, comparisonAfter, comparisonSame] : [b]).filter(result => !availableHistoryIds || availableHistoryIds.has(result.scanId)).map(result => ({ id: result.scanId, networkId, scannedAt: result.scannedAt, deviceCount: result.devices.length, changeCount: 1, durationMs: 120 })) }; }
      else if (url.pathname === '/api/history/1') json = { result: old };
      else if (url.pathname === '/api/history/2') json = { result: a };
      else if (url.pathname === '/api/history/3') json = { result: b };
      else if (url.pathname === '/api/history/4') json = { result: crossNetworkComparison ? comparisonForeign : comparisonBefore };
      else if (url.pathname === '/api/history/5') json = { result: comparisonAfter };
      else if (url.pathname === '/api/history/6') json = { result: comparisonForeign };
      else if (url.pathname === '/api/history/7') json = { result: comparisonSame };
      else if (url.pathname === '/api/devices') json = { devices: (url.searchParams.get('networkId') === 'network-B' ? b : a).devices.map(device => ({ ...device, present: true })) };
      else if (url.pathname === '/api/profile') {
        if (failSave) return route.fulfill({ status: 500, json: { error: '档案暂时无法写入，请重试。' } });
        const result = body.networkId === 'network-B' ? b : a, device = result.devices.find(item => item.deviceKey === body.deviceKey);
        assert.ok(device, 'profile must use network-scoped stable device key');
        device.profile = Object.fromEntries(['alias', 'notes', 'group', 'known', 'ignored'].map(key => [key, body[key]]));
        json = { profile: device.profile };
      } else if (url.pathname === '/api/monitor') {
        if (body) { if (body.enabled) assert.equal(body.interfaceId, '9'); monitor = { ...monitor, ...body, nextScanAt: body.enabled === false ? null : '2026-11-19T03:00:00Z' }; }
        json = { ...monitor };
        if (!body && holdNextMonitor) { holdNextMonitor = false; await new Promise(resolve => { releaseMonitor = resolve; }); }
      } else if (url.pathname === '/api/events/read') { let updated = 0; for (const event of events) if (body.allUnread ? event.networkId === body.networkId && !event.read : body.eventIds.includes(event.id)) { event.read = true; updated++; } json = { updated }; }
      else if (url.pathname === '/api/events') {
        const filtered = events.filter(event => event.networkId === (url.searchParams.get('networkId') || 'network-A'));
        json = { events: filtered.slice(0, 50).map(event => ({ ...event })), unreadCount: filtered.filter(event => !event.read && event.notify).length, notificationsEnabled: monitor.notificationsEnabled };
        if (holdNextEvents) { holdNextEvents = false; await new Promise(resolve => { releaseEvents = resolve; }); }
      }
      else if (url.pathname === '/api/scan') {
        live = body.interfaceId === '10' ? b : a;
        if (pollScanFixture) { pollScanFixture = false; scanAwaitingPoll = true; json = { status: 'scanning', progress: { phase: 'probing', completed: 1, total: 2, message: '正在发现设备…' }, result: null, error: null, monitor }; }
        else json = { status: 'complete', result: live, error: null, monitor };
      }
      else return route.fulfill({ status: 404, json: { error: 'fixture path missing ' + url.pathname } });
      return route.fulfill({ json });
    });
    await page.goto(base, { waitUntil: 'networkidle' });
    pollScanFixture = true;
    scanCompletion = new Promise(resolve => { releaseScanCompletion = resolve; });
    const readsBeforeScan = stateReads;
    const polledScan = page.waitForRequest(request => scanAwaitingPoll && new URL(request.url()).pathname === '/api/state', { timeout: 4000 });
    try {
      await page.locator('#scan-button').click();
      await polledScan;
      assert.equal(await page.locator('#scan-button').isDisabled(), true, 'scan completion stays deferred while checking its active controls');
      assert.equal(await page.locator('#data-cleanup-open').isDisabled(), true, 'cleanup must be unavailable while discovery is active');
    } finally { releaseScanCompletion(); }
    await page.waitForFunction(() => !document.querySelector('#scan-button').disabled, null, { timeout: 4000 });
    assert.ok(stateReads > readsBeforeScan, 'a running manual scan should poll state until it completes');
    await page.locator('#tab-history').click();
    await page.waitForFunction(() => document.querySelector('#history-compare-source option[value="4"]') && document.querySelector('#history-compare-target option[value="5"]'));
    await page.locator('#history-compare-source').selectOption('4');
    await page.locator('#history-compare-target').selectOption('5');
    await page.locator('#history-compare-button').click();
    await page.waitForFunction(() => document.querySelector('#history-comparison-status').textContent.includes('新增 1'));
    await page.evaluate(() => { document.querySelector('#toast').hidden = true; document.activeElement.blur(); window.scrollTo(0, 0); });
    await page.screenshot({ path: path.join(images, 'netspace-history-comparison.png'), fullPage: true });
    events[0].name = '工作站';
    await page.locator('#tab-events').click();
    await page.waitForFunction(() => document.querySelector('#event-list').textContent.includes('工作站') && !document.querySelector('#events-csv-button').disabled);
    await page.evaluate(() => { document.querySelector('#toast').hidden = true; document.activeElement.blur(); window.scrollTo(0, 0); });
    await page.screenshot({ path: path.join(images, 'netspace-events-export.png'), fullPage: true });
    await page.locator('#tab-devices').click();
    assert.equal(await page.evaluate(() => window.notificationPermissionRequests), 0, 'page load must not request desktop notification permission');
    await page.locator('#desktop-notifications-toggle').waitFor();
    assert.equal(await page.locator('#desktop-notifications-toggle').innerText(), '启用桌面提醒');
    await page.locator('#needs-review-filter').check();
    assert.equal(await page.locator('#device-list button').count(), 1, 'review queue should contain the unreviewed gateway while excluding the local computer');
    await page.locator('#needs-review-filter').uncheck();
    await page.locator('#device-list button').first().click();
    await page.locator('#profile-alias').waitFor({ state: 'visible', timeout: 1800 });
    assert.equal(await page.locator('#monitor-interval').count(), 1, 'monitor toolbar must exist');
    await page.locator('#profile-alias').fill('<img src=x onerror=alert(1)>我的路由器');
    await page.locator('#profile-notes').fill('客厅机柜，保留原始主机名称');
    await page.locator('#profile-group').fill('家庭设备');
    await page.locator('#profile-known').check();
    await page.locator('#profile-save').click();
    await page.waitForFunction(() => document.querySelector('#profile-status').textContent.includes('已保存'));
    assert.equal(await page.locator('#device-group-filter option').filter({ hasText: '家庭设备' }).count(), 1, 'saving a profile should add its group to the live filter');
    await page.locator('#device-group-filter').selectOption({ label: '家庭设备' });
    assert.equal(await page.locator('#device-list button').count(), 1, 'saving a profile group should make the device filterable immediately');
    await page.locator('#device-group-filter').selectOption('');
    await page.locator('#needs-review-filter').check();
    assert.equal(await page.locator('#device-list button').count(), 0, 'marking the gateway as known should remove it from the review queue');
    await page.locator('#needs-review-filter').uncheck();
    assert.ok((await page.locator('#device-list').innerText()).includes('<img src=x onerror=alert(1)>我的路由器'));
    assert.equal(await page.locator('#device-list img').count(), 0, 'alias must render as safe text');
    assert.equal(await page.locator('#detail-hostname').innerText(), 'ROUTER-FACTUAL', 'alias must not replace factual hostname');
    await page.waitForFunction(() => document.querySelector('#scene-labels').textContent.includes('我的路由器'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#device-list button').first().click();
    assert.equal(await page.locator('#profile-group').inputValue(), '家庭设备', 'saved profile must survive a reload');
    await page.locator('#profile-group').fill('办公设备');
    await page.locator('#profile-save').click();
    await page.waitForFunction(() => document.querySelector('#profile-status').textContent.includes('已保存'));
    assert.equal(await page.locator('#device-group-filter option').filter({ hasText: '办公设备' }).count(), 1, 'changing a saved group should add its new filter option');
    assert.equal(await page.locator('#device-group-filter option').filter({ hasText: '家庭设备' }).count(), 0, 'changing a saved group should remove its unused old option');
    await page.locator('#profile-group').fill('');
    await page.locator('#profile-save').click();
    await page.waitForFunction(() => document.querySelector('#profile-status').textContent.includes('已保存'));
    assert.equal(await page.locator('#device-group-filter option').filter({ hasText: '办公设备' }).count(), 0, 'clearing a saved group should remove its unused option');
    await page.locator('#device-group-filter').selectOption('ungrouped');
    assert.equal(await page.locator('#device-list button').count(), 2, 'cleared live profiles should appear in the ungrouped filter');
    await page.locator('#device-group-filter').selectOption('');
    const externalReads = stateReads;
    live = { ...a, scanId: 4, devices: a.devices.map(device => device.kind === 'self' ? { ...device, hostname: 'EXTERNAL-MANUAL-PC' } : device) };
    await page.waitForFunction(() => document.querySelector('#device-list').textContent.includes('EXTERNAL-MANUAL-PC'), null, { timeout: 4500 });
    assert.ok(stateReads > externalReads, 'an external manual completion must be observed with monitoring disabled');
    live = a;
    holdNextState = true;
    for (let retry = 0; !releaseOldState && retry < 40; retry++) await page.waitForTimeout(100);
    assert.ok(releaseOldState, 'fixture must hold an old profile snapshot');
    await page.locator('#profile-alias').fill('saved alias');
    await page.locator('#profile-save').click();
    await page.waitForFunction(() => document.querySelector('#profile-status').textContent.includes('已保存'));
    releaseOldState(); releaseOldState = null;
    await page.waitForTimeout(250);
    assert.equal(await page.locator('#profile-alias').inputValue(), 'saved alias', 'a stale in-flight state response must not undo a saved profile');
    await page.locator('#profile-notes').fill('second edit after stale response');
    await page.locator('#profile-save').click();
    await page.waitForFunction(() => document.querySelector('#profile-status').textContent.includes('已保存'));
    assert.equal(posts.filter(post => post.path === '/api/profile').at(-1).body.alias, 'saved alias', 'a later field edit must preserve a profile saved before a stale response');
    await page.evaluate(() => {
      window.newDeviceToasts = 0;
      new MutationObserver(() => { if (document.querySelector('#toast').textContent.includes('台新设备')) window.newDeviceToasts++; }).observe(document.querySelector('#toast'), { childList: true, subtree: true, characterData: true });
    });
    await page.locator('#profile-alias').fill('未保存的草稿');
    await page.locator('#monitor-interval').selectOption('60');
    await page.locator('#monitor-toggle').click();
    await page.waitForFunction(() => document.querySelector('#monitor-toggle').textContent.includes('停止'));
    const readsBefore = stateReads;
    await page.waitForTimeout(3600);
    assert.ok(stateReads > readsBefore, 'running monitor must observe server completions');
    assert.equal(await page.locator('#profile-alias').inputValue(), '未保存的草稿', 'background polling must preserve dirty input');
    assert.equal(await page.evaluate(() => window.newDeviceToasts), 0, 'polling the same event must not repeat a notification');
    await page.locator('#mute-toggle').click();
    await page.waitForFunction(() => document.querySelector('#mute-toggle').getAttribute('aria-pressed') === 'true');
    assert.equal(monitor.notificationsEnabled, false);
    await page.locator('#monitor-toggle').click();
    failSave = true;
    await page.locator('#profile-save').click();
    await page.locator('#profile-status').filter({ hasText: '暂时无法写入' }).waitFor();
    assert.equal(await page.locator('#profile-alias').inputValue(), '未保存的草稿', 'save failure must keep user input');
    failSave = false;
    await page.locator('#tab-events').click();
    await page.locator('#event-list').filter({ hasText: '新设备' }).waitFor();
    assert.equal(await page.locator('#unread-count').innerText(), '1');
    assert.equal(await page.locator('#events-csv-button').isDisabled(), false, 'loaded live network events should enable CSV export');
    assert.equal(await page.locator('#event-kind-filter').count(), 1, 'network events should expose a type filter');
    assert.equal(await page.locator('#event-search').count(), 1, 'network events should expose a text search');
    assert.equal(await page.locator('#event-list li').count(), 5, 'all selected-network events should be visible before filtering');
    const eventControlWidths = await page.evaluate(() => ['#event-search', '#event-kind-filter'].map(selector => document.querySelector(selector).getBoundingClientRect().width));
    assert.ok(Math.abs(eventControlWidths[0] - eventControlWidths[1]) < 4, 'event search and type filter should fill the narrow workspace panel equally');
    await page.locator('#event-kind-filter').selectOption('ip_changed');
    assert.deepEqual(await page.locator('#event-list li').evaluateAll(rows => rows.map(row => row.dataset.eventId)), ['9', '7'], 'event type filter should keep only matching event kinds');
    assert.equal(await page.locator('#unread-count').innerText(), '1', 'view filters should not change the selected network unread total');
    await page.locator('#event-search').fill('客厅网络打色机');
    assert.deepEqual(await page.locator('#event-list li').evaluateAll(rows => rows.map(row => row.dataset.eventId)), ['9'], 'fuzzy event search should tolerate a small device-name typo and compose with the type filter');
    await page.locator('#event-kind-filter').selectOption('');
    assert.deepEqual(await page.locator('#event-list li').evaluateAll(rows => rows.map(row => row.dataset.eventId)), ['9'], 'clearing the type filter should retain matching fuzzy search results');
    await page.locator('#event-search').fill('50.30');
    assert.deepEqual(await page.locator('#event-list li').evaluateAll(rows => rows.map(row => row.dataset.eventId)), ['9'], 'event search should match the previous address of an IP-change record');
    await page.locator('#event-search').fill('30');
    assert.deepEqual(await page.locator('#event-list li').evaluateAll(rows => rows.map(row => row.dataset.eventId)), ['9', '7'], 'IP queries should use literal substrings, so a short fragment can match both .30 and .130');
    await page.locator('#event-search').fill('50.30');
    const filteredEventsPromise = page.waitForEvent('download');
    await page.locator('#events-csv-button').click();
    const filteredEventsDownload = await filteredEventsPromise;
    await filteredEventsDownload.saveAs(path.join(output, 'network-events-filtered.csv'));
    const filteredEvents = parseCsv(fs.readFileSync(path.join(output, 'network-events-filtered.csv'), 'utf8').slice(1));
    assert.equal(filteredEvents.length, 2, 'event CSV should include the header and only the visible filtered event');
    assert.equal(filteredEvents[1][1], '9', 'event CSV should reuse the visible search result');
    assert.equal(filteredEvents[1][6], '192.168.50.30', 'filtered event CSV should preserve the previous IP address');
    await page.locator('#event-search').fill('完全不存在的虚构设备');
    assert.equal(await page.locator('#event-list li').count(), 0, 'a non-matching query should hide every event');
    assert.equal(await page.locator('#events-csv-button').isDisabled(), true, 'event CSV should disable when the visible result is empty');
    assert.ok((await page.locator('#events-empty').innerText()).includes('没有匹配'), 'empty search results should explain that filters found no events');
    await page.locator('#event-search').fill('');
    assert.equal(await page.locator('#event-list li').count(), 5, 'clearing event search should restore all current-network events');
    assert.equal(await page.locator('#events-csv-button').isDisabled(), false, 'clearing event search should re-enable event CSV');
    events[0].name = '=HYPERLINK("https://example.invalid")<svg onload=alert(1)>新设备, "quoted"\r\nline two';
    await page.waitForFunction(() => document.querySelector('#event-list').textContent.includes('HYPERLINK('), null, { timeout: 5000 });
    assert.equal(await page.locator('#event-list svg').count(), 0, 'hostile event names must render as safe text');
    const eventsCsvPromise = page.waitForEvent('download');
    await page.locator('#events-csv-button').click();
    const eventsCsvDownload = await eventsCsvPromise;
    assert.match(eventsCsvDownload.suggestedFilename(), /^netspace-EVENTS-.*\.csv$/);
    const eventsCsvPath = path.join(output, 'network-events.csv');
    await eventsCsvDownload.saveAs(eventsCsvPath);
    const eventsCsvBytes = fs.readFileSync(eventsCsvPath);
    assert.equal(eventsCsvBytes.subarray(0, 3).toString('hex'), 'efbbbf', 'events CSV should include a UTF-8 BOM');
    const parsedEvents = parseCsv(eventsCsvBytes.subarray(3).toString('utf8'));
    assert.deepEqual(parsedEvents[0], ['来源', '事件编号', '导出时间', '事件时间', '变化类型', '设备名称', '之前 IP', '当前 IP', '网络范围', '说明']);
    assert.equal(parsedEvents.length, 6, 'events CSV should contain the loaded network events and no other network');
    assert.equal(parsedEvents.every(row => row.length === 10), true, 'each event row should retain the complete CSV shape');
    const formulaEventRow = parsedEvents.find(row => row[1] === '11');
    assert.equal(formulaEventRow[0], '本地网络变化记录');
    assert.equal(formulaEventRow[4], '新设备');
    assert.equal(formulaEventRow[5], "'=HYPERLINK(\"https://example.invalid\")<svg onload=alert(1)>新设备, \"quoted\"\r\nline two");
    const changedEventRow = parsedEvents.find(row => row[1] === '9');
    assert.equal(changedEventRow[4], 'IP 已变化');
    assert.equal(changedEventRow[6], '192.168.50.30'); assert.equal(changedEventRow[7], '192.168.50.31');
    const missingEventRow = parsedEvents.find(row => row[1] === '8');
    assert.equal(missingEventRow[6], '192.168.50.32'); assert.equal(missingEventRow[7], '');
    assert.equal(missingEventRow[9], '本次未见不代表已确认离线');
    await page.setViewportSize({ width: 320, height: 800 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'network event export must fit a 320px screen');
    assert.ok(await page.locator('#events-csv-button').isVisible(), 'network event export should remain visible on a 320px screen');
    await page.setViewportSize({ width: 1600, height: 1100 });
    await page.locator('#events-read').click();
    await page.waitForFunction(() => document.querySelector('#unread-count').textContent === '0');
    assert.deepEqual(posts.find(post => post.path === '/api/events/read').body, { networkId: 'network-A', allUnread: true });
    events.unshift({ ...events[0], id: 12, read: false, name: '家庭打印机', deviceKey: 'printer' });
    await page.waitForTimeout(3300);
    assert.equal(await page.evaluate(() => window.newDeviceToasts), 0, 'muted new events must be recorded without a toast');
    assert.equal(await page.locator('#unread-count').innerText(), '1');
    await page.locator('#mute-toggle').click();
    await page.waitForTimeout(3300);
    assert.equal(await page.evaluate(() => window.newDeviceToasts), 1, 'an unread new device should notify once when reminders resume');
    await page.waitForTimeout(3300);
    assert.equal(await page.evaluate(() => window.newDeviceToasts), 1, 'new-device notification must stay deduplicated across repeated event refreshes');
    await page.locator('#events-read').click();
    await page.waitForFunction(() => document.querySelector('#unread-count').textContent === '0' && !document.querySelector('#mute-toggle').disabled);
    const toastCount = await page.evaluate(() => window.newDeviceToasts);
    holdNextEvents = true;
    for (let retry = 0; !releaseEvents && retry < 60; retry++) await page.waitForTimeout(100);
    assert.ok(releaseEvents, 'fixture must hold an event response before mute');
    events.unshift({ ...events[0], id: 13, read: false, name: '异步变化中的新设备', deviceKey: 'late-device' });
    await page.locator('#mute-toggle').click();
    await page.waitForFunction(() => document.querySelector('#mute-toggle').getAttribute('aria-pressed') === 'true');
    releaseEvents(); releaseEvents = null;
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#mute-toggle').getAttribute('aria-pressed'), 'true', 'stale event GET cannot reverse a newer mute');
    assert.equal(await page.evaluate(() => window.newDeviceToasts), toastCount, 'stale event GET cannot notify after a successful mute');
    holdNextMonitor = true;
    for (let retry = 0; !releaseMonitor && retry < 60; retry++) await page.waitForTimeout(100);
    assert.ok(releaseMonitor, 'fixture must hold the monitor GET');
    await page.locator('#mute-toggle').click();
    await page.waitForFunction(() => document.querySelector('#mute-toggle').getAttribute('aria-pressed') === 'false');
    releaseMonitor(); releaseMonitor = null;
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#mute-toggle').getAttribute('aria-pressed'), 'false', 'stale monitor GET cannot reverse the newer unmute');
    events.length = 0;
    await page.waitForFunction(() => document.querySelector('#events-csv-button').disabled);
    assert.equal(await page.locator('#events-csv-button').isDisabled(), true, 'event CSV export should be disabled when no current-network events are loaded');
    for (let index = 50; index >= 0; index--) events.push({ id: 100 + index, networkId: 'network-A', scanId: 2, deviceKey: 'device-' + index, kind: 'new', ip: '192.168.50.' + (index + 2), name: '未读设备 ' + index, occurredAt: a.scannedAt, read: false, notify: true });
    events.push({ ...events[0], id: 999, networkId: 'network-B' });
    await page.waitForFunction(() => document.querySelector('#unread-count').textContent === '51', null, { timeout: 5000 });
    assert.equal(await page.locator('#event-list li').count(), 50);
    const latestFiftyPromise = page.waitForEvent('download');
    await page.locator('#events-csv-button').click();
    const latestFiftyDownload = await latestFiftyPromise;
    await latestFiftyDownload.saveAs(path.join(output, 'network-events-latest-50.csv'));
    const latestFiftyRows = parseCsv(fs.readFileSync(path.join(output, 'network-events-latest-50.csv'), 'utf8').slice(1));
    assert.equal(latestFiftyRows.length, 51, 'events CSV should cap output to the 50 loaded records');
    assert.equal(latestFiftyRows.some(row => row[1] === '999'), false, 'events CSV must exclude other networks');
    assert.equal(latestFiftyRows.some(row => row[1] === '150'), true, 'events CSV should include the newest loaded event');
    assert.equal(latestFiftyRows.some(row => row[1] === '100'), false, 'events CSV must not claim events that were not loaded');
    await page.locator('#events-read').click();
    await page.waitForTimeout(200);
    assert.equal(await page.locator('#unread-count').innerText(), '0', 'mark-read must clear all51 unread records, including the hidden oldest record');
    assert.equal(events.find(event => event.id === 999).read, false, 'mark-read must preserve unread events belonging to another network');
    await page.locator('#tab-history').click();
    assert.equal(await page.locator('#history-compare-source').count(), 1, 'history should provide a source snapshot selector for comparisons');
    assert.equal(await page.locator('#history-compare-target').count(), 1, 'history should provide a target snapshot selector for comparisons');
    assert.equal(await page.locator('#history-compare-button').count(), 1, 'history should provide an explicit comparison action');
    assert.equal(await page.locator('#history-csv-button').count(), 1, 'history should provide a CSV export action for snapshot differences');
    assert.equal(await page.locator('#history-csv-button').isDisabled(), true, 'difference CSV should stay disabled before a comparison exists');
    await page.waitForFunction(() => document.querySelector('#history-compare-source option[value="4"]') && document.querySelector('#history-compare-target option[value="5"]'));
    await page.locator('#history-compare-source').selectOption('4');
    await page.locator('#history-compare-target').selectOption('5');
    await page.locator('#history-compare-button').click();
    await page.waitForFunction(() => document.querySelector('#history-comparison-status').textContent.includes('新增 1'));
    const compareSummary = await page.locator('#history-comparison-status').innerText();
    assert.match(compareSummary, /IP 变化 1/); assert.match(compareSummary, /本次未见 1/); assert.match(compareSummary, /未变化 1/);
    assert.equal(await page.locator('#history-csv-button').isDisabled(), false, 'difference CSV should enable after a comparison completes');
    const comparisonCsvPromise = page.waitForEvent('download');
    await page.locator('#history-csv-button').click();
    const comparisonCsv = await comparisonCsvPromise;
    const comparisonCsvPath = path.join(output, 'history-comparison.csv');
    await comparisonCsv.saveAs(comparisonCsvPath);
    const comparisonCsvBytes = fs.readFileSync(comparisonCsvPath);
    assert.equal(comparisonCsvBytes.subarray(0, 3).toString('hex'), 'efbbbf', 'difference CSV should include a UTF-8 BOM');
    const comparisonCsvText = comparisonCsvBytes.subarray(3).toString('utf8');
    assert.ok(comparisonCsvText.includes('历史快照差异'), 'difference CSV should identify its source');
    assert.ok(comparisonCsvText.includes('新增') && comparisonCsvText.includes('IP 变化') && comparisonCsvText.includes('本次未见'), 'difference CSV should include each change category');
    assert.ok(comparisonCsvText.includes('192.168.50.21') && comparisonCsvText.includes('192.168.50.44'), 'difference CSV should include new and previous addresses');
    comparisonAfter.devices[2].profile = { ...blank(), alias: '=HYPERLINK("https://example.invalid")', group: '+SUM(1,2)', notes: 'line one, "quoted"\r\nline two' };
    await page.locator('#history-compare-button').click();
    await page.waitForFunction(() => document.querySelector('#history-comparison-status').textContent.includes('新增 1'));
    const protectedCsvPromise = page.waitForEvent('download');
    await page.locator('#history-csv-button').click();
    const protectedCsv = await protectedCsvPromise;
    await protectedCsv.saveAs(path.join(output, 'history-comparison-protected.csv'));
    const parsedComparison = parseCsv(fs.readFileSync(path.join(output, 'history-comparison-protected.csv'), 'utf8').slice(1));
    assert.deepEqual(parsedComparison[0], ['来源', '导出时间', '网络范围', '起始快照时间', '对比快照时间', '变化类型', '设备名称', 'MAC 地址', '稳定记录标识', '起始 IP 地址', '对比 IP 地址', '起始状态', '对比状态', '分组', '备注', '说明']);
    assert.equal(parsedComparison.length, 4, 'difference CSV should export only added, changed and missing devices');
    const addedRow = parsedComparison.find(row => row[5] === '新增');
    assert.equal(addedRow[0], '历史快照差异'); assert.equal(addedRow[2], '192.168.50.0/24');
    assert.equal(addedRow[6], "'=HYPERLINK(\"https://example.invalid\")");
    assert.equal(addedRow[7], '02:00:00:00:00:45'); assert.equal(addedRow[10], '192.168.50.45');
    assert.equal(addedRow[13], "'+SUM(1,2)");
    assert.equal(addedRow[14], 'line one, "quoted"\r\nline two');
    const changedRow = parsedComparison.find(row => row[5] === 'IP 变化');
    assert.equal(changedRow[9], '192.168.50.20'); assert.equal(changedRow[10], '192.168.50.21');
    const missingRow = parsedComparison.find(row => row[5] === '本次未见');
    assert.equal(missingRow[9], '192.168.50.44'); assert.equal(missingRow[10], '');
    assert.equal(missingRow[15], '本次未见不代表已确认离线');
    assert.ok(parsedComparison.slice(1).every(row => row.length === 16), 'each comparison row must preserve the complete CSV field shape');
    assert.equal(changedRow[8], 'mac:020000000020', 'CSV identity must follow the comparison MAC fallback when deviceKey is absent');
    comparisonAfter.devices[2].profile = blank();
    await page.locator('#history-compare-button').click();
    await page.waitForFunction(() => document.querySelector('#history-comparison-status').textContent.includes('新增 1'));
    assert.equal(await page.locator('#history-comparison-list [data-change-kind="added"]').count(), 1);
    assert.equal(await page.locator('#history-comparison-list [data-change-kind="ip-changed"]').count(), 1);
    assert.equal(await page.locator('#history-comparison-list [data-change-kind="missing"]').count(), 1);
    assert.equal(await page.locator('#history-comparison-list img').count(), 0, 'untrusted snapshot names must render as plain text');
    assert.ok((await page.locator('#history-comparison-list').innerText()).includes('LAB-NAS'));
    availableHistoryIds = new Set([1, 2, 5, 7]);
    await page.waitForFunction(() => !document.querySelector('#history-compare-source option[value="4"]'), null, { timeout: 7000 });
    assert.equal(await page.locator('#history-comparison-list li').count(), 0, 'pruning a selected snapshot must clear the result for the prior pair');
    assert.equal(await page.locator('#history-csv-button').isDisabled(), true, 'pruning a selected snapshot must disable its stale CSV export');
    assert.ok((await page.locator('#history-comparison-status').innerText()).includes('选择两次'), 'pruning must replace the stale comparison summary');
    availableHistoryIds = null;
    await page.waitForFunction(() => document.querySelector('#history-compare-source option[value="4"]'), null, { timeout: 7000 });
    comparisonAfter.devices[2].hostname = '<img src=x onerror=alert(1)> NAS';
    await page.locator('#history-compare-button').click();
    await page.waitForFunction(() => document.querySelector('#history-comparison-list').textContent.includes('<img src=x onerror=alert(1)> NAS'));
    assert.equal(await page.locator('#history-comparison-list img').count(), 0, 'hostile snapshot names must remain plain text');
    await page.locator('#history-compare-source').selectOption('5');
    await page.locator('#history-compare-target').selectOption('7');
    await page.locator('#history-compare-button').click();
    await page.waitForFunction(() => document.querySelector('#history-comparison-status').textContent.includes('未变化 3'));
    assert.equal(await page.locator('#history-comparison-list .comparison-no-change').count(), 1, 'identical snapshots should show a clear empty-diff message');
    assert.equal(await page.locator('#history-csv-button').isDisabled(), true, 'an identical comparison should not offer an empty difference export');
    await page.locator('#history-compare-source').selectOption('4');
    await page.locator('#history-compare-target').selectOption('5');
    await page.setViewportSize({ width: 375, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'history comparison must fit a 375px screen');
    assert.ok(await page.locator('#history-comparison-section').isVisible(), 'history comparison controls remain available on narrow screens');
    await page.locator('#history-compare-button').click();
    await page.waitForFunction(() => document.querySelector('#history-comparison-status').textContent.includes('新增 1'));
    await page.setViewportSize({ width: 1600, height: 1100 });
    await page.setViewportSize({ width: 320, height: 800 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'history difference export must fit a 320px screen');
    assert.ok(await page.locator('#history-csv-button').isVisible(), 'history difference export remains visible on a 320px screen');
    await page.setViewportSize({ width: 1600, height: 1100 });
    await page.locator('#history-compare-target').selectOption('4');
    assert.equal(await page.locator('#history-compare-button').isDisabled(), true, 'the same snapshot cannot be compared against itself');
    await page.locator('#history-compare-target').selectOption('5');
    crossNetworkComparison = true; await page.locator('#history-compare-button').click();
    await page.waitForFunction(() => document.querySelector('#history-comparison-status').textContent.includes('不属于当前网络'));
    crossNetworkComparison = false;
    delayComparison = true; await page.locator('#history-compare-button').click();
    for (let retry = 0; !releaseComparison && retry < 40; retry++) await page.waitForTimeout(100);
    assert.ok(releaseComparison, 'fixture should hold an in-flight history comparison');
    await page.locator('#tab-events').click();
    await page.locator('#event-kind-filter').selectOption('new');
    await page.locator('#event-search').fill('旧网络设备');
    await page.locator('#network-filter').selectOption('network-B');
    await page.waitForFunction(() => document.querySelector('#history-scan option[value="3"]'));
    assert.equal(await page.locator('#event-kind-filter').inputValue(), '', 'switching networks should clear the old event type filter');
    assert.equal(await page.locator('#event-search').inputValue(), '', 'switching networks should clear the old event search');
    assert.deepEqual(await page.locator('#event-list li').evaluateAll(rows => rows.map(row => row.dataset.eventId)), ['999'], 'the new network should show only its own changes after filters reset');
    await page.waitForFunction(() => !document.querySelector('#events-csv-button').disabled);
    assert.equal(await page.locator('#events-csv-button').isDisabled(), false, 'an event belonging to the selected network may be exported');
    const networkBCsvPromise = page.waitForEvent('download');
    await page.locator('#events-csv-button').click();
    const networkBCsv = await networkBCsvPromise;
    await networkBCsv.saveAs(path.join(output, 'network-b-events.csv'));
    const networkBRows = parseCsv(fs.readFileSync(path.join(output, 'network-b-events.csv'), 'utf8').slice(1));
    assert.equal(networkBRows.length, 2, 'switching networks should load only the selected network events');
    assert.equal(networkBRows[1][1], '999');
    await page.locator('#tab-history').click();
    releaseComparison(); releaseComparison = null; delayComparison = false;
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#history-comparison-list li').count(), 0, 'a late response from the previous network must not appear');
    assert.equal(await page.locator('#history-compare-button').isDisabled(), true, 'network switch must clear prior comparison selections');
    assert.equal(await page.locator('#history-csv-button').isDisabled(), true, 'network switch must disable the previous network CSV');
    await page.locator('#network-filter').selectOption('network-A');
    await page.waitForFunction(() => document.querySelector('#history-scan option[value="1"]'));
    await page.locator('#history-compare-source').selectOption('4');
    await page.locator('#history-compare-target').selectOption('5');
    delayComparison = true; await page.locator('#history-compare-button').click();
    for (let retry = 0; !releaseComparison && retry < 40; retry++) await page.waitForTimeout(100);
    assert.ok(releaseComparison, 'fixture should hold the demo-mode comparison request');
    await page.locator('#demo-toggle').click(); await page.locator('#demo-banner').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#history-csv-button').isDisabled(), true, 'demo mode must not expose a prior network comparison export');
    await page.locator('#tab-events').click();
    assert.equal(await page.locator('#events-csv-button').isDisabled(), true, 'demo mode must disable local network event export');
    await page.locator('#tab-history').click();
    await page.locator('#leave-demo').click(); await page.locator('#demo-banner').waitFor({ state: 'hidden' });
    releaseComparison(); releaseComparison = null; delayComparison = false;
    await page.waitForTimeout(250);
    assert.ok((await page.locator('#history-comparison-status').innerText()).includes('选择两次'), 'a response started before demo mode must not reappear after leaving demo');
    assert.equal(await page.locator('#history-comparison-list li').count(), 0);
    delayHistory = true;
    await page.locator('#history-scan').selectOption('1');
    await page.locator('#network-filter').selectOption('network-B');
    await page.waitForFunction(() => document.querySelector('#history-scan option[value="3"]'));
    assert.equal(await page.locator('#history-scan').isDisabled(), false, 'switching networks during replay loading must enable the new network history');
    await page.waitForTimeout(1000);
    assert.equal(await page.locator('#replay-banner').isVisible(), false, 'late historical response must not reopen another network replay');
    delayHistory = false;
    await page.locator('#network-filter').selectOption('network-A');
    await page.waitForFunction(() => document.querySelector('#history-scan option[value="1"]'));
    await page.locator('#history-scan').selectOption('1');
    await page.locator('#replay-banner').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#profile-save').isDisabled(), true);
    assert.equal(await page.locator('#monitor-toggle').isDisabled(), true);
    assert.ok((await page.locator('#device-list').innerText()).includes('HISTORICAL-PC'));
    await page.locator('#tab-events').click();
    assert.equal(await page.locator('#events-csv-button').isDisabled(), true, 'historical replay must disable live network event export');
    await page.locator('#tab-history').click();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#export-button').click();
    const download = await downloadPromise;
    const exportPath = path.join(output, 'history-export.json'); await download.saveAs(exportPath);
    const exported = JSON.parse(fs.readFileSync(exportPath, 'utf8'));
    assert.equal(exported.source, 'local-network-history'); assert.equal(exported.historical, true); assert.equal(exported.scanId, 1);
    const historyCsvPromise = page.waitForEvent('download');
    await page.locator('#export-csv-button').click();
    const historyCsv = await historyCsvPromise;
    await historyCsv.saveAs(path.join(output, 'history-export.csv'));
    assert.ok(fs.readFileSync(path.join(output, 'history-export.csv'), 'utf8').includes('本地历史快照'), 'CSV should label historical data separately from current discovery');
    live = { ...a, scannedAt: '2026-11-19T02:10:00Z' }; monitor.enabled = true;
    await page.waitForTimeout(3600);
    assert.ok((await page.locator('#device-list').innerText()).includes('HISTORICAL-PC'), 'background completion must not replace replay');
    await page.locator('#return-current').click();
    await page.locator('#replay-banner').waitFor({ state: 'hidden' });
    assert.ok((await page.locator('#device-list').innerText()).includes('WORKSTATION'));
    await page.evaluate(() => { window.notificationPermissionOutcome = 'denied'; });
    await page.locator('#desktop-notifications-toggle').click();
    await page.waitForFunction(() => document.querySelector('#desktop-notifications-toggle').textContent.includes('系统已阻止'));
    assert.equal(await page.evaluate(() => window.notificationPermissionRequests), 1, 'denied permission must be requested only after a click');
    await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('未获桌面提醒权限'));
    await page.evaluate(() => {
      window.setNotificationPermission('default');
      window.notificationPermissionOutcome = 'granted';
    });
    await page.waitForFunction(() => !document.querySelector('#desktop-notifications-toggle').disabled, null, { timeout: 5000 });
    await page.locator('#desktop-notifications-toggle').click();
    await page.waitForFunction(() => document.querySelector('#desktop-notifications-toggle').textContent.includes('已开启'));
    assert.equal(await page.evaluate(() => window.notificationPermissionRequests), 2, 'permission must be requested only after an explicit click');
    events.unshift({ ...events[0], id: 1001, networkId: 'network-A', read: false, notify: true, name: '<script>私人设备</script>', ip: '192.168.50.222' });
    await page.waitForFunction(() => window.desktopNotifications.length === 1, null, { timeout: 5000 });
    const notification = await page.evaluate(() => window.desktopNotifications[0]);
    assert.equal(notification.title, 'NetSpace · 网络变化');
    assert.equal(notification.body, '发现 1 台新设备。打开应用查看变化记录。');
    assert.equal(notification.tag, 'netspace-new-devices');
    assert.equal(JSON.stringify(notification).includes('192.168.50.222'), false, 'desktop notification must not expose device IP');
    assert.equal(JSON.stringify(notification).includes('私人设备'), false, 'desktop notification must not expose device names');
    await page.waitForTimeout(3300);
    assert.equal(await page.evaluate(() => window.desktopNotifications.length), 1, 'polling must not repeat a desktop notification for the same event');
    const fallbackCount = await page.evaluate(() => window.newDeviceToasts);
    await page.evaluate(() => window.setNotificationPermission('denied'));
    await page.waitForFunction(() => document.querySelector('#desktop-notifications-toggle').textContent.includes('系统已阻止'));
    events.unshift({ ...events[0], id: 1002, networkId: 'network-A', read: false, notify: true, name: '安全测试设备', ip: '192.168.50.223' });
    await page.waitForFunction(count => window.newDeviceToasts > count, fallbackCount, { timeout: 10000 });
    assert.equal(await page.evaluate(() => window.desktopNotifications.length), 1, 'denied permission must fall back to the in-page toast');
    await page.locator('#demo-toggle').click();
    await page.locator('#demo-banner').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#profile-save').isDisabled(), true); assert.equal(await page.locator('#monitor-toggle').isDisabled(), true);
    const postCount = posts.length, count = await page.locator('#stat-total').innerText();
    await page.waitForTimeout(3600);
    assert.equal(await page.locator('#stat-total').innerText(), count, 'background completion must not replace demo');
    assert.equal(posts.length, postCount, 'demo must not create profiles, monitor changes, or events');
    await page.locator('#leave-demo').click();
    await page.locator('#network-filter').selectOption('network-B');
    await page.waitForFunction(() => document.querySelector('#history-scan option[value="3"]'));
    assert.equal(await page.locator('#history-scan option[value="1"]').count(), 0, 'history must be isolated by network');
    await page.locator('#history-scan').selectOption('3');
    await page.waitForFunction(() => document.querySelector('#stat-cidr').textContent.includes('192.168.60'));
    assert.equal((await page.locator('#device-list').innerText()).includes('192.168.50'), false);
    await page.locator('#return-current').click();
    await page.locator('#network-filter').selectOption('network-A');
    await page.locator('#tab-devices').click();
    await page.locator('#profile-alias').fill('我的路由器');
    await page.locator('#profile-save').click();
    await page.waitForFunction(() => document.querySelector('#profile-status').textContent.includes('已保存'));
    if (monitor.enabled) await page.locator('#monitor-toggle').click();
    await page.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
    await page.screenshot({ path: path.join(output, 'netspace-1.1-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 375, height: 900 });
    await page.locator('#tab-history').click();
    await page.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
    await page.screenshot({ path: path.join(output, 'netspace-1.1-mobile.png'), fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '375px layout must not overflow');
    await page.locator('#tab-history').focus(); await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'tab-events', 'tabs need keyboard navigation');
    availableAdapters = [];
    monitor = { ...monitor, enabled: true, interfaceId: '9', nextScanAt: '2026-11-19T03:00:00Z' };
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.querySelector('#monitor-status').textContent.includes('运行中'));
    assert.equal(await page.locator('#monitor-toggle').isDisabled(), false, 'active monitoring must remain stoppable after every adapter disconnects');
    await page.locator('#monitor-toggle').click();
    await page.waitForFunction(() => document.querySelector('#monitor-status').textContent.includes('尚未开启'));
    assert.deepEqual(posts.filter(post => post.path === '/api/monitor').at(-1).body, { enabled: false }, 'stopping must not submit an unavailable interface');
    availableAdapters = adapters; networkCatalogue = [a, b]; live = a;
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#tab-history').click();
    await page.waitForFunction(() => document.querySelector('#history-compare-source option[value="4"]') && document.querySelector('#network-filter').value === 'network-A');
    await page.locator('#history-compare-source').selectOption('4');
    await page.locator('#history-compare-target').selectOption('5');
    delayComparison = true; await page.locator('#history-compare-button').click();
    for (let retry = 0; !releaseComparison && retry < 40; retry++) await page.waitForTimeout(100);
    assert.ok(releaseComparison, 'fixture should hold the auto-switch comparison request');
    networkCatalogue = [b];
    await page.waitForFunction(() => document.querySelector('#network-filter').value === 'network-B' && document.querySelector('#history-scan option[value="3"]'), null, { timeout: 10000 });
    releaseComparison(); releaseComparison = null; delayComparison = false;
    await page.waitForTimeout(250);
    assert.equal(await page.locator('#history-comparison-list li').count(), 0, 'automatic network reselection must discard comparison results');
    assert.equal(await page.locator('#history-compare-source').inputValue(), '', 'automatic network reselection must clear the comparison source');
    assert.equal(await page.locator('#history-compare-button').isDisabled(), true, 'automatic network reselection must not enable a comparison using only the new network latest snapshot');
    assert.ok((await page.locator('#history-comparison-status').innerText()).includes('选择两次'), 'automatic network reselection must replace old results with the empty state');
    networkCatalogue = [a, b]; live = a; cleanupCatalogue = [
      { id: cleanupIdA, label: 'Ethernet 测试网络', cidr: '192.168.50.0/24', lastSeen: a.scannedAt, deviceCount: 2, scanCount: 3, eventCount: 5 },
      { id: cleanupIdB, label: '<img src=x onerror=alert(1)>', cidr: '192.168.60.0/24', lastSeen: b.scannedAt, deviceCount: 2, scanCount: 1, eventCount: 0 },
    ];
    availableHistoryIds = null; dataRevision = 0;
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.querySelector('#stat-cidr').textContent.includes('192.168.50'));
    const secondWindow = await context.newPage();
    secondWindow.on('pageerror', error => errors.push(error.message));
    await secondWindow.goto(base, { waitUntil: 'networkidle' });
    await secondWindow.waitForFunction(() => document.querySelector('#stat-cidr').textContent.includes('192.168.50'));
    await secondWindow.locator('#tab-history').click();
    await secondWindow.waitForFunction(() => document.querySelector('#history-scan option[value="1"]'));
    holdCleanupReplay = true; await secondWindow.locator('#history-scan').selectOption('1');
    for (let retry = 0; !releaseCleanupReplay && retry < 40; retry++) await secondWindow.waitForTimeout(50);
    assert.ok(releaseCleanupReplay, 'a pre-cleanup history read should be held in flight');

    await page.locator('#data-cleanup-open').click();
    const cleanupDialog = page.getByRole('dialog', { name: '清理本地网络数据' });
    await cleanupDialog.waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelectorAll('#data-cleanup-network option').length === 3);
    assert.equal(await page.locator('#data-cleanup-network option').count(), 3);
    await page.locator('#data-cleanup-network').selectOption(cleanupIdA);
    assert.equal(await page.locator('#data-cleanup-network option:checked').evaluate(el => el.textContent), 'Ethernet 测试网络 · 192.168.50.0/24');
    assert.match(await page.locator('#data-cleanup-summary').innerText(), /设备档案 2 条 · 历史快照 3 条 · 网络变化 5 条/);
    assert.equal(await page.locator('#data-cleanup-confirm').isChecked(), false);
    assert.equal(await page.locator('#data-cleanup-delete').isDisabled(), true);
    assert.match(await page.locator('.data-cleanup-warning').innerText(), /不是取证级擦除/);
    await page.locator('#data-cleanup-confirm').check();
    assert.equal(await page.locator('#data-cleanup-delete').isDisabled(), false);
    await page.locator('#data-cleanup-dialog').screenshot({ path: path.join(images, 'netspace-data-cleanup.png') });
    await page.setViewportSize({ width: 320, height: 820 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'cleanup dialog must fit a 320px viewport');
    assert.ok(await page.locator('#data-cleanup-dialog').evaluate(el => el.getBoundingClientRect().width <= innerWidth), 'cleanup dialog must not exceed the narrow viewport');
    await page.locator('#data-cleanup-dialog').screenshot({ path: path.join(images, 'netspace-data-cleanup-320.png') });
    await page.setViewportSize({ width: 1600, height: 1100 });
    await page.locator('#data-cleanup-network').selectOption(cleanupIdB);
    assert.equal(await page.locator('#data-cleanup-network option:checked').evaluate(el => el.textContent), '<img src=x onerror=alert(1)> · 192.168.60.0/24');
    assert.equal(await page.locator('#data-cleanup-network img').count(), 0, 'hostile network labels must be rendered as text');
    assert.match(await page.locator('#data-cleanup-summary').innerText(), /设备档案 2 条 · 历史快照 1 条 · 网络变化 0 条/);
    await page.locator('#data-cleanup-network').selectOption(cleanupIdA);
    await page.locator('#data-cleanup-confirm').check();
    await page.locator('#data-cleanup-delete').click();
    await cleanupDialog.waitFor({ state: 'hidden' });
    assert.deepEqual(posts.filter(post => post.path === '/api/data-cleanup').map(post => post.body),
      [{ networkId: cleanupIdA, confirmed: true }], 'cleanup must submit only the selected opaque key and explicit confirmation');
    await page.waitForFunction(() => document.querySelector('#network-filter').value === 'network-B');
    await page.waitForFunction(() => document.querySelector('#data-cleanup-open').disabled === false);
    for (let retry = 0; retry < 50 && dataRevision === 0; retry++) await page.waitForTimeout(100);
    assert.equal(dataRevision, 1, 'the fixture should have advanced the shared local-data revision');
    await secondWindow.waitForFunction(() => document.querySelector('#network-filter').value === 'network-B', null, { timeout: 7000 });
    releaseCleanupReplay(); releaseCleanupReplay = null;
    await secondWindow.waitForTimeout(150);
    assert.equal(await secondWindow.locator('#replay-banner').isVisible(), false, 'revision changes must invalidate a delayed historical view');
    assert.equal(await secondWindow.locator('#history-comparison-list li').count(), 0, 'revision changes must clear stale comparisons');
    assert.equal((await secondWindow.locator('#device-list').innerText()).includes('192.168.50.'), false, 'another open window must clear the deleted network from the live view');
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
    await secondWindow.close();
    console.log(JSON.stringify({ result: 'PASS', checks: ['profile persistence and safe text', 'dirty form survives polling', 'explicit save failure', 'monitor interval/start/stop/mute', 'event read/unread and network-event CSV fields, formula injection, isolation, 50-record cap and 320px layout', 'event export disabled during demo and historical replay', 'explicit desktop notification permission', 'privacy-safe notification content and deduplication', 'history comparison categories and empty state', 'history difference CSV fields, injection protection and 320px layout', 'same-network snapshot validation and stale-response cancellation', 'comparison hostile-name text rendering', 'filtered CSV export and historical source label', 'history network isolation and historical export', 'demo/replay isolation', 'per-network data cleanup, exact confirmation, hostile label safety, cross-window revision invalidation and delayed-history discard', '375px comparison layout and keyboard'], screenshots: output }));
  } finally {
    await browser.close();
    if (fixtureServer) await new Promise(resolve => fixtureServer.close(resolve));
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
