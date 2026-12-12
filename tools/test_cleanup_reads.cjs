// Cleanup view lifecycle regressions use the real API wrapper and mocked fetch only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const moduleUrl = name => 'data:text/javascript;base64,' + Buffer.from(fs.readFileSync(path.resolve(__dirname, '../web', name), 'utf8')).toString('base64');
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const flush = () => new Promise(resolve => setImmediate(resolve));
const reply = networks => ({ ok: true, status: 200, json: async () => ({ networks }) });
const savedNetwork = (id, deviceCount) => ({ id: id.repeat(32), label: 'Synthetic network ' + id, cidr: '192.0.2.0/24', deviceCount, scanCount: 2, eventCount: 1 });
class Element {
  constructor() { this.value = ''; this.children = []; this.listeners = {}; this.open = false; this.checked = false; }
  addEventListener(name, fn) { this.listeners[name] = fn; }
  replaceChildren(...nodes) { this.children = nodes; }
  append(...nodes) { this.children.push(...nodes); }
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; this.listeners.close?.(); }
}

async function run() {
  const { createApi } = await import(moduleUrl('api.js'));
  const { createDataCleanup } = await import(moduleUrl('data-cleanup.js'));
  globalThis.document = { createElement: () => new Element() };
  const cases = ['external data revision', 'close and reopen'];
  let failures = 0;
  for (const scenario of cases) {
    const calls = [], ui = new Proxy({}, { get(target, name) { return target[name] ||= new Element(); } });
    const api = createApi({ fetch: (url, options) => { assert.equal(url, '/api/data-cleanup'); assert.equal(options.cache, 'no-store'); const call = deferred(); calls.push(call); return call.promise; } });
    const cleanup = createDataCleanup({ ui, api, showToast() {}, onDeleted() {}, isStopped: () => false, isBooting: () => false });
    cleanup.observe({ status: 'idle', dataRevision: 0 });
    const openings = [];
    try {
      openings.push(ui['data-cleanup-open'].listeners.click()); await flush();
      assert.equal(calls.length, 1);
      if (scenario === 'external data revision') cleanup.observe({ status: 'idle', dataRevision: 1 });
      else {
        ui['data-cleanup-close'].listeners.click();
        openings.push(ui['data-cleanup-open'].listeners.click());
      }
      await flush();
      assert.equal(calls.length, 2, scenario + ' must request a fresh catalogue while the old read is pending');
      const fresh = savedNetwork('b', 3);
      calls[1].resolve(reply([fresh])); await flush();
      assert.deepEqual(ui['data-cleanup-network'].children.map(option => option.value), ['', fresh.id]);
      ui['data-cleanup-network'].value = fresh.id; ui['data-cleanup-network'].listeners.change();
      assert.equal(ui['data-cleanup-summary'].textContent, '设备档案 3 条 · 历史快照 2 条 · 网络变化 1 条');
      calls[0].resolve(reply([savedNetwork('a', 99)])); await Promise.all(openings); await flush();
      assert.deepEqual(ui['data-cleanup-network'].children.map(option => option.value), ['', fresh.id], 'late old catalogue cannot become current options');
      assert.equal(ui['data-cleanup-summary'].textContent, '设备档案 3 条 · 历史快照 2 条 · 网络变化 1 条');
      assert.equal(ui['data-cleanup-confirm'].checked, false, 'fresh catalogue still requires explicit confirmation');
      console.log('PASS cleanup catalogue isolation across ' + scenario);
    } catch (error) {
      failures++; console.error('FAIL cleanup catalogue isolation across ' + scenario); console.error(error);
    } finally {
      calls.forEach(call => call.resolve(reply([])));
      await Promise.allSettled(openings); await flush(); cleanup.destroy();
    }
  }
  assert.equal(failures, 0, 'cleanup lifecycle regressions must pass');
  console.log('Cleanup lifecycle: 2 tests passed; real API wrapper, mocked transport, no browser or network.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
