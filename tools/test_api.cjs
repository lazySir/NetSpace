// Isolated API/workspace regressions: mocked fetch, no server or network access.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const moduleUrl = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const source = name => fs.readFileSync(path.resolve(__dirname, '../web', name), 'utf8');
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data });
const flush = () => new Promise(resolve => setImmediate(resolve));
const tests = [], test = (name, body) => tests.push([name, body]);

async function run() {
  assert.ok(fs.existsSync(path.resolve(__dirname, '../web/api.js')), 'the reusable local API module must exist');
  const { createApi } = await import(moduleUrl(source('api.js')));
  test('concurrent default GETs share only the fetch and isolate returned JSON objects', async () => {
    const pending = deferred(), calls = [];
    const api = createApi({ fetch: (...args) => { calls.push(args); return pending.promise; } });
    const one = api('/api/state'), two = api('/api/state');
    assert.equal(calls.length, 1);
    assert.equal(calls[0][1].cache, 'no-store');
    assert.equal(calls[0][1].headers['Content-Type'], 'application/json');
    assert.ok(calls[0][1].signal instanceof AbortSignal);
    pending.resolve(response({ result: { devices: [{ profile: { alias: 'original' } }] } }));
    const [first, second] = await Promise.all([one, two]);
    first.result.devices[0].profile.alias = 'edited';
    assert.equal(second.result.devices[0].profile.alias, 'original');
  });
  test('completed GET values are never cached', async () => {
    let reads = 0; const api = createApi({ fetch: async () => response({ reads: ++reads }) });
    assert.equal((await api('/api/state')).reads, 1);
    assert.equal((await api('/api/state')).reads, 2);
  });
  test('failed shared GETs are removed and can retry', async () => {
    let reads = 0; const pending = deferred();
    const api = createApi({ fetch: () => ++reads === 1 ? pending.promise : Promise.resolve(response({ recovered: true })) });
    const results = Promise.allSettled([api('/api/state'), api('/api/state')]);
    pending.reject(new TypeError('offline'));
    for (const result of await results) { assert.equal(result.status, 'rejected'); assert.equal(result.reason.message, '无法连接本机服务，请确认程序仍在运行。'); }
    assert.equal((await api('/api/state')).recovered, true); assert.equal(reads, 2);
  });
  test('different exact paths, wrapper instances and special options remain independent', async () => {
    const calls = []; const fetch = (url, options) => { const item = deferred(); calls.push({ url, options, ...item }); return item.promise; };
    const api = createApi({ fetch }), other = createApi({ fetch });
    const promises = [api('/api/events?a=1'), api('/api/events?a=2'), other('/api/events?a=1'), api('/api/events?a=1', { headers: { 'X-Test': 'one' } }), api('/api/events?a=1', { method: 'GET' }), api('/api/events?a=1', { signal: new AbortController().signal })];
    assert.equal(calls.length, 6); assert.equal(calls[3].options.headers['X-Test'], 'one');
    calls.forEach(item => item.resolve(response({ ok: true }))); await Promise.all(promises);
  });
  test('writes remain independent and new reads do not join pre-write GETs', async () => {
    const calls = []; const api = createApi({ fetch: () => { const item = deferred(); calls.push(item); return item.promise; } });
    const oldRead = api('/api/state');
    const writes = [api('/api/monitor', { method: 'POST', body: '{}' }), api('/api/monitor', { method: 'POST', body: '{}' })];
    const duringWrite = api('/api/state'); assert.equal(calls.length, 4);
    calls[1].resolve(response({ ok: true })); calls[2].resolve(response({ ok: true })); await Promise.all(writes);
    const freshRead = api('/api/state'); assert.equal(calls.length, 5);
    calls[0].resolve(response({ value: 'old' })); await oldRead;
    const joinedFreshRead = api('/api/state'); assert.equal(calls.length, 5, 'old completion cannot remove newer in-flight lookup');
    calls[3].resolve(response({ value: 'during' })); calls[4].resolve(response({ value: 'fresh' }));
    assert.deepEqual(await Promise.all([duringWrite, freshRead, joinedFreshRead]), [{ value: 'during' }, { value: 'fresh' }, { value: 'fresh' }]);
  });
  test('JSON errors, service error status and generic errors retain existing meanings', async () => {
    const cases = [
      [{ ok: true, json: async () => { throw new SyntaxError('bad'); } }, '本机服务没有返回有效数据，请重新连接。'],
      [response({ error: '服务拒绝' }, 409), '服务拒绝', 409],
      [response({}, 503), '请求未能完成（503）。', 503],
    ];
    for (const [result, message, status] of cases) { const api = createApi({ fetch: async () => result }); await assert.rejects(api('/api/state'), error => error.message === message && error.status === status); }
    const original = new Error('unchanged'), api = createApi({ fetch: async () => { throw original; } });
    await assert.rejects(api('/api/state'), error => error === original);
  });
  test('the default timeout remains 18 seconds and timed out shared reads can retry', async () => {
    const originalSetTimeout = globalThis.setTimeout, delays = [];
    globalThis.setTimeout = (fn, delay, ...args) => { delays.push(delay); return originalSetTimeout(fn, delay, ...args); };
    try { await createApi({ fetch: async () => response({ ok: true }) })('/api/state'); }
    finally { globalThis.setTimeout = originalSetTimeout; }
    assert.deepEqual(delays, [18000]);
    let reads = 0; const api = createApi({ timeoutMs: 10, fetch: (_url, options) => { reads++; if (reads > 1) return Promise.resolve(response({ recovered: true })); return new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })); } });
    const failures = await Promise.allSettled([api('/api/state'), api('/api/state')]);
    failures.forEach(result => { assert.equal(result.status, 'rejected'); assert.equal(result.reason.message, '本机服务响应超时，请重试。'); });
    assert.equal((await api('/api/state')).recovered, true); assert.equal(reads, 2);
  });

  const identityUrl = moduleUrl(source('identity.js'));
  const csvUrl = moduleUrl(source('csv.js').replace("'/identity.js'", JSON.stringify(identityUrl)));
  const fuseUrl = moduleUrl(source('vendor/fuse.min.js'));
  const workspaceSource = source('workspace.js').replace("'/csv.js'", JSON.stringify(csvUrl)).replace("'/identity.js'", JSON.stringify(identityUrl)).replace("'/vendor/fuse.min.js'", JSON.stringify(fuseUrl));
  const { createWorkspace } = await import(moduleUrl(workspaceSource));
  class Element {
    constructor() { this.value = ''; this.type = ''; this.children = []; this.listeners = {}; this.dataset = {}; this.style = {}; this.attrs = {}; this.classList = { toggle() {} }; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    setAttribute(name, value) { this.attrs[name] = value; }
    replaceChildren(...nodes) { this.children = nodes; }
    append(...nodes) { this.children.push(...nodes); }
    focus() {}
  }
  const defaultMonitor = () => ({ enabled: false, interfaceId: null, intervalSeconds: 300, nextScanAt: null, error: null, notificationsEnabled: true });
  const makeState = monitor => ({ status: 'complete', dataRevision: 0, monitor, result: { networkId: 'test-network', scanId: 1, scannedAt: '2026-12-12T12:00:00Z', devices: [] } });
  function harness(handler, { realApi = false } = {}) {
    const ui = new Proxy({}, { get(target, name) { return target[name] ||= new Element(); } });
    const calls = [], applied = [], toasts = []; let workspace, live = null, renders = 0;
    const options = { ui, api: async (url, options = {}) => { calls.push({ url, options }); if (handler) { const result = await handler(url, options); if (result !== undefined) return result; } if (url === '/api/state') return makeState(defaultMonitor()); if (url === '/api/monitor') return defaultMonitor(); if (url === '/api/networks') return { networks: [{ id: 'test-network' }] }; if (url.startsWith('/api/history?')) return { scans: [] }; if (url.startsWith('/api/events?')) return { events: [], unreadCount: 0 }; if (url.startsWith('/api/devices?')) return { devices: [] }; throw new Error('Unexpected API: ' + url); }, rerender: () => { renders++; workspace?.render(null, null); }, showToast: message => toasts.push(message), isStopped: () => false, isDemo: () => false, getInterfaceId: () => '1', getLiveResult: () => live, activeResult: () => live, selectedDevice: () => null, enterReplay() {}, leaveReplay() {}, patchProfile() {}, applyState(state) { applied.push(state); live = state.result; workspace.observeState(state); } };
    if (realApi) {
      const readFixture = options.api;
      options.api = createApi({ fetch: async (url, requestOptions) => response(await readFixture(url, requestOptions)) });
    }
    workspace = createWorkspace(options);
    return { workspace, ui, calls, applied, toasts, get renders() { return renders; } };
  }
  globalThis.document = { activeElement: null, createElement: () => new Element() };
  globalThis.window = {};
  function assertArchiveReads(calls, rounds) {
    for (const part of ['history', 'events']) {
      assert.equal(calls.filter(call => call.url.startsWith(`/api/${part}?`)).length, rounds, part);
    }
    assert.equal(calls.filter(call => call.url.startsWith('/api/devices?')).length, 0,
      'the paged device archive is loaded on demand, not on a workspace refresh');
  }
  test('production state.monitor avoids duplicate settings reads and only history and events refresh', async () => {
    const h = harness();
    try {
      await h.workspace.initialize(); await h.workspace.initialize();
      assert.equal(h.calls.filter(call => call.url === '/api/monitor').length, 0);
      assertArchiveReads(h.calls, 2);
      assert.equal(h.ui['monitor-toggle'].textContent, '开始定时');
    } finally { h.workspace.destroy(); }
  });
  test('missing, malformed or failed state falls back to the settings endpoint', async () => {
    for (const state of [makeState(undefined), makeState(null), makeState({}), makeState([]), makeState('invalid'), new Error('state unavailable')]) {
      const h = harness(url => { if (url === '/api/state') { if (state instanceof Error) throw state; return state; } });
      try { await h.workspace.initialize(); assert.equal(h.calls.filter(call => call.url === '/api/monitor').length, 1); assert.equal(h.ui['monitor-toggle'].disabled, false); } finally { h.workspace.destroy(); }
    }
  });
  test('late embedded settings cannot reverse newer user settings or deliver a muted notification', async () => {
    let held = null, muted = false; const h = harness((url, options) => { if (url === '/api/state' && held) return held.promise; if (url === '/api/monitor' && options.method === 'POST') { muted = true; return { ...defaultMonitor(), notificationsEnabled: false }; } if (url.startsWith('/api/events?')) return { events: [{ id: held ? 2 : 1, networkId: 'test-network', kind: 'new', read: false, notify: true }], unreadCount: 1 }; });
    try { await h.workspace.initialize(); h.toasts.length = 0; held = deferred(); const refresh = h.workspace.initialize(); await flush(); await h.ui['mute-toggle'].listeners.click(); assert.equal(muted, true); held.resolve(makeState(defaultMonitor())); await refresh; assert.equal(h.ui['mute-toggle'].attrs['aria-pressed'], 'true'); assert.deepEqual(h.toasts, []); } finally { h.workspace.destroy(); }
  });
  test('refreshes started during a settings save cannot reverse its successful mute or notify', async () => {
    for (const embedded of [true, false]) {
      let saving = false; const write = deferred(), staleRead = deferred();
      const h = harness((url, options) => {
        if (saving && url === '/api/monitor' && options.method === 'POST') return write.promise;
        if (saving && url === '/api/state') return embedded ? staleRead.promise : makeState(undefined);
        if (saving && url === '/api/monitor') return staleRead.promise;
        if (url.startsWith('/api/events?')) return { events: [{ id: saving ? 2 : 1, networkId: 'test-network', kind: 'new', read: false, notify: true }], unreadCount: 1 };
      });
      try {
        await h.workspace.initialize(); h.toasts.length = 0; saving = true;
        const update = h.ui['mute-toggle'].listeners.click(); await flush();
        const refresh = h.workspace.initialize(); await flush();
        write.resolve({ ...defaultMonitor(), notificationsEnabled: false }); await update;
        assert.equal(h.ui['mute-toggle'].attrs['aria-pressed'], 'true');
        staleRead.resolve(embedded ? makeState(defaultMonitor()) : defaultMonitor()); await refresh;
        assert.equal(h.ui['mute-toggle'].attrs['aria-pressed'], 'true', embedded ? 'embedded settings cannot undo completed save' : 'fallback settings cannot undo completed save');
        assert.deepEqual(h.toasts, [], 'a stale settings read cannot re-enable a muted notification');
      } finally { h.workspace.destroy(); }
    }
  });
  test('cleanup revision changes discard older catalogue data', async () => {
    let held = null; const h = harness(url => url === '/api/state' && held ? held.promise : undefined);
    try { await h.workspace.initialize(); held = deferred(); const refresh = h.workspace.initialize(); await flush(); h.workspace.observeState({ ...makeState(defaultMonitor()), dataRevision: 1, result: null }); held.resolve(makeState(defaultMonitor())); await refresh; assertArchiveReads(h.calls, 1); assert.equal(h.ui['network-filter'].children.length, 1); assert.equal(h.ui['network-filter'].children[0].textContent, '尚无本地记录'); } finally { h.workspace.destroy(); }
  });
  test('a surviving network reload after external cleanup does not reuse pending prior-generation archive reads', async () => {
    let holdArchive = false, revision = 0, latestRefresh;
    const held = new Map();
    const fresh = url => url.startsWith('/api/history?') ? { scans: [{ id: 2, scannedAt: '2026-12-12T13:00:00Z', deviceCount: 3 }] }
      : url.startsWith('/api/events?') ? { events: [{ id: 2, networkId: 'test-network', kind: 'returned', name: 'fresh event', read: true, notify: false }], unreadCount: 0 }
        : { devices: [] };
    const h = harness(url => {
      if (url === '/api/state') return { ...makeState(defaultMonitor()), dataRevision: revision };
      if (holdArchive && /^\/api\/(history|events|devices)\?/.test(url)) {
        if (!held.has(url)) { const gate = deferred(); held.set(url, gate); return gate.promise; }
        return fresh(url);
      }
    }, { realApi: true });
    try {
      await h.workspace.initialize(); holdArchive = true;
      h.ui['network-filter'].value = 'test-network'; h.ui['network-filter'].listeners.change(); await flush();
      assert.equal(held.size, 2, 'only history and events should be in flight');
      assertArchiveReads(h.calls, 2);
      revision = 1; await h.workspace.initialize();
      latestRefresh = h.workspace.initialize(); await flush();
      for (const url of held.keys()) assert.equal(h.calls.filter(call => call.url === url).length, 3, 'the new data generation must fetch its own ' + url);
      await latestRefresh;
      assert.equal(h.ui['history-scan'].children[1].value, '2');
      assert.equal(h.ui['unread-count'].textContent, '0');
      for (const [url, gate] of held) gate.resolve(url.startsWith('/api/events?') ? { events: [{ id: 1, networkId: 'test-network', kind: 'new', name: 'stale event', read: false, notify: true }], unreadCount: 1 } : url.startsWith('/api/history?') ? { scans: [{ id: 1 }] } : { devices: [] });
      await flush();
      assert.equal(h.ui['history-scan'].children[1].value, '2', 'late pre-cleanup history remains invalid');
      assert.equal(h.ui['unread-count'].textContent, '0', 'late pre-cleanup unread count remains invalid');
      assert.deepEqual(h.toasts, [], 'stale events cannot notify after cleanup');
    } finally { for (const gate of held.values()) gate.resolve({ scans: [], events: [], unreadCount: 0, devices: [] }); if (latestRefresh) await latestRefresh; await flush(); h.workspace.destroy(); }
  });
  test('destroying a workspace during state reads prevents fallback, state application and rendering', async () => {
    const held = deferred(), h = harness(url => url === '/api/state' ? held.promise : undefined);
    const refresh = h.workspace.initialize(); await flush(); h.workspace.destroy(); const before = h.renders; held.resolve(makeState(undefined)); await refresh; assert.equal(h.applied.length, 0); assert.equal(h.renders, before); assert.equal(h.calls.filter(call => call.url === '/api/monitor').length, 0);
  });
  test('destroying a workspace while fallback is pending prevents late updates', async () => {
    const held = deferred(), h = harness(url => url === '/api/state' ? makeState(undefined) : url === '/api/monitor' ? held.promise : undefined);
    const refresh = h.workspace.initialize(); await flush(); h.workspace.destroy(); const before = h.renders, appliedBefore = h.applied.length; assert.equal(appliedBefore, 1, 'live state must not wait behind the optional settings fallback'); held.resolve(defaultMonitor()); await refresh; assert.equal(h.applied.length, appliedBefore); assert.equal(h.renders, before);
  });
  let passed = 0;
  for (const [name, body] of tests) { await body(); passed++; console.log('PASS ' + name); }
  console.log('API/workspace: ' + passed + ' tests passed; all transport and state fixtures mocked.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
