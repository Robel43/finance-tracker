// Run against a private localhost build with a fresh, disposable browser context.
// Never use a real BirrTrack origin or a personal backup.
import {chromium, firefox, webkit} from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {STORES,validateBackup} from '../lib.js';
const production=process.env.PRODUCTION==='1';
const prefix=production?'/finance-tracker':'';
const root=resolve(production?'dist-production':'dist');
const oldRoot=resolve('legacy-production');
let servingLegacy=false;

const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.ttf':'font/ttf','.png':'image/png','.webmanifest':'application/manifest+json','.txt':'text/plain'};
let unreachable=false;
const server=createServer(async(req,res)=>{
  if(unreachable){req.socket.destroy();return;}
  let pathname=new URL(req.url,'http://localhost').pathname;
  if(prefix){
    if(pathname===prefix){res.writeHead(302,{Location:prefix+'/'});return res.end();}
    if(!pathname.startsWith(prefix+'/')){res.writeHead(404);return res.end();}
    pathname=pathname.slice(prefix.length);
  }

  if(pathname==='/qa-seed.html'){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<!doctype html><title>Disposable synthetic test database</title>');}
  if(pathname==='/qa-old-sw.js'){
    res.writeHead(200,{'Content-Type':'application/javascript','Cache-Control':'no-store'});
    return res.end(`self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
      self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
      self.addEventListener('fetch',e=>{
        if(['/app.js','/lib.js'].includes(new URL(e.request.url).pathname))
          e.respondWith(Promise.resolve(new Response('export const stale = true',{headers:{'Content-Type':'application/javascript'}})));
      });`);
  }
  const servedRoot=servingLegacy?oldRoot:root;
  const file=resolve(servedRoot,'.'+(pathname==='/'?'/index.html':pathname));
  if(!file.startsWith(servedRoot+sep)){res.writeHead(403);return res.end();}
  try{const content=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(content);}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port+prefix;
const date={year:2019,month:4,day:1};
const legacy={
  accounts:[{id:'bank',name:'CBE',type:'Checking',openingBalance:5000},{id:'cash',name:'Cash',type:'Cash',openingBalance:100}],
  categories:[{id:'food',name:'ምሳ',type:'expense',emoji:'🍽️'},{id:'salary',name:'Salary',type:'income',emoji:'💼'}],
  transactions:[{id:'old1',type:'expense',amount:100,date,accountId:'bank',categoryId:'food',note:'ምሳ'}, {id:'old2',type:'income',amount:1000,date,accountId:'bank',categoryId:'salary',note:'ደመወዝ'}],
  transfers:[{id:'oldTransfer',amount:50,date,fromAccountId:'bank',toAccountId:'cash',note:'Test'}],
  loans:[{id:'oldLoan',amount:100,date,accountId:'bank',person:'QA borrower',repayments:[],note:''}],
  settings:[],templates:[]
};
if(production){
  legacy.accounts.push({id:'long_label',name:'QA Very long descriptive account name for narrow mobile layouts without clipping navigation',type:'Other',openingBalance:0});
  legacy.categories.push({id:'longcat',name:'QA Very long category name for small mobile screens and text enlargement',type:'expense'});
}
const wrapped=data=>({backupVersion:6,calendar:'ethiopian',data});
const assertLedger=(data,expected)=>{
  for(const store of STORES)assert.deepEqual([...data[store]].sort((a,b)=>a.id.localeCompare(b.id)),[...(expected[store]||[])].sort((a,b)=>a.id.localeCompare(b.id)),store);
};
const chosen=process.env.BROWSER||'chromium';
const browserType={chromium,firefox,webkit}[chosen];assert.ok(browserType,'Unknown browser');
let browser;
try{
  browser=await browserType.launch({headless:true});
  const viewport=process.env.DESKTOP?{width:1280,height:900}:{width:390,height:844};
  const context=await browser.newContext({viewport,hasTouch:!process.env.DESKTOP,acceptDownloads:true,locale:'en-US',timezoneId:'Africa/Addis_Ababa'});
  const page=await context.newPage();page.setDefaultTimeout(20000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const click=selector=>page.locator(selector).click();
  const wait=selector=>page.locator(selector).waitFor({state:'visible'});
  async function nav(p){await click('.nav [data-page="'+p+'"]');await wait('main[data-current-page="'+p+'"]');}
  async function more(p){await nav('more');await click('main [data-page="'+p+'"]');await wait('main[data-current-page="'+p+'"]');}
  async function read(){return page.evaluate(async stores=>new Promise((resolve,reject)=>{
    const r=indexedDB.open('birrtrack-db');
    r.onerror=()=>reject(r.error);
    r.onsuccess=()=>{const db=r.result,tx=db.transaction(stores,'readonly'),d={};for(const k of stores){const q=tx.objectStore(k).getAll();q.onsuccess=()=>d[k]=q.result;}tx.oncomplete=()=>{db.close();resolve(d);};tx.onabort=()=>reject(tx.error);};
  }),STORES);}
  // Real clean first launch with persistent local storage.
  await page.goto(origin+'/');await wait('main[data-current-page="dashboard"]');
  const fresh=await read();assert.equal(fresh.accounts.length,4);assert.equal(fresh.transactions.length,0);
  assert.deepEqual(validateBackup(wrapped(fresh)),[]);
  await page.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('/sw.js'),{}, {timeout:90000});
  await context.close();
  // Separate context: exact v2 store layout from production 1.1.0.
  const legacyContext=await browser.newContext({viewport,hasTouch:!process.env.DESKTOP,acceptDownloads:true,locale:'en-US',timezoneId:'Africa/Addis_Ababa'});
  const p=await legacyContext.newPage();p.setDefaultTimeout(20000);p.on('pageerror',e=>errors.push(e.message));
  p.on('console',msg=>{if(msg.type()==='warning'||msg.type()==='error')console.log(chosen+' browser '+msg.type()+': '+msg.text());});
  p.on('requestfailed',req=>{if(!unreachable)console.log(chosen+' request failed: '+req.url()+' '+req.failure()?.errorText);});
  const tap=s=>p.locator(s).click(),visible=s=>p.locator(s).waitFor({state:'visible'});
  const go=async name=>{await tap('.nav [data-page="'+name+'"]');await visible('main[data-current-page="'+name+'"]');};
  const sub=async name=>{await go('more');await tap('main [data-page="'+name+'"]');await visible('main[data-current-page="'+name+'"]');};
  const ledger=async()=>p.evaluate(async stores=>new Promise((resolve,reject)=>{
    const r=indexedDB.open('birrtrack-db');r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction(stores,'readonly'),d={};for(const k of stores){const q=tx.objectStore(k).getAll();q.onsuccess=()=>d[k]=q.result;}tx.oncomplete=()=>{db.close();resolve(d);};tx.onabort=()=>reject(tx.error);};
  }),STORES);
  async function waitLedger(expected){
    let last;
    for(let n=0;n<100;n++){
      try{assertLedger(await ledger(),expected);return;}catch(err){last=err;}
      if(await p.locator('dialog.app-dialog').isVisible())throw Error('Unexpected application response: '+await p.locator('dialog.app-dialog').innerText());
      await new Promise(r=>setTimeout(r,100));
    }
    throw last;
  }
  await p.goto(origin+'/qa-seed.html');
  await p.evaluate(data=>new Promise((resolve,reject)=>{
    const r=indexedDB.open('birrtrack-db',2);
    r.onupgradeneeded=()=>{for(const k of Object.keys(data)){const s=r.result.createObjectStore(k,{keyPath:'id'});for(const row of data[k])s.put(row);}};
    r.onsuccess=()=>{r.result.close();resolve();};r.onerror=()=>reject(r.error);
  }),legacy);
  let exportedLegacy=null;
  if(production){
    // Actual 1.1.0 production shell and worker are served from the immutable
    // old Git commit in the same project scope before switching the server.
    servingLegacy=true;
    await p.goto(origin+'/');await visible('.nav [data-page="settings"]');
    await p.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('/finance-tracker/sw.js'),{}, {timeout:90000});
    assert.equal(await p.locator('script[type=module]').getAttribute('src'),'app.js');
    await tap('.nav [data-page="settings"]');await visible('[data-action="exportBackup"]');
    const d=p.waitForEvent('download');await tap('[data-action="exportBackup"]');
    exportedLegacy=JSON.parse(await readFile(await (await d).path(),'utf8'));
    assert.equal(exportedLegacy.backupVersion,1);
    assert.deepEqual(validateBackup(exportedLegacy),[]);
    assertLedger({...exportedLegacy.data,adjustments:[]},legacy);
    servingLegacy=false;
    await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});
    await p.getByRole('button',{name:'Update now',exact:true}).click({timeout:90000});
    await visible('main[data-current-page="dashboard"]');
    assert.equal(await p.locator('script[type=module]').getAttribute('src'),'app.2.0.0-ui.20.js');
    assert.equal(await p.locator('html').getAttribute('data-channel'),null);
    assertLedger(await ledger(),legacy);
    console.log(chosen+': actual production 1.1.0 export, worker upgrade and schema migration PASS');
  }else{
  // A previous worker/CDN can ignore query strings for app/lib. New physical files bypass it.
  await p.evaluate(async()=>{await navigator.serviceWorker.register('/qa-old-sw.js');await navigator.serviceWorker.ready;});
  await p.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('/qa-old-sw.js'));
  await p.goto(origin+'/');await visible('main[data-current-page="dashboard"]');
  assertLedger(await ledger(),legacy);
  // A browser may activate automatically when there are no remaining old clients.
  // Otherwise the update prompt must work, without clearing any ledger data.
  try{
    await p.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('/sw.js')||!!document.querySelector('.update-bar button'),{}, {timeout:90000});
  }catch(err){
    const state=await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return {controller:navigator.serviceWorker.controller?.scriptURL,installing:r?.installing?.scriptURL,waiting:r?.waiting?.scriptURL,active:r?.active?.scriptURL};});
    console.log(chosen+' worker state: '+JSON.stringify(state));throw err;
  }
  if(await p.getByRole('button',{name:'Update now',exact:true}).isVisible()){
    await p.getByRole('button',{name:'Update now',exact:true}).click();
  }
  await p.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('/sw.js'),{}, {timeout:30000});
  await visible('main[data-current-page="dashboard"]');
  assertLedger(await ledger(),legacy);
  console.log(chosen+': startup with a stale worker and safe worker upgrade pass');
  }
  console.log(chosen+': clean startup and v2→v3 data migration pass');
  // Read-only navigation, real CSS/layout, rendered breakdowns and account selection in both themes.
  for(const theme of ['light','dark']){
    if(await p.locator('html').getAttribute('data-theme')!==theme)await tap('[data-action="toggleTheme"]');
    await p.waitForFunction(t=>document.documentElement.dataset.theme===t,theme);
    await go('dashboard');
    for(const type of ['income','expense']){await tap('[data-breakdown="'+type+'"]');await visible('.flow-sheet');assert.ok(await p.locator('.flow-sheet-header').isVisible());await tap('.flow-sheet [data-action="closeModal"]');await p.locator('.modal-wrap').waitFor({state:'detached'});}
    await go('accounts');await tap('[data-wallet-select="cash"]');await p.waitForFunction(()=>document.querySelector('[data-wallet-select="cash"]')?.getAttribute('aria-pressed')==='true');await p.waitForTimeout(1500);
    await tap('main [data-page="accountHistory"]');await visible('main[data-current-page="accountHistory"]');
    await go('transactions');await tap('main [data-action="nextMonth"]');await p.waitForTimeout(850);await tap('main [data-action="prevMonth"]');await p.waitForTimeout(850);
    await go('compare');for(const view of ['analytics','spending']){await tap('.insight-nav [data-page="'+view+'"]');await visible('main[data-current-page="'+view+'"]');}
    for(const section of ['plan','goals','recurring','loans','categories','templates','settings','backup']){
      await sub(section);
      assert.equal(await p.evaluate(()=>{const b=document.querySelector('.back-link').getBoundingClientRect(),s=document.querySelector('.back-link span').getBoundingClientRect();return s.right<=b.right+1&&s.left>=b.left-1;}),true,section+' back button');
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,section+' page overflow');
    }
  }
  assertLedger(await ledger(),legacy);
  console.log(chosen+': both themes, main pages, breakdowns, navigation, card selection pass');
  if(production){
    await p.setViewportSize({width:320,height:720});
    await p.emulateMedia({reducedMotion:'reduce'});
    await go('accounts');
    const next=await p.locator('[data-wallet-select="bank"]').getAttribute('aria-pressed')==='true'?'cash':'bank';
    await tap('[data-wallet-select="'+next+'"]');
    await p.waitForFunction(id=>document.querySelector('[data-wallet-select="'+id+'"]')?.getAttribute('aria-pressed')==='true',next);
    assert.equal(await p.locator('.wallet-motion-layer').count(),0);
    // Stacked cards deliberately overlap: select the visible top strip, not
    // the geometrical center of a card hidden behind its neighbour.
    await p.locator('[data-wallet-select="long_label"]').click({position:{x:30,y:20}});
    await p.waitForFunction(()=>document.querySelector('[data-wallet-select="long_label"]')?.getAttribute('aria-pressed')==='true');
    assert.equal(await p.evaluate(()=>{const r=document.querySelector('[data-wallet-select="long_label"]').getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1}),true,'long account card overflow');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    await go('transactions');await tap('#entryHeading [data-action="addTx"]');await visible('#txForm');
    for(let i=0;i<22;i++){await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>!!document.activeElement?.closest('.modal')),true,'form keyboard focus escaped');}
    await p.keyboard.press('Escape');await p.locator('#txForm').waitFor({state:'detached'});
    assert.equal(await p.evaluate(()=>document.activeElement?.dataset.action==='addTx'),true,'focus not returned to Add');
    await p.setViewportSize({width:390,height:844});
    await go('dashboard');
    await p.evaluate(()=>document.body.style.zoom='1.25');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'125% zoom horizontal overflow');
    await p.evaluate(()=>document.body.style.zoom='');
    await p.setViewportSize(viewport);await p.emulateMedia({reducedMotion:'no-preference'});
    console.log(chosen+': 320px layout, reduced motion, keyboard focus and Escape pass');
  }

  // Validate private amounts, create a synthetic entry, verify persistent storage.
  await go('transactions');await tap('#entryHeading [data-action="addTx"]');await visible('#txForm');
  assert.equal(await p.locator('#txAmount').getAttribute('type'),'password');
  await tap('.sheet-eye');assert.equal(await p.locator('#txAmount').getAttribute('type'),'number');
  await tap('.sheet-eye');assert.equal(await p.locator('#txAmount').getAttribute('type'),'password');
  await p.locator('#txAmount').fill('12.345');await tap('#txForm button[type="submit"]');await visible('dialog.app-dialog');await p.getByRole('button',{name:'OK',exact:true}).click();
  assertLedger(await ledger(),legacy);
  await p.locator('#txAmount').fill('12.34');await p.locator('#txCategory').selectOption('food');await p.locator('#txAccount').selectOption('bank');await p.locator('#txNote').fill('QA ምሳ');
  await tap('#txForm button[type="submit"]');await p.locator('#txForm').waitFor({state:'detached'});
  let saved=await ledger();assert.equal(saved.transactions.length,3);assert.equal(saved.transactions.find(t=>t.note==='QA ምሳ').amount,12.34);
  // Actual download bytes including Amharic and UTF-8 BOM.
  await sub('backup');const downloading=p.waitForEvent('download');await tap('[data-action="exportCsv"]');const download=await downloading;const csv=await readFile(await download.path());assert.deepEqual([...csv.subarray(0,3)],[0xef,0xbb,0xbf]);assert.match(csv.toString('utf8'),/QA ምሳ/);
  const upload=async (id,data)=>p.locator('#'+id).setInputFiles({name:'qa.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data.backupVersion?data:wrapped(data)))});
  const malformed=structuredClone(saved);malformed.transactions[0].amount=-1;
  await upload('importFile',malformed);await visible('dialog.app-dialog');await p.getByRole('button',{name:'OK',exact:true}).click();assertLedger(await ledger(),saved);
  const conflict=structuredClone(saved);conflict.transactions[0].note='CONFLICT';
  await upload('mergeBackupFile',conflict);await visible('dialog.app-dialog');await p.getByRole('button',{name:'OK',exact:true}).click();assertLedger(await ledger(),saved);
  await upload('importFile',exportedLegacy||legacy);await visible('[data-action="confirmImport"]');await tap('[data-action="confirmImport"]');await p.locator('.backup-preview').waitFor({state:'detached'});assertLedger(await ledger(),legacy);
  await p.locator('.snapshot-row').filter({hasText:'Before restoring a file'}).locator('[data-restore-snapshot]').click();await visible('dialog.app-dialog');await p.getByRole('button',{name:'Restore',exact:true}).last().click();
  await p.locator('dialog.app-dialog').waitFor({state:'detached'});await waitLedger(saved);
  const incoming=structuredClone(saved);
  incoming.transactions.push({id:'merged1',type:'expense',accountId:'bank',categoryId:'food',amount:5,date,note:'Merge QA'});
  await upload('mergeBackupFile',incoming);await visible('dialog.app-dialog');await p.getByRole('button',{name:'Merge',exact:true}).last().click();
  await p.locator('dialog.app-dialog').waitFor({state:'detached'});await waitLedger(incoming);
  saved=incoming;
  console.log(chosen+': validation, save, CSV bytes, rejected restore/merge, good restore, recovery and non-conflicting merge pass');
  // Exercise the other financial forms against the same disposable ledger.
  const fill=(id,value)=>p.locator('#'+id).fill(String(value));
  const select=(id,value)=>p.locator('#'+id).selectOption(value);
  async function submit(form){await tap('#'+form+' button[type=submit]');await p.locator('#'+form).waitFor({state:'detached'});}
  await go('accounts');await tap('main [data-action="addTransfer"]');await visible('#transferForm');
  await select('trFrom','bank');await select('trTo','cash');await fill('trAmount',40);await fill('trNote','Transfer QA');await submit('transferForm');
  assert.ok((await ledger()).transfers.some(t=>t.note==='Transfer QA'&&t.amount===40&&t.fromAccountId==='bank'&&t.toAccountId==='cash'));
  await sub('loans');await tap('main [data-action="addLoan"]');await visible('#loanForm');
  await fill('loanPerson','Synthetic loan');await fill('loanAmount',200);await select('loanAccount','bank');await submit('loanForm');
  const loan=(await ledger()).loans.find(l=>l.person==='Synthetic loan');assert.equal(loan.amount,200);
  await tap('[data-repay-loan="'+loan.id+'"]');await visible('#repayForm');await fill('repayAmount',50);await select('repayAccount','cash');await submit('repayForm');
  assert.equal((await ledger()).loans.find(l=>l.id===loan.id).repayments[0].amount,50);
  await go('accounts');if(await p.locator('[data-wallet-select="bank"]').getAttribute('aria-pressed')!=='true'){await tap('[data-wallet-select="bank"]');await p.waitForTimeout(1500);}
  await tap('main [data-page="accountManage"]');await visible('main[data-current-page="accountManage"]');
  await tap('[data-reconcile="bank"]');await visible('#reconcileForm');
  const calculated=Number(await p.locator('#recActual').getAttribute('data-calculated'));await fill('recActual',Math.round((calculated+5)*100)/100);await submit('reconcileForm');
  assert.equal((await ledger()).adjustments[0].amount,5);
  await sub('goals');await tap('[data-new-goal]');await visible('#goalForm');await fill('goalName','QA reserve');await fill('goalTarget',1000);await submit('goalForm');
  const goal=(await ledger()).settings.find(g=>g.name==='QA reserve');
  await tap('[data-move-goal="'+goal.id+'"]');await visible('#goalMoveForm');await fill('goalAmount',100);await select('goalAccount','bank');await select('goalMode','reserve');await submit('goalMoveForm');
  assert.equal((await ledger()).settings.find(g=>g.id===goal.id).movements[0].mode,'reserve');
  await sub('plan');await tap('.manage-primary[data-action="editBudget"]');await visible('#budgetForm');await fill('budgetTotal',700);await p.locator('[data-limit="food"]').fill('300');await submit('budgetForm');
  assert.ok((await ledger()).settings.some(b=>b.id.startsWith('budget_')&&b.total===700&&b.limits.food===300));
  await sub('recurring');await tap('[data-rec-new]');await visible('#recurringForm');await fill('recName','QA schedule');await fill('recAmount',70);await select('recAccount','bank');await select('recCategory','food');await submit('recurringForm');
  const schedule=(await ledger()).settings.find(r=>r.name==='QA schedule');assert.equal(schedule.amount,70);
  await tap('[data-rec-pay="'+schedule.id+'"]');await visible('#recurringForm');await submit('recurringForm');
  assert.equal((await ledger()).transactions.find(t=>t.id==='tx_'+schedule.id+'_0').amount,70);
  await sub('categories');await tap('main [data-action="addCategory"]');await visible('#categoryForm');await fill('catName','QA category');await submit('categoryForm');
  assert.ok((await ledger()).categories.some(c=>c.name==='QA category'));
  await sub('templates');await tap('main [data-action="addTemplate"]');await visible('#templateForm');await fill('tplLabel','QA template');await fill('tplAmount',20);await select('tplAccount','bank');await select('tplCategory','food');await submit('templateForm');
  saved=await ledger();assert.ok(saved.templates.some(t=>t.label==='QA template'&&t.amount===20));assert.deepEqual(validateBackup(wrapped(saved)),[]);
  console.log(chosen+': transfer, loan, repayment, reconciliation, reserve, budget, recurring payment, category and template forms pass');
  // The worker must control the same origin before all server traffic is cut.
  // A connection reset tests the actual network-failure path in every engine,
  // without relying on WebKit's automation-only offline toggle.
  await p.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('/sw.js'),{},{timeout:30000});
  unreachable=true;
  await p.goto(origin+'/?qa-offline=1',{waitUntil:'domcontentloaded'});await visible('main[data-current-page="dashboard"]');assertLedger(await ledger(),saved);
  await go('transactions');await tap('#entryHeading [data-action="addTx"]');await visible('#txForm');
  await p.locator('#txAmount').fill('13.45');await p.locator('#txCategory').selectOption('food');await p.locator('#txAccount').selectOption('bank');await p.locator('#txNote').fill('Offline QA');await tap('#txForm button[type="submit"]');await p.locator('#txForm').waitFor({state:'detached'});
  await p.reload();await visible('main[data-current-page="dashboard"]');assert.equal((await ledger()).transactions.find(x=>x.note==='Offline QA').amount,13.45);
  assert.deepEqual(errors,[]);console.log(chosen+': offline launch, offline write, persistence and page errors pass');
  await legacyContext.close();
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
