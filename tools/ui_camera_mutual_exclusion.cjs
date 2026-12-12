// Full application browser fixtures only: every API is mocked and no LAN target is contacted.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('../.tools/qa/node_modules/playwright');

const webRoot = path.resolve(__dirname, '../web');
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const adapter = { id: '9', alias: '虚构互斥测试网络', ip: '192.0.2.20', gateway: '192.0.2.1', cidr: '192.0.2.0/24', scanCidr: '192.0.2.0/24' };
const networkId = 'a'.repeat(32), peerKey = 'b'.repeat(32);
const monitor = { enabled: false, interfaceId: null, intervalSeconds: 300, nextScanAt: null, error: null, notificationsEnabled: true };
const tasks = [
  { name: 'camera', field: 'cameraCheck', prefix: 'camera-check', total: 2 },
  { name: 'device', field: 'deviceCheck', prefix: 'device-check', total: 7 },
  { name: 'header', field: 'webHeaderCheck', prefix: 'web-header-check', total: 1 },
];
const serviceResults = [21, 22, 23, 80, 443, 445, 3389].map(port => ({ port, status: port === 80 ? 'open' : 'closed' }));
const finalResults = {
  camera: [{ port: 554, status: 'rtsp_detected' }, { port: 8554, status: 'closed' }],
  device: serviceResults,
  header: [{ port: 80, scheme: 'http', status: 'complete', checks: [{ id: 'nosniff', status: 'present' }] }],
};
let sequence = 0;
function taskState(task, status = 'idle') {
  const active = status !== 'idle';
  return { status, completed: status === 'complete' ? task.total : 0, total: task.total,
    results: status === 'complete' ? finalResults[task.name] : [],
    networkId: active ? networkId : null, deviceKey: active ? peerKey : null, scanId: active ? 1 : null,
    runId: active ? (++sequence).toString(16).padStart(32, '0') : null };
}
function discovery() {
  const devices = [
    { id: adapter.gateway, ip: adapter.gateway, deviceKey: 'c'.repeat(32), kind: 'gateway', hostname: '虚构网关', status: 'resolved', evidence: ['arp'], profile: {} },
    { id: adapter.ip, ip: adapter.ip, deviceKey: 'd'.repeat(32), kind: 'self', hostname: '虚构本机', status: 'online', evidence: ['self'], profile: {} },
    { id: '192.0.2.30', ip: '192.0.2.30', deviceKey: peerKey, kind: 'device', hostname: '虚构排查对象', status: 'resolved', evidence: ['arp'], profile: {} },
  ];
  return { networkId, scanId: 1, interface: adapter, devices, links: [], scannedAt: new Date().toISOString(),
    durationMs: 1, scope: { cidr: adapter.cidr, scanCidr: adapter.scanCidr, targetCount: 253 }, warnings: [] };
}

async function run() {
  const unexpectedApi = [], external = [], failures = [];
  const externalOnly = process.argv.includes('--external-only');
  const repeatArgument = process.argv.find(value => value.startsWith('--external-repeats='));
  const externalRepeats = repeatArgument ? Number(repeatArgument.split('=')[1]) : 1;
  assert.ok(Number.isInteger(externalRepeats) && externalRepeats >= 1 && externalRepeats <= 10, 'external repetitions must be between 1 and 10');
  let passed = 0;
  const check = (condition, label) => {
    if (condition) { passed++; console.log('PASS ' + label); }
    else { failures.push(label); console.error('FAIL ' + label); }
  };
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (pathname.startsWith('/api/')) { unexpectedApi.push(pathname); response.writeHead(500).end('API interception required'); return; }
    const file = path.resolve(webRoot, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(webRoot + path.sep) || !fs.existsSync(file)) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type': { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  async function fixture() {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
    const page = await context.newPage(), errors = [], posts = [], live = discovery();
    const states = Object.fromEntries(tasks.map(task => [task.field, taskState(task, task.name === 'device' ? 'complete' : 'idle')]));
    let heldPost = null, heldState = null;
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (/^https?:/.test(request.url()) && !request.url().startsWith(base + '/')) external.push(request.url()); });
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url()), method = request.method();
      if (/^https?:$/.test(url.protocol) && url.origin !== base) return route.abort('blockedbyclient');
      if (!url.pathname.startsWith('/api/')) return route.continue();
      const reply = (json, status = 200) => route.fulfill({ status, json });
      if (method === 'POST') posts.push({ path: url.pathname, body: request.postDataJSON() });
      if (url.pathname === '/api/interfaces') return reply({ interfaces: [adapter], error: null });
      if (url.pathname === '/api/state') {
        const snapshot = { status: 'complete', result: live, progress: {}, error: null, monitor, maintenance: false, dataRevision: 0, ...states };
        if (heldState && !heldState.used) {
          heldState.used = true; heldState.started.resolve();
          await heldState.release.promise;
        }
        return reply(snapshot);
      }
      if (url.pathname === '/api/monitor') return reply(monitor);
      if (url.pathname === '/api/networks') return reply({ networks: [{ id: networkId, label: adapter.alias, cidr: adapter.cidr }] });
      if (url.pathname === '/api/history') return reply({ scans: [] });
      if (url.pathname === '/api/devices') return reply({ devices: live.devices });
      if (url.pathname === '/api/events') return reply({ events: [], unreadCount: 0, notificationsEnabled: true });
      if (url.pathname === '/api/data-cleanup' && method === 'GET') return reply({ networks: [{ id: networkId, label: adapter.alias, cidr: adapter.cidr, deviceCount: 3, scanCount: 1, eventCount: 0 }] });
      const task = tasks.find(item => url.pathname === '/api/' + item.prefix);
      if (task) {
        if (method === 'GET') return reply(states[task.field]);
        if (heldPost?.task === task.name) {
          heldPost.started.resolve();
          await heldPost.release.promise;
        }
        states[task.field] = taskState(task, 'checking');
        return reply(states[task.field], 202);
      }
      return reply({ error: 'Unexpected mocked API: ' + url.pathname }, 500);
    });
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.locator('#device-list button[data-device-id="192.0.2.30"]').click();
    await page.waitForFunction(() => ['camera-check-open', 'device-check-open', 'web-header-check-open', 'data-cleanup-open'].every(id => !document.getElementById(id).disabled));
    return { context, page, states, posts, errors,
      hold(task) { heldPost = { task: task.name, started: deferred(), release: deferred() }; return heldPost; },
      holdState() { heldState = { used: false, started: deferred(), release: deferred() }; return heldState; },
      async close() { heldPost?.release.resolve(); heldState?.release.resolve(); await context.close(); },
    };
  }
  try {
    browser = await chromium.launch({ executablePath: process.env.NETSPACE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
    for (const task of externalOnly ? [] : tasks) {
      const f = await fixture();
      try {
        const { page } = f, held = f.hold(task);
        await page.locator('#' + task.prefix + '-open').click();
        await page.locator('#' + task.prefix + '-consent').check();
        await page.locator('#' + task.prefix + '-start').click();
        await held.started.promise;
        const lockedIds = tasks.filter(item => item !== task).map(item => item.prefix + '-open').concat('data-cleanup-open');
        const pending = await page.evaluate(ids => ids.map(id => document.getElementById(id).disabled), lockedIds);
        lockedIds.forEach((id, index) => check(pending[index], task.name + ' POST pending immediately locks ' + id));
        check(await page.locator('#' + task.prefix + '-dialog').isVisible(), task.name + ' starting keeps its own dialog open');
        held.release.resolve();
        await page.waitForFunction(id => !document.getElementById(id).disabled, task.prefix + '-cancel');
        const checking = await page.evaluate(ids => ids.map(id => document.getElementById(id).disabled), lockedIds);
        lockedIds.forEach((id, index) => check(checking[index], task.name + ' checking locks ' + id));
        f.states[task.field] = { ...f.states[task.field], status: 'complete', completed: task.total, results: finalResults[task.name] };
        await page.waitForFunction(id => document.getElementById(id).textContent.includes('完成'), task.prefix + '-status');
        // The workspace's real /api/state refresh also confirms the terminal state.
        await page.waitForFunction(ids => ids.every(id => !document.getElementById(id).disabled), lockedIds, { timeout: 6000 });
        const complete = await page.evaluate(ids => ids.map(id => document.getElementById(id).disabled), lockedIds);
        lockedIds.forEach((id, index) => check(!complete[index], task.name + ' complete restores ' + id));
        check(f.posts.filter(item => item.path === '/api/' + task.prefix).length === 1, task.name + ' makes one explicit start request');
        check(!f.posts.some(item => item.path === '/api/scan'), task.name + ' never starts discovery');
        check(f.errors.length === 0, task.name + ' full app has no browser errors: ' + f.errors.join('; '));
      } finally { await f.close(); }
    }
    const externalCases = Array.from({ length: externalRepeats }, () => tasks.filter(task => task.name !== 'camera')).flat();
    for (const externalTask of externalCases) {
      const f = await fixture();
      try {
        await f.page.locator('#camera-check-open').click();
        await f.page.locator('#camera-check-consent').check();
        // Produce an old snapshot before the external task changes, then let its
        // response arrive late. A path-only response wait must not own this case.
        const staleRead = f.holdState();
        await staleRead.started.promise;
        const expected = taskState(externalTask, 'checking');
        let staleResponses = 0;
        const nextState = f.page.waitForResponse(async response => {
          if (new URL(response.url()).pathname !== '/api/state') return false;
          const value = (await response.json())[externalTask.field];
          if (value?.status === 'checking' && value.runId === expected.runId) return true;
          staleResponses++; return false;
        }, { timeout: 6000 });
        f.states[externalTask.field] = expected;
        staleRead.release.resolve();
        let receivedPayload = null, waitFailure = '';
        try { receivedPayload = await (await nextState).json(); }
        catch (error) { waitFailure = error.message; }
        // Receipt is earlier than applyState: wait for the local check controller
        // to lock a separate entry, then assert the camera behavior independently.
        try {
          await f.page.waitForFunction(field => {
            const peer = field === 'deviceCheck' ? 'web-header-check-availability' : 'device-check-availability';
            return document.getElementById('data-cleanup-open').disabled &&
              document.getElementById(peer).textContent.includes('其他检查');
          }, externalTask.field, { timeout: 6000 });
        } catch (error) { waitFailure += '\n' + error.message; }
        const diagnostic = await f.page.evaluate(() => ({
          cameraOpen: document.getElementById('camera-check-dialog').open,
          cameraDisabled: document.getElementById('camera-check-open').disabled,
          reason: document.getElementById('camera-check-availability').textContent,
          deviceReason: document.getElementById('device-check-availability').textContent,
          headerReason: document.getElementById('web-header-check-availability').textContent,
        }));
        if (waitFailure || diagnostic.cameraOpen || !diagnostic.cameraDisabled)
          console.error('External state diagnostic ' + externalTask.name + ': ' + JSON.stringify({ waitFailure, received: receivedPayload?.[externalTask.field], expected, staleResponses, ui: diagnostic }));
        check(!waitFailure, 'external ' + externalTask.name + ' expected state reaches the local controller within 6 seconds');
        check(staleResponses > 0, 'external ' + externalTask.name + ' ignores the deliberately delayed older snapshot');
        check(await f.page.locator('#camera-check-dialog').isVisible() === false, 'external ' + externalTask.name + ' checking closes the already-open camera dialog');
        check(await f.page.locator('#camera-check-open').isDisabled(), 'external ' + externalTask.name + ' checking disables camera entry');
        check(await f.page.locator('#camera-check-consent').isChecked() === false, 'external ' + externalTask.name + ' checking clears camera consent');
        check(f.posts.length === 0, 'external ' + externalTask.name + ' fixture never sends a mutation');
        check(f.errors.length === 0, 'external ' + externalTask.name + ' has no browser errors: ' + f.errors.join('; '));
      } finally { await f.close(); }
    }
    assert.deepEqual(unexpectedApi, [], 'all APIs must be intercepted');
    assert.deepEqual(external, [], 'only the loopback fixture server is contacted');
    console.log('Full-app camera mutual exclusion: ' + passed + ' passed, ' + failures.length + ' failed; all APIs mocked, no discovery or target connections.');
    assert.deepEqual(failures, []);
  } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
