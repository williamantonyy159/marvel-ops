import assert from 'node:assert/strict';
import XLSX from '../vendor/xlsx.full.min.js';
import {readFile,writeFile} from 'node:fs/promises';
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
      }else body=await readFile((process.env.SITE_DIR||'dist')+'/'+file,'utf8');
      if(file==='config.js')body+='\n;'+fixture;
      await route.fulfill({contentType:type,body});
    });
    await page.goto(root+'#board');
    const q=selector=>page.locator(selector);
    await q('.card').first().waitFor();
    assert.equal(await q('body').evaluate(e=>getComputedStyle(e).fontVariantNumeric),'tabular-nums');
    assert.equal(await q('.card').count(),3);
    // Leave the first seven stages empty after filtering, then simulate a snapshot.
    await page.evaluate(()=>window.testLateStage(true));
    await q('#dueOnly').click();
    assert.equal(await q('.card').count(),1);
    assert.equal(await q('.card').first().getAttribute('data-health'),'due');
    if(width>700){
      await q('#opsButton').click();
      await q('#viewName').fill('Due now');
      await q('#saveView').click();
      await q('[data-op=filter]').waitFor();
      await q('#opsClose').click();
      await q('#clearBoard').click();
      await q('#opsButton').click();
      await q('[data-op=filter]').first().click();
      assert.equal(await q('#dueOnly').getAttribute('aria-pressed'),'true');
      await q('#showMore').click();
      const download=page.waitForEvent('download');
      await q('#exportT').click();
      const workbook=XLSX.read(await readFile(await (await download).path()),{type:'buffer'});
      const active=XLSX.utils.sheet_to_json(workbook.Sheets['Active board'],{header:1});
      assert.equal(active.length,2);
      assert.ok(active[1].includes('Invoice'));
    }
    await q('#blockedOnly').click();
    assert.equal(await q('#dueOnly').getAttribute('aria-pressed'),'false');
    await q('.card .aging').waitFor();
    if(width>700){
      const card=await q('.card').boundingBox();
      assert.ok(card.x>=0&&card.x+card.width<=width,'the match should be in view');
      const left=await q('#ticketGrid').evaluate(e=>e.scrollLeft);
      await page.evaluate(()=>window.testLateStage(true));
      assert.equal(await q('#ticketGrid').evaluate(e=>e.scrollLeft),left);
      await q('#lanePrev').click();
      await q('#laneNext span').filter({hasText:/^1$/}).waitFor();
      await q('#laneNext').click();
    }
    await q('#clearBoard').click();
    await page.evaluate(()=>window.testLateStage(false));
    await q('#tabPulse').click();
    await q('#timerDock').waitFor();
    assert.ok(await q('#timerDock').evaluate(e=>e.closest('header')&&getComputedStyle(e).position!=='fixed'));
    await q('#dockToggle').click();
    assert.equal(await q('#dockToggle').innerText(),'Pause');
    await q('#dockReview').click();
    await q('#clockUse').waitFor();
    await q('#clockUse').click();
    assert.ok(Number(await q('#l_minc').inputValue())>=1);
    page.once('dialog',dialog=>dialog.accept());
    await q('#logDraft [data-discard]').click();
    await q('#tabBoard').click();
    await q('.card').first().waitFor();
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
    await q('[data-op=filter]').filter({hasText:'My filter'}).waitFor();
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
    assert.match(await q('#opsBody pre').innerText(),/Original commitment/);
    assert.match(await q('#opsBody pre').innerText(),/Removed · #2/);
    await q('.mgTable').waitFor();
    await q('#opsBack').click();
    await q('#monthlyOps').click();
    await q('#buildMonth').click();
    await q('#mgReport').waitFor();
    assert.equal(await q('#mgReport .mgTable').count(),3);
    assert.ok(await q('#opsDialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
    const capture=page.waitForEvent('download');
    await q('#mgExcel').click();
    const file=await capture;
    const book=XLSX.read(await readFile(await file.path()),{type:'buffer'});
    assert.deepEqual(book.SheetNames,['Overview','Team trends','Unplanned load','Sprint effort']);
    assert.equal(book.Sheets['Sprint effort'].D2.v,3);
    assert.equal(book.Sheets['Sprint effort'].E2.v,2);
    assert.equal(book.Sheets['Sprint effort'].H2,undefined);
    await page.evaluate(()=>{window.print=()=>{window.preview=document.querySelector('#managementPrint').cloneNode(true)}});
    await q('#mgPrint').click();
    await page.evaluate(()=>document.body.append(window.preview));
    await page.emulateMedia({media:'print'});
    assert.ok(await q('#managementPrint').isVisible());
    assert.ok(await q('#opsDialog').isHidden());
    const pdf=await page.pdf({format:'A4',printBackground:true});
    assert.ok(pdf.byteLength>5000);
    if(process.env.REPORT_DIR)await writeFile(process.env.REPORT_DIR+'/management-'+width+'.pdf',pdf);
    await page.emulateMedia({media:'screen'});
    await page.evaluate(()=>window.preview.remove());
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
    // Simulate slow listeners in both orders, including callbacks from a superseded range.
    const pulseTrace=await page.evaluate(()=>{
      const $=id=>document.getElementById(id),t=window.pulseTest;
      const counts=()=>[t.access,t.queue,t.inbox].join('/');
      const initial=counts(),checks=[];
      const choose=k=>document.querySelector('[data-preset="'+k+'"]').click();
      t.hold=true;
      for(const [index,k] of ['lastweek','month','30d','all','week'].entries()){
        const old=$('pgrid').firstElementChild,summary=$('band').firstElementChild;
        const height=$('band').offsetHeight;
        const stable=()=>old===$('pgrid').firstElementChild&&summary===$('band').firstElementChild&&
          $('band').offsetHeight===height&&!$('capacityPlan').hidden&&$('copySum').disabled&&
          ['band','capacityPlan','v-pulse'].every(id=>$(id).inert)&&!$('pulseRefresh').hidden&&
          $('tabPulse').getAttribute('aria-current')==='page'&&location.hash==='#pulse'&&counts()===initial;
        choose(k);
        checks.push(stable());
        const callbacks=t.pending.splice(0);
        if(index%2)callbacks.reverse();
        callbacks[0]();checks.push(stable());
        callbacks[1]();
        checks.push(!$('v-pulse').inert&&$('pulseRefresh').hidden&&!$('copySum').disabled&&counts()===initial);
      }
      choose('lastweek');choose('30d');
      const [oldLeave,oldLog,leave,log]=t.pending.splice(0);
      oldLog();oldLeave();checks.push($('v-pulse').inert);
      log();leave();
      const current=$('pgrid').firstElementChild;
      oldLeave();oldLog();
      checks.push(current===$('pgrid').firstElementChild&&!$('v-pulse').inert&&counts()===initial);
      t.hold=false;
      return checks;
    });
    assert.deepEqual(pulseTrace,Array(17).fill(true));
    await q('#tabBoard').click();
    await q('#planTab').click();
    await q('#planChart svg').waitFor();
    assert.equal(await q('#planRows [data-hours=estimate]').inputValue(),'2');
    await q('#planRows [data-hours=actual]').fill('3');
    assert.equal(await q('#planRows [data-variance]').innerText(),'+1h');
    await q('#planCapacity .sprintMetrics').waitFor();
    await q('[data-mode=board]').click();
    await q('#newT').click();
    await q('#t_blocked').check();
    assert.ok(await q('#t_kendala').isVisible());
    await q('#t_blocked').uncheck();
    assert.ok(await q('#t_kendala').isHidden());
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
    assert.equal(await q('#planRows tr').count(),0);
    assert.equal(await q('#opsBody').innerText(),'');
    assert.ok(await q('#opsButton').isHidden());
    // Deliberately deliver callbacks retained from the signed-out reviewer.
    await page.evaluate(()=>{
      window.testQueue([]);
      window.testAccess({email:'review@example.invalid',status:'editor'});
    });
    await q('details:has(#authForm) summary').click();
    await q('#auth_email').fill('guest@example.invalid');
    await q('#authResetBtn').click();
    await page.getByText(/If this address uses a password/).waitFor();
    await q('#auth_pass').fill('synthetic');
    await q('#authCreateBtn').click();
    await q('[data-action=refresh]').click();
    await page.getByText('Request pending',{exact:true}).waitFor();
    await page.evaluate(()=>window.testQueue([]));
    assert.ok(await page.getByText('Request pending',{exact:true}).isVisible());
    assert.ok(await q('#tabAccess').isHidden());
    assert.equal(await q('.card').count(),0);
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
