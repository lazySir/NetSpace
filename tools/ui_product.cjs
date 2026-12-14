const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('../.tools/qa/node_modules/playwright');
const base = 'http://127.0.0.1:' + Number(process.argv[2]);
const images = process.env.NETSPACE_DOC_IMAGES || 'docs/images';
fs.mkdirSync(images, { recursive: true });
const image = name => path.join(images, `netspace-${name}.png`);
async function run() {
  const browser = await chromium.launch({executablePath:process.env.NETSPACE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', args:['--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
  try {
    const page = await browser.newPage({ viewport: {width: 1500,height: 1130},reducedMotion:'reduce' });
    const errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    page.setDefaultTimeout(6500);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== base || route.request().method() !== 'GET' && !['/api/profile','/api/backup-preview'].includes(url.pathname)) {
        errors.push(url.pathname); return route.abort();
      }
      return route.continue();
    });
    await page.goto(base, {waitUntil:'networkidle'});
    await page.locator('.device-row').filter({hasText:'Studio Tablet'}).click();
    await page.fill('#profile-alias','工作室绘图板');
    await page.fill('#profile-category','平板');
    await page.fill('#profile-tags','设计、共享');
    await page.selectOption('#profile-icon','tablet');
    await page.fill('#profile-notes','虚构示例 · 供设计组使用');
    await page.click('#profile-save');
    await page.waitForFunction(()=>document.getElementById('profile-status').textContent.includes('已保存'));
    assert.equal(await page.getAttribute('#detail-icon-use','href'),'#i-tablet');
    await page.fill('#device-search','共享');
    assert.equal(await page.locator('.device-row').count(),1);
    await page.locator('#profile-form').scrollIntoViewIfNeeded();
    await page.locator('#profile-form').screenshot({path:image('profile')});
    await page.reload({waitUntil:'networkidle'});
    await page.fill('#device-search','平板');
    await page.locator('.device-row').filter({hasText:'绘图板'}).click();
    assert.equal(await page.inputValue('#profile-tags'),'设计、共享');
    await page.fill('#device-search','');
    await page.click('#backup-check');
    await page.locator('#backup-file').setInputFiles({name:'invalid.db',mimeType:'application/vnd.sqlite3',buffer:Buffer.alloc(240,65)});
    await page.waitForFunction(()=>document.getElementById('backup-check-status').textContent.includes('原有数据未受影响'));
    await page.locator('#backup-file').setInputFiles('artifacts/valid-backup.db');
    await page.waitForFunction(()=>document.getElementById('backup-check-status').textContent.includes('未导入'));
    await page.locator('#backup-preview').screenshot({path:image('backup-preview')});
    await page.click('#backup-dismiss');
    await page.click('#activity-open');
    await page.waitForSelector('#activity-bars button');
    assert.equal(await page.locator('#activity-bars button').count(),7);
    assert.equal(await page.locator('#activity-bars button:disabled').count(),1);
    await page.click('[data-days="30"]');
    await page.waitForFunction(()=>document.querySelectorAll('#activity-bars button').length===30);
    await page.locator('#activity').screenshot({path:image('activity')});
    await page.setViewportSize({width:320,height:850});
    assert.ok(await page.locator('#activity').evaluate(el=>el.scrollWidth<=el.clientWidth));
    await page.locator('#activity-calendar button:enabled').first().click();
    await page.waitForSelector('#replay-banner');
    await page.click('#return-current');
    await page.setViewportSize({width:1500,height:1130});
    await page.click('#layout-open');
    await page.waitForSelector('#map-surface button');
    assert.equal(await page.locator('#map-surface button').count(),12);
    const item = page.locator('#map-surface button').first();
    const initial = await item.boundingBox();
    await item.press('ArrowRight');
    assert.ok((await item.boundingBox()).x > initial.x);
    await page.click('#layout-save');
    await page.click('#layout-close');
    await page.click('#layout-open');
    assert.ok((await item.boundingBox()).x > initial.x);
    const download = page.waitForEvent('download');
    await page.click('#layout-png');
    const file = await download;
    assert.match(file.suggestedFilename(), /netspace-current-.*png/);
    await file.saveAs(image('groups-export'));
    await page.locator('#layout').screenshot({path:image('groups')});
    await page.click('#layout-reset');
    await page.click('#layout-close');
    // Additional documentation flows.
    await page.setViewportSize({width:320,height:850});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    assert.deepEqual(errors,[]);
    console.log('PASS: local feature flows and screenshot fixtures, isolated network and 320px');
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e); process.exitCode=1;});
