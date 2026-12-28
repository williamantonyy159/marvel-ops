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
    await q('#teamTicket').click();
    assert.equal(await q('[data-op=reply]').count(),25);
    await q('#olderNotes').click();
    assert.equal(await q('[data-op=reply]').count(),27);
    await q('#noteText').fill('Follow up <img onerror=alert(1)>');
    await q('#mention').selectOption('William');
    await q('#postNote').click();
    await q('#noteRows').getByText(/Follow up/).waitFor();
    assert.equal(await q('#noteRows img').count(),0);
    await q('#subtask').fill('Check receipt');
    await q('#addTask').click();
    await q('[data-op=toggle]').click();
    await q('#noteRows').getByText(/Done · Check/).waitFor();
    await q('#depends').selectOption('1');
    await q('#addEdge').click();
    await q('#noteRows').getByText(/#1 Invoice/).waitFor();
    await q('#opsClose').click();
    await context.setOffline(true);
    await q('#t_update').fill('Recover this draft');
    await q('#tSave').click();
    assert.match(await q('#tMeta').innerText(),/Draft kept/);
    await context.setOffline(false);
    await page.keyboard.press('Escape');
    await q('#tdlg').waitFor({state:'hidden'});
    await q('#clearBoard').click();
    await q('#opsButton').click();
    await q('#viewName').fill('My filter');
    await q('#saveView').click();
    await q('[data-op=filter]').waitFor();
    assert.equal(await page.evaluate(()=>window.testPrefs.views[0].name),'My filter');
    await q('#personal').click();
    await q('#opsTitle').getByText(/My workspace/).waitFor();
    assert.equal(await q('#mentionList li').count(),25);
    await q('#olderInbox').click();
    assert.equal(await q('#mentionList li').count(),28);
    await q('#opsBack').click();
    await q('#readInbox').click();
    assert.equal(await q('#opsCount').textContent(),'');
    await q('#storageOps').click();
    const sample={project:'marvel-ops-4d6c2',start:'2026-01-01',end:'2026-01-08',counts:{read:10,write:1,delete:0},operationEstimateUSD:0.003};
    await q('#usageJson').setInputFiles({name:'usage.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(sample))});
    await q('#viewUsage').click();
    await q('#usageResult').getByText(/USD 0.003/).waitFor();
    await q('#opsBack').click();
    await q('#weekly').click();
    await q('#opsBody pre').getByText(/Weekly management report/).waitFor();
    await q('#opsBack').click();
    await q('#sprintsOps').click();
    await q('[data-op=plan]').first().click();
    await q('#opsBody pre').getByText(/Sprint review/).waitFor();
    await q('#opsBack').click();
    await page.addScriptTag({path:'node_modules/axe-core/axe.min.js'});
    const violations=await page.evaluate(async()=>{
      const result=await axe.run(document.getElementById('opsDialog'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
      return result.violations.map(v=>[v.id,v.nodes.map(n=>n.target)]);
    });
    assert.deepEqual(violations,[]);
    await q('#risks').click();
    await q('#slaLimit').fill('2');
    await q('#slaChange').click();
    await q('#opsBody pre').getByText(/threshold 2 working days/).waitFor();
    await q('#opsBack').click();
    await q('#autoBrief').check();
    await q('[data-op=prepared]').waitFor();
    await q('#autoBrief').uncheck();
    await q('#syncRM').click();
    await q('#rmFile').setInputFiles({name:'sample.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({issues:[{id:1,subject:'Revised invoice'}]}))});
    await q('#compareRM').click();
    await q('[data-op=import]').waitFor();
    page.once('dialog',d=>d.accept());
    await q('[data-op=import]').click();
    await q('#rmList').getByText(/Updated/).waitFor();
    await q('#opsClose').click();
    await q('#opsButton').click();
    await q('#changeLogs').click();
    await q('[data-entry]').first().check();
    await q('#bulkLogStatus').selectOption('In progress');
    page.once('dialog',d=>d.accept());
    await page.evaluate(()=>{window.failOnce=true});
    await q('#writeLogs').click();
    await q('#retryEntries').click();
    await q('[data-entry]').first().check();
    page.once('dialog',d=>d.accept());
    await q('#writeLogs').click();
    await q('#opsStatus').getByText(/Updated 1 of 1/).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.testWrites),[
      ['tickets/1',{title:'Revised invoice'},null],['unplanned/0',{status:'In progress'},null]
    ]);

    await q('#opsClose').click();
    await page.keyboard.press('Control+k');
    await q('#globalQuery').fill('Invoice');
    await q('#globalScope').selectOption('active');
    await q('#globalGo').click();
    await q('#globalResults').getByText(/Invoice/).first().waitFor();
    await page.keyboard.press('Escape');
    await q('#tabUnpl').click();
    await q('#logList tr.e').first().waitFor();
    await q('#l_q').fill('not-a-match');
    await q('#opsButton').click();
    await q('#changeLogs').click();
    assert.equal(await q('[data-entry]').count(),0);
    await q('#opsClose').click();
    await q('#l_q').fill('');
    await q('.copyLog').first().click();
    assert.equal(await q('#l_desc').inputValue(),'Invoice check');
    assert.equal(await q('#l_minc').inputValue(),'30');
    await q('#l_desc').fill('Invoice check ');
    await q('#l_desc').blur();
    await q('#useEstimate').click();
    assert.equal(await q('#l_minc').inputValue(),'30');
    await q('#tabPulse').click();
    await q('#pgrid .panel').first().waitFor();
    await q('#tabBoard').click();
    await q('#newT').click();
    await q('#ticketTemplate').selectOption('incident');
    assert.match(await q('#t_update').inputValue(),/Mitigation/);
    await page.keyboard.press('Escape');
    await q('#tdlg').waitFor({state:'hidden'});
    await q('.card').first().click();
    await q('#t_update').fill('Session expiry check');
    await q('#teamTicket').click();
    await page.evaluate(()=>window.testEndSession());
    await q('#googleSignInBtn').waitFor();
    assert.equal(await q('dialog[open]').count(),0);
    assert.equal(await q('#opsBody').innerText(),'');
    assert.ok(await q('#opsButton').isHidden());
    // A document can finish loading while a late asset (e.g. favicon) is
    // still being fetched through the route. Drain handlers before closing.
    await page.unrouteAll({behavior:'wait'});
    const stats=await page.evaluate(()=>window.MarvelDiagnostics.snapshot());
    assert.ok(stats.some(e=>e.kind==='boot'));
    assert.deepEqual(stats.filter(e=>['script','promise','listener','asset','access'].includes(e.kind)),[]);
    assert.deepEqual(errors,[]);
    console.log('PASS',width,'px. Board, collaboration, filters, reports, imports, offline drafts, keyboard, search, work log, Pulse and accessibility.',JSON.stringify(stats.filter(e=>e.kind==='boot'||e.kind==='paint')));
    await context.close();
  }
} finally {await browser.close()}
