import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchOffline, closeOffline, researchControls } from './offline-harness.mjs';

export async function marketSession(profile, check) {
  const output = process.env.TRAIL_TEST_OUTPUT;
  assert.ok(output);
  mkdirSync(output, { recursive: true });
  const { application, page } = await launchOffline(profile);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const id = key => page.getByTestId(key);
  const nav = key => id('desktop-nav-' + key).click();
  const { capture, resize, research } = researchControls(application, page, output);
  const save = (name, data) => writeFileSync(join(output, name+'.json'), JSON.stringify(data,null,2));
  async function shot(name) {
    assert.doesNotMatch(await page.locator('body').innerText(), /\b(markets|interval|holdings)\.\w+/);
    await capture(name);
    const layout = await page.evaluate(() => {
      const rects = {}, overflow = [];
      for (const sel of ['body','.td-rail','.td-main','.td-scroll','.td-assistant','.mk','.mk-side','[role=dialog]']) {
        for (const el of document.querySelectorAll(sel)) {
          rects[sel] = [el.clientWidth,el.clientHeight];
          if (el.clientWidth && el.scrollWidth > el.clientWidth+1) overflow.push(sel);
        }
      }
      return { rects, width: innerWidth, height: innerHeight, dark: document.documentElement.classList.contains('dark'), overflow };
    });
    save(name,layout);
    assert.deepEqual(layout.overflow,[],name);
    assert.equal(await id('error-boundary-fallback').count(),0);
    console.log('PASS',name);
  }
  try {
    await resize(1536,960);
    await page.locator('[data-testid="enable-trail-desktop"],[data-testid="desktop"]').first().waitFor();
    if (await id('enable-trail-desktop').isVisible()) await id('enable-trail-desktop').click();
    await id('desktop').waitFor();
    await check({ id, nav, page, application, research, resize, shot, save });
    assert.deepEqual(errors,[]);
  } catch (e) {
    await capture('failure').catch(() => {});
    console.log(errors);
    throw e;
  } finally { await closeOffline(application); }
}

export async function importAll({application,page},files) {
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
