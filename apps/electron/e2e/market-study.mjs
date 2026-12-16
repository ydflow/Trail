import { join, dirname } from 'node:path';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { testProfile } from './offline-harness.mjs';
import { marketSession } from './market-harness.mjs';
import { at, pdf } from './filings-fixtures.mjs';

const profile = testProfile();
const symbols = ['600519.SH','300750.SZ','600276.SH','688981.SH'];
const period = '2026-09-30';
function makeFiles() {
  const files = [];
  for (const [i,symbol] of symbols.entries()) {
    for (let q = 0; q<10; ++q) {
      if (i>1 && q!==5 && q!==9 || i===3 && q===9) continue;
      const end = new Date(Date.UTC(2024,6+q*3,0)).toISOString().slice(0,10);
      const published = new Date(Date.parse(end)+25*86400000).toISOString().slice(0,10);
      const path = join(dirname(profile),symbol+'-'+end+'.pdf');
      const balance = 1100-(i===2?-42:(32-i*15))*q+(q%3)*36;
      const cash = 1250+q*(11+9*i)+(q%2)*45;
      const body = (title, field, amount, header) =>
        at(45,760,symbol+' 离线验收，数据均为虚构') + at(45,705,'合并'+title)
        + at(45,674,'单位：万元 币种：人民币') + at(45,640,'项目') + at(340,640,header)
        + at(45,610,field) + at(340,610,String(amount));
      writeFileSync(path,pdf([body('资产负债表','合同负债',balance,'期末余额'),
        body('现金流量表','销售商品、提供劳务收到的现金',cash,'年初至报告期末')]));
      files.push({symbol,period:end,published,path});
    }
  }
  return files;
}
async function importAll({application,page},files) {
  const cmd = async input => {
    const r = await page.evaluate(v=>window.electronAPI.filings.command(v),input);
    assert.ok(r.ok,JSON.stringify(r.error));return r.data;
  };
  for (let i=0;i<files.length;i+=5) {
    const batch = files.slice(i,i+5);
    await application.evaluate(({dialog},paths)=>{
      const original=dialog.showOpenDialog;
      dialog.showOpenDialog=async()=>{ dialog.showOpenDialog=original;return {canceled:false,filePaths:paths}; };
    },batch.map(f=>f.path));
    const {tickets} = await cmd({action:'pick'});
    console.log('batch',i,files.length,tickets.length);
    assert.equal(tickets.length,batch.length);
    for (const [j,{ticket}] of tickets.entries()) {
      const {symbol,period,published} = batch[j];
      const {job} = await cmd({action:'import',ticket,symbol,period,published});
      const deadline = Date.now()+15000;
      for (;;) {
        const current = (await cmd({action:'list',symbol})).jobs.find(v=>v.id===job.id);
        if (current.state==='ready') break;
        assert.ok(Date.now() < deadline && ['queued','parsing'].includes(current.state),current.error ?? current.state);
        await new Promise(done=>setTimeout(done,60));
      }
    }
  }
}
async function read({page,save},name,companies=symbols) {
  const result = await page.evaluate(input=>window.electronAPI.filings.study(input),
    {symbols:companies,period,cutoffMs:Date.parse('2026-11-20T00:00:00Z')});
  assert.ok(result.ok,JSON.stringify(result.error));
  save(name,result.data);
  return result.data.map(r=>r.series.at(-1));
}
await marketSession(profile, async ctx=>{
  const {nav,page,id,shot,resize} = ctx;
  await nav('discover');
  await id('study-missing').waitFor();
  await shot('11-empty');
  await id('study-files').click();
  await id('filing-pick').waitFor();
  await page.keyboard.press('Escape');
  await importAll(ctx,makeFiles());
  const data = await read(ctx,'snapshots');
  console.log(data.map(d=>[d.balance.issue,d.balance.rate,d.cash.issue,d.cash.rate]));
  assert.equal(data[3].balance.issue,'period');
  assert.ok(data[0].balance.rate<0 && data[1].cash.rate>0);
  await nav('desk');await nav('discover');
  await id('study-period').selectOption(period);
  await id('study-cutoff').fill('2026-11-20');
  await id('study-query').fill('无效表达');await id('study-parse').click();
  await page.locator('.mk [role=alert]').waitFor();
  await id('study-query').fill('找出合同负债下降、销售收现增长的公司');await id('study-parse').click();
  await id('study-result').nth(1).waitFor();
  assert.equal(await id('study-point').count(),3);
  await id('study-limit').first().fill('-17');
  assert.equal(await id('study-result').count(),1);
  await id('study-limit').first().fill('0');
  await id('study-run').click();await id('study-result').nth(1).waitFor();
  await id('study-save').click();await id('study-restore').first().click();
  await id('study-result').nth(1).waitFor();
  await id('study-missing').click();await shot('11-missing');await id('study-missing').click();
  await page.locator('.mk thead input').check();
  assert.equal(await page.locator('[data-match=true]').count(),await id('study-result').count());
  await shot('11-discover');
  await id('study-compare').click();
  await id('trend-point').first().waitFor();
  assert.equal(await id('trend-point').count(),24);
  await shot('12-compare');
  await id('study-earn').click();assert.equal(await id('trend-point').count(),0);
  await id('study-custom').click();
  await id('study-trend').click();
  await id('study-add').click();await id('study-add-symbol').last().click();
  await page.locator('.mk-grid').getByText('缺本期或上年同期财报').first().waitFor();
  await shot('12-incomplete');
  await page.getByRole('button',{name:'移除688981.SH'}).click();
  await id('study-originals').click();await id('study-source').first().click();
  await id('filing-highlight').waitFor();
  await shot('12-source');await id('filing-viewer-close').click();
  await id('study-archive').click();await nav('archive');await page.locator('.mk-archive summary').click();
  await id('study-reopen').click();await id('trend-point').first().waitFor();
  await id('study-policy').click();await shot('12-policy');
  await id('study-trend').click();
  await id('workspace-theme-toggle').click();await resize(900,700);await shot('12-narrow-dark');
  await id('study-start').nth(1).click();assert.equal(await id('entry-ticker').inputValue(),symbols[1]);
  assert.match(await id('entry-question').inputValue(),/600519.SH.*300750.SZ/);await shot('02-comparison');
  await id('entry-submit').click();
  await id('plan-start').click();
  await id('research-report').waitFor({ timeout:45000 });
  const reportId=await id('research-report').getAttribute('data-report-id');
  const report=await ctx.research('getReport',{reportId});
  assert.equal(report.symbol,symbols[1]);
  assert.equal(report.plan.request.filingRefs.length,4);
  assert.equal(report.plan.request.cutoff,'2026-11-21T00:00');
  ctx.save('study-run',{reportId,symbol:report.symbol,runId:report.verification?.runId,
    status:report.runStatus, strategy:report.strategyId,tools:report.capabilityRuns,request:report.plan.request});
  await shot('07-study');
  await nav('archive');await page.locator('.mk-archive summary').click();await id('study-reopen').click();
  await id('study-track').first().click();await id('tracking-editor').waitFor();
  await id('track-draft').click();await id('tracking-rule').first().waitFor();
  const {rules}=await ctx.research('tracking',{action:'list'});
  assert.equal(rules[0].reportId,reportId);
  assert.equal(rules[0].state,'draft');
  await shot('10-draft');
});
await marketSession(profile,async({nav,page,id,shot})=>{
  await nav('discover');await id('study-history').click();await id('study-restore').click();
  await id('study-result').nth(1).waitFor();await shot('11-restored');
  await id('study-cutoff').fill('2026-10-01');await id('study-missing').waitFor();
  assert.equal(await id('study-result').count(),0);
  await id('study-missing').click();await shot('11-cutoff');
  await nav('archive');await page.locator('.mk-archive summary').click();await id('study-reopen').click();
  await id('trend-point').first().waitFor();
  await id('market-ask').fill('比较付款政策');await id('market-draft').click();
  await id('agent-input').waitFor();assert.match(await id('agent-input').inputValue(),/600519.SH.*300750.SZ.*2026-09-30[\s\S]+比较付款政策/);
  await shot('12-draft');
});
if (process.env.TRAIL_FILING_ORIGINALS) await marketSession(testProfile(),async ctx=>{
  const symbol=symbols[0];
  await importAll(ctx,[{symbol,period,published:'2026-10-31',path:join(process.env.TRAIL_FILING_ORIGINALS,'600519-2026-Q3.pdf')}]);
  const [row]=await read(ctx,'original',[symbol]);
  assert.equal(row.balance.current?.page,7);
  assert.equal(row.cash.current?.page,10);
  assert.equal(row.balance.rate,undefined);
  assert.equal(row.cash.rate,undefined);
  console.log('PASS authorized PDF, exact pages, no unsupported YoY');
});
