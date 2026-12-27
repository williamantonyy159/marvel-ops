import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {chromium} from 'playwright-core';

const production=process.argv.includes('--production');
const root=production?'https://williamantonyy159.github.io/marvel-ops/':'https://ops.invalid/';
const fixture=await readFile(new URL('./browser_fixture.js',import.meta.url),'utf8');
const executablePath=process.env.CHROME_PATH || ['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);
const browser=await chromium.launch({executablePath,headless:true});
try {
  for (const width of [1440,390]) {
    const context=await browser.newContext({viewport:{width,height:850},hasTouch:width<600,serviceWorkers:'block'});
    const page=await context.newPage();
    page.setDefaultTimeout(12000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.name));
    page.on('response',response=>{if(!response.ok())errors.push(response.status())});
    // Load the actual static assets. The synthetic adapter runs before app boot.
    // No Firebase, identity, CDN or other third-party request leaves Chromium.
    await page.route('**/*',async route=>{
      const req=route.request();
      if(!req.url().startsWith(root)||req.method()!=='GET'){
        if(req.url().startsWith('https://www.gstatic.com/firebasejs/')||req.url().startsWith('https://fonts.googleapis.com/')){
          return route.fulfill({contentType:req.resourceType()==='script'?'text/javascript':'text/css',body:''});
        }
        errors.push('unexpected external request');
        return route.abort();
      }
      const file=new URL(req.url()).pathname.slice(new URL(root).pathname.length)||'index.html';
      if(!/^[\w./-]+$/.test(file)||file.includes('..'))return route.abort();
      const type={js:'text/javascript',css:'text/css',html:'text/html',svg:'image/svg+xml'}[file.split('.').at(-1)];
      let body;
      if(production){
        const response=await route.fetch({maxRedirects:0,timeout:15000});
        if(!response.ok())return route.fulfill({response});
        body=await response.text();
      }else body=await readFile((process.env.SITE_DIR||'.')+'/'+file,'utf8');
      if(file==='firebaseDb.js')body+='\n;'+fixture;
      await route.fulfill({contentType:type,body});
    });
    await page.goto(root+'#board');
    const q=selector=>page.locator(selector);
    await q('.card').first().waitFor();
    assert.equal(await q('.card').count(),3);
    await q('#blockedOnly').click();
    assert.equal(await q('.card').count(),1);
    await q('.card').first().click();
    await q('#tdlg[open]').waitFor();
    await context.setOffline(true);
    await q('#t_update').fill('Recover this draft');
    await q('#tSave').click();
    assert.match(await q('#tMeta').innerText(),/Draft kept/);
    await context.setOffline(false);
    await page.keyboard.press('Escape');
    await q('#tdlg').waitFor({state:'hidden'});
    await q('#clearBoard').click();
    await page.keyboard.press('Control+k');
    await q('#globalQuery').fill('Invoice');
    await q('#globalScope').selectOption('active');
    await q('#globalGo').click();
    await q('#globalResults').getByText(/Invoice/).first().waitFor();
    await page.keyboard.press('Escape');
    await q('#tabUnpl').click();
    await q('#logList tr.e').first().waitFor();
    await q('#tabPulse').click();
    await q('#pgrid .panel').first().waitFor();
    // A document can finish loading while a late asset (e.g. favicon) is
    // still being fetched through the route. Drain handlers before closing.
    await page.unrouteAll({behavior:'wait'});
    const stats=await page.evaluate(()=>window.MarvelDiagnostics.snapshot());
    assert.ok(stats.some(e=>e.kind==='boot'));
    assert.deepEqual(stats.filter(e=>['script','promise','listener','asset','access'].includes(e.kind)),[]);
    assert.deepEqual(errors,[]);
    console.log('PASS',width,'px. Board, filter, dialog, keyboard, search, work log, Pulse.',JSON.stringify(stats.filter(e=>e.kind==='boot'||e.kind==='paint')));
    await context.close();
  }
} finally {await browser.close()}
