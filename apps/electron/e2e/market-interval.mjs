import { join, dirname } from 'node:path';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { testProfile } from './offline-harness.mjs';
import { marketSession, importAll } from './market-harness.mjs';
import { at, pdf } from './filings-fixtures.mjs';

const profile=testProfile();
const symbol='600519.SH';
writeFileSync(join(profile,'market-interval'),'');
const path=join(dirname(profile),'2026 年第三季度报告.pdf');
writeFileSync(path,pdf([at(45,720,'600519.SH 合成财报，仅用于本机验收')+at(45,680,'第三季度报告')]));
await marketSession(profile,async ctx=>{
  const {id,page,shot,resize,save}=ctx;
  page.setDefaultTimeout(10000);
  await importAll(ctx,[{symbol,period:'2026-09-30',published:'2026-10-30T16:00',path}]);
  const stock=async s=>{
    await page.locator('.td-rail [data-symbol="'+s+'"]').click();
    await id('security-header-symbol').filter({hasText:s}).waitFor();
  };
  await stock(symbol);
  await id('interval-filing').waitFor();await id('chart-canvas').waitFor();
  assert.equal(await id('interval-news').count(),1);
  await id('interval-select').click();
  const pick=id('interval-pick');await pick.waitFor();
  const rect=await pick.boundingBox();
  await page.mouse.move(rect.x+rect.width*0.46,rect.y+80);await page.mouse.down();
  await page.mouse.move(rect.x+rect.width*0.85,rect.y+80,{steps:14});await page.mouse.up();
  await id('interval-brush').waitFor();
  const begin=await id('range-start').inputValue(), end=await id('range-end').inputValue();
  assert.ok(begin<end);
  const candles=await page.evaluate(async symbol=>(await window.electronAPI.market.getKline({symbol,period:'1d',limit:500})).data,symbol);
  const prices=[begin,end].map(day=>candles.find(b=>new Date(b.timestamp*1000).toISOString().startsWith(day)).close);
  const total=((prices[1]/prices[0]-1)*100).toFixed(2)+'%';
  const answer=await id('interval-answer').innerText();
  assert.ok(answer.includes(total),answer);save('drag',{begin,end,prices,total,answer});
  await shot('13-drag');await id('interval-in').click();
  assert.equal(await id('range-start').inputValue(),begin);
  await id('interval-out').click();await id('interval-clear').click();
  assert.equal(await id('interval-brush').count(),0);
  await id('interval-select').click();await id('range-start').selectOption('2026-10-19');
  await id('interval-filing').click();await id('interval-index').click();
  await id('interval-reference').waitFor();
  await page.locator('.td-scroll').evaluate(el=>el.scrollTop=0);
  await shot('13-stock');
  await id('interval-only').click();assert.equal(await id('interval-news').count(),0);
  await id('range-start').selectOption('2026-10-29');
  assert.equal(await page.locator('.mi-event',{has:id('interval-filing')}).getAttribute('data-selected'),'true');
  const result=await id('interval-answer').innerText();save('split',{result});
  assert.match(result,/100\.00 → 121\.00/);assert.match(result,/\+21\.00%/);
  assert.match(result,/\+1\.00%/);assert.equal(result.match(/\+10\.00%/g)?.length,2);
  assert.match(result,/2026-10-30 16:00[\s\S]+2026-11-02/);
  await shot('13-split');await id('interval-save').click();
  await id('interval-open').click();await id('filing-viewer-close').waitFor();
  await shot('13-original');await id('filing-viewer-close').click();
  for(const basis of ['forward','backward']) {
    await id('interval-basis').selectOption(basis);
    const answer=await id('interval-answer').innerText();
    assert.match(answer,/\+21\.00%/);assert.ok(answer.includes(basis==='forward'?'121.00':'242.00'));
    await shot('13-'+basis);
  }
  await id('interval-indicator').selectOption('EMA');
  for (const period of ['week','month','minute']) {
    await id('chart-'+period).click();await id('chart-canvas').waitFor();
    await shot('13-'+period);
  }
  assert.equal(await id('interval-answer').count(),0);
  await stock('300750.SZ');await id('chart-canvas').waitFor();
  await id('interval-basis').selectOption('forward');
  await page.getByText(/缺少完整复权因子/).waitFor();
  assert.doesNotMatch(await id('context-chip').first().innerText(),/600519/);
  await shot('13-no-factor');
  await stock('600276.SH');await id('interval-empty').waitFor();await shot('13-empty');
  await stock('688981.SH');await id('interval-partial').waitFor();await shot('13-partial');
  await stock(symbol);await id('interval-filing').click();
  await id('workspace-theme-toggle').click();await resize(900,700);await shot('13-narrow-dark');
  await id('interval-start').click();
  // A fresh desktop profile shows the welcome screen before the research form.
  const welcome = id('desktop-welcome');
  const question = id('entry-question');
  await welcome.or(question).waitFor();
  if (await welcome.isVisible()) {
    await welcome.getByTestId('disclaimer-accept').click();
    await question.waitFor();
  }
  assert.match(await question.inputValue(),/600519.SH.*2026-10-30T16:00/);
  await shot('02-interval');
});
await marketSession(profile,async({nav,page,id,shot})=>{
  await nav('archive');await page.locator('.mk-archive summary').click();await id('interval-return').click();
  await id('interval-answer').filter({hasText:'16:00'}).waitFor();await shot('13-reopened');
  await id('market-ask').fill('请核对披露时间');await id('market-draft').click();
  await id('agent-input').waitFor();
  assert.match(await id('agent-input').inputValue(),/600519.SH.*2026-10-29.*2026-11-02.*21\.00%.*16:00[\s\S]+请核对披露时间/);
  await shot('13-draft');
});
