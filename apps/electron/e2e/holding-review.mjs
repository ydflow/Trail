import { dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { startGraph } from './verify-graph.mjs';

export const synthetic=`证券代码,证券名称,持仓数量,快照价,币种,汇率,基准时间,昨收
600519,贵州茅台,260,1000,CNY,1,2026-11-02 15:00,987.56
300750.SZ,宁德时代,1000,220,CNY,1,2026-11-02 15:00,221.84
600276.SH,恒瑞医药,3000,60,CNY,1,2026-11-02 15:00,58.74
688981.SH,中芯国际,2000,70,CNY,1,2026-11-02 15:00,70.32
002594.SZ,比亚迪,800,150,CNY,1,2026-11-02 15:00,149.08
现金,现金,80000,,CNY,1,2026-11-02 15:00,`;
export async function pick({profile,application,id},csv=synthetic){
  const path=join(dirname(profile),'positions.csv');
  writeFileSync(path,csv);
  await application.evaluate(({dialog},path)=>{
    const original=dialog.showOpenDialog;
    dialog.showOpenDialog=async()=>{dialog.showOpenDialog=original;return {canceled:false,filePaths:[path]};};
  },path);
  await id('holding-pick').click();
}

export async function verifyHoldingReview({session,prepare,save}){
  await session('run',true,async ctx=>{
    const {id,research,shot,page}=ctx;
    const a=await startGraph(ctx,prepare,save);
    const b=(await research('checkReport',{action:'discard',reportId:a.id})).reportId;
    const pair=(await research('review',{action:'read',reportId:b})).pair;
    assert.equal(pair.pending,2);
    await id('desktop-watchlist-add').click();
    await page.getByRole('dialog').locator('input').fill('002594.SZ');
    await page.getByRole('dialog').locator('input').press('Enter');
    await page.locator('.td-rail [data-symbol="002594.SZ"]').waitFor();
    await id('desktop-nav-portfolio').click();await pick(ctx);
    await id('holding-confirm').click();await id('holding-down').click();
    await id('holding-impact').filter({hasText:'-2.60%'}).waitFor();
    await id('holding-review').filter({hasText:'2'}).waitFor();
    assert.equal(await id('holding-top').innerText(),'66%');
    await page.locator('.td-scroll').evaluate(el=>el.scrollTop=0);
    await shot('15-portfolio');
    await id('holding-review').click();await id('review-pair').waitFor();
    assert.equal(await id('review-pair').getAttribute('data-report-id'),b);
    await shot('09-holding-review');
    await id('desktop-nav-portfolio').click();await id('holding-impact').filter({hasText:'-2.60%'}).waitFor();
    assert.equal(await id('portfolio-view').getAttribute('data-hidden'),'true');
    assert.equal(await id('holding-focus').inputValue(),'600519.SH');
    await shot('15-back');
    await id('holding-report').click();await id('research-report').waitFor();
    assert.equal(await id('research-report').getAttribute('data-report-id'),b);
    await shot('07-holding-report');
    save('route',{source:a.id,selected:b,previous:pair.previous.reportId,pending:pair.pending});
  });
}
