// Only the public, aggregated fields may cross into a shared report.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
async function main() {
  const moduleFile = path.join(__dirname, '../web/brief.js');
  assert.ok(fs.existsSync(moduleFile), 'Activity reports must expose an aggregate-only presentation model');
  const { makeBrief, sampleActivity, summaryText } = await import('data:text/javascript;base64,' + fs.readFileSync(moduleFile).toString('base64'));
  const day = (date, scans, devices, changes) => ({date, scans, devices, changes, scanId:789123, note:'DO NOT SHARE'});
  const week = Array.from({length:7}, (_, i) => day('2026-12-' + (10+i),1,4,0));
  const prior = Array.from({length:7}, (_, i) => day(`2026-12-0${i+3}`,1,8,1));
  const data = {days:week, previousDays:prior, networkId:'sensitive', groups:[['DO NOT SHARE',4]],
    changeKinds:{new:1, returned:2, ip_changed:0, not_seen:3, other:2, name:'DO NOT SHARE'}};
  week[2] = day('2026-12-12', 2, 5, 4);
  week[3] = day('2026-12-13', 1, 4, 4);
  const full = makeBrief(data);
  assert.equal(full.current.scans,8);
  assert.equal(full.current.peak,5);
  assert.equal(full.current.changes,8);
  assert.equal(full.previous.changes,7);
  assert.equal(full.delta,1);
  assert.equal(full.highlight,3, 'more recent date wins ties');
  assert.doesNotMatch(JSON.stringify(full) + summaryText(full), /789123|sensitive|DO NOT SHARE|scanId|networkId/);
  assert.match(summaryText(full), /2026-12-10/);
  assert.match(summaryText(full), /明细缺失 2/);
  week[0] = day('2026-12-10',0,null,0);
  const partial = makeBrief(data);
  assert.equal(partial.current.count,6);
  assert.equal(partial.delta,null, 'do not imply a trend from incomplete periods');
  assert.match(summaryText(partial), /6\/7/);
  assert.doesNotMatch(summaryText(partial), /多 1 条|增加|%/);
  const empty = prior.map(d=>day(d.date,0,null,0));
  const quiet = makeBrief({...data,days:prior.map(d=>day(d.date,1,3,0)),previousDays:empty,changeKinds:{}});
  assert.equal(quiet.current.changes,0);
  assert.equal(quiet.previous.changes,null);
  assert.equal(quiet.highlight,6);
  assert.match(summaryText(quiet),/上期无记录/);
  const missing = makeBrief({...data,days:empty,changeKinds:{}});
  assert.equal(missing.current.changes,null);
  assert.equal(missing.current.peak,null);
  assert.equal(missing.highlight,-1);
  assert.throws(()=>makeBrief({...data,days:[day('private address',2,3,1),...week.slice(1)]}));
  assert.throws(()=>makeBrief({...data,days:[day('2026-12-10',1,'private name',1),...week.slice(1)]}));
  for (const n of [7,30]) {
    const fixture=sampleActivity(n);
    const sample=makeBrief(fixture,true);
    for (const day of fixture.days) assert.equal(day.sampleKinds.length,day.changes);
    for (const [key,count] of Object.entries(fixture.changeKinds)) {
      assert.equal(fixture.days.flatMap(d=>d.sampleKinds).filter(k=>k===key).length,count);
    }
    assert.doesNotMatch(JSON.stringify(sample),/sampleKinds/);
    assert.equal(sample.current.days.length,n);
    assert.equal(sample.previous.days.length,n);
    assert.equal(sample.kinds.reduce((s,k)=>s+k.value,0),sample.current.changes);
    assert.match(summaryText(sample),/虚构示例/);
  }
  console.log('PASS: totals, incomplete periods, quiet days, ties, sample data and share privacy');
}
main().catch(e => {console.error(e.message);process.exitCode=1;});
