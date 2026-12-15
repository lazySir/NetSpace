// Use the same isolated, no-adapter service and the exact viewport of the native test window.
const { chromium } = require('../.tools/qa/node_modules/playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const dir = 'artifacts/desktop-qa/';
const base = 'http://127.0.0.1:' + Number(process.argv[2]);
const native = JSON.parse(fs.readFileSync(dir+'display.json','utf8'));
const [width,height] = native.web.viewport;
async function run() {
  const browser = await chromium.launch({executablePath:process.env.NETSPACE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args:['--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
  try {
    for (const scale of new Set([native.web.dpr,1.25,1.5,1.75,2,2.5])) {
      const page = await browser.newPage({viewport:{width,height},deviceScaleFactor:scale,reducedMotion:'reduce'});
      await page.route('**/*', route => route.request().url().startsWith(base+'/') && route.request().method()==='GET'
        ? route.continue() : route.abort());
      await page.goto(base,{waitUntil:'domcontentloaded'});
      await page.locator('#scene-demo-button:visible').waitFor();
      await page.locator('#scene-demo-button').evaluate(el=>el.click());
      await page.waitForSelector('#scene-labels .scene-node-label');
      await page.evaluate(()=>{
        document.querySelector('#rotate-button[aria-pressed=true]')?.click();
        document.querySelector('#rotate-button').closest('section').scrollIntoView({block:'center',behavior:'instant'});
      });
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
      const metrics=await page.evaluate(()=>{
        const canvas=document.querySelector('#scene-canvas canvas');
        return {viewport:[innerWidth,innerHeight], dpr:devicePixelRatio, css:[canvas.clientWidth,canvas.clientHeight], pixels:[canvas.width,canvas.height]};
      });
      assert.equal(metrics.dpr,scale);
      for (const i of [0,1]) assert.equal(metrics.pixels[i],Math.floor(metrics.css[i]*scale));
      if (scale===native.web.dpr) {
        await page.screenshot({path:dir+'netspace-chrome.png'});
        assert.deepEqual(metrics.viewport,native.web.viewport);
        // A regular Windows scrollbar occupies space that headless Chrome hides.
        assert.ok(Math.abs(metrics.css[0]-native.web.css[0])<=20 && Math.abs(metrics.css[1]-native.web.css[1])<=2);
      }
      console.log('PASS Chrome',metrics);
      await page.close();
    }
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
