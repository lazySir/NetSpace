// A static loopback fixture measures actual WebGL draws without calling the app API.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('../.tools/qa/node_modules/playwright');

const webRoot = path.resolve(__dirname, '../web');
const fixture = `<!doctype html><html><head>
<meta charset="utf-8"><script type="importmap">{"imports":{"three":"/vendor/three.module.js"}}</script>
<style>html,body{margin:0}#view{width:100vw;height:100vh;position:relative}#labels{position:absolute;inset:0;pointer-events:none}canvas{display:block}.scene-node-label{position:absolute;width:112px;height:36px}</style>
</head><body><div id="view"><div id="labels"></div></div><script type="module">
import { createNetworkScene } from '/scene.js';
window.fixtureDevices = [
  {id:'gateway',ip:'192.0.2.1',kind:'gateway',displayName:'Synthetic gateway'},
  {id:'self',ip:'192.0.2.20',kind:'self',displayName:'Synthetic computer'},
  ...Array.from({length:6},(_,index)=>({id:'node-'+index,ip:'192.0.2.'+(index+40),kind:'device',displayName:'Synthetic '+index}))
];
window.scene = createNetworkScene({container:document.querySelector('#view'),labels:document.querySelector('#labels')});
window.scene.setDevices(window.fixtureDevices);
window.fixtureReady = true;
</script></body></html>`;

async function run() {
  const served = [], requests = [], errors = [], metrics = {};
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    served.push(pathname);
    if (pathname === '/') { response.writeHead(200, {'Content-Type':'text/html; charset=utf-8'}); response.end(fixture); return; }
    const file = path.resolve(webRoot, '.' + pathname);
    if (!file.startsWith(webRoot + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404); response.end(); return; }
    response.writeHead(200, {'Content-Type':{'.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8'}[path.extname(file)] || 'application/octet-stream'});
    fs.createReadStream(file).pipe(response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.NETSPACE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
    const context = await browser.newContext({viewport:{width:1100,height:760},reducedMotion:'no-preference'});
    await context.addInitScript(() => {
      window.fixtureDraws = {drawArrays:0,drawElements:0};
      // Count calls without replacing Three.js, its renderer, controls, or the real GL context.
      for (const Context of [window.WebGLRenderingContext,window.WebGL2RenderingContext]) {
        if (!Context) continue;
        for (const method of ['drawArrays','drawElements']) {
          const original = Context.prototype[method];
          Context.prototype[method] = function (...args) { window.fixtureDraws[method]++; return original.apply(this,args); };
        }
      }
      let hidden = false;
      Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
      window.fixtureVisibility = value => { hidden = value; document.dispatchEvent(new Event('visibilitychange')); };
    });
    const page = await context.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',async route => {
      const url = route.request().url();
      requests.push(url);
      if (!url.startsWith(base + '/')) return route.abort('blockedbyclient');
      await route.continue();
    });
    await page.goto(base);
    await page.waitForFunction(()=>window.fixtureReady);
    const count = () => page.evaluate(()=>window.fixtureDraws.drawArrays+window.fixtureDraws.drawElements);
    const measure = async (name, duration=300) => {
      const before = await count();
      await page.waitForTimeout(duration);
      const draws = await count()-before;
      metrics[name] = draws;
      return draws;
    };
    const settle = async () => {
      const deadline = Date.now()+8000;
      let previous = await count(), quietWindows = 0;
      while (Date.now()<deadline) {
        await page.waitForTimeout(200);
        const current = await count();
        quietWindows = current===previous ? quietWindows+1 : 0;
        if (quietWindows===2) return;
        previous = current;
      }
      assert.fail('WebGL draws did not settle within 8 seconds after automatic effects were paused');
    };
    const refresh = async (name,action) => {
      const before = await count();
      await action();
      await page.waitForFunction(previous=>window.fixtureDraws.drawArrays+window.fixtureDraws.drawElements>previous,before);
      metrics[name] = await count()-before;
      await settle();
      assert.equal(await measure(name+'Idle'),0,name+' must stop drawing after it settles');
    };
    await page.waitForTimeout(400);
    assert.ok(await measure('dynamic')>0,'dynamic mode must draw repeatedly');
    await page.evaluate(()=>window.scene.setAutoRotate(false));
    await settle();
    const paused = await measure('pausedIdle',450);
    console.log('scene draw counters: '+JSON.stringify(metrics));
    assert.equal(paused,0,'paused dynamic effects must stop actual WebGL draws after damping settles');
    // A screen move can change density without resizing the CSS viewport.
    const emulation = await context.newCDPSession(page);
    for (const dpr of [1.25, 1.5, 1.75, 2, 2.5, 1]) {
      await emulation.send('Emulation.setDeviceMetricsOverride', {width:1100, height:760, deviceScaleFactor:dpr, mobile:false});
      await page.waitForFunction(ratio => window.devicePixelRatio === ratio, dpr);
      // Chromium's emulation command alone does not emit the OS resize notification.
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
      const dimensions = await page.locator('#view canvas').evaluate(canvas => [canvas.width,canvas.height]);
      assert.deepEqual(dimensions,[1100*dpr,760*dpr],`Drawing buffer must follow DPI even when paused at ${dpr}x`);
      await settle();
      assert.equal(await measure('idleAt'+dpr,180),0,'DPI change must not leave the renderer running');
    }
    await emulation.send('Emulation.clearDeviceMetricsOverride');
    await emulation.detach();
    const canLoseContext = await page.evaluate(()=>{
      const canvas = document.querySelector('#view canvas');
      const extension = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
      if (!extension) return false;
      window.fixtureContextLost = false;
      window.fixtureContextRestored = false;
      canvas.addEventListener('webglcontextlost',()=>{window.fixtureContextLost=true;},{once:true});
      canvas.addEventListener('webglcontextrestored',()=>{window.fixtureContextRestored=true;},{once:true});
      window.fixtureRestoreContext = ()=>extension.restoreContext();
      extension.loseContext();
      return true;
    });
    assert.equal(canLoseContext,true,'software WebGL fixture must support real context loss and restoration');
    await page.waitForFunction(()=>window.fixtureContextLost);
    await page.waitForTimeout(100);
    const beforeRestore = await count();
    await page.evaluate(()=>window.fixtureRestoreContext());
    await page.waitForFunction(()=>window.fixtureContextRestored);
    await page.waitForTimeout(500);
    metrics.contextRestore = await count()-beforeRestore;
    console.log('context restore draw counters: '+JSON.stringify({contextRestore:metrics.contextRestore}));
    assert.ok(metrics.contextRestore>0,'paused scene must redraw after its real WebGL context is restored');
    await settle();
    assert.equal(await measure('contextRestoreIdle'),0,'restored paused scene must stop drawing after it settles');
    await refresh('selection',()=>page.evaluate(()=>window.scene.setSelected('node-1')));
    await page.evaluate(()=>window.scene.setSelected('node-1'));
    assert.equal(await measure('sameSelection'),0,'same selection must not schedule a redraw');
    await refresh('filter',()=>page.evaluate(()=>window.scene.setFilter(['gateway','self','node-1'])));
    await page.evaluate(()=>window.scene.setFilter(new Set(['node-1','self','gateway'])));
    assert.equal(await measure('sameFilter'),0,'equivalent filter sets must not schedule a redraw');
    await refresh('clearFilter',()=>page.evaluate(()=>window.scene.setFilter(null)));
    await refresh('data',()=>page.evaluate(()=>window.scene.setDevices([...window.fixtureDevices,{id:'new-node',ip:'192.0.2.99',kind:'device',displayName:'Added synthetic node'}])));
    await refresh('resize',()=>page.setViewportSize({width:1040,height:720}));
    await refresh('wheel',async()=>{await page.mouse.move(700,500);await page.mouse.wheel(0,-230);});
    await refresh('drag',async()=>{await page.mouse.move(720,520);await page.mouse.down();await page.mouse.move(880,570,{steps:8});await page.mouse.up();});
    await refresh('reset',()=>page.evaluate(()=>window.scene.reset()));
    await page.evaluate(()=>window.fixtureVisibility(true));
    await page.evaluate(()=>window.scene.setSelected('node-2'));
    assert.equal(await measure('hiddenInvalidation'),0,'hidden documents must not draw on invalidation');
    await refresh('visible',()=>page.evaluate(()=>window.fixtureVisibility(false)));
    await page.evaluate(()=>window.scene.setAutoRotate(true));
    assert.ok(await measure('resumed',450)>0,'enabling dynamic effects must keep drawing');
    await page.evaluate(()=>window.fixtureVisibility(true));
    assert.equal(await measure('hiddenDynamic'),0,'hidden dynamic views must stop drawing');
    await page.evaluate(()=>window.fixtureVisibility(false));
    assert.ok(await measure('visibleDynamic')>0,'visible dynamic views must resume');
    await page.emulateMedia({reducedMotion:'reduce'});
    await settle();
    assert.equal(await measure('reducedMotion'),0,'reduced motion must stop automatic effects');
    await page.emulateMedia({reducedMotion:'no-preference'});
    assert.equal(await measure('preferenceRestoredIdle'),0,'leaving reduced motion must not override paused user intent');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.evaluate(()=>window.scene.setAutoRotate(true));
    assert.ok(await measure('reducedMotionExplicitEnable',450)>0,'explicit user enable must remain available with reduced motion');
    await page.evaluate(()=>window.scene.setAutoRotate(false));
    await settle();
    await refresh('reducedMotionSelection',()=>page.evaluate(()=>window.scene.setSelected('self')));
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.evaluate(()=>window.scene.setAutoRotate(true));
    assert.ok(await measure('restoredMotion',450)>0,'dynamic intent should resume when reduced motion is disabled');
    await page.evaluate(()=>{
      window.scene.destroy();
      window.scene.destroy();
      window.scene.setAutoRotate(true);
      window.scene.setDevices(window.fixtureDevices);
      window.scene.setSelected('gateway');
      window.scene.setFilter(['gateway']);
      window.scene.reset();
      window.fixtureVisibility(true);
      window.fixtureVisibility(false);
    });
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.setViewportSize({width:1000,height:700});
    assert.equal(await measure('destroyed'),0,'destroy must cancel pending dynamic frames');
    assert.equal(await page.locator('canvas').count(),0,'destroy must remove its canvas');
    assert.equal(await page.locator('#labels button').count(),0,'destroy must remove its labels');
    assert.deepEqual(errors,[],'scene must not produce uncaught page errors');
    assert.deepEqual(requests.filter(url=>!url.startsWith(base+'/')),[],'test must use loopback resources only');
    assert.deepEqual(served.filter(url=>url.startsWith('/api/')),[],'static scene test must not call the app API');
    console.log('scene draw counters: '+JSON.stringify(metrics));
    console.log('Scene performance browser regression passed (real WebGL, synthetic data, loopback only).');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
