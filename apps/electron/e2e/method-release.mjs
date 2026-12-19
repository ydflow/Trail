// Run against a production build with an isolated disposable A-share profile.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';

const output = resolve(process.env.TRAIL_TEST_OUTPUT);
mkdirSync(output,{recursive:true});
const profile = testProfile();
const layout = {};
const save = (name, value) => writeFileSync(join(output,name+'.json'),JSON.stringify(value,null,2));
let frozen, archived, paused, firstToken;
async function session(name,check) {
  const { application,page } = await launchOffline(profile);
  const {capture,resize,research} = researchControls(application,page,output);
  const errors = [];
  page.on('pageerror',e => errors.push(e.message));
  const id = key => page.getByTestId(key);
  const send = input => page.evaluate(input => window.electronAPI.evaluation.rollout(input),input);
  const read = async () => {
    const res = await send({action:'load'});
    assert.ok(res.ok);
    return res.data;
  };
  const stage = async expected => {
    const ready = page.locator('[data-testid=release]:not([data-stage=running])');
    await ready.waitFor({timeout:120000});
    if (await ready.getAttribute('data-stage') !== expected) {
      const actual = await read(); save('mismatch',actual);
      console.log('Expected',expected,'got',actual.versions[0]?.stage,actual.versions[0]?.dev.checks,
        actual.versions[0]?.regression?.checks,actual.versions[0]?.holdout?.checks);
    }
    assert.equal(await ready.getAttribute('data-stage'),expected);
  };
  const shot = async key => {
    await capture(key);
    const metric = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll('.td-main,.td-scroll,.td-bar,.mr,.mr-side,.mr-track,.lm-box,.mt-table,.mr-actions,.mt-modal,.td-assistant')];
      const breadcrumbs = [...document.querySelectorAll('[data-page=rollout] .td-bar > :is(button:first-child, h1)')];
      return {width:innerWidth,height:innerHeight,scale:devicePixelRatio,dark:document.documentElement.classList.contains('dark'),
        wrapped: breadcrumbs.filter(n => n.clientHeight > parseFloat(getComputedStyle(n).lineHeight) + 1).map(n => n.textContent),
        sizes:boxes.slice(0,6).map(n=>[n.className,n.clientWidth]),
        overflow:boxes.filter(n=>n.clientWidth && n.scrollWidth>n.clientWidth+1).map(n=>n.className)};
    });
    layout[key]=metric; save('layout',layout);
    console.log('Capture',key);
    assert.deepEqual(metric.overflow,[]);
    assert.deepEqual(metric.wrapped, [], key + ' split breadcrumbs');
    assert.equal(await id('error-boundary-fallback').count(),0);
    assert.doesNotMatch(await page.locator('body').innerText(),/rollout\.[A-Za-z]+/);
  };
  try {
    await resize(1536,960);
    if (name === 'start') {
      await id('enable-trail-desktop').waitFor();
      if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();
      await id('enable-trail-desktop').click();
    }
    await id('desktop').waitFor();
    await check({page,id,shot,read,send,stage,research,resize});
    assert.deepEqual(errors,[]);
    console.log('PASS',name);
  } catch (e) {
    await capture('failed-'+name).catch(()=>undefined);
    console.log(errors,(await page.locator('body').innerText()).slice(0,440));
    throw e;
  } finally { await closeOffline(application); }
}

await session('start',async ({page,id,shot,read,send,stage,research,resize}) => {
  await id('desktop-nav-methods').click();
  await page.locator('[data-testid=method-new]:enabled').waitFor();
  await id('method-new').click();
  await id('method-save').click();
  await id('method-version').waitFor();
  await shot('18-rollout');
  await id('method-trial').click();
  await page.locator('[data-testid=method-trial][data-state=ready]').waitFor();
  await shot('19-rollout');
  await id('trial-rollout').press('Enter');
  await stage('empty');
  await shot('20-empty');
  assert.equal((await send({action:'practice',revision:0,holdout:'sealed'})).ok,false);
  await id('release-evaluate').click();
  await stage('blocked');
  const draft = (await read()).versions[0];
  assert.equal(draft.regression.checks.keep,true);
  assert.deepEqual(draft.regression.failed,[]);
  assert.equal(draft.freeze,undefined);
  assert.equal(draft.holdout,undefined);
  await id('release-regression').scrollIntoViewIfNeeded();
  await shot('20-block');
  for (const [i,decision] of ['reject','approve'].entries()) {
    await id('release-practice').click();
    await stage('qualified');
    const selected = await read();
    const candidate = selected.versions[0].id;
    assert.equal((await send({action:'open',id:candidate,revision:selected.revision})).ok,false);
    await id('release-freeze').click();
    await stage('frozen');
    if (!i) await shot('20-frozen');
    await id('release-open').click();
    await id('release-confirm').click();
    await stage('verified');
    const checked = await read();
    assert.equal((await send({action:'open',id:candidate,revision:checked.revision})).ok,false);
    await id('release-submit').click();
    await stage('submitted');
    const submitted = await read();
    const token = submitted.versions[0].token;
    if (i) assert.equal((await send({action:'approve',id:candidate,revision:submitted.revision,token:firstToken})).ok,false);
    firstToken = token;
    await id('release-'+decision).click();
    await id('release-confirm').waitFor();
    await page.keyboard.press('Escape');
    assert.equal((await read()).versions[0].stage,'submitted');
    await id('release-'+decision).click();
    if (i) await shot('20-confirm');
    await id('release-confirm').click();
    await stage(i?'active':'rejected');
    assert.equal((await send({action:'approve',id:candidate,revision:submitted.revision,token})).ok,false);
    if (!i) await shot('20-rejected');
  }
  frozen = (await read()).versions[0].freeze;
  await id('release-apply').click();
  await stage('active');
  const applied = (await read()).tasks[0];
  assert.equal(applied.state,'complete');
  assert.deepEqual(applied.targets,['settlement']);
  assert.ok(applied.confirmed && applied.added);
  await shot('20-applied');
  await resize(900,700);
  await shot('20-narrow-active');
  await resize(1536,960);
  archived = (await send({action:'report',task:applied.id})).data.report;
  assert.equal(archived.plan.methodPin,frozen);
  await id('release-report').click();
  await id('release-full').waitFor();
  await shot('20-report');
  await page.keyboard.press('Escape');
  await id('release-revise').click();
  await stage('active');
  assert.equal((await read()).tasks[0].feedback,'revise');
  await shot('20-feedback');
  // A second control surface pauses first. A stale UI command must fail and
  // require a fresh read before the operator can explicitly resume.
  const before = await read();
  assert.ok((await send({action:'pause',id:before.versions[0].id,revision:before.revision})).ok);
  await id('release-pause').click();
  await stage('error');
  await shot('20-stale');
  await id('release-retry').click();
  await stage('paused');
  await id('release-resume').click();
  await stage('active');
  await id('release-sample').selectOption('1');
  await id('release-stop').check();
  await id('release-apply').click();
  await stage('active');
  paused = (await read()).tasks[0];
  assert.equal(paused.state,'paused');
  await id('release-pause').click();
  await stage('paused');
  await shot('20-paused');
  await id('release-apply').click();
  await stage('paused');
  assert.equal((await read()).tasks[0].version,0);
  assert.equal((await research('methods',{action:'list'}))[0].state,'draft');
});

await session('restart',async ({page,id,stage,shot,read,send,resize,research}) => {
  await id('desktop-nav-methods').click();
  await id('method-version').waitFor();
  await id('method-rollout').click();
  await stage('paused');
  assert.deepEqual((await read()).tasks[1],paused);
  await id('release-rollback').click();
  await id('release-confirm').waitFor();
  await page.keyboard.press('Escape');
  assert.equal((await read()).versions[0].stage,'paused');
  await id('release-rollback').click();
  await id('release-confirm').click();
  await stage('rolledBack');
  await shot('20-rollback');
  await id('release-continue').click();
  await stage('rolledBack');
  const restored = (await read()).tasks[1];
  assert.equal(restored.runId,paused.runId);
  assert.equal(restored.state,'complete');
  assert.equal((await send({action:'report',task:restored.id})).data.report.plan.methodPin,frozen);
  const prior = (await read()).tasks[2];
  assert.deepEqual((await send({action:'report',task:prior.id})).data.report,archived);
  await id('release-task').nth(1).scrollIntoViewIfNeeded();
  await shot('20-recovered');
  await id('release-apply').click();
  await stage('rolledBack');
  const view = await read();
  assert.equal(view.tasks[0].version,0);
  assert.equal(view.tasks[0].state,'complete');
  assert.equal((await research('methods',{action:'list'}))[0].state,'draft');
  save('audit',view);
  await id('release-filter').selectOption('recent');
  assert.equal(await id('release-task').count(),4);
  await id('release-audit-2').click();
  await id('release-identity').waitFor();
  await shot('20-history');
  await id('release-latest').click();
  await id('release-tab-evidence').click();
  await shot('20-evidence');
  await resize(900,700);
  await id('workspace-theme-toggle').click();
  await page.locator('html.dark').waitFor();
  await shot('20-narrow-dark');
  await id('release-history').click();
  await shot('20-versions-dark');
  await page.keyboard.press('Escape');
  await id('desktop-nav-settings').click();
  await page.getByRole('combobox',{name:'语言'}).click();
  await page.getByRole('option',{name:'English'}).click();
  await id('desktop-nav-methods').click();
  await id('method-rollout').click();
  await stage('rolledBack');
  await shot('20-english');
  await id('release-tab-details').click();
  await shot('20-details-en');
});
console.log('PASS',Object.keys(layout).length,'states');
