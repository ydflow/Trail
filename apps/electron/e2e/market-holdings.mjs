import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { testProfile } from './offline-harness.mjs';
import { marketSession } from './market-harness.mjs';
import { synthetic, pick } from './holding-review.mjs';

const deskV2 = existsSync(new URL('../dist/renderer/desk-preview.json', import.meta.url));
const profile=testProfile();
const data=join(profile,'holding-snapshot.v1.json');
const noAmounts=async({page,id})=>{
  const view=await page.evaluate(()=>window.electronAPI.market.holdings({action:'read'}));
  assert.ok(view.ok);assert.ok(view.data.hidden);
  assert.doesNotMatch(JSON.stringify(view.data),/"(quantity|price|total|value|name|delta)":|987\.56|80000|1000000/);
  const html=await id('portfolio-view').evaluate(el=>el.outerHTML);
  assert.doesNotMatch(html,/987\.56|80,?000|1,?000,?000|260,?000/);
  assert.doesNotMatch(await page.locator('.mk-side').innerText(),/987\.56|80,?000|1,?000,?000|260,?000/);
  return view.data;
};
const impact=(id,expected)=>id('holding-impact').filter({hasText:expected}).waitFor();
await marketSession(profile,async ctx=>{
  const {id,nav,page,shot,save,resize}=ctx;
  const load=csv=>pick({...ctx,profile},csv);
  await nav('portfolio');await id('holding-pick').waitFor();await shot('15-empty');
  await load(synthetic+'\n'+synthetic.split('\n')[1]);await id('holding-preview').waitFor();
  assert.equal((await noAmounts(ctx)).duplicates,1);
  assert.equal(existsSync(data),false);
  await shot('15-preview');
  await id('holding-cancel').click();await id('holding-preview').waitFor({state:'detached'});
  assert.equal(existsSync(data),false);
  await load(synthetic.replace('600519','600519.SZ'));await id('holding-notice').filter({hasText:'无法识别'}).waitFor();
  await shot('15-invalid');assert.equal(existsSync(data),false);
  await load();await id('holding-confirm').click();await id('holding-top').waitFor();
  assert.equal(await id('holding-equity').innerText(),'92%');assert.equal(await id('holding-top').innerText(),'66%');
  const ciphertext=readFileSync(data,'utf8');
  assert.doesNotMatch(ciphertext,/600519|贵州茅台|987\.56|quantity/);
  await id('holding-privacy').click();await id('holding-total').waitFor();
  assert.match(await id('holding-total').innerText(),/1,000,000.00/);
  await shot('15-visible');await id('holding-privacy').click();await id('holding-total').waitFor({state:'detached'});
  await id('holding-down').click();await impact(id,'-2.60%');save('single',await noAmounts(ctx));
  await shot('15-hidden');
  await id('holding-focus').selectOption('300750.SZ');await id('holding-shock').focus();
  for(let i=0;i<5;i++) {await page.keyboard.press('ArrowRight');await page.waitForFunction(n=>document.querySelector('[data-testid=holding-shock]').value===String(n),i+1);}
  await impact(id,'-1.50%');save('multi',await noAmounts(ctx));await shot('15-multi');
  await id('holding-reset').click();await impact(id,'0.00%');
  await load();await id('holding-notice').filter({hasText:'未重复保存'}).waitFor();assert.equal(readFileSync(data,'utf8'),ciphertext);
  await shot('15-repeat');
  await load(synthetic.replace('260,1000','260,'));await id('holding-confirm').click();
  await id('holding-blocked').filter({hasText:'缺少有效报价'}).waitFor();
  assert.equal(await id('holding-impact').count(),0);await shot('15-missing');
  await id('holding-undo').click();await id('holding-top').waitFor();assert.equal(await id('holding-top').innerText(),'66%');
  await shot('15-undo');
  await id('holding-refresh').click();await id('holding-reprice').click();
  await id('holding-blocked').filter({hasText:'24'}).waitFor();
  assert.equal(await id('holding-impact').count(),0);await shot('15-stale');
  await id('holding-snapshot').click();await id('holding-top').waitFor();
  await id('holding-account').click();await page.locator('[data-source=account]').waitFor();
  await noAmounts(ctx);await shot('15-account');
  await id('holding-account').click();await page.locator('[data-source=manual]').waitFor();
  const invalid=await page.evaluate(()=>window.electronAPI.market.holdings({action:'write'}));
  assert.equal(invalid.ok,false);
  await id('workspace-theme-toggle').click();await resize(900,700);await shot('15-narrow-dark');
  await id('holding-privacy').click();await id('holding-total').waitFor();
});
await marketSession(profile,async ctx=>{
  const {id,nav,shot}=ctx;
  await nav('portfolio');await id('holding-top').waitFor();
  await noAmounts(ctx);assert.equal(await id('holding-top').innerText(),'66%');await shot('15-restart');
  await openResearch(id, deskV2);
  await shot('02-holdings');
});

if (deskV2) await marketSession(profile, async ctx => {
  await ctx.nav('portfolio');
  await ctx.id('holding-top').waitFor();
  await noAmounts(ctx);
  await openResearch(ctx.id, false);
  await ctx.shot('02-holdings-return');
});

async function openResearch(id, expectWelcome) {
  await id('holding-research').first().click();
  const welcome = id('desktop-welcome');
  const ticker = id('entry-ticker');
  await welcome.or(ticker).waitFor();
  assert.equal(await welcome.isVisible(), expectWelcome, 'show welcome only on first desktop research');
  if (expectWelcome) {
    await welcome.getByTestId('disclaimer-accept').press('Space');
    await welcome.waitFor({ state: 'detached' });
    await ticker.waitFor();
  }
  assert.equal(await ticker.inputValue(), '600519.SH');
  const question = await id('entry-question').inputValue();
  assert.match(question, /600519\.SH/);
  assert.doesNotMatch(question, /26%|80,?000|260,?000|1,?000,?000|987\.56/);
}
