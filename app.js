import {assertUnchanged, csvCell, assertLedgerChange, assertSameLedger, validMoney} from './lib.js?v=preview.5-ui.20';
import { assertReservedFunds, STORES, dateKey, daysInEthMonth, newestFirst, SORTS, validateBackup, adjustmentTotal, toCents, findDuplicate, budgetSummary, allocations, validateSplit, categoryPath, categoryMatches, categoryRollup, groupConversion, validateGoal, goalProgress, SAVINGS_CATEGORY, savingsEntries, savingsAccountDelta, fundedSavings, reservedSavings, recurringDate, recurringId, validateRecurring, nextRecurring, mergeBackupData } from './lib.js?v=preview.5-ui.20';
const APP_VERSION = '2.0.0-preview.5';
const UI_REVISION = 'UI.20';
const IS_BETA = document.documentElement.dataset.channel === 'beta';
const MONTHS = ['መስከረም','ጥቅምት','ኅዳር','ታኅሣሥ','ጥር','የካቲት','መጋቢት','ሚያዝያ','ግንቦት','ሰኔ','ሐምሌ','ነሐሴ','ጳጉሜ'];
const MONTHS_EN = ['Meskerem','Tikimt','Hidar','Tahsas','Tir','Yekatit','Megabit','Miazia','Ginbot','Sene','Hamle','Nehase','Pagumen'];
const DB_NAME = 'birrtrack-db';
const DB_VERSION = 3;

const DEFAULT_CAT_EMOJI = {
  'Transportation':'🚌','Lunch':'🍽️','Personal':'🧴','Utilities':'💡','Home':'🏠','Other Expense':'🧾',
  'Salary':'💼','Upwork':'💻','Interest':'💹','Other Income':'➕'
};
const ACC_EMOJI = { Checking:'🏦', Savings:'💰', Wallet:'📱', Cash:'💵', Other:'💳' };
const CATEGORY_EMOJI_PICKS = ['🍽️','🚌','🧴','💡','🏠','🧾','💼','💻','💹','➕','🛒','📚','🏥','🎉','📱','⛽','🐾','✈️','☕','👕','🎁','💊'];
const ACCOUNT_EMOJI_PICKS = ['🏦','💰','📱','💵','💳','🐖','🏧','🌐'];
const QUICK_AMOUNTS = [50,100,200,500,1000];
const THEME_KEY = 'birrtrack-theme';

function currentTheme(){ return document.documentElement.dataset.theme==='dark' ? 'dark' : 'light'; }
function applyTheme(theme,persist=true){
  const next=theme==='dark'?'dark':'light';
  document.documentElement.dataset.theme=next;
  document.documentElement.style.colorScheme=next;
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta) meta.setAttribute('content',next==='dark'?'#101116':'#f4f5f9');
  if(persist){ try{ localStorage.setItem(THEME_KEY,next); }catch{} }
}
function toggleTheme(){ applyTheme(currentTheme()==='dark'?'light':'dark'); }

const $app = document.querySelector('#app');
const state = { page:'dashboard', reportYear:null, reportMonth:null, modal:null, data:null, toast:null, compareA:1, compareB:2, compareSelectedMonth:null, compareMetric:'income-expense', walletSelectedId:null, walletHistoryYear:null, txFilter:{sort:'newest',scope:'month',q:'',type:'all',accountId:'all',categoryId:'all'} };

function id(prefix='id'){ return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`; }
let categoryTab='expense',categoryQuery='';
let privateAmounts=true, spendingPick=null, compareYearB=null, trendScale="month", trendPick=0;
function money(n=0){ if(privateAmounts)return "•••••• ETB"; return `${Number(n).toLocaleString(undefined,{maximumFractionDigits:2})} ETB`; }
function esc(v=''){ return String(v).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])); }
function isGregLeap(y){ return (y%4===0 && y%100!==0)||y%400===0; }
function gregNewYearDay(gYear){ return isGregLeap(gYear+1) ? 12 : 11; }
function currentEthiopianDate(){
  const now = new Date();
  const gy=now.getFullYear(), gm=now.getMonth(), gd=now.getDate();
  const nyDay=gregNewYearDay(gy);
  const after = gm>8 || (gm===8 && gd>=nyDay);
  const startYear = after ? gy : gy-1;
  const ecYear = after ? gy-7 : gy-8;
  const start = Date.UTC(startYear,8,gregNewYearDay(startYear));
  const cur = Date.UTC(gy,gm,gd);
  const delta = Math.floor((cur-start)/86400000);
  return {year:ecYear, month:Math.floor(delta/30)+1, day:(delta%30)+1};
}
function dateText(d){ return `${MONTHS[d.month-1]} ${d.day}, ${d.year}`; }
function reportMonthOf(d){ return Math.min(d.month,12); }

function openDB(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB_NAME,DB_VERSION);
    req.onupgradeneeded=()=>{ const db=req.result; STORES.forEach(s=>{ if(!db.objectStoreNames.contains(s)) db.createObjectStore(s,{keyPath:'id'}); }); };
    req.onsuccess=()=>{ req.result.onversionchange=()=>req.result.close(); resolve(req.result); }; req.onerror=()=>reject(req.error);
    req.onblocked=()=>tell('Close other BirrTrack windows or tabs to finish updating.');
  });
}
let editBaseline=null;
async function storeOp(store, mode, fn, key, expectedLedger){
  // Capture the version seen by the editor before yielding to other callers.
  const check=key!==undefined&&editBaseline?.[store]&&key!=='prefs';
  const expected=check?editBaseline[store].get(key):undefined;
  const conn=await openDB();
  const guarded=mode==='readwrite';
  return new Promise((resolve,reject)=>{
    const tx=conn.transaction(guarded?STORES:[store],mode);let result, failure;
    tx.oncomplete=()=>{conn.close();resolve(result);};tx.onabort=()=>{conn.close();reject(failure||tx.error||Error('Database change cancelled'));};
    const run=()=>{try{
      if(check)assertUnchanged(expected,before[store].find(row=>row.id===key));
      if(expectedLedger)assertSameLedger(expectedLedger,before);
      const req=fn(tx.objectStore(store));req.onsuccess=()=>{result=req.result;if(guarded){const after={};let left=STORES.length;for(const k of STORES){const r=tx.objectStore(k).getAll();r.onsuccess=()=>{after[k]=r.result;if(!--left){try{assertLedgerChange(before,after);assertReservedFunds(before,after);}catch(e){failure=e;tx.abort();}}};}}};}catch(e){failure=e;tx.abort();}};
    const before={};if(guarded){let left=STORES.length;for(const k of STORES){const r=tx.objectStore(k).getAll();r.onsuccess=()=>{before[k]=r.result;if(!--left)run();};}}else run();
  });
}
const db = { all:s=>storeOp(s,'readonly',o=>o.getAll()), put:(s,v,expected)=>storeOp(s,'readwrite',o=>o.put(v),v.id,expected), del:(s,k)=>storeOp(s,'readwrite',o=>o.delete(k),k), clear:s=>storeOp(s,'readwrite',o=>o.clear()) };

// Restore is an atomic compare-and-replace. The external recovery snapshot
// is taken first; a second tab cannot overwrite intervening changes.
async function restoreAll(data,{expectedCurrent,allowEmpty=false}={}){
  if(!allowEmpty){const errors=validateBackup({backupVersion:6,calendar:'ethiopian',data});if(errors.length)throw Error(errors.join('\n'));}
  if(!expectedCurrent)throw Error('A current recovery snapshot is required.');
  const conn=await openDB();
  return new Promise((resolve,reject)=>{
    const tx=conn.transaction(STORES,'readwrite'),current={};let failure,left=STORES.length;
    tx.oncomplete=()=>{conn.close();editBaseline=null;resolve();};tx.onabort=()=>{conn.close();reject(failure||tx.error||Error('Restore cancelled'));};
    const replace=()=>{try{
      assertSameLedger(expectedCurrent,current);
      for(const s of STORES){const os=tx.objectStore(s);os.clear();for(const item of data[s]||[])os.put(item);}
    }catch(err){failure=err;tx.abort();}};
    for(const s of STORES){const req=tx.objectStore(s).getAll();req.onsuccess=()=>{current[s]=req.result;if(!--left)replace();};}
  });
}
// In-app replacement for the browser's pop-ups. Lives outside #app so a redraw cannot remove it.
function dialog(message,buttons){
  return new Promise(resolve=>{
    const d=document.createElement('dialog'); d.className='app-dialog';
    const p=document.createElement('p'); p.textContent=message;
    const row=document.createElement('div'); row.className='form-actions';
    for(const [label,cls,value] of buttons){ const b=document.createElement('button'); b.type='button'; b.className=cls; b.textContent=label; b.onclick=()=>d.close(value); row.appendChild(b); }
    d.append(p,row);
    d.addEventListener('close',()=>{ d.remove(); resolve(d.returnValue==='yes'); });
    document.body.appendChild(d); d.showModal();
  });
}
const tell=message=>dialog(message,[['OK','btn','ok']]);
const ask=(message,okLabel='Delete')=>dialog(message,[['Cancel','btn secondary','no'],[okLabel,'btn danger','yes']]);
// Recovery snapshots live in their own database, so clearing or restoring app data never touches them.
async function snapshotOp(mode,fn){
  const conn=await new Promise((resolve,reject)=>{ const r=indexedDB.open('birrtrack-snapshots',1); r.onupgradeneeded=()=>r.result.createObjectStore('snaps',{keyPath:'id'}); r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error); });
  return new Promise((resolve,reject)=>{ const tx=conn.transaction('snaps',mode); const req=fn(tx.objectStore('snaps')); tx.oncomplete=()=>{conn.close();resolve(req.result);}; tx.onabort=()=>{conn.close();reject(tx.error);}; });
}
const listSnapshots=async()=>(await snapshotOp('readonly',o=>o.getAll())).sort((a,b)=>b.id-a.id);
async function takeSnapshot(reason,expected){
  const data=await readLedger();
  if(expected)assertSameLedger(expected,data);
  await snapshotOp('readwrite',o=>o.put({id:Date.now(),reason,data}));
  for(const old of (await listSnapshots()).slice(3)) await snapshotOp('readwrite',o=>o.delete(old.id));
  return data;
}
function offerUndo(message,undo){
  document.querySelector('.undo-bar')?.remove();
  const bar=document.createElement('div'); bar.className='undo-bar'; bar.setAttribute('role','status');
  const text=document.createElement('span'); text.textContent=message;
  const button=document.createElement('button'); button.className='btn small'; button.textContent='Undo';
  button.onclick=async()=>{ bar.remove(); try{ await undo(); await render(); }catch(err){ tell(err.message); } };
  bar.append(text,button); document.body.appendChild(bar); setTimeout(()=>bar.remove(),7000);
}
async function removeWithUndo(store,recordId,message){
  const record=(await db.all(store)).find(x=>x.id===recordId); if(!record) return;
  try{await db.del(store,recordId);}catch(e){return tell(e.message);}
  if(store==='transactions'&&state.modal?.type==='entryDetail'&&state.modal.entryId===recordId)state.modal=null;
  await render();
  offerUndo(message,async()=>{
    const accounts=new Set((await db.all('accounts')).map(a=>a.id));
    const used=[record.accountId,record.fromAccountId,record.toAccountId,...(record.repayments||[]).map(r=>r.accountId)].filter(Boolean);
    if(!used.every(a=>accounts.has(a))) throw new Error('Cannot undo: the account for this record no longer exists.');
    if(store==='transactions'){const cats=await db.all('categories');if(!allocations(record).every(s=>cats.some(c=>c.id===s.categoryId)))throw Error('Cannot undo: a category no longer exists.');}
    await db.put(store,record);
  });
}
async function getPrefs(){
  const all=await db.all('settings');
  return all.find(s=>s.id==='prefs') || {id:'prefs', lastAccountId:null, lastCategoryId:{}};
}
async function savePrefs(p){ await db.put('settings', p); }

function catEmoji(c){ if(!c) return '🏷️'; return c.emoji || (Object.hasOwn(DEFAULT_CAT_EMOJI,c.name)?DEFAULT_CAT_EMOJI[c.name]:null) || (c.type==='income' ? '💰' : '💸'); }
function accEmoji(a){ if(!a) return '💳'; return a.emoji || (Object.hasOwn(ACC_EMOJI,a.type)?ACC_EMOJI[a.type]:null) || '💳'; }
function categoryObj(cid){ return state.data.categories.find(c=>c.id===cid); }
function accountObj(aid){ return state.data.accounts.find(a=>a.id===aid); }
function categoryLabel(cid){ if(cid===SAVINGS_CATEGORY)return "Savings"; const c=categoryObj(cid); return `${esc(catEmoji(c))} ${esc(categoryPath(cid,state.data.categories))}`; }
function accountLabel(aid){ const a=accountObj(aid); return `${esc(accEmoji(a))} ${esc(a?a.name:'Unknown')}`; }

async function seed(){
  if((await db.all('accounts')).length===0){
    for(const a of [
      {id:'acc_boa',name:'BOA',type:'Checking',openingBalance:0,emoji:'🏦'},
      {id:'acc_telebirr',name:'Telebirr',type:'Wallet',openingBalance:0,emoji:'📱'},
      {id:'acc_cbe',name:'CBE',type:'Savings',openingBalance:0,emoji:'💰'},
      {id:'acc_cash',name:'Cash',type:'Cash',openingBalance:0,emoji:'💵'}
    ]) await db.put('accounts',a);
  }
  if((await db.all('categories')).length===0){
    for(const c of [
      ['Transportation','expense','🚌'],['Lunch','expense','🍽️'],['Personal','expense','🧴'],['Utilities','expense','💡'],['Home','expense','🏠'],['Other Expense','expense','🧾'],
      ['Salary','income','💼'],['Upwork','income','💻'],['Interest','income','💹'],['Other Income','income','➕']
    ].map(([name,type,emoji])=>({id:`cat_${name.toLowerCase().replace(/\s/g,'_')}`,name,type,emoji}))) await db.put('categories',c);
  }
}
// One consistent cross-store view for navigation, snapshots and exports.
async function readLedger(){
  const conn=await openDB();
  try{
    return await new Promise((resolve,reject)=>{
      const tx=conn.transaction(STORES,'readonly'), data={};
      for(const key of STORES){
        const req=tx.objectStore(key).getAll();
        req.onsuccess=()=>{data[key]=req.result;};
      }
      tx.oncomplete=()=>resolve(data);
      tx.onabort=()=>reject(tx.error||Error('Could not read ledger'));
    });
  }finally{conn.close();}
}
async function load(){
  const data=await readLedger();
  state.data=data;
  if(!state.modal||!editBaseline){
    editBaseline={};
    for(const store of STORES){
      editBaseline[store]=new Map(data[store].map(row=>[row.id,JSON.stringify(row)]));
    }
  }
  state.data.snapshots=await listSnapshots().catch(()=>[]);
}
function accountName(idv){ return state.data.accounts.find(a=>a.id===idv)?.name || 'Unknown'; }
function categoryName(idv){ if(idv===SAVINGS_CATEGORY)return "Savings"; return categoryPath(idv,state.data.categories); }

function monthTotals(year,month){
  const tx=[...state.data.transactions,...savingsEntries(state.data.settings)].filter(t=>t.date.year===year && reportMonthOf(t.date)===month);
  const income=tx.filter(t=>t.type==='income').reduce((s,t)=>s+Number(t.amount),0);
  const expense=tx.filter(t=>t.type==='expense').reduce((s,t)=>s+Number(t.amount),0);
  return {income,expense,net:income-expense,saved:tx.filter(t=>t.type==='savings').reduce((n,t)=>n+t.amount,0),tx};
}
function yearTotals(year){ return Array.from({length:12},(_,i)=>({month:i+1,...monthTotals(year,i+1)})); }
function categoryExpenseTotals(year,month){
  const out={}; monthTotals(year,month).tx.filter(t=>t.type==='expense').forEach(t=>allocations(t).forEach(s=>out[s.categoryId]=(out[s.categoryId]||0)+Number(s.amount))); return out;
}
function categoryTotalsByType(year,month,type){
  const out={};
  monthTotals(year,month).tx.filter(t=>t.type===type).forEach(t=>allocations(t).forEach(s=>out[s.categoryId]=(out[s.categoryId]||0)+Number(s.amount)));
  return out;
}
function pctChange(oldValue,newValue){
  if(!oldValue) return newValue ? null : 0;
  return (newValue-oldValue)/oldValue*100;
}
function totalAccountBalance(){ return state.data.accounts.reduce((s,a)=>s+accountBalance(a.id),0); }
function accountBalanceAt(accountId,year,month){
  const a=state.data.accounts.find(x=>x.id===accountId); let bal=Number(a?.openingBalance||0);
  const cutoff=year*10000+(month===12?13:month)*100+99;
  state.data.transactions.forEach(t=>{ if(t.accountId===accountId && dateKey(t.date)<=cutoff) bal += t.type==='income'?Number(t.amount):-Number(t.amount); });
  state.data.loans.forEach(l=>{
    if(l.accountId===accountId && dateKey(l.date)<=cutoff) bal-=Number(l.amount);
    (l.repayments||[]).forEach(r=>{if(r.accountId===accountId && dateKey(r.date)<=cutoff) bal+=Number(r.amount);});
  });
  state.data.transfers.forEach(t=>{if(dateKey(t.date)<=cutoff){if(t.fromAccountId===accountId) bal-=Number(t.amount);if(t.toAccountId===accountId) bal+=Number(t.amount);}});
  return bal+adjustmentTotal(state.data.adjustments,accountId,cutoff)+savingsAccountDelta(state.data.settings,accountId,cutoff);
}
function accountActivity(accountId){
  const out=[];
  state.data.transactions.forEach(t=>{if(t.accountId===accountId)out.push({id:t.id,date:t.date,label:categoryName(t.categoryId),amount:t.type==='income'?Number(t.amount):-Number(t.amount),kind:t.type});});
  state.data.loans.forEach(l=>{
    if(l.accountId===accountId) out.push({id:l.id,date:l.date,label:`Loan to ${l.person}`,amount:-Number(l.amount),kind:'loan'});
    (l.repayments||[]).forEach(r=>{if(r.accountId===accountId)out.push({id:r.id,date:r.date,label:`Loan repayment · ${l.person}`,amount:Number(r.amount),kind:'repayment'});});
  });
  state.data.transfers.forEach(t=>{
    if(t.fromAccountId===accountId) out.push({id:t.id,date:t.date,label:`Transfer to ${accountName(t.toAccountId)}`,amount:-Number(t.amount),kind:'transfer'});
    if(t.toAccountId===accountId) out.push({id:t.id,date:t.date,label:`Transfer from ${accountName(t.fromAccountId)}`,amount:Number(t.amount),kind:'transfer'});
  });
  state.data.adjustments.forEach(x=>{if(x.accountId===accountId)out.push({id:x.id,date:x.date,label:`Balance adjustment${x.note?` · ${x.note}`:''}`,amount:Number(x.amount),kind:'adjustment'});});
  savingsEntries(state.data.settings).filter(m=>m.accountId===accountId||m.savingsAccountId===accountId).forEach(m=>out.push({...m,label:`Savings · ${m.note}`,amount:m.mode==='reserve'?0:m.accountId===accountId?-m.amount:m.amount,kind:"savings"}));
  return out.sort(newestFirst);
}
function financialInsights(year,month){
  const cur=monthTotals(year,month);
  let py=year, pm=month-1; if(pm<1){pm=12;py--;}
  const prev=monthTotals(py,pm);
  const cats=Object.entries(categoryExpenseTotals(year,month)).sort((a,b)=>b[1]-a[1]);
  const savingsRate=cur.income>0 ? cur.saved/cur.income*100 : null;
  const expenseChange=pctChange(prev.expense,cur.expense);
  const avgExpense=yearTotals(year).slice(0,month).reduce((s,x)=>s+x.expense,0)/Math.max(1,month);
  return {cur,prev,cats,savingsRate,expenseChange,avgExpense,biggest:cats[0]||null};
}
function loanPaid(l){ return (l.repayments||[]).reduce((s,r)=>s+Number(r.amount),0); }
function loanOutstanding(l){ return Math.max(0,Number(l.amount)-loanPaid(l)); }

function currentMonthData(){ return monthTotals(state.reportYear,state.reportMonth); }
function changeMonth(delta){
  let m=state.reportMonth+delta, y=state.reportYear;
  if(m<1){m=12;y--;} if(m>12){m=1;y++;}
  state.reportMonth=m; state.reportYear=y; spendingPick=null; return render({monthChange:true});
}
let toastTimer=0,toastVersion=0;
function toast(msg){
  const version=++toastVersion;clearTimeout(toastTimer);state.toast=msg;
  render().then(()=>{
    if(version!==toastVersion)return;
    toastTimer=setTimeout(()=>{if(version===toastVersion){state.toast=null;document.querySelector('.toast')?.remove();}},1800);
  }).catch(err=>{console.warn('BirrTrack saved the change but could not refresh the screen.',err);tell('The change was saved. Reload to see the latest records.');});
}

const uiPaths={rise:'M3 18l7-7 4 4 7-9 M14 6h7v7',fall:'M3 6l7 7 4-4 7 9 M14 18h7v-7',netFlow:'M4 8h16M4 16h16',home:'M3 10l9-7 9 7v10H5V10 M9 20v-7h6v7',entries:'M6 3h12v18H6z M9 7h6 M9 11h6 M9 15h4',wallet:'M3 6h18v14H3z M15 11h6v5h-6z',chart:'M12 3v9h9 A9 9 0 1 1 12 3z M15 2v7h7 A9 9 0 0 0 15 2z',menu:'M4 6h16 M4 12h16 M4 18h16',eye:'M2 12q10-14 20 0-10 14-20 0 M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6',off:'M3 3l18 18 M10 5q7-2 12 7l-3 4 M6 6l-4 6q5 9 14 6',sun:'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2',moon:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11',next:'M9 5l7 7-7 7',back:'M19 12H5l6-6 M5 12l6 6',plus:'M12 5v14 M5 12h14',transfer:'M3 7h17l-4-4 M20 17H3l4 4'};
Object.assign(uiPaths,{bank:'M3 9l9-6 9 6H3 M5 11v7 M10 11v7 M14 11v7 M19 11v7 M3 21h18',cash:'M3 6h18v12H3z M9 12a3 3 0 1 0 6 0 3 3 0 1 0 -6 0 M6 12h.01 M18 12h.01',phone:'M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1 M11 18h2',leaf:'M4 20C8 14 15 9 20 4 M5 16C-1 7 11 4 21 3c1 11-5 19-16 13',lock:'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4 M12 15v2',down:'M12 4v16 M5 13l7 7 7-7',up:'M12 20V4 M5 11l7-7 7 7',calendar:'M4 6h16v15H4z M8 3v6 M16 3v6 M4 11h16 M8 15h3 M13 15h3',chevronDown:'M6 9l6 6 6-6',chevronLeft:'M15 5l-7 7 7 7',bag:'M5 8h14l1 13H4z M8 9V6a4 4 0 0 1 8 0v3',car:'M5 9l2-5h10l2 5 M4 10h16l1 8H3z M5 18v3 M19 18v3 M6 14h2 M16 14h2',food:'M5 3v8 M8 3v8 M11 3v8 M5 8q3 5 6 0 M8 11v10 M18 3q-4 4-4 10h4v8',briefcase:'M3 7h18v13H3z M8 7V4h8v3 M3 12h18 M10 12v2h4v-2',settings:'M4 7h16 M4 17h16 M8 4v6 M16 14v6'});
function uiIcon(name){return `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${uiPaths[name]}"/></svg>`;}
const ACCOUNT_DETAIL_PAGES=['accountHistory','accountManage','transferHistory','reconciliationHistory'];
Object.assign(uiPaths,{copy:'M8 8h12v13H8z M4 16H3V3h13v2',shield:'M12 3l8 3v6c0 5-4 8-8 10-4-2-8-5-8-10V6z M8 12l3 3 5-5',download:'M12 3v13 M6 10l6 6 6-6 M4 16v5h16v-5',upload:'M12 17V4 M6 10l6-6 6 6 M4 16v5h16v-5',merge:'M6 3v5c0 4 12 4 12 9v4 M18 3v5c0 4-12 4-12 9v4 M15 18l3 3 3-3 M3 18l3 3 3-3',archive:'M3 4h18v5H3z M5 9v12h14V9 M10 13h4',info:'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M12 11v5 M12 8h.01',check:'M4 12l5 5 11-11',pause:'M9 5v14 M15 5v14',play:'M7 4l14 8-14 8z',skip:'M5 5l12 7-12 7z M19 5v14',search:'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14 M15 15l6 6',close:'M6 6l12 12 M18 6L6 18',tag:'M3 4h8l10 10-8 8L3 12z M7 8h.01',target:'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8',edit:'M4 20l4-1L20 7l-4-4L4 15z M13 6l4 4',reconcile:'M5 8h14 M12 4v16 M5 20h14 M5 8l-3 6h6z M19 8l-3 6h6z',trash:'M4 7h16 M9 7V4h6v3 M6 7l1 14h10l1-14 M10 11v6 M14 11v6',history:'M3 12a9 9 0 1 0 3-7 M3 4v5h5 M12 7v6l4 2'});
function layout(content){
  const nav=[['dashboard','home','Home'],['transactions','entries','Entries'],['accounts','wallet','Accounts'],['compare','chart','Insights'],['more','menu','More']];
  return `<div class="app-shell">
    <header class="topbar"><div class="brand"><div class="brand-mark">ብ</div><div>BirrTrack${IS_BETA?' <small class="beta-tag">BETA</small>':''}</div></div><div class="top-actions">${['dashboard','transactions','accounts',...ACCOUNT_DETAIL_PAGES,'compare','analytics','spending','plan','goals','recurring','loans','templates','settings'].includes(state.page)?`<button class="icon-btn" data-action="privacy" aria-label="${privateAmounts?'Show':'Hide'} financial amounts">${uiIcon(privateAmounts?'off':'eye')}</button>`:''}<button class="icon-btn theme-toggle" data-action="toggleTheme" title="Switch to ${currentTheme()==='dark'?'light':'dark'} mode" aria-label="Switch to ${currentTheme()==='dark'?'light':'dark'} mode">${uiIcon(currentTheme()==='dark'?'sun':'moon')}</button></div></header>
    <div class="flag-accent"></div>
    <main data-current-page="${state.page}">${['plan','goals','recurring','loans','settings','categories','templates','backup'].includes(state.page)?`<button class="btn secondary back-link" data-page="more">${uiIcon('back')}<span>More</span></button>`:''}${['compare','analytics','spending'].includes(state.page)?insightNav():''}${content}</main>
    ${state.page==='transactions'?`<button class="floating-add entry-floating-add" data-action="addTx" aria-label="Add transaction" hidden>${uiIcon('plus')}</button>`:''}
    <nav class="nav">${nav.map(([p,i,l])=>`<button data-page="${p}" class="${(state.page===p||(p==='accounts'&&ACCOUNT_DETAIL_PAGES.includes(state.page))||(p==='compare'&&['analytics','spending'].includes(state.page))||(p==='more'&&['plan','goals','recurring','loans','settings','categories','templates','backup'].includes(state.page)))?'active':''}"><span class="ico">${uiIcon(i)}</span>${l}</button>`).join('')}</nav>
    ${state.modal?modalHTML():''}${state.toast?`<div class="toast">${esc(state.toast)}</div>`:''}
  </div>`;
}
function monthSwitcher(){ return homeMonthSwitcher(); }

function trendPanel(){
 const t=currentMonthData(), days=daysInEthMonth(state.reportYear,state.reportMonth)+(state.reportMonth===12?daysInEthMonth(state.reportYear,13):0);
 const rows=trendScale==='month'?yearTotals(state.reportYear).map(x=>({...x,label:MONTHS_EN[x.month-1]})):Array.from({length:trendScale==='week'?Math.ceil(days/7):days},(_,i)=>{const tx=t.tx.filter(x=>{const d=x.date.day+(x.date.month===13?30:0);return trendScale==='week'?Math.floor((d-1)/7)===i:d===i+1;});const income=tx.filter(x=>x.type==='income').reduce((n,x)=>n+Number(x.amount),0),expense=tx.filter(x=>x.type==='expense').reduce((n,x)=>n+Number(x.amount),0);return {income,expense,net:income-expense,label:trendScale==='week'?'Week '+(i+1):'Day '+(i+1)};});
 trendPick=Math.min(trendPick,rows.length-1);
 const max=Math.max(1,...rows.map(x=>Math.abs(x.expense))), selected=rows[trendPick];
 return `<section class="card" data-month-region="trends"><h2>Interactive trends</h2><div class="tabs">${['day','week','month'].map(x=>`<button class="tab ${trendScale===x?'active':''}" data-trend-scale="${x}">${x}</button>`).join('')}</div>${privateAmounts?'<p>Reveal amounts to explore trends.</p>':`<div class="trend-v2">${rows.map((x,i)=>`<button data-trend-pick="${i}" aria-label="${x.label}: ${money(x.expense)}" aria-pressed="${i===trendPick}"><i style="height:${Math.abs(x.expense)/max*100}%"></i><small>${x.label}</small></button>`).join('')}</div>`}<h3>${selected.label}</h3><div class="statline"><span>Income</span><strong class="income-text">${money(selected.income)}</strong></div><div class="statline"><span>Expenses</span><strong class="expense-text">${money(selected.expense)}</strong></div><div class="statline"><span>Net</span><strong class="${selected.net>=0?'good':'bad'}">${money(selected.net)}</strong></div></section>`;
}
function analytics(){
  const rows=yearTotals(state.reportYear), totals=rows.reduce((a,r)=>({income:a.income+r.income,expense:a.expense+r.expense}),{income:0,expense:0});
  const cash=totalAccountBalance(), savings=goalRecords().reduce((n,g)=>n+fundedSavings(g),0), lent=state.data.loans.reduce((n,l)=>n+loanOutstanding(l),0);
  return layout(`<div class="page-head insight-page-head"><h1>Cash flow & assets</h1></div>${monthSwitcher()}${trendPanel()}<section class="card trend-summary"><h2>Recorded assets (all dates)</h2><div class="statline"><span>Accounts</span><strong>${money(cash)}</strong></div><div class="statline"><span>Separate savings envelopes</span><strong>${money(savings)}</strong></div><div class="statline"><span>Outstanding lending</span><strong>${money(lent)}</strong></div><div class="statline"><span>Total recorded assets</span><strong>${money(cash+savings+lent)}</strong></div><p class="muted">Excludes borrowed liabilities.</p></section><section class="card trend-summary annual-summary" data-month-region="annual"><h2>Cash flow · ${state.reportYear} E.C.</h2><div class="statline"><span>Income</span><strong class="income-text">${money(totals.income)}</strong></div><div class="statline"><span>Expenses</span><strong class="expense-text">${money(totals.expense)}</strong></div><div class="statline"><span>Net</span><strong class="${totals.income>=totals.expense?'good':'bad'}">${money(totals.income-totals.expense)}</strong></div><button class="wallet-nav-row detail-view-link" data-action="annualMonths"><span class="wallet-nav-icon">${uiIcon('calendar')}</span><span class="wallet-nav-label">Monthly breakdown</span>${uiIcon('next')}</button></section><section class="card" data-month-region="trend-budget"><h2>Selected month budget</h2>${meter('Expenses',budgetNow().spent,budgetNow().total)}</section>`);
}
function spending(){
 const t=currentMonthData(), cats=Object.entries(categoryExpenseTotals(state.reportYear,state.reportMonth)).sort((a,b)=>b[1]-a[1]);
 const positive=cats.filter(x=>x[1]>0), total=positive.reduce((n,x)=>n+x[1],0), colors=currentTheme()==='dark'?['#B8ADFF','#75B9FF','#6DDDB0','#FFB78B','#F5A0C8']:['#0866d9','#00875d','#d98a16','#8259da','#47b9cf'];let offset=0;
 const selected=cats.find(x=>x[0]===spendingPick), info=financialInsights(state.reportYear,state.reportMonth);
 return layout(`<div class="page-head insight-page-head"><h1>Spending</h1></div>${monthSwitcher()}<section class="card"><div class="spend-ring">${privateAmounts?'<p>Financial data hidden</p>':`<svg viewBox="0 0 220 220" aria-label="Positive expense categories">${positive.map(([id,v],i)=>{const share=v/total*100,o=offset;offset+=share;return `<circle cx="110" cy="110" r="88" pathLength="100" fill="none" stroke="${colors[i%colors.length]}" data-spend-pick="${esc(id)}" role="button" tabindex="0" aria-label="${esc(categoryName(id))}" stroke-linecap="round" stroke-width="${selected?.[0]===id?24:19}" stroke-dasharray="${Math.max(0,share-Math.min(4,share*.5))} ${100-Math.max(0,share-Math.min(4,share*.5))}" stroke-dashoffset="${-o}" transform="rotate(-90 110 110)" opacity="${!selected||selected[0]===id?1:.25}"/>`;}).join('')}</svg>`}<div class="ring-center"><small>${selected?categoryLabel(selected[0]):'Net expenses'}</small><strong class="expense-text" data-ring-value="${privateAmounts?'':selected?selected[1]:t.expense}">${money(selected?selected[1]:t.expense)}</strong></div></div><p class="muted">Excludes savings movements.</p>${cats.map(([id,v],i)=>`<button class="menu-row ${selected?.[0]===id?'selected-category':''}" data-spend-pick="${esc(id)}" aria-pressed="${selected?.[0]===id}"><span>${categoryLabel(id)}</span><strong>${money(v)}</strong></button>`).join('')}<button class="btn secondary" data-spend-history>View ${selected?'category':'monthly'} entries</button></section>${budgetCard()}<section class="card"><h2>Monthly context</h2><div class="statline"><span>Net savings this month</span><strong>${money(t.saved)}</strong></div><div class="statline"><span>Change from previous month</span><strong>${money(t.expense-info.prev.expense)}</strong></div><div class="statline"><span>Highest spending</span><strong>${info.biggest?categoryLabel(info.biggest[0])+' · '+money(info.biggest[1]):'None'}</strong></div></section>${goalsCard()}`);
}
// The same account identity and artwork are used in both wallet views.
function walletIdentity(a){
  const name=String(a.name||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  if(name==='cbe'||name.includes('commercialbankofethiopia'))return {tone:'cbe',icon:'bank',rank:0};
  if(name==='cash')return {tone:'cash',icon:'cash',rank:1};
  if(name==='telebirr')return {tone:'telebirr',icon:'phone',rank:2};
  if(name==='boa'||name.includes('bankofabyssinia'))return {tone:'boa',icon:'leaf',rank:3};
  const hash=Array.from(String(a.id)).reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0);
  return {tone:['rose','gold','sky','sage','lilac','slate'][hash%6],icon:({Cash:'cash',Wallet:'phone',Checking:'bank',Savings:'bank'})[a.type]||'wallet',rank:4};
}
function walletAccounts(){return [...state.data.accounts].sort((a,b)=>walletIdentity(a).rank-walletIdentity(b).rank||String(a.name).localeCompare(String(b.name)));}
function financialAmount(n){return `<span class="amount-number">${privateAmounts?'••••••':esc(Number(n).toLocaleString(undefined,{maximumFractionDigits:2}))}</span><span class="amount-unit">ETB</span>`;}
function walletReserved(a){
  const value=reservedSavings(state.data.settings,a.id);
  return value>0?`<span class="wallet-reserved">${uiIcon('lock')} <span>Reserved ${money(value)}</span></span>`:'';
}
function walletCard(a,mode,index=0){
  const {tone,icon}=walletIdentity(a), home=mode==='home', selected=mode==='front';
  return `<button type="button" class="art-wallet art-${tone} wallet-${mode}" ${home?'data-home-wallet':'data-wallet-select'}="${esc(a.id)}" ${home?'':`data-wallet-id="${esc(a.id)}" aria-pressed="${selected}" style="--stack-inset:${Math.min(index,3)*5}px"`} aria-label="${esc(a.name)}: ${money(accountBalance(a.id))}${home?' · View account':''}">
    <span class="wallet-art" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="art-wallet-head">${uiIcon(icon)}<span>${esc(a.name)}</span></span>
    <span class="art-wallet-value">${financialAmount(accountBalance(a.id))}</span>
    ${walletReserved(a)}
    ${home?'':`<span class="wallet-peek-art" aria-hidden="true"><i></i><i></i><i></i></span><span class="wallet-compact" aria-hidden="true"><span class="art-wallet-head">${uiIcon(icon)}<span>${esc(a.name)}</span></span><span class="art-wallet-value">${financialAmount(accountBalance(a.id))}</span></span>`}
  </button>`;
}
function homeMonthSwitcher(){
  const years=[state.reportYear-1,state.reportYear,state.reportYear+1].filter(y=>y>0);
  return `<div class="month-switcher home-month-switcher"><button class="icon-btn" data-action="prevMonth" aria-label="Previous month">${uiIcon('chevronLeft')}</button><div class="month-select-wrap"><select id="homeMonth" aria-label="Select reporting month">${years.map(y=>`<optgroup label="${y} E.C.">${MONTHS.slice(0,12).map((m,i)=>`<option value="${y}-${i+1}" ${y===state.reportYear&&i+1===state.reportMonth?'selected':''}>${m} ${y}${i===11?' + ጳጉሜ':''}</option>`).join('')}</optgroup>`).join('')}</select>${uiIcon('chevronDown')}</div><button class="icon-btn" data-action="nextMonth" aria-label="Next month">${uiIcon('next')}</button></div>`;
}
function homeTxIcon(tx){
  const name=categoryName(tx.categoryId).toLowerCase();
  if(tx.type==='income')return ['briefcase','income'];
  if(/transport|fuel|car|bus|taxi/.test(name))return ['car','transport'];
  if(/lunch|food|restaurant|dinner|breakfast|coffee/.test(name))return ['food','food'];
  if(/shopping|clothes|personal|market/.test(name))return ['bag','shopping'];
  return ['entries','other'];
}
function homeSectionTitle(title,page){return `<div class="home-section-title"><h2>${title}</h2>${page?`<button class="home-view-all" ${page==='transactions'?'data-home-view-entries':'data-page="'+page+'"'}>View all ${uiIcon('next')}</button>`:''}</div>`;}
function dashboard(){
  const t=currentMonthData(), recent=t.tx.filter(t=>!t.goalId).sort(newestFirst).slice(0,6);
  const totalBalance=totalAccountBalance()-reservedSavings(state.data.settings), accounts=walletAccounts();
  return layout(`<div class="page-head home-page-head"><h1>Home</h1></div>
    ${homeMonthSwitcher()}
    <section class="home-balance">
      <div class="home-balance-art" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="home-balance-top"><div class="home-balance-label">Available to spend <span class="balance-period">· All dates</span></div><div class="home-balance-value">${financialAmount(totalBalance)}</div>
        <div data-month-region="home-net" class="balance-net ${privateAmounts?'masked':t.net<0?'negative':''}" aria-label="Selected month net">${uiIcon(privateAmounts?'netFlow':t.net<0?'fall':'rise')}<span>${privateAmounts?'':t.net>=0?'+':'−'}${money(Math.abs(t.net))}</span></div></div>
      <div class="home-balance-flow" data-month-region="home-flow">
        ${[['income','Income','down',t.income],['expense','Expenses','up',t.expense]].map(([type,label,icon,value])=>`<button class="home-flow-item ${type}" data-breakdown="${type}" aria-label="Show ${label.toLowerCase()} breakdown"><span class="flow-icon">${uiIcon(icon)}</span><span class="flow-text"><strong>${financialAmount(value)}</strong><small>${label}</small></span></button>`).join('')}
      </div>
    </section>
    <section class="home-section">${homeSectionTitle('Accounts','accounts')}
      ${accounts.length?`<div class="home-wallet-scroll" aria-label="Accounts" tabindex="0">${accounts.map(a=>walletCard(a,'home')).join('')}</div><div class="wallet-dots" aria-label="Account card position">${accounts.map((a,i)=>`<button class="wallet-dot ${i===0?'active':''}" data-wallet-dot="${i}" aria-label="Scroll to ${esc(a.name)}" aria-current="${i===0}"><span></span></button>`).join('')}</div>`:'<div class="empty">No accounts yet.</div>'}
    </section>
    <section class="home-section">${homeSectionTitle('Quick actions')}<div class="home-quick-actions">
      ${[['expense','Expense','plus','data-action="addTx"'],['income','Income','plus','data-action="addIncome"'],['transfer','Transfer','transfer','data-action="addTransfer"'],['plan','Plan','calendar','data-page="plan"']].map(([tone,label,icon,attr])=>`<button class="home-quick ${tone}" ${attr}><span>${uiIcon(icon)}</span>${label}</button>`).join('')}
    </div></section>
    <section class="home-section" data-month-region="home-recent">${homeSectionTitle('Recent transactions','transactions')}
      ${recent.length?`<div class="home-recent-list">${recent.map(tx=>{const [icon,tone]=homeTxIcon(tx);return `<button class="home-recent-row" data-home-tx="${esc(tx.id)}"><span class="recent-icon ${tone}">${uiIcon(icon)}</span><span class="recent-text"><strong>${allocations(tx).map(s=>esc(categoryName(s.categoryId))+(tx.splits?.length?` (${money(s.amount)})`:'')).join(' · ')}</strong><small>${dateText(tx.date)} · ${esc(accountName(tx.accountId))}${tx.note?' · '+esc(tx.note):''}</small></span><span class="recent-amount ${tx.type==='income'?'income-text':'expense-text'}">${privateAmounts?'':tx.type==='income'||tx.amount<0?'+':'−'}${financialAmount(Math.abs(tx.amount))}</span>${uiIcon('next')}</button>`;}).join('')}</div>`:'<div class="empty">No transactions this month.</div>'}
    </section>`);
}
function txFilterMatches(tx){
  const f=state.txFilter;
  if(f.scope==='month' && !(tx.date.year===state.reportYear && reportMonthOf(tx.date)===state.reportMonth)) return false;
  if(f.type!=='all' && tx.type!==f.type) return false;
  if(f.accountId!=='all' && tx.accountId!==f.accountId && tx.savingsAccountId!==f.accountId) return false;
  if(f.categoryId!=='all' && !allocations(tx).some(s=>categoryMatches(s.categoryId,f.categoryId,state.data.categories))) return false;
  if(f.q){
    const q=f.q.toLowerCase();
    const hay=`${allocations(tx).map(s=>categoryName(s.categoryId)).join(' ')} ${accountName(tx.accountId)} ${tx.note||''} ${(tx.tags||[]).join(' ')}`.toLowerCase();
    if(!hay.includes(q)) return false;
  }
  return true;
}
let listPage=0, listKey='';
const PAGE_SIZE=60;
function entryFilterCount(f=state.txFilter){return Number(f.type!=='all')+Number(f.accountId!=='all')+Number(f.categoryId!=='all')+Number(f.sort!=='newest');}
function entryTile(tx){
  if(tx.type==='savings')return `<span class="entry-tile entry-savings">${uiIcon('target')}</span>`;
  if(tx.splits?.length)return `<span class="entry-tile entry-${tx.type}">${uiIcon('entries')}</span>`;
  return `<span class="entry-tile entry-${tx.type}">${esc(catEmoji(categoryObj(tx.categoryId)))}</span>`;
}
function entryTitle(tx){
  return tx.type==='savings'?'Savings movement':tx.splits?.length?'Split transaction':categoryPath(tx.categoryId,state.data.categories);
}
function entryAmount(tx){
  return `<span class="entry-amount ${tx.type==='income'?'income-text':tx.type==='expense'?'expense-text':''}">${privateAmounts?'':tx.type==='income'||tx.amount<0?'+':'−'}${financialAmount(Math.abs(tx.amount))}</span>`;
}
function entryRecord(tx,grouped){
  const detail=[grouped?'':dateText(tx.date),accountName(tx.accountId),tx.splits?.length?`${tx.splits.length} categories`:'',tx.note||''].filter(Boolean).join(' · ');
  return `<button type="button" class="entry-record entry-record-button" data-entry-detail="${esc(tx.id)}" aria-label="${esc(entryTitle(tx))}, ${esc(detail)}, ${money(tx.amount)}. View details">
    <span class="entry-main">${entryTile(tx)}<span class="entry-text"><strong>${esc(entryTitle(tx))}</strong><small>${esc(detail)}</small></span>${entryAmount(tx)}<span class="entry-chevron">${uiIcon('next')}</span></span>
  </button>`;
}
function entryDetail(tx){
  if(!tx)return '<div class="modal-wrap"><div class="modal detail-view-modal" role="dialog" aria-modal="true" aria-label="Entry details"><div class="section-title"><h2>Entry not found</h2><button class="icon-btn" data-action="closeModal" aria-label="Close dialog">✕</button></div></div></div>';
  const tone=tx.type==='income'?'income':tx.type==='expense'?'expense':'savings';
  const title=entryTitle(tx),type=tone==='savings'?'Savings':tone==='income'?'Income':'Expense';
  return `<div class="modal-wrap flow-sheet-wrap"><section class="modal flow-sheet entry-detail-sheet flow-${tone}" role="dialog" aria-modal="true" aria-labelledby="entryDetailTitle">
    <header class="flow-sheet-header"><span class="flow-heading-icon">${uiIcon('entries')}</span><div class="flow-sheet-heading"><h2 id="entryDetailTitle">Entry details</h2><small>${dateText(tx.date)}</small></div><button class="flow-sheet-close icon-btn" data-action="closeModal" aria-label="Close dialog">${uiIcon('close')}</button></header>
    <div class="flow-sheet-body">
      <div class="entry-detail-total"><div>${entryTile(tx)}<div><strong>${esc(title)}</strong><small>${type}</small></div></div>${entryAmount(tx)}</div>
      <dl class="entry-detail-facts"><div><dt>Account</dt><dd>${accountLabel(tx.accountId)}</dd></div><div><dt>Date</dt><dd>${dateText(tx.date)}</dd></div>${tx.note?`<div class="entry-detail-note"><dt>Note</dt><dd>${esc(tx.note)}</dd></div>`:''}</dl>
      ${tx.splits?.length?`<section class="entry-detail-section"><h3>Allocations</h3><div class="entry-allocations">${allocations(tx).map(a=>`<div><span>${categoryLabel(a.categoryId)}</span><strong class="${tone}-text">${money(a.amount)}</strong></div>`).join('')}</div></section>`:''}
      ${(tx.tags||[]).length?`<section class="entry-detail-section"><h3>Tags</h3><div class="entry-tags">${tx.tags.map(t=>`<span>${esc(t)}</span>`).join('')}</div></section>`:''}
    </div>
    <footer class="entry-detail-actions">${tx.goalId||tone==='savings'?`<button class="btn secondary" data-page="goals">${uiIcon('history')} Savings history ${uiIcon('next')}</button>`:`<button class="entry-detail-action" data-duplicate-tx="${esc(tx.id)}">${uiIcon('copy')}<span>Duplicate</span></button><button class="entry-detail-action entry-edit-action" data-edit-tx="${esc(tx.id)}">${uiIcon('edit')}<span>Edit</span></button><button class="entry-detail-action entry-delete" data-delete-tx="${esc(tx.id)}">${uiIcon('trash')}<span>Delete</span></button>`}</footer>
  </section></div>`;
}
function txListHTML(){
  const key=JSON.stringify([state.reportYear,state.reportMonth,state.txFilter]);
  if(key!==listKey){listPage=0;listKey=key;}
  const f=state.txFilter,list=[...state.data.transactions,...savingsEntries(state.data.settings)].filter(txFilterMatches).sort(SORTS[f.sort][1]);
  const filtered=!!f.q||entryFilterCount(f)>0;
  const heading=`<div class="entry-list-heading"><h2>${list.length} ${list.length===1?'entry':'entries'}</h2>${filtered?'<button class="account-text-button" data-clear-entry-filters>Clear filters</button>':`<span>${esc(SORTS[f.sort][0])}</span>`}</div>`;
  if(!list.length)return heading+`<section class="planning-empty"><span class="planning-icon">${uiIcon('entries')}</span><strong>${filtered?'No matching entries':'No entries in this period'}</strong></section>`;
  const pages=Math.ceil(list.length/PAGE_SIZE);listPage=Math.min(listPage,pages-1);const start=listPage*PAGE_SIZE;
  const pager=pages>1?`<div class="tx-pager"><button class="entry-pager-btn" data-turn="-1" ${listPage===0?'disabled':''}>${uiIcon('chevronLeft')} Previous</button><span aria-live="polite">Page ${listPage+1} of ${pages}</span><button class="entry-pager-btn" data-turn="1" ${listPage===pages-1?'disabled':''}>Next ${uiIcon('next')}</button></div>`:'';
  const slice=list.slice(start,start+PAGE_SIZE),chronological=['newest','oldest'].includes(f.sort),groups=[];
  if(chronological){for(const tx of slice){const k=dateKey(tx.date),last=groups.at(-1);if(last?.key===k)last.rows.push(tx);else groups.push({key:k,date:tx.date,rows:[tx]});}}
  else groups.push({rows:slice});
  return heading+pager+groups.map(g=>`<section class="entry-date-group">${g.date?`<h3>${dateText(g.date)}</h3>`:''}<div class="entry-list">${g.rows.map(tx=>entryRecord(tx,chronological)).join('')}</div></section>`).join('');
}
function transactions(){
  const f=state.txFilter,count=entryFilterCount(f);
  return layout(`<div class="manage-heading" id="entryHeading"><h1>Entries</h1><button class="btn manage-primary" data-action="addTx">${uiIcon('plus')} Add entry</button></div>
    <div class="entry-scope category-tabs" role="group" aria-label="Transaction date scope"><button aria-pressed="${f.scope==='month'}" class="${f.scope==='month'?'active':''}" data-tx-scope="month">${uiIcon('calendar')} By month</button><button aria-pressed="${f.scope==='all'}" class="${f.scope==='all'?'active':''}" data-tx-scope="all">${uiIcon('history')} All time</button></div>
    ${f.scope==='month'?homeMonthSwitcher():''}
    <div class="entry-search-row"><div class="category-search entry-search">${uiIcon('search')}<input type="search" aria-label="Search transactions" id="txSearch" placeholder="Search entries" value="${esc(f.q)}"></div><button class="entry-filter-button ${count?'active':''}" data-entry-filters>${uiIcon('settings')}<span>Filters</span>${count?`<small>${count}</small>`:''}</button></div>
    <div id="txListContainer" data-month-region="entries">${txListHTML()}</div>`);
}
function entryFilterModal(){
  const f=state.txFilter;
  return `<div class="modal-wrap"><div class="modal"><div class="section-title"><h2>Filter entries</h2><button class="icon-btn" data-action="closeModal" aria-label="Close dialog">✕</button></div><form id="entryFilterForm"><div class="entry-filter-form-top"><button type="button" class="account-text-button" id="entryResetFilters">${uiIcon('history')} Reset</button></div>
    <div class="field"><label for="entryType">Type</label><select id="entryType" aria-label="Transaction type">${[['all','All types'],['expense','Expense'],['income','Income'],['savings','Savings movements']].map(([k,label])=>`<option value="${k}" ${f.type===k?'selected':''}>${label}</option>`).join('')}</select></div>
    <div class="field"><label for="entryAccount">Account</label><select id="entryAccount"><option value="all">All accounts</option>${state.data.accounts.map(a=>`<option value="${esc(a.id)}" ${f.accountId===a.id?'selected':''}>${esc(accEmoji(a))} ${esc(a.name)}</option>`).join('')}</select></div>
    <div class="field"><label for="entryCategory">Category</label><select id="entryCategory"><option value="all">All categories</option><option value="${SAVINGS_CATEGORY}" ${f.categoryId===SAVINGS_CATEGORY?'selected':''}>Savings</option>${state.data.categories.map(c=>`<option value="${esc(c.id)}" ${f.categoryId===c.id?'selected':''}>${esc(catEmoji(c))} ${categoryIdentity(c)}</option>`).join('')}</select></div>
    <div class="field"><label for="entrySort">Sort by</label><select id="entrySort">${Object.entries(SORTS).map(([k,[label]])=>`<option value="${k}" ${f.sort===k?'selected':''}>${label}</option>`).join('')}</select></div>
    <div class="form-actions"><button type="button" class="btn secondary" data-action="closeModal">Cancel</button><button class="btn" type="submit">Apply filters</button></div></form></div></div>`;
}

function planningHistory(attr,id,label){
  return `<button class="planning-history wallet-nav-row" ${attr}="${esc(id)}"><span class="wallet-nav-icon">${uiIcon('history')}</span><span class="wallet-nav-label">${esc(label)}</span>${uiIcon('next')}</button>`;
}
function planningProgress(value,target,label){
  const pct=target>0?Math.max(0,Math.min(100,value/target*100)):0;
  return `<div class="planning-progress"><div class="planning-progress-label"><span>${esc(label)}</span><strong>${privateAmounts?'••••':Math.round(pct)+'%'}</strong></div><div class="planning-track" ${privateAmounts?'aria-hidden="true"':`role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}"`}><i style="width:${privateAmounts?0:pct}%"></i></div></div>`;
}
function planningFact(label,value,cls=''){
  return `<div class="planning-fact"><span>${esc(label)}</span><strong class="${cls}">${value}</strong></div>`;
}
function planningEmpty(icon,label){
  return `<section class="planning-empty"><span class="planning-icon">${uiIcon(icon)}</span><strong>${esc(label)}</strong></section>`;
}
function planningAction(attr,id,icon,label,cls=''){
  return `<button class="planning-action ${cls}" ${attr}="${esc(id)}">${uiIcon(icon)}<span>${esc(label)}</span></button>`;
}
function loans(){
  const ls=[...state.data.loans].sort(newestFirst),open=ls.filter(l=>loanOutstanding(l)>0),closed=ls.filter(l=>loanOutstanding(l)<=0);
  const total=ls.reduce((s,l)=>s+loanOutstanding(l),0),lent=ls.reduce((s,l)=>s+Number(l.amount),0),returned=ls.reduce((s,l)=>s+loanPaid(l),0);
  function card(l){
    const paid=loanPaid(l),out=loanOutstanding(l);
    const initials=String(l.person||'').trim().split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]?.toUpperCase()||'').join('');
    return `<article class="planning-card loan-plan-card">
      <header class="planning-card-head"><span class="planning-icon loan-avatar">${esc(initials)||uiIcon('cash')}</span><div class="planning-card-title"><h2>${esc(l.person)}</h2><small>${dateText(l.date)} · ${accountLabel(l.accountId)}</small></div><span class="planning-status ${out>0?'status-brand':'status-good'}">${out>0?'Outstanding':'Paid in full'}</span></header>
      <div class="planning-card-value"><span>Outstanding principal</span><strong>${financialAmount(out)}</strong></div>
      ${planningProgress(paid,Number(l.amount),'Repaid')}
      <div class="planning-facts">${planningFact('Original loan',money(l.amount))}${planningFact('Returned',money(paid),'income-text')}</div>
      ${l.note?`<div class="planning-note">${esc(l.note)}</div>`:''}
      <div class="planning-controls">${out>0?`<button class="btn planning-primary" data-repay-loan="${esc(l.id)}">${uiIcon('plus')} Record repayment</button>`:''}<div class="planning-secondary">${planningAction('data-edit-loan',l.id,'edit','Edit')}${planningAction('data-delete-loan',l.id,'trash','Delete','planning-danger')}</div></div>
      ${planningHistory('data-loan-history',l.id,`Repayment history (${(l.repayments||[]).length})`)}
    </article>`;
  }
  return layout(`<div class="manage-heading"><h1>Loans</h1><button class="btn manage-primary" data-action="addLoan">${uiIcon('plus')} New loan</button></div>
    <section class="planning-summary"><div class="planning-summary-head"><span>Total outstanding lending</span><span class="planning-icon">${uiIcon('cash')}</span></div><strong class="planning-summary-value">${financialAmount(total)}</strong><div class="planning-summary-facts">${planningFact('Total loaned',money(lent))}${planningFact('Total returned',money(returned),'income-text')}</div></section>
    ${open.length?`<div class="planning-section-head"><h2>Outstanding loans</h2><span>${open.length}</span></div><div class="planning-list">${open.map(card).join('')}</div>`:''}
    ${closed.length?`<div class="planning-section-head"><h2>Paid in full</h2><span>${closed.length}</span></div><div class="planning-list">${closed.map(card).join('')}</div>`:''}
    ${ls.length?'':planningEmpty('cash','No loans recorded')}`);
}

function compare(){
  const year=state.reportYear;
  const yearly=yearTotals(year);
  const selectedMonth=state.compareSelectedMonth || state.reportMonth || 1;
  const selected=yearly[selectedMonth-1] || yearly[0];
  const yearB=compareYearB??year; const a=monthTotals(year,state.compareA), b=monthTotals(yearB,state.compareB);
  const catA=categoryExpenseTotals(year,state.compareA), catB=categoryExpenseTotals(yearB,state.compareB);
  const categoryIds=[...new Set([...Object.keys(catA),...Object.keys(catB)])].sort((x,y)=>(catB[y]||0)+(catA[y]||0)-(catB[x]||0)-(catA[x]||0));
  const pct=(x,y)=> privateAmounts?'••••':x===0 ? (y===0?'0%':'—') : `${((y-x)/x*100).toFixed(1)}%`;
  const ytd=yearly.slice(0,selectedMonth).reduce((o,x)=>({income:o.income+x.income,expense:o.expense+x.expense,net:o.net+x.net}),{income:0,expense:0,net:0});
  const chartValues=state.compareMetric==='net'?yearly.map(x=>Math.abs(x.net)):yearly.flatMap(x=>[x.income,x.expense]);
  const max=Math.max(1,...chartValues);
  const barHeight=value=>!privateAmounts&&value!==0?Math.max(4,Math.abs(value)/max*100):0;
  return layout(`<div class="page-head compare-page-head"><div><h1>Compare</h1></div><div class="compare-year-control"><label for="compareYear">Year (E.C.)</label><select id="compareYear" aria-label="Compare year">${[year-2,year-1,year,year+1].map(y=>`<option ${y===year?'selected':''}>${y}</option>`).join('')}</select></div></div>
    <section class="card compare-chart-card">
      <div class="section-title compare-chart-title"><div><h2>${state.compareMetric==='net'?'Monthly net':'Income vs expenses'} · ${year} E.C.</h2></div><div class="tabs compare-metric-tabs"><button class="tab ${state.compareMetric==='income-expense'?'active':''}" data-compare-metric="income-expense">Income / Expense</button><button class="tab ${state.compareMetric==='net'?'active':''}" data-compare-metric="net">Net</button></div></div>
      <div class="annual-chart-scroll" role="region" aria-label="Annual financial chart" tabindex="0"><div class="annual-chart">
        ${yearly.map(x=>`<button type="button" class="month-column ${selectedMonth===x.month?'active':''}" data-compare-month="${x.month}" aria-pressed="${selectedMonth===x.month?'true':'false'}">
          <span class="month-bars" aria-hidden="true">${state.compareMetric==='net'? `<i class="vbar net ${x.net>=0?'positive':'negative'}" style="height:${barHeight(x.net)}%"></i>` : `<i class="vbar income" style="height:${barHeight(x.income)}%"></i><i class="vbar expense" style="height:${barHeight(x.expense)}%"></i>`}</span>
          <span class="month-name">${MONTHS[x.month-1]}${x.month===12?' + ጳጉ':''}</span>
        </button>`).join('')}
      </div></div>
      <div class="legend chart-legend">${state.compareMetric==='net'?'<span><i class="dot net-positive"></i>Positive</span><span><i class="dot net-negative"></i>Negative</span>':'<span><i class="dot income"></i>Income</span><span><i class="dot expense"></i>Expenses</span>'}<span class="chart-swipe-hint">Swipe chart ↔</span></div>
      <div class="chart-summary" aria-live="polite"><div class="chart-summary-head"><strong id="compareSelectedTitle">${MONTHS[selectedMonth-1]}${selectedMonth===12?' + ጳጉሜ':''}</strong><span class="muted" id="compareSelectedCount">${selected.tx.length} ${selected.tx.length===1?'entry':'entries'}</span></div>
        <div class="chart-summary-grid"><div class="chart-stat"><span>Income</span><strong class="income-text" id="compareSelectedIncome">${financialAmount(selected.income)}</strong></div><div class="chart-stat"><span>Expenses</span><strong class="expense-text" id="compareSelectedExpense">${financialAmount(selected.expense)}</strong></div><div class="chart-stat"><span>Net</span><strong class="${selected.net>=0?'good':'bad'}" id="compareSelectedNet">${financialAmount(selected.net)}</strong></div></div>
        <button class="btn small secondary view-month-entries" data-view-compare-month="${selectedMonth}">View this month's entries</button>
      </div>
    </section>
    <section class="card compare-ytd-card"><div class="compare-ytd-head"><h2>Year to date</h2><small id="compareYtdPeriod">Through ${MONTHS[selectedMonth-1]}</small></div><div class="compare-ytd">
      <div><span>Income</span><strong id="compareYtdIncome" class="income-text">${financialAmount(ytd.income)}</strong></div>
      <div><span>Expenses</span><strong id="compareYtdExpense" class="expense-text">${financialAmount(ytd.expense)}</strong></div>
      <div><span>Net</span><strong id="compareYtdNet" class="${ytd.net>=0?'good':'bad'}">${financialAmount(ytd.net)}</strong></div>
    </div></section>
    <section class="card" style="margin-top:12px"><div class="section-title"><h2>Compare two months</h2></div><div class="compare-grid"><div class="field"><label for="compareA">Month A</label><select id="compareA" aria-label="Month A">${Array.from({length:12},(_,i)=>`<option value="${i+1}" ${state.compareA===i+1?'selected':''}>${MONTHS[i]}${i===11?' + ጳጉሜ':''}</option>`).join('')}</select></div><div class="field"><label>Period B year (E.C.)</label><input id="compareYearB" type="number" min="1" value="${yearB}"><label>Month B</label><select aria-label="Month B" id="compareB">${Array.from({length:12},(_,i)=>`<option value="${i+1}" ${state.compareB===i+1?'selected':''}>${MONTHS[i]}${i===11?' + ጳጉሜ':''}</option>`).join('')}</select></div></div><div class="compare-grid" style="margin-top:12px"><div class="compare-box"><strong>${MONTHS[state.compareA-1]}</strong><div class="metric"><span>Income</span><strong class="income-text">${money(a.income)}</strong></div><div class="metric"><span>Expenses</span><strong class="expense-text">${money(a.expense)}</strong></div><div class="metric"><span>Net</span><strong>${money(a.net)}</strong></div></div><div class="compare-box"><strong>${MONTHS[state.compareB-1]}</strong><div class="metric"><span>Income</span><strong class="income-text">${money(b.income)} <small class="muted">${pct(a.income,b.income)} · ${money(b.income-a.income)}</small></strong></div><div class="metric"><span>Expenses</span><strong class="expense-text">${money(b.expense)} <small class="muted">${pct(a.expense,b.expense)} · ${money(b.expense-a.expense)}</small></strong></div><div class="metric"><span>Net</span><strong>${money(b.net)} <small class="muted">${pct(a.net,b.net)} · ${money(b.net-a.net)}</small></strong></div></div></div><hr/><div class="section-title"><h2>Expense categories</h2></div>${categoryIds.length?`<div class="list">${categoryIds.map(cid=>`<div class="row"><div><div class="row-title">${categoryLabel(cid)}</div><div class="row-sub">${MONTHS[state.compareA-1]} ${money(catA[cid]||0)} → ${MONTHS[state.compareB-1]} ${money(catB[cid]||0)}</div></div><div class="amount">${pct(catA[cid]||0,catB[cid]||0)}</div></div>`).join('')}</div>`:'<div class="empty">Add expenses to compare categories.</div>'}</section>`);
}
function accountBalance(accountId){
  const a=state.data.accounts.find(x=>x.id===accountId); let bal=Number(a?.openingBalance||0);
  state.data.transactions.forEach(t=>{ if(t.accountId===accountId) bal += t.type==='income'?Number(t.amount):-Number(t.amount); });
  state.data.loans.forEach(l=>{ if(l.accountId===accountId) bal-=Number(l.amount); (l.repayments||[]).forEach(r=>{if(r.accountId===accountId) bal+=Number(r.amount);}); });
  state.data.transfers.forEach(t=>{if(t.fromAccountId===accountId) bal-=Number(t.amount);if(t.toAccountId===accountId) bal+=Number(t.amount);}); return bal+adjustmentTotal(state.data.adjustments,accountId)+savingsAccountDelta(state.data.settings,accountId);
}
function accountUsage(accountId){
  return {
    transactions:state.data.transactions.filter(t=>t.accountId===accountId).length,
    loans:state.data.loans.filter(l=>l.accountId===accountId).length,
    repayments:state.data.loans.reduce((n,l)=>n+(l.repayments||[]).filter(r=>r.accountId===accountId).length,0),
    transfers:state.data.transfers.filter(t=>t.fromAccountId===accountId||t.toAccountId===accountId).length,
    templates:state.data.templates.filter(t=>t.accountId===accountId).length,
    adjustments:state.data.adjustments.filter(a=>a.accountId===accountId).length, savings:savingsEntries(state.data.settings).filter(m=>m.accountId===accountId||m.savingsAccountId===accountId).length
  };
}
function accountUsageTotal(u){ return Object.values(u).reduce((s,n)=>s+n,0); }
// Account details are full pages, not expandable native disclosures.
function selectedWallet(){
  const all=walletAccounts();
  const a=all.find(a=>a.id===state.walletSelectedId)||all[0];
  state.walletSelectedId=a?.id||null;
  return a;
}
function walletNavigationRow(icon,label,attr,{danger=false,chevron=true}={}){
  return `<button type="button" class="wallet-nav-row ${danger?'wallet-nav-danger':''}" ${attr}><span class="wallet-nav-icon">${uiIcon(icon)}</span><span class="wallet-nav-label">${label}</span>${chevron?uiIcon('next'):''}</button>`;
}
function accountDetailHeader(title,action=''){
  return `<div class="account-detail-header"><button class="account-back" data-page="accounts" aria-label="Back to accounts">${uiIcon('chevronLeft')}<span>Accounts</span></button><div class="account-detail-title"><h1>${title}</h1>${action}</div></div>`;
}
function accountSummary(a){
  const {tone,icon}=walletIdentity(a);
  return `<section class="art-wallet art-${tone} account-summary-card"><span class="wallet-art" aria-hidden="true"><i></i><i></i><i></i></span><div class="art-wallet-head">${uiIcon(icon)}<span>${esc(a.name)}</span></div><div class="account-summary-balance"><span>Current balance</span><strong>${financialAmount(accountBalance(a.id))}</strong></div>${walletReserved(a)}</section>`;
}
function accounts(){
  const all=walletAccounts(),selected=selectedWallet(),back=all.filter(a=>a.id!==selected?.id).reverse();
  return layout(`<div class="page-head accounts-page-head"><h1>Accounts</h1></div>
    <section class="wallet-total"><div>Total account balance</div><strong>${financialAmount(totalAccountBalance())}</strong></section>
    ${selected?`<div class="wallet-stack" aria-label="Select an account">
      ${back.length?`<div class="wallet-back-stack ${back.length>4?'wallet-scroll-stack':''}" ${back.length>4?'tabindex="0" aria-label="Scroll for more accounts"':''}><div class="wallet-back-faces">${back.map((a,i)=>walletCard(a,'peek',back.length-1-i)).join('')}</div></div>`:''}
      ${walletCard(selected,'front')}
    </div>`:''}
    <div class="wallet-actions"><button class="btn" data-action="addAccount">${uiIcon('plus')} Add account</button><button class="btn secondary" data-action="addTransfer" ${all.length<2?'disabled':''}>${uiIcon('transfer')} Transfer</button></div>
    ${selected?`<section class="wallet-activity"><h2>${esc(selected.name)} · Activity</h2><div class="wallet-nav-group">
      ${walletNavigationRow('entries','Account history','data-page="accountHistory"')}
      ${walletNavigationRow('settings','Manage account','data-page="accountManage"')}
    </div></section>`:''}
    <section class="wallet-activity wallet-all-activity"><h2>All accounts</h2><div class="wallet-nav-group">
      ${walletNavigationRow('transfer','Transfer history','data-page="transferHistory"')}
      ${walletNavigationRow('reconcile','Reconciliation history','data-page="reconciliationHistory"')}
    </div></section>`);
}
function accountHistory(){
  const a=selectedWallet();
  if(!a){state.page='accounts';return accounts();}
  const year=state.walletHistoryYear??state.reportYear;
  const months=Array.from({length:12},(_,i)=>({month:i+1,balance:accountBalanceAt(a.id,year,i+1)}));
  const max=Math.max(1,...months.map(x=>Math.abs(x.balance)));
  const activity=accountActivity(a.id).slice(0,10);
  return layout(`${accountDetailHeader('Account history')}${accountSummary(a)}
    <section class="account-detail-section account-balance-history"><div class="account-section-heading"><h2>Balance history</h2><div class="history-year-control"><button class="icon-btn" data-history-year="-1" aria-label="Previous year" ${year<=1?'disabled':''}>${uiIcon('chevronLeft')}</button><strong>${year} E.C.</strong><button class="icon-btn" data-history-year="1" aria-label="Next year">${uiIcon('next')}</button></div></div>
      ${privateAmounts?`<div class="account-chart-hidden"><span>Balances hidden</span><button class="account-text-button" data-action="privacy">Show balances</button></div>`:`<div class="account-chart-scroll" tabindex="0" aria-label="Monthly closing balances, scroll to view all months"><div class="account-history-chart">${months.map(x=>`<div class="history-col"><div class="history-bar-wrap"><i class="${x.balance>=0?'positive':'negative'}" style="height:${Math.max(3,Math.abs(x.balance)/max*100)}%"></i></div><span>${MONTHS_EN[x.month-1].slice(0,3)}</span><small>${money(x.balance)}</small></div>`).join('')}</div></div>`}
    </section>
    <section class="account-detail-section"><div class="account-section-heading"><h2>Recent activity</h2></div>
      ${activity.length?`<div class="account-record-list">${activity.map(x=>`<div class="account-record"><span class="wallet-nav-icon ${x.kind==='transfer'?'transfer-icon':''}">${uiIcon(x.kind==='transfer'?'transfer':x.kind==='adjustment'?'reconcile':x.kind==='savings'?'lock':x.amount>=0?'down':'up')}</span><span class="account-record-text"><strong>${esc(x.label)}</strong><small>${dateText(x.date)}</small></span><span class="account-record-amount ${x.amount>=0?'income-text':'expense-text'}">${privateAmounts||x.amount===0?'':x.amount>0?'+':'−'}${money(Math.abs(x.amount))}</span></div>`).join('')}</div>`:'<div class="account-detail-empty">No account activity yet.</div>'}
    </section>`);
}
function accountManage(){
  const a=selectedWallet();
  if(!a){state.page='accounts';return accounts();}
  return layout(`${accountDetailHeader('Manage account')}${accountSummary(a)}
    <section class="account-detail-section"><div class="account-section-heading"><h2>Account details</h2></div><div class="account-facts"><div><span>Account type</span><strong>${esc(a.type||'Other')}</strong></div><div><span>Opening balance</span><strong>${money(a.openingBalance)}</strong></div></div></section>
    <section class="account-detail-section"><div class="account-section-heading"><h2>Actions</h2></div><div class="wallet-nav-group">
      ${walletNavigationRow('edit','Edit account',`data-edit-account="${esc(a.id)}"`)}
      ${walletNavigationRow('reconcile','Reconcile balance',`data-reconcile="${esc(a.id)}"`)}
      ${walletNavigationRow('trash','Delete account',`data-delete-account="${esc(a.id)}"`,{danger:true,chevron:false})}
    </div></section>`);
}
function transferHistory(){
  const transfers=[...state.data.transfers].sort(newestFirst);
  return layout(`${accountDetailHeader('Transfer history',`<button class="btn account-header-action" data-action="addTransfer" ${state.data.accounts.length<2?'disabled':''}>${uiIcon('plus')} Transfer</button>`)}
    ${transfers.length?`<div class="account-record-list ledger-record-list">${transfers.map(t=>`<article class="ledger-record"><div class="account-record"><span class="wallet-nav-icon transfer-icon">${uiIcon('transfer')}</span><span class="account-record-text"><strong>${esc(accountName(t.fromAccountId))} → ${esc(accountName(t.toAccountId))}</strong><small>${dateText(t.date)}${t.note?' · '+esc(t.note):''}</small></span><strong class="account-record-amount">${money(t.amount)}</strong></div><div class="ledger-record-actions"><button class="account-text-button" data-edit-transfer="${esc(t.id)}">${uiIcon('edit')} Edit</button><button class="account-text-button" data-delete-transfer="${esc(t.id)}">${uiIcon('trash')} Delete</button></div></article>`).join('')}</div>`:'<div class="account-detail-empty">No transfers yet.</div>'}`);
}
function reconciliationHistory(){
  const entries=[...state.data.adjustments].sort(newestFirst);
  return layout(`${accountDetailHeader('Reconciliation history')}
    ${entries.length?`<div class="account-record-list ledger-record-list">${entries.map(x=>`<article class="ledger-record"><div class="account-record"><span class="wallet-nav-icon">${uiIcon('reconcile')}</span><span class="account-record-text"><strong>${esc(accountName(x.accountId))}</strong><small>${dateText(x.date)}${x.note?' · '+esc(x.note):''}</small></span><strong class="account-record-amount ${x.amount>=0?'income-text':'expense-text'}">${privateAmounts||x.amount<=0?'':'+'}${money(x.amount)}</strong></div><div class="reconciliation-facts"><div><span>Recorded balance</span><strong>${money(x.calculated)}</strong></div><div><span>Actual balance</span><strong>${money(x.actual)}</strong></div></div><div class="ledger-record-actions"><button class="account-text-button" data-delete-adjustment="${esc(x.id)}">${uiIcon('trash')} Delete</button></div></article>`).join('')}</div>`:'<div class="account-detail-empty">No reconciliations yet.</div>'}`);
}
function categoryContext(c){
  if(!c)return '';
  const path=categoryPath(c.id,state.data.categories);
  const parent=c.parentId?categoryPath(c.parentId,state.data.categories):'';
  const group=c.group&&c.group!==parent?c.group:'';
  const duplicate=state.data.categories.filter(x=>x.type===c.type&&categoryPath(x.id,state.data.categories)===path&&(x.group||'')===(c.group||'')).length>1;
  return [parent,group,duplicate?'ID '+String(c.id).slice(-8):''].filter(Boolean).join(' · ');
}
function categoryIdentity(c){return c?esc(c.name)+(categoryContext(c)?' · '+esc(categoryContext(c)):''):'Unknown category';}
function categoryTile(c){return `<span class="category-tile ${c?.type==='income'?'income-tile':'expense-tile'}">${esc(catEmoji(c))}</span>`;}
function categories(){
  const all=state.data.categories,items=all.filter(c=>c.type===categoryTab);
  const ordered=[],seen=new Set();
  const visit=c=>{if(seen.has(c.id))return;seen.add(c.id);ordered.push(c);items.filter(x=>x.parentId===c.id).forEach(visit);};
  items.filter(c=>!items.some(x=>x.id===c.parentId)).forEach(visit);items.forEach(visit);
  const groups=[...new Set(items.map(c=>c.group).filter(Boolean))];
  return layout(`<div class="manage-heading"><h1>Categories</h1><button class="btn manage-primary" data-action="addCategory">${uiIcon('plus')} Add category</button></div>
    <div class="category-tabs" role="group" aria-label="Category type">${['expense','income'].map(t=>`<button data-category-tab="${t}" aria-pressed="${categoryTab===t}" class="${categoryTab===t?'active':''} ${t}">${uiIcon(t==='expense'?'down':'up')} ${t==='expense'?'Expense':'Income'} <small>${all.filter(c=>c.type===t).length}</small></button>`).join('')}</div>
    <div class="category-search">${uiIcon('search')}<input type="search" id="categorySearch" aria-label="Search categories" placeholder="Search categories" value="${esc(categoryQuery)}"></div>
    <section class="category-list" aria-label="${categoryTab} categories">${ordered.map(c=>{const context=categoryContext(c),query=[c.name,context].join(' ').toLowerCase();return `<div class="category-list-row" data-cat-search="${esc(query)}" ${query.includes(categoryQuery.toLowerCase())?'':'hidden'}>${categoryTile(c)}<div class="category-row-text"><strong>${esc(c.name)}</strong>${context?`<small>${esc(context)}</small>`:''}</div><button class="category-action" data-edit-category="${esc(c.id)}" aria-label="Edit ${esc(c.name)}">${uiIcon('edit')}</button><button class="category-action category-delete" data-delete-category="${esc(c.id)}" aria-label="Delete ${esc(c.name)}">${uiIcon('trash')}</button></div>`;}).join('')}<div class="management-empty" id="categoryEmpty" ${ordered.some(c=>[c.name,categoryContext(c)].join(' ').toLowerCase().includes(categoryQuery.toLowerCase()))?'hidden':''}>${items.length?'No matching categories.':'No categories yet.'}</div></section>
    ${categoryTab==='expense'&&groups.length?`<section class="legacy-groups"><h2>Legacy groups</h2>${groups.map(g=>`<button class="account-text-button" data-convert-group="${esc(g)}">Convert ${esc(g)} to parent category ${uiIcon('next')}</button>`).join('')}</section>`:''}`);
}
function managementRow(icon,title,attrs,detail=''){
  return `<button class="management-row" ${attrs}><span class="management-row-icon">${uiIcon(icon)}</span><span class="management-row-text"><strong>${esc(title)}</strong>${detail?`<small>${esc(detail)}</small>`:''}</span>${uiIcon('next')}</button>`;
}
function templatesPage(){
  const templates=state.data.templates;
  return layout(`<div class="manage-heading"><h1>Transaction templates</h1><button class="btn manage-primary" data-action="addTemplate">${uiIcon('plus')} Add template</button></div>
    ${templates.length?`<div class="planning-section-head"><h2>Saved templates</h2><span>${templates.length}</span></div><div class="template-list">${templates.map(t=>`<article class="template-record"><div class="template-head">${categoryTile(categoryObj(t.categoryId))}<div class="category-row-text"><strong>${esc(t.label)}</strong><small>${t.type==='income'?'Income':'Expense'} · ${accountLabel(t.accountId)}</small><small>${categoryLabel(t.categoryId)}</small></div><div class="template-amount ${t.type==='income'?'income-text':'expense-text'}">${t.amount?`<strong>${financialAmount(t.amount)}</strong>`:'<small>Amount not set</small>'}</div></div>${t.note?`<p class="planning-note">${esc(t.note)}</p>`:''}<div class="template-actions"><button class="btn template-use" data-log-template="${esc(t.id)}">${uiIcon('plus')} Use template</button><button class="category-action" data-edit-template="${esc(t.id)}" aria-label="Edit ${esc(t.label)}">${uiIcon('edit')}</button><button class="category-action category-delete" data-delete-template="${esc(t.id)}" aria-label="Delete ${esc(t.label)}">${uiIcon('trash')}</button></div></article>`).join('')}</div>`:planningEmpty('entries','No templates yet')}`);
}
function backupPage(){
  const snapshots=state.data.snapshots||[];
  return layout(`<div class="manage-heading"><h1>Backup &amp; recovery</h1></div>
    <section class="backup-hero"><div class="backup-hero-heading"><span class="planning-icon">${uiIcon('shield')}</span><div><h2>Protect your data</h2><p>Records are stored on this device. Keep a backup somewhere safe.</p></div></div><button class="btn planning-primary" data-action="exportBackup">${uiIcon('download')} Export JSON backup</button></section>
    <div class="planning-section-head"><h2>Export &amp; restore</h2></div><section class="management-list">
      ${managementRow('entries','Export CSV','data-action="exportCsv"','Transaction history')}
      ${managementRow('upload','Restore JSON backup','data-pick-file="importFile"','Replaces existing local records')}
      ${managementRow('merge','Merge backup','data-pick-file="mergeBackupFile"','Adds non-conflicting records')}
      <input id="importFile" type="file" accept="application/json,.json" hidden><input id="mergeBackupFile" type="file" accept=".json,application/json" hidden>
    </section>
    <div class="planning-section-head"><h2>Recovery snapshots</h2><span>Last 3</span></div>
    <section class="management-list">${snapshots.length?snapshots.map(x=>`<div class="snapshot-row"><span class="management-row-icon">${uiIcon('history')}</span><div class="management-row-text"><strong>${esc(x.reason)}</strong><small>${esc(new Date(x.id).toLocaleString())} · ${x.data.transactions.length} entries</small></div><button class="snapshot-restore" data-restore-snapshot="${esc(x.id)}">Restore</button></div>`).join(''):'<div class="management-empty">No snapshots yet</div>'}</section>`);
}
function settings(){
  return layout(`<div class="manage-heading"><h1>Settings</h1></div>
    <div class="planning-section-head settings-first-heading"><h2>Appearance</h2></div><section class="settings-appearance"><div class="theme-picker" role="group" aria-label="Color theme">${['light','dark'].map(t=>`<button class="theme-choice ${currentTheme()===t?'active':''}" data-theme-choice="${t}" aria-pressed="${currentTheme()===t}"><span class="theme-sample sample-${t}" aria-hidden="true"><i></i><span><b></b><b></b></span><em></em></span><span class="theme-choice-label">${uiIcon(t==='light'?'sun':'moon')} ${t==='light'?'Light':'Dark'}${currentTheme()===t?uiIcon('check'):''}</span></button>`).join('')}</div></section>
    <div class="planning-section-head"><h2>Local data</h2></div><section class="management-list"><div class="settings-data-summary">${[['entries','Entries',state.data.transactions.length],['wallet','Accounts',state.data.accounts.length],['cash','Loans',state.data.loans.length]].map(([icon,label,n])=>`<div><span class="management-row-icon">${uiIcon(icon)}</span><strong>${n}</strong><small>${label}</small></div>`).join('')}</div>${managementRow('shield','Backup & recovery','data-page="backup"')}</section>
    <div class="planning-section-head"><h2>About</h2></div><section class="management-list"><div class="management-info-row"><span class="management-row-icon">${uiIcon('info')}</span><div class="management-row-text"><strong>App version</strong><small>${esc(APP_VERSION)}${IS_BETA?' beta · '+UI_REVISION:''}</small></div></div></section>
    <section class="settings-danger"><div class="management-row-text"><h2>Delete local data</h2><small>Export a backup before deleting your records.</small></div><button class="btn danger settings-delete" data-action="wipe">${uiIcon('trash')} Delete all data</button></section>`);
}

const GROUPS=['Home','Food and drinks','Transportation','Personal','Health and fitness','Utilities','Technology','Social and family','Financial'];
const budgetId=(y,m)=>`budget_${y}_${m}`;
const findBudget=(y,m)=>state.data.settings.find(x=>x.id===budgetId(y,m));
function expenseBudget(b){if(!b)return b;const limits={...b.limits};delete limits[SAVINGS_CATEGORY];return {...b,limits};}
function budgetNow(){ return budgetSummary(expenseBudget(findBudget(state.reportYear,state.reportMonth)),categoryExpenseTotals(state.reportYear,state.reportMonth)); }
function meter(label,spent,limit,verb="used"){
  if(!limit) return `<div class="budget-row"><div class="statline"><span>${label}</span><strong>${money(spent)}</strong></div><small class="muted">No limit set</small></div>`;
  const pct=spent/limit*100, left=toCents(limit-spent);
  return `<div class="budget-row"><div class="statline"><span>${label}</span><strong>${money(spent)} / ${money(limit)}</strong></div><div class="progress ${left<0?'over':''}"><div style="width:${privateAmounts?0:Math.max(0,Math.min(100,pct))}%"></div></div><small class="${!privateAmounts&&left<0?'bad':'muted'}">${privateAmounts?'••••':Math.round(pct)+'%'} ${verb} · ${left<0?`over by ${money(-left)}`:`${money(left)} remaining`}</small></div>`;
}
function budgetCard(){
  const b=budgetNow();
  return `<section class="card" style="margin-top:12px"><div class="section-title"><h2>🎯 Monthly budget</h2><button class="chip" data-page="plan">Manage</button></div>${b.total?meter('All expenses',b.spent,b.total):'<div class="empty">No budget for this month yet.</div>'}</section>`;
}
function budgetProgress(spent,limit){
  return `<div class="budget-track ${!privateAmounts&&spent>limit?'over':''}"><i style="width:${privateAmounts||!limit?0:Math.min(100,Math.max(0,spent/limit*100))}%"></i></div>`;
}
function plan(){
  const b=budgetNow(),saved=findBudget(state.reportYear,state.reportMonth),remaining=toCents(b.total-b.spent);
  const spent=categoryExpenseTotals(state.reportYear,state.reportMonth);
  const parents=state.data.categories.filter(c=>c.type==='expense'&&state.data.categories.some(x=>x.parentId===c.id));
  const rows=[...b.rows].sort((a,b)=>b.spent-a.spent);
  return layout(`<div class="manage-heading"><h1>Budget</h1><button class="btn manage-primary" data-action="editBudget">${uiIcon('settings')} Set limits</button></div>
    ${homeMonthSwitcher()}
    <section class="budget-hero" data-month-region="budget-summary"><div class="budget-hero-top"><span>Monthly spending</span>${uiIcon('chart')}</div><strong class="budget-hero-amount expense-text">${money(b.spent)}</strong>
      ${b.total?`<div class="budget-hero-limit"><span>Budget <strong>${money(b.total)}</strong></span><span>${privateAmounts?'••••':Math.round(b.spent/b.total*100)+'%'} used</span></div>${budgetProgress(b.spent,b.total)}<div class="budget-remaining ${!privateAmounts&&remaining<0?'over':''}"><span>${!privateAmounts&&remaining<0?'Over budget':'Remaining'}</span><strong>${money(Math.abs(remaining))}</strong></div>`:`<div class="budget-unset"><span>No monthly limit</span><button class="budget-inline-action" data-action="editBudget">Set a limit ${uiIcon('next')}</button></div>`}
    </section>
    <div class="budget-section-head"><h2>Category spending</h2><button class="account-text-button" data-copy-budget>${uiIcon('history')} Copy previous month</button></div>
    <section class="budget-list" data-month-region="budget-rows">${rows.length?rows.map(r=>{const c=categoryObj(r.categoryId),context=categoryContext(c);return `<div class="budget-list-row"><div class="budget-row-main">${categoryTile(c)}<div class="category-row-text"><strong>${esc(c?.name||'Unknown category')}</strong>${context?`<small>${esc(context)}</small>`:''}</div><div class="budget-row-values"><strong class="expense-text">${money(r.spent)}</strong><small>${r.limit?'of '+money(r.limit):'No limit'}</small></div></div>${r.limit?budgetProgress(r.spent,r.limit):''}</div>`;}).join(''):'<div class="management-empty">No spending or category limits this month.</div>'}</section>
    ${parents.length?`<div class="budget-section-head"><h2>Parent totals</h2><small>Includes subcategories</small></div><section class="budget-list" data-month-region="budget-parents">${parents.map(c=>`<div class="budget-list-row"><div class="budget-row-main">${categoryTile(c)}<div class="category-row-text"><strong>${esc(c.name)}</strong>${categoryContext(c)?`<small>${esc(categoryContext(c))}</small>`:''}</div><strong>${money(categoryRollup(c.id,state.data.categories,spent))}</strong></div></div>`).join('')}</section>`:''}`);
}
function budgetEditor(){
  const saved=findBudget(state.reportYear,state.reportMonth),cats=state.data.categories.filter(c=>c.type==='expense');
  const fieldType=privateAmounts?'password':'number';
  return `<div class="modal-wrap"><div class="modal"><div class="section-title"><h2>Set budget limits</h2><button class="icon-btn" data-action="closeModal" aria-label="Close dialog">✕</button></div><form id="budgetForm"><div class="budget-edit-month">${uiIcon('calendar')} ${esc(MONTHS[state.reportMonth-1])} ${state.reportYear} E.C.${state.reportMonth===12?' + ጳጉሜ':''}</div><div class="field budget-total-field"><label for="budgetTotal">Monthly limit (optional)</label><input id="budgetTotal" type="${fieldType}" inputmode="decimal" min="0" step="0.01" placeholder="0.00" value="${saved?.total||''}"><small>Leave blank to use the sum of category limits.</small></div><h3 class="budget-editor-heading">Category limits</h3><div class="budget-editor-list">${cats.map(c=>`<div class="budget-edit-row">${categoryTile(c)}<label for="limit-${esc(c.id)}" class="category-row-text"><strong>${esc(c.name)}</strong>${categoryContext(c)?`<small>${esc(categoryContext(c))}</small>`:''}</label><div class="budget-edit-input"><input id="limit-${esc(c.id)}" aria-label="Budget for ${categoryIdentity(c)}" data-limit="${esc(c.id)}" type="${fieldType}" inputmode="decimal" min="0" step="0.01" placeholder="—" value="${saved?.limits?.[c.id]||''}"><span>ETB</span></div></div>`).join('')||'<div class="management-empty">Add expense categories to set individual limits.</div>'}</div><div class="form-actions"><button class="btn secondary" type="button" data-action="closeModal">Cancel</button><button class="btn" type="submit">Save budget</button></div></form></div></div>`;
}
function goalRecords(){return state.data.settings.filter(g=>g.id.startsWith('goal_'));}
function goalsCard(){const active=goalRecords().filter(g=>!g.archived);return `<section class="card" style="margin-top:12px"><div class="section-title"><h2> Savings goals</h2><button class="chip" data-page="goals">Manage</button></div>${active.length?active.map(g=>{const p=goalProgress(g);return meter(esc(g.name),p.saved,g.target,"saved");}).join(''):'<div class="empty">No active savings goals.</div>'}</section>`;}
function goals(){
  const all=goalRecords().map(g=>({g,p:goalProgress(g)})),active=all.filter(({g})=>!g.archived),archived=all.filter(({g})=>g.archived);
  const saved=active.reduce((n,{p})=>n+p.saved,0),target=active.reduce((n,{g})=>n+Number(g.target),0),remaining=active.reduce((n,{p})=>n+p.remaining,0);
  function card({g,p}){
    return `<article class="planning-card goal-plan-card">
      <header class="planning-card-head"><span class="planning-icon">${uiIcon('target')}</span><div class="planning-card-title"><h2>${esc(g.name)}</h2>${g.deadline?`<small>${uiIcon('calendar')} ${dateText(g.deadline)}</small>`:''}</div><span class="planning-status ${g.archived?'status-muted':!privateAmounts&&p.complete?'status-good':'status-brand'}">${g.archived?'Archived':!privateAmounts&&p.complete?'Complete':'Active'}</span></header>
      <div class="planning-card-value"><span>Saved toward goal</span><strong>${financialAmount(p.saved)}</strong></div>
      ${planningProgress(p.saved,Number(g.target),'Goal progress')}
      <div class="planning-facts">${planningFact('Target',money(g.target))}${planningFact('Remaining',money(p.remaining))}</div>
      <div class="planning-controls">${g.archived?'':`<button class="btn planning-primary" data-move-goal="${esc(g.id)}">${uiIcon('transfer')} Contribute / withdraw</button>`}<div class="planning-secondary">${planningAction('data-edit-goal',g.id,'edit','Edit')}${planningAction('data-archive-goal',g.id,g.archived?'history':'archive',g.archived?'Reopen':'Archive')}</div></div>
      ${planningHistory('data-goal-history',g.id,`History (${g.movements.length})`)}
    </article>`;
  }
  return layout(`<div class="manage-heading"><h1>Savings goals</h1><button class="btn manage-primary" data-new-goal>${uiIcon('plus')} Add goal</button></div>
    <section class="planning-summary"><div class="planning-summary-head"><span>Saved toward active goals</span><span class="planning-icon">${uiIcon('target')}</span></div><strong class="planning-summary-value">${financialAmount(saved)}</strong><div class="planning-summary-facts">${planningFact('Combined target',money(target))}${planningFact('Remaining',money(remaining))}</div></section>
    <div class="planning-section-head"><h2>Active goals <span class="planning-count">${active.length}</span></h2><button class="account-text-button" data-action="savingsRules">${uiIcon('info')} Savings rules</button></div>
    ${active.length?`<div class="planning-list">${active.map(card).join('')}</div>`:planningEmpty('target','No active savings goals')}
    ${archived.length?`<div class="planning-section-head"><h2>Archived goals</h2><span>${archived.length}</span></div><div class="planning-list">${archived.map(card).join('')}</div>`:''}`);
}
function insightNav(){return `<nav class="insight-nav" aria-label="Insights views"><button class="tab ${state.page==='compare'?'active':''}" data-page="compare">Compare</button><button class="tab ${state.page==='analytics'?'active':''}" data-page="analytics">Trends</button><button class="tab ${state.page==='spending'?'active':''}" data-page="spending">Spending</button></nav>`;}
function more(){
  const groups=[['Financial planning',[['plan','Budgets','chart'],['goals','Savings goals','target'],['recurring','Recurring payments','calendar'],['loans','Loans','cash']]],['Management',[['categories','Categories','tag'],['templates','Transaction templates','entries'],['backup','Backup & recovery','shield'],['settings','Settings','settings']]]];
  return layout(`<div class="manage-heading"><h1>More</h1></div>${groups.map(([heading,items])=>`<div class="planning-section-head"><h2>${heading}</h2></div><section class="management-list">${items.map(([page,title,icon])=>managementRow(icon,title,`data-page="${page}"`)).join('')}</section>`).join('')}`);
}
function pageHTML(){ return ({more,categories,templates:templatesPage,backup:backupPage,dashboard,transactions,loans,compare,accounts,accountHistory,accountManage,transferHistory,reconciliationHistory,settings,plan,goals,recurring,analytics,spending}[state.page]||dashboard)(); }

function dateFields(prefix,d=currentEthiopianDate(),caption='Date (E.C.)'){
  return `<div class="field full form-date">${caption?`<label>${caption}</label>`:''}<div class="form-date-grid"><div class="field"><label for="${prefix}Year">Year</label><input id="${prefix}Year" type="number" inputmode="numeric" value="${d.year}" min="1900" max="2300" required></div><div class="field"><label for="${prefix}Month">Month</label><select id="${prefix}Month">${MONTHS.map((m,i)=>`<option value="${i+1}" ${d.month===i+1?'selected':''}>${m} (${MONTHS_EN[i]})</option>`).join('')}</select></div><div class="field"><label for="${prefix}Day">Day</label><input id="${prefix}Day" type="number" inputmode="numeric" value="${d.day}" min="1" max="30" required></div></div></div>`;
}
function detailViewModal(title,body){
  return `<div class="modal-wrap"><div class="modal detail-view-modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="section-title"><h2>${esc(title)}</h2><button class="icon-btn" data-action="closeModal" aria-label="Close dialog">${uiIcon('close')}</button></div><div class="detail-view-body">${body||'<div class="management-empty">No records yet.</div>'}</div></div></div>`;
}
// Both Home breakdowns use one sheet layout and the exact existing monthly ledger totals.
function flowBreakdownSheet(type,individual=false){
  const title=type==='income'?'Income':'Expense',totals=monthTotals(state.reportYear,state.reportMonth);
  const total=type==='income'?totals.income:totals.expense;
  const tx=totals.tx.filter(t=>t.type===type).sort(newestFirst);
  const grouped=new Map();
  for(const item of tx){
    const seen=new Set();
    for(const s of allocations(item)){
      const g=grouped.get(s.categoryId)||{total:0,count:0};
      g.total+=Number(s.amount);
      if(!seen.has(s.categoryId)){g.count++;seen.add(s.categoryId);}
      grouped.set(s.categoryId,g);
    }
  }
  const categories=[...grouped].sort((a,b)=>b[1].total-a[1].total);
  const month=MONTHS[state.reportMonth-1]+' '+state.reportYear+' E.C.'+(state.reportMonth===12?' + ጳጉሜ':'');
  const entryCount=tx.length+' '+(tx.length===1?'entry':'entries');
  const categoryCount=categories.length+' '+(categories.length===1?'category':'categories');
  const empty=(icon,text)=>`<div class="flow-empty"><span class="flow-heading-icon">${uiIcon(icon)}</span><strong>${text}</strong></div>`;
  const categoryRow=([cid,g])=>{
    const share=total?g.total/total*100:0,bar=Math.max(0,Math.min(100,share));
    return `<div class="flow-category-row">${categoryTile(categoryObj(cid))}<div class="flow-category-main"><strong>${esc(categoryName(cid))}</strong> <small>${g.count} ${g.count===1?'entry':'entries'}${privateAmounts?'':total?' · '+share.toFixed(1)+'%':''}</small>${privateAmounts?'':`<div class="flow-category-meter" aria-hidden="true"><i style="width:${bar}%"></i></div>`}</div><strong class="flow-row-money">${financialAmount(g.total)}</strong></div>`;
  };
  const entryRow=item=>`<article class="flow-entry-row"><div class="flow-entry-main">${entryTile(item)}<div class="flow-entry-copy"><strong>${item.splits?.length?'Split transaction':esc(categoryName(item.categoryId))}</strong><small>${dateText(item.date)} · ${accountLabel(item.accountId)}</small>${item.note?`<small class="flow-note">${esc(item.note)}</small>`:''}</div><strong class="flow-row-money">${financialAmount(item.amount)}</strong></div>${item.splits?.length?`<div class="flow-entry-splits">${allocations(item).map(s=>`<div><span>${categoryLabel(s.categoryId)}</span><strong>${money(s.amount)}</strong></div>`).join('')}</div>`:''}</article>`;
  const heading=individual?title+' entries':title+' breakdown';
  return `<div class="modal-wrap flow-sheet-wrap"><section class="modal flow-sheet flow-${type}" role="dialog" aria-modal="true" aria-labelledby="flowSheetTitle">
    <header class="flow-sheet-header">
      ${individual?`<button class="icon-btn flow-sheet-back" data-action="backToBreakdown" aria-label="Back to breakdown">${uiIcon('back')}</button>`:`<span class="flow-heading-icon">${uiIcon(type==='income'?'down':'up')}</span>`}
      <div class="flow-sheet-heading"><h2 id="flowSheetTitle">${heading}</h2><small>${esc(month)}</small></div>
      <button class="icon-btn flow-sheet-close" data-action="closeModal" aria-label="Close dialog">${uiIcon('close')}</button>
    </header>
    <div class="flow-sheet-body">
      <section class="flow-total-card">
        <div class="flow-total-top"><span>Total ${title.toLowerCase()}</span>${uiIcon(type==='income'?'rise':'fall')}</div>
        <strong class="flow-total-amount">${financialAmount(total)}</strong>
        <div class="flow-total-meta"><span>${entryCount}</span><span>${categoryCount}</span></div>
      </section>
      ${individual?`<div class="flow-section-title"><h3>Entries</h3><small>${entryCount}</small></div>${tx.length?`<div class="flow-entry-list">${tx.map(entryRow).join('')}</div>`:empty('entries','No entries this month')}`:
        `<div class="flow-section-title"><h3>By category</h3></div>
        ${categories.length?`<div class="flow-category-list">${categories.map(categoryRow).join('')}</div>`:empty('chart','No '+title.toLowerCase()+' this month')}
        ${tx.length?`<button class="wallet-nav-row flow-entry-link" data-action="breakdownEntries"><span class="wallet-nav-icon">${uiIcon('entries')}</span><span class="flow-entry-link-copy"><strong>Individual entries</strong> <small>${entryCount}</small></span>${uiIcon('next')}</button>`:''}`}
    </div>
    <footer class="flow-sheet-footer"><button class="btn flow-open-entries" data-open-breakdown-entries="${type}">${uiIcon('entries')} View in Entries ${uiIcon('next')}</button></footer>
  </section></div>`;
}
function modalHTML(){
  const m=state.modal; if(!m) return '';
  if(m.type==='budget')return budgetEditor();
  if(m.type==='entryFilters')return entryFilterModal();
  if(m.type==='entryDetail')return entryDetail([...state.data.transactions,...savingsEntries(state.data.settings)].find(t=>t.id===m.entryId));
  if(m.type==='annualMonths')return detailViewModal('Monthly breakdown',yearTotals(state.reportYear).map(r=>`<div class="account-record"><span class="account-record-text"><strong>${esc(MONTHS[r.month-1])}${r.month===12?' + ጳጉሜ':''}</strong></span><strong class="account-record-amount">${money(r.net)}</strong></div>`).join(''));
  if(m.type==='savingsRules')return detailViewModal('Savings rules','<p>Contributions and withdrawals are not income or expenses. Verify the location of older linked savings before moving them.</p>');
  if(m.type==='loanHistory'){
    const l=state.data.loans.find(x=>x.id===m.loanId);if(!l)return '';
    const repayments=[...(l.repayments||[])].sort(newestFirst);
    return detailViewModal(l.person+' · Repayments',repayments.map(r=>`<div class="ledger-record"><div class="account-record"><span class="account-record-text"><strong>${dateText(r.date)}</strong><small>${accountLabel(r.accountId)}${r.note?' · '+esc(r.note):''}</small></span><strong class="account-record-amount income-text">${money(r.amount)}</strong></div><div class="ledger-record-actions"><button class="account-text-button" data-edit-repayment="${esc(r.id)}" data-loan-id="${esc(l.id)}">${uiIcon('edit')} Edit</button><button class="account-text-button planning-danger" data-delete-repayment="${esc(r.id)}" data-loan-id="${esc(l.id)}">${uiIcon('trash')} Delete</button></div></div>`).join(''));
  }
  if(m.type==='goalHistory'){
    const g=goalRecords().find(x=>x.id===m.goalId);if(!g)return '';
    return detailViewModal(g.name+' · History',g.movements.slice().reverse().map(m=>`<div class="ledger-record"><div class="account-record"><span class="account-record-text"><strong>${dateText(m.date)}</strong><small>${m.accountId?esc(accountName(m.accountId))+' · '+(m.mode==='transfer'?'Transfer: '+esc(accountName(m.savingsAccountId)):m.mode==='reserve'?'Reserved':'Envelope — verify location'):'Legacy: not funded'}</small></span><strong class="account-record-amount">${money(m.amount)}</strong></div><div class="ledger-record-actions"><button class="account-text-button" data-edit-movement="${esc(g.id)}" data-movement-index="${g.movements.indexOf(m)}">${m.accountId?'Edit':'Assign account'}</button><button class="account-text-button" data-delete-movement="${esc(g.id)}" data-movement-index="${g.movements.indexOf(m)}">Delete</button></div></div>`).join(''));
  }
  if(m.type==='recurringHistory'){
    const r=recurringRecords().find(x=>x.id===m.recId);if(!r)return '';
    const paid=state.data.transactions.filter(t=>t.id.startsWith(`tx_${r.id}_`));
    return detailViewModal(r.name+' · History',paid.map(t=>`<div class="account-record"><span class="account-record-text"><strong>${dateText(t.date)}</strong></span><strong class="account-record-amount">${money(t.amount)}</strong></div>`).join('')+r.skipped.map(n=>`<div class="account-record"><span class="account-record-text"><strong>${dateText(recurringDate(r,n))}</strong><small>Skipped</small></span><button class="account-text-button" data-rec-unskip="${esc(r.id)}" data-occurrence="${n}">Reopen</button></div>`).join(''));
  }
  if(m.type==='breakdownEntries'||m.type==='breakdown')return flowBreakdownSheet(m.breakdownType==='income'?'income':'expense',m.type==='breakdownEntries');
  if(m.type==='recurring'||m.type==='recurringPay')return recurringModal(m);
  if(m.type==='goal'||m.type==='goalMove'){
    const g=goalRecords().find(x=>x.id===m.goalId);const move=g?.movements[m.moveIndex];
    return `<div class="modal-wrap"><div class="modal"><div class="section-title"><h2>${m.type==='goalMove'?'Record savings':g?'Edit goal':'New goal'}</h2><button class="icon-btn" data-action="closeModal">Close</button></div>${m.type==='goalMove'?`<form id="goalMoveForm"><div class="field"><label>Action</label><select id="goalDirection"><option value="1" ${move?.amount>0?"selected":""}>Contribution</option><option value="-1" ${move?.amount<0?"selected":""}>Withdrawal</option></select></div><div class="field"><label>Amount (ETB)</label><input id="goalAmount" value="${esc(move?Math.abs(move.amount):'')}" type="${privateAmounts?'password':'number'}" inputmode="decimal" min="0.01" step="0.01" required></div><div class="field"><label>Account (source / withdrawal destination)</label><select id="goalAccount" required><option value="">Select account</option>${state.data.accounts.map(a=>`<option value="${a.id}" ${move?.accountId===a.id?"selected":""}>${esc(a.name)} · ${money(accountBalance(a.id))}</option>`).join('')}</select></div><div class="field"><label>Savings method</label><select id="goalMode"><option value="reserve" ${move?.mode==='reserve'?'selected':''}>Reserve in selected account</option><option value="transfer" ${move?.mode==='transfer'?'selected':''}>Transfer to / from savings account</option><option value="envelope" ${move&&!move.mode||move?.mode==='envelope'?'selected':''}>Separate savings envelope (legacy)</option></select></div><div class="field"><label>Savings account (transfer only)</label><select id="goalSavingsAccount"><option value="">Select savings account</option>${state.data.accounts.map(a=>`<option value="${a.id}" ${move?.savingsAccountId===a.id?'selected':''}>${esc(a.name)}</option>`).join('')}</select></div><div class="form-grid">${dateFields('goalMove',move?.date||currentEthiopianDate())}</div><button class="btn">Save</button></form>`:`<form id="goalForm"><div class="field"><label>Name</label><input id="goalName" required maxlength="100" value="${esc(g?.name||'')}"></div><div class="field"><label>Target (ETB)</label><input id="goalTarget" type="${privateAmounts?'password':'number'}" inputmode="decimal" min="0.01" step="0.01" required value="${esc(g?.target||'')}"></div><label class="goal-deadline"><input type="checkbox" id="goalDeadline" ${g?.deadline?'checked':''}> Set deadline (E.C.)</label><div id="goalDueFields" class="form-grid" ${g?.deadline?'':'hidden'}>${dateFields('goalDue',g?.deadline||currentEthiopianDate())}</div><button class="btn">Save goal</button></form>`}</div></div>`;
  }
  if(m.type==='tx'){
    const v = m.values || {type:'expense',amount:'',categoryId:'',accountId:state.data.accounts[0]?.id||'',note:'',date:currentEthiopianDate()};
    const isEdit = !!m.editId;
    const recentTx=[...state.data.transactions].sort(newestFirst).slice(0,4);
    const recentAmounts=[...new Set(recentTx.map(x=>Number(x.amount)).filter(Boolean))].slice(0,4);
    return `<div class="modal-wrap"><div class="modal tx-modal"><div class="section-title"><h2>${isEdit?'✎ Edit transaction':'➕ Add transaction'}</h2><button class="icon-btn" data-action="closeModal" aria-label="Close dialog">✕</button></div><form id="txForm">
      <div class="tx-type-toggle" role="group" aria-label="Entry type"><button type="button" aria-pressed="${v.type==='expense'}" class="${v.type==='expense'?'active':''}" data-set-tx-type="expense">${uiIcon('up')} Expense</button><button type="button" aria-pressed="${v.type==='income'}" class="${v.type==='income'?'active':''}" data-set-tx-type="income">${uiIcon('down')} Income</button></div>
      <select id="txType" aria-label="Entry type" class="visually-hidden" aria-hidden="true" tabindex="-1"><option value="expense" ${v.type==='expense'?'selected':''}>Expense</option><option value="income" ${v.type==='income'?'selected':''}>Income</option></select>
      <div class="amount-entry"><label for="txAmount">Amount (ETB)</label><input id="txAmount" type="${privateAmounts?'password':'number'}" inputmode="decimal" step="0.01" min="0.01" value="${esc(v.amount||'')}" placeholder="0.00" required></div>
      <div class="tx-quick-row"><div class="tx-quick-heading"><span>Quick amounts</span><button type="button" class="account-text-button" data-action="clearAmount">Clear</button></div><div class="chips amount-chips" role="group" aria-label="Quick amounts">${QUICK_AMOUNTS.map(n=>`<button type="button" class="chip" data-action="addAmount" data-amount="${n}">+${n}</button>`).join('')}${recentAmounts.map(n=>`<button type="button" class="chip recent-amount" data-set-amount="${n}" aria-label="Set amount to ${money(n)}">${money(n)}</button>`).join('')}</div></div>
      <div class="form-grid tx-main-fields"><div class="field"><label>Category</label><select id="txCategory"></select></div><div class="field"><label>Account</label><select id="txAccount">${state.data.accounts.map(a=>`<option value="${a.id}" ${v.accountId===a.id?'selected':''}>${esc(accEmoji(a))} ${esc(a.name)}</option>`).join('')}</select></div></div>
      <div class="field tx-note-field"><label for="txNote">Note <span class="muted">(optional)</span></label><textarea id="txNote" rows="1" placeholder="Add a note">${esc(v.note||'')}</textarea></div>
      <div class="tx-date-block"><div class="tx-date-head"><label>Date (E.C.)</label><button type="button" class="account-text-button" data-action="txToday">Today</button></div><div class="form-grid tx-date-grid">${dateFields('tx',v.date,'')}</div></div>
      <button type="button" class="tx-extra-toggle" data-tx-extras aria-controls="txExtras" aria-expanded="${!!(v.tags?.length||v.splits?.length)}">${uiIcon('plus')}<span>${v.tags?.length||v.splits?.length?'Hide additional options':'Tags, split & recent entries'}</span></button>
      <div id="txExtras" class="tx-extras" ${v.tags?.length||v.splits?.length?'':'hidden'}>
        <div class="field"><label>Tags (comma separated)</label><input id="txTags" value="${esc((v.tags||[]).join(', '))}" placeholder="e.g. work, essential"></div>
        <div class="split-editor"><div class="split-start"><div><strong>Split transaction</strong></div><button type="button" class="account-text-button" id="startSplit">${uiIcon('plus')} Split</button></div><div id="splitPanel" hidden><p class="muted">At least two allocations must add up to the amount.</p><div id="splitRows"></div><div class="split-actions"><button type="button" class="account-text-button" id="addSplit">${uiIcon('plus')} Allocation</button><button type="button" class="account-text-button" id="clearSplit">Remove split</button></div></div></div>
        ${!isEdit&&recentTx.length?`<div class="field recent-repeat"><label>Repeat a recent entry</label><div class="chips">${recentTx.map(tx=>`<button type="button" class="chip" data-repeat-recent="${esc(tx.id)}">${categoryLabel(tx.categoryId)} · ${money(tx.amount)}</button>`).join('')}</div></div>`:''}
      </div>
      <div class="form-actions sticky-actions"><button type="button" class="btn secondary" data-action="closeModal">Cancel</button><button class="btn" type="submit">${isEdit?'Save changes':'Save transaction'}</button></div>
    </form></div></div>`;
  }
  if(m.type==='loan'){ const l=m.loanId?state.data.loans.find(x=>x.id===m.loanId):null; const paid=l?loanPaid(l):0; return `<div class="modal-wrap"><div class="modal"><div class="section-title"><h2>${l?'✎ Edit loan':'🤝 New loan'}</h2><button class="icon-btn" data-action="closeModal" aria-label="Close dialog">✕</button></div><form id="loanForm">${l&&paid?`<div class="notice">Already repaid: <strong>${money(paid)}</strong>. The loan amount cannot be reduced below this.</div>`:''}<div class="form-grid" style="margin-top:${l&&paid?'12px':'0'}"><div class="field"><label>Person</label><input id="loanPerson" value="${l?esc(l.person):''}" required></div><div class="field"><label>Amount loaned (ETB)</label><input id="loanAmount" type="${privateAmounts?'password':'number'}" step="0.01" min="${Math.max(0.01,paid)}" value="${esc(l?l.amount:'')}" required></div><div class="field"><label>Paid from</label><select id="loanAccount">${state.data.accounts.map(a=>`<option value="${a.id}" ${l?.accountId===a.id?'selected':''}>${esc(accEmoji(a))} ${esc(a.name)}</option>`).join('')}</select></div>${dateFields('loan',l?.date||currentEthiopianDate())}<div class="field full"><label>Note</label><textarea id="loanNote">${l?esc(l.note||''):''}</textarea></div></div><div class="form-actions"><button type="button" class="btn secondary" data-action="closeModal">Cancel</button><button class="btn">${l?'Save changes':'Save loan'}</button></div></form></div></div>`; }
  if(m.type==='repay') { const l=state.data.loans.find(x=>x.id===m.loanId); const r=m.repaymentId?(l.repayments||[]).find(x=>x.id===m.repaymentId):null; const maxAmount=loanOutstanding(l)+(r?Number(r.amount):0); return `<div class="modal-wrap"><div class="modal"><div class="section-title"><h2>${r?'✎ Edit repayment':`💵 Repayment from ${esc(l.person)}`}</h2><button class="icon-btn" data-action="closeModal" aria-label="Close dialog">✕</button></div><form id="repayForm"><div class="notice">Available principal: <strong>${money(maxAmount)}</strong>. Principal repayments are not counted as income.</div><div class="form-grid" style="margin-top:12px"><div class="field"><label>Principal returned (ETB)</label><input id="repayAmount" type="${privateAmounts?'password':'number'}" step="0.01" min="0.01" max="${maxAmount}" value="${esc(r?r.amount:'')}" required></div><div class="field"><label>Received into</label><select id="repayAccount">${state.data.accounts.map(a=>`<option value="${a.id}" ${r?.accountId===a.id?'selected':''}>${esc(accEmoji(a))} ${esc(a.name)}</option>`).join('')}</select></div>${dateFields('repay',r?.date||currentEthiopianDate())}<div class="field full"><label>Note</label><textarea id="repayNote">${r?esc(r.note||''):''}</textarea></div></div><div class="form-actions"><button type="button" class="btn secondary" data-action="closeModal">Cancel</button><button class="btn">${r?'Save changes':'Save repayment'}</button></div></form></div></div>`; }
  if(m.type==='reconcile'){ const bal=toCents(accountBalance(m.accountId)); return `<div class="modal-wrap"><div class="modal"><div class="section-title"><h2>⚖️ Reconcile ${accountLabel(m.accountId)}</h2><button class="icon-btn" data-action="closeModal" aria-label="Close dialog">✕</button></div><form id="reconcileForm"><div class="notice">BirrTrack balance: <strong>${money(bal)}</strong>. A difference is saved as a dated adjustment, not as income or expense.</div><div class="form-grid" style="margin-top:12px"><div class="field full"><label>Actual balance (ETB)</label><input id="recActual" type="${privateAmounts?'password':'number'}" inputmode="decimal" step="0.01" data-calculated="${bal}" required></div><div class="field full"><div id="recDiff" class="muted" aria-live="polite">Enter the balance your bank or wallet shows.</div></div><div class="field full"><label>Note</label><textarea id="recNote"></textarea></div></div><div class="form-actions"><button type="button" class="btn secondary" data-action="closeModal">Cancel</button><button class="btn">Save</button></div></form></div></div>`; }
  if(m.type==='account'){ const a=m.accountId?state.data.accounts.find(x=>x.id===m.accountId):null; return `<div class="modal-wrap"><div class="modal"><div class="section-title"><h2>${a?'✎ Edit':'➕ Add'} account</h2><button class="icon-btn" data-action="closeModal" aria-label="Close dialog">✕</button></div><form id="accountForm"><div class="form-grid"><div class="field"><label>Name</label><input id="accName" value="${a?esc(a.name):''}" required></div><div class="field"><label>Type</label><select id="accType">${['Checking','Savings','Wallet','Cash','Other'].map(x=>`<option ${a?.type===x?'selected':''}>${x}</option>`).join('')}</select></div><div class="field full"><label>Opening balance (ETB)</label><input id="accOpening" type="${privateAmounts?'password':'number'}" step="0.01" value="${esc(a?.openingBalance||0)}"></div><div class="field full"><label>Emoji</label><input id="accEmojiInput" value="${a?esc(a.emoji||''):''}" maxlength="4" placeholder="🏦"></div><div class="field full"><div class="chips">${ACCOUNT_EMOJI_PICKS.map(e=>`<button type="button" class="chip" data-action="pickEmoji" data-emoji="${e}" data-target="accEmojiInput">${e}</button>`).join('')}</div></div></div><div class="form-actions"><button type="button" class="btn secondary" data-action="closeModal">Cancel</button><button class="btn">Save</button></div></form></div></div>`; }
  if(m.type==='transfer'){ const t=m.transferId?state.data.transfers.find(x=>x.id===m.transferId):null; return `<div class="modal-wrap"><div class="modal"><div class="section-title"><h2>${t?'✎ Edit transfer':'⇄ Transfer between accounts'}</h2><button class="icon-btn" data-action="closeModal" aria-label="Close dialog">✕</button></div><form id="transferForm"><div class="form-grid"><div class="field"><label>From</label><select id="trFrom">${state.data.accounts.map(a=>`<option value="${a.id}" ${(t?.fromAccountId||m.fromAccountId)===a.id?'selected':''}>${esc(accEmoji(a))} ${esc(a.name)}</option>`).join('')}</select></div><div class="field"><label>To</label><select id="trTo">${state.data.accounts.map(a=>`<option value="${a.id}" ${(t?.toAccountId||state.data.accounts.find(x=>x.id!==(m.fromAccountId||state.data.accounts[0]?.id))?.id)===a.id?'selected':''}>${esc(accEmoji(a))} ${esc(a.name)}</option>`).join('')}</select></div><div class="field"><label>Amount (ETB)</label><input id="trAmount" type="${privateAmounts?'password':'number'}" step="0.01" min="0.01" value="${esc(t?t.amount:'')}" required></div>${dateFields('tr',t?.date||currentEthiopianDate())}<div class="field full"><label>Note</label><textarea id="trNote">${t?esc(t.note||''):''}</textarea></div></div><div class="form-actions"><button type="button" class="btn secondary" data-action="closeModal">Cancel</button><button class="btn">${t?'Save changes':'Transfer'}</button></div></form></div></div>`; }
  if(m.type==='category'){ const c=m.categoryId?state.data.categories.find(x=>x.id===m.categoryId):null; return `<div class="modal-wrap"><div class="modal"><div class="section-title"><h2>${c?'✎ Edit':'➕ Add'} category</h2><button class="icon-btn" data-action="closeModal" aria-label="Close dialog">✕</button></div><form id="categoryForm"><div class="form-grid"><div class="field"><label>Name</label><input id="catName" value="${c?esc(c.name):''}" required></div><div class="field"><label>Type</label><select id="catType" ${c?'disabled':''}><option value="expense" ${(c?.type||m.categoryType||categoryTab)!=='income'?'selected':''}>💸 Expense</option><option value="income" ${(c?.type||m.categoryType||categoryTab)==='income'?'selected':''}>💰 Income</option></select></div><div class="field full"><label>Parent category (optional)</label><select id="catParent"><option value="">None</option>${state.data.categories.filter(x=>x.id!==c?.id).map(x=>`<option data-category-type="${x.type}" value="${x.id}" ${c?.parentId===x.id?'selected':''}>${esc(categoryPath(x.id,state.data.categories))}</option>`).join('')}</select></div><div class="field full"><label>Group (expense categories, optional)</label><input id="catGroup" list="groupList" value="${esc(c?.group||'')}"><datalist id="groupList">${GROUPS.map(g=>`<option value="${g}">`).join('')}</datalist></div><div class="field full"><label>Emoji</label><input id="catEmojiInput" value="${c?esc(c.emoji||''):''}" maxlength="4" placeholder="🏷️"></div><div class="field full"><div class="chips">${CATEGORY_EMOJI_PICKS.map(e=>`<button type="button" class="chip" data-action="pickEmoji" data-emoji="${e}" data-target="catEmojiInput">${e}</button>`).join('')}</div></div></div><div class="form-actions"><button type="button" class="btn secondary" data-action="closeModal">Cancel</button><button class="btn">Save</button></div></form></div></div>`; }
  if(m.type==='template'){ const t=m.templateId?state.data.templates.find(x=>x.id===m.templateId):null; return `<div class="modal-wrap"><div class="modal"><div class="section-title"><h2>${t?'✎ Edit':'➕ Add'} template</h2><button class="icon-btn" data-action="closeModal" aria-label="Close dialog">✕</button></div><form id="templateForm"><div class="form-grid"><div class="field full"><label>Label</label><input id="tplLabel" value="${t?esc(t.label):''}" placeholder="e.g. Salary, Rent" required></div><div class="field"><label>Type</label><select id="tplType"><option value="expense" ${t?.type!=='income'?'selected':''}>💸 Expense</option><option value="income" ${t?.type==='income'?'selected':''}>💰 Income</option></select></div><div class="field"><label>Amount (optional)</label><input id="tplAmount" type="${privateAmounts?'password':'number'}" step="0.01" min="0" value="${esc(t&&t.amount?t.amount:'')}" placeholder="Fill in when logging"></div><div class="field"><label>Category</label><select id="tplCategory"></select></div><div class="field"><label>Account</label><select id="tplAccount">${state.data.accounts.map(a=>`<option value="${a.id}" ${t?.accountId===a.id?'selected':''}>${esc(accEmoji(a))} ${esc(a.name)}</option>`).join('')}</select></div><div class="field full"><label>Note (optional)</label><textarea id="tplNote">${t?esc(t.note||''):''}</textarea></div></div><div class="form-actions"><button type="button" class="btn secondary" data-action="closeModal">Cancel</button><button class="btn">Save</button></div></form></div></div>`; }
  if(m.type==='importPreview')return `<div class="modal-wrap"><div class="modal detail-view-modal backup-preview" role="dialog" aria-modal="true" aria-label="Restore backup"><div class="section-title"><h2>Restore backup</h2><button class="icon-btn" data-action="closeModal" aria-label="Close dialog">${uiIcon('close')}</button></div><div class="backup-warning"><span class="planning-icon">${uiIcon('info')}</span><div><strong>This replaces all local records.</strong><p>A recovery snapshot will be created. Export a separate backup first if needed.</p></div></div><section class="management-list backup-preview-counts">${[['Entries','transactions'],['Loans','loans'],['Accounts','accounts'],['Transfers','transfers'],['Categories','categories']].map(([label,key])=>`<div class="management-info-row"><span>${label}</span><strong>${m.payload.data[key]?.length||0}</strong></div>`).join('')}</section><div class="backup-preview-actions"><button class="btn secondary" data-action="exportBackup">${uiIcon('download')} Export current</button><button class="btn danger" data-action="confirmImport">Restore backup</button></div></div></div>`;
  return '';
}

// Keep financial fields and submit handlers intact; give every entry form the same sheet layout.
function enhanceFormSheets(){
  const modal=document.querySelector('.modal'),form=modal?.querySelector('form');
  if(!form)return;
  modal.classList.add('form-sheet');form.classList.add('sheet-form');
  const head=modal.querySelector('.section-title'),title=head.querySelector('h2'),close=head.querySelector('[data-action=closeModal]');
  const icon=({entryFilterForm:'settings',txForm:'entries',accountForm:'wallet',transferForm:'transfer',categoryForm:'tag',templateForm:'entries',budgetForm:'chart',goalForm:'target',goalMoveForm:'target',loanForm:'cash',repayForm:'cash',reconcileForm:'reconcile',recurringForm:'calendar'})[form.id]||'entries';
  title.textContent=title.textContent.replace(/^[^\p{L}\p{N}]+/u,'');title.id='sheetTitle';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-labelledby',title.id);
  const titleGroup=document.createElement('div');titleGroup.className='sheet-title';titleGroup.innerHTML=`<span class="sheet-title-icon">${uiIcon(icon)}</span>`;titleGroup.append(title);head.prepend(titleGroup);head.classList.add('sheet-header');
  close.innerHTML=uiIcon('close');close.setAttribute('aria-label','Close dialog');close.type='button';
  form.querySelectorAll('.field').forEach(f=>{const label=f.querySelector(':scope > label:not([for])'),control=f.querySelector(':scope > input[id],:scope > select[id],:scope > textarea[id]');if(label&&control)label.htmlFor=control.id;});
  const footer=form.querySelector('.form-actions')||document.createElement('div');
  if(!footer.parentNode){const submit=form.lastElementChild;footer.append(submit);const cancel=document.createElement('button');cancel.type='button';cancel.className='btn secondary';cancel.dataset.action='closeModal';cancel.textContent='Cancel';footer.prepend(cancel);}
  footer.className='sheet-form-footer';footer.querySelectorAll('button').forEach(b=>{if(!b.hasAttribute('type'))b.type=b.dataset.action?'button':'submit';});
  footer.remove();const body=document.createElement('div');body.className='sheet-form-body';body.append(...form.childNodes);form.append(body,footer);
  const amountIds=['txAmount','loanAmount','repayAmount','recActual','accOpening','trAmount','tplAmount','goalTarget','goalAmount','recAmount','budgetTotal'];
  for(const id of amountIds){const input=form.querySelector('#'+id);if(!input)continue;const field=input.parentElement,label=field.querySelector('label');if(label){label.htmlFor=id;label.textContent=label.textContent.replace(/\s*\(ETB\)/,'');}field.classList.add('money-field','full');const wrapper=document.createElement('div');wrapper.className='form-money-control';input.before(wrapper);wrapper.append(input);input.inputMode='decimal';const unit=document.createElement('span');unit.textContent='ETB';wrapper.append(unit);}
  const amountFields=()=>[...form.querySelectorAll('input')].filter(i=>amountIds.includes(i.id)||i.matches('[data-limit],.split-row input'));
  function setAmountPrivacy(mask){
    form.dataset.amountsMasked=String(mask);
    for(const input of amountFields()){input.type=mask?'password':'number';input.inputMode='decimal';input.autocomplete='off';}
    form.querySelectorAll('[data-set-amount]').forEach(button=>{
      const amount=Number(button.dataset.setAmount);button.textContent=mask?'•••••• ETB':Number(amount).toLocaleString(undefined,{maximumFractionDigits:2})+' ETB';
      button.setAttribute('aria-label',mask?'Recent amount hidden':'Set amount to '+button.textContent);
    });
  }
  if(amountFields().length){
    setAmountPrivacy(privateAmounts);
    if(privateAmounts){
      const eye=document.createElement('button');eye.type='button';eye.className='icon-btn sheet-eye';eye.setAttribute('aria-label','Show amounts in form');eye.innerHTML=uiIcon('off');
      eye.onclick=()=>{const mask=form.dataset.amountsMasked!=='true';setAmountPrivacy(mask);eye.setAttribute('aria-label',mask?'Show amounts in form':'Hide amounts in form');eye.innerHTML=uiIcon(mask?'off':'eye');};head.insertBefore(eye,close);
    }
    form.addEventListener('submit',event=>{
      for(const input of amountFields()){
        if(input.disabled||(!input.required&&!input.value.trim()))continue;
        const min=input.min===''?-Infinity:Number(input.min),max=input.max===''?Infinity:Number(input.max);
        if(!validMoney(input.value,{min,max})){
          event.preventDefault();event.stopImmediatePropagation();
          const extras=form.querySelector('#txExtras');if(extras?.contains(input)&&extras.hidden)form.querySelector('[data-tx-extras]')?.click();
          tell('Enter a valid amount within the allowed limits, using at most two decimal places.');return;
        }
      }
    },true);
  }
  for(const id of ['catType','tplType','recType','goalDirection']){const select=form.querySelector('#'+id);if(!select)continue;const field=select.closest('.field');field.classList.add('full');const group=document.createElement('div');group.className='sheet-choice';group.setAttribute('role','group');group.setAttribute('aria-label',field.querySelector('label')?.textContent||'Type');select.hidden=true;const update=()=>{group.querySelectorAll('button').forEach(b=>{const active=b.dataset.value===select.value;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active);});};for(const o of select.options){const b=document.createElement('button');b.type='button';b.dataset.value=o.value;b.textContent=o.textContent.trim().replace(/^[^\p{L}\p{N}]+/u,'');b.disabled=select.disabled;b.onclick=()=>{select.value=o.value;update();select.dispatchEvent(new Event('change',{bubbles:true}));};group.append(b);}select.after(group);update();}
  for(const input of form.querySelectorAll('#accEmojiInput,#catEmojiInput')){const buttons=[...form.querySelectorAll('[data-target="'+input.id+'"]')];if(!buttons.length)continue;buttons[0].parentElement.classList.add('emoji-grid');const update=()=>buttons.forEach(b=>{const active=b.dataset.emoji===input.value;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active);b.setAttribute('aria-label','Choose '+b.dataset.emoji);});input.addEventListener('input',update);update();}
}
function addSplitRow(s={}){
  const host=document.querySelector('#splitRows');if(!host)return;
  const row=document.createElement('div');row.className='split-row form-grid';
  const type=document.querySelector('#txType').value;
  row.innerHTML=`<select aria-label="Allocation category">${state.data.categories.filter(c=>c.type===type).map(c=>`<option value="${c.id}">${esc(categoryPath(c.id,state.data.categories))}</option>`).join('')}</select><input aria-label="Allocation amount" type="number" min="0.01" step="0.01" required placeholder="ETB"><button type="button" class="chip">Remove</button>`;
  if(s.categoryId)row.querySelector('select').value=s.categoryId;
  row.querySelector('input').value=s.amount??'';const input=row.querySelector('input');input.type=host.closest('form')?.dataset.amountsMasked==='true'?'password':'number';input.inputMode='decimal';input.autocomplete='off';row.querySelector('button').onclick=()=>{row.remove();syncSplitEditor();};host.append(row);syncSplitEditor();
}
function syncSplitEditor(){const host=document.querySelector('#splitRows'),panel=document.querySelector('#splitPanel'),start=document.querySelector('#startSplit');if(!host||!panel)return;panel.hidden=!host.children.length;if(start)start.hidden=!!host.children.length;}
function syncCategorySelect(){
  const type=document.querySelector('#txType')?.value||'expense'; const sel=document.querySelector('#txCategory'); if(!sel)return;
  const opts=state.data.categories.filter(c=>c.type===type);
  sel.innerHTML=opts.map(c=>`<option value="${c.id}">${esc(catEmoji(c))} ${esc(categoryPath(c.id,state.data.categories))}</option>`).join('');
  document.querySelectorAll('#splitRows select').forEach(s=>{const old=s.value;s.innerHTML=sel.innerHTML;s.value=old;});
  const desired=state.modal?.values?.categoryId;
  if(desired && opts.some(c=>c.id===desired)) sel.value=desired;
}
function syncTemplateCategorySelect(){
  const type=document.querySelector('#tplType')?.value||'expense'; const sel=document.querySelector('#tplCategory'); if(!sel)return;
  const opts=state.data.categories.filter(c=>c.type===type);
  const existing=state.modal?.templateId?state.data.templates.find(x=>x.id===state.modal.templateId)?.categoryId:null;
  sel.innerHTML=opts.map(c=>`<option value="${c.id}">${esc(catEmoji(c))} ${esc(categoryPath(c.id,state.data.categories))}</option>`).join('');
  if(existing && opts.some(c=>c.id===existing)) sel.value=existing;
}
function readDate(prefix){ const year=Number(document.querySelector(`#${prefix}Year`).value), month=Number(document.querySelector(`#${prefix}Month`).value), day=Number(document.querySelector(`#${prefix}Day`).value); if(day<1||day>daysInEthMonth(year,month)) throw new Error(`That month has ${daysInEthMonth(year,month)} days.`); return {year,month,day}; }

function download(name,text,type='application/json'){ const blob=new Blob([text],{type}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000); }
async function exportBackup(){
  const d=currentEthiopianDate(); const data=await readLedger();
  if(!data.adjustments.length) delete data.adjustments;
  const payload={backupVersion:6,calendar:'ethiopian',createdAt:new Date().toISOString(),ethiopianCreatedDate:d,data}; download(`birrtrack-backup-${d.year}-${String(d.month).padStart(2,'0')}-${String(d.day).padStart(2,'0')}.json`,JSON.stringify(payload,null,2));
}
function exportCSV(){
  const rows=[['Date (E.C.)','Type','Category','Account','Amount ETB','Note','Tags','Allocations'],...[...state.data.transactions,...savingsEntries(state.data.settings)].sort(SORTS.oldest[1]).map(t=>[`${t.date.year}-${String(t.date.month).padStart(2,'0')}-${String(t.date.day).padStart(2,'0')}`,t.type,categoryName(t.categoryId),accountName(t.accountId),t.amount,t.note||'',(t.tags||[]).join(', '),allocations(t).map(s=>categoryName(s.categoryId)+': '+s.amount).join('; ')])];
  const csv=rows.map(r=>r.map(csvCell).join(',')).join('\n'); download('birrtrack-transactions.csv','\uFEFF'+csv,'text/csv;charset=utf-8');
}

function bindTxRowActions(){
  document.querySelectorAll('[data-clear-entry-filters]').forEach(b=>b.onclick=()=>{state.txFilter={...state.txFilter,sort:'newest',q:'',type:'all',accountId:'all',categoryId:'all'};render();});

  document.querySelectorAll('[data-turn]').forEach(b=>b.onclick=()=>{
    listPage+=Number(b.dataset.turn);
    refreshTxList();
    const pager=document.querySelector('.tx-pager');
    (pager.querySelector('[data-turn="'+b.dataset.turn+'"]:enabled')||pager.querySelector('button:enabled')).focus({preventScroll:true});
    pager.scrollIntoView({block:'start'});
  });
  document.querySelectorAll('[data-entry-detail]').forEach(b=>b.onclick=()=>{state.modal={type:'entryDetail',entryId:b.dataset.entryDetail};render();});
  document.querySelectorAll('[data-delete-tx]').forEach(b=>b.onclick=async()=>{ if(await ask('Delete this transaction?')){ await removeWithUndo('transactions',b.dataset.deleteTx,'Transaction deleted'); } });
  document.querySelectorAll('[data-edit-tx]').forEach(b=>b.onclick=()=>{ const tx=state.data.transactions.find(t=>t.id===b.dataset.editTx); if(!tx)return; state.modal={type:'tx', editId:tx.id, values:{...tx,type:tx.type,amount:tx.amount,categoryId:tx.categoryId,accountId:tx.accountId,note:tx.note||'',date:tx.date}}; render(); });
  document.querySelectorAll('[data-duplicate-tx]').forEach(b=>b.onclick=()=>{ const tx=state.data.transactions.find(t=>t.id===b.dataset.duplicateTx); if(!tx)return; state.modal={type:'tx', values:{...tx,type:tx.type,amount:tx.amount,categoryId:tx.categoryId,accountId:tx.accountId,note:tx.note||'',date:currentEthiopianDate()}}; render(); });
}
function refreshTxList(){ cancelMonthTransition(); const c=document.querySelector('#txListContainer'); if(!c) return; c.innerHTML=txListHTML(); bindTxRowActions(); }

let ringFrame=0;
const RING_DURATION=1600;
function ringStyle(el){
  const {strokeDasharray,strokeDashoffset,opacity,stroke,strokeWidth}=getComputedStyle(el);
  return {strokeDasharray,strokeDashoffset,opacity,stroke,strokeWidth};
}
function animateRing(previous,oldValue){
  const svg=document.querySelector('.spend-ring svg');
  if(!svg||privateAmounts||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const duration=RING_DURATION,opts={duration,easing:'cubic-bezier(.42,0,.58,1)'};
  for(const el of [...svg.querySelectorAll('circle[data-spend-pick]')]){
    const key=el.dataset.spendPick, from=previous.get(key),target=ringStyle(el);
    previous.delete(key);
    const initial=from?.style||{...target,strokeDasharray:'0px, 100px',opacity:'0'};
    if(Object.keys(target).some(k=>initial[k]!==target[k]))el.animate([initial,target],opts);
  }
  for(const [key,{node,style}] of previous){
    if(Number(style.opacity)<=0.001)continue;
    node.removeAttribute('data-spend-pick');node.dataset.spendGhost=key;
    node.removeAttribute('tabindex');node.removeAttribute('role');node.removeAttribute('aria-label');
    node.setAttribute('aria-hidden','true');node.style.pointerEvents='none';
    svg.prepend(node);
    node.animate([style,{...style,strokeDasharray:'0px, 100px',opacity:'0'}],opts).onfinish=()=>node.remove();
  }
  const el=document.querySelector('[data-ring-value]');
  if(!el||oldValue===null)return;
  const target=Number(el.dataset.ringValue);
  if(oldValue===target)return;
  const start=performance.now();
  function tick(now){
    if(privateAmounts||!el.isConnected)return;
    const p=Math.min(1,Math.max(0,(now-start)/duration));
    const eased=p*p*(3-2*p);
    const value=oldValue+(target-oldValue)*eased;
    el.dataset.displayed=value;
    el.textContent=money(value);
    if(p<1)ringFrame=requestAnimationFrame(tick);
  }
  tick(start);
}
// Approved Option B — Draw & Tuck. Every face is a full, rigid card.
// At rest the back cards overlap; during selection the same faces travel
// from their old slots to their new slots along a shallow curved path.
const WALLET_DURATION=1350;
const walletMotions=new WeakMap();
function walletSmooth(t){return t*t*(3-2*t);}
function walletPose(from,to,t,isIncoming,isOutgoing){
  const e=walletSmooth(t),arc=Math.sin(Math.PI*e);
  const mix=(a,b)=>a+(b-a)*e;
  const x=mix(from.x,to.x)+(isIncoming?12:isOutgoing?-6:0)*arc;
  const y=mix(from.y,to.y);
  return {x,y,rotation:mix(from.rotation,to.rotation)+(isIncoming?1.8:isOutgoing?-1:0)*arc,
    open:mix(from.open,to.open),z:mix(from.z,to.z)+(isIncoming?.65*arc:0)};
}
function walletSnapshot(main){
  const stack=main.querySelector('.wallet-stack'),cards=new Map();
  if(!stack)return cards;
  const moving=walletMotions.get(stack),base=stack.getBoundingClientRect(),viewport=main.getBoundingClientRect();
  const els=[...stack.querySelectorAll('[data-wallet-id]')];
  const step=Number.parseFloat(getComputedStyle(stack).getPropertyValue('--wallet-step'))||53;
  for(const el of els){
    const front=el.classList.contains('wallet-front'),r=el.getBoundingClientRect();
    const pose=moving?.poses.get(el.dataset.walletId);
    const rail=el.closest('.wallet-scroll-stack'),clip=rail?.getBoundingClientRect()||base;
    const x=pose?pose.x:r.left-base.left,y=pose?pose.y:r.top-base.top;
    const top=base.top+y,visible=pose?true:top+(front?r.height:step)>Math.max(viewport.top,clip.top)&&top<Math.min(viewport.bottom,clip.bottom);
    cards.set(el.dataset.walletId,{el,front,visible,x,y,rotation:pose?.rotation||0,open:pose?.open??(front?1:0),z:pose?.z??y/step,width:pose?.width??r.width,height:pose?.height??r.height});
  }
  return cards;
}
function animateWalletSelection(main,previous){
  const stack=main.querySelector('.wallet-stack');
  if(!stack||!previous.size||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const targets=walletSnapshot(main);
  const incoming=[...targets.entries()].find(([,v])=>v.front)?.[0];
  const outgoing=[...previous.entries()].find(([,v])=>v.front)?.[0];
  if(!incoming||incoming===outgoing)return;
  const layer=document.createElement('div');
  layer.className='wallet-motion-layer';
  const moving={poses:new Map(),frame:0,items:[],finish:null};
  walletMotions.set(stack,moving);
  for(const [id,to] of targets){
    const from=previous.get(id);
    if(!from||(!from.visible&&!to.visible))continue;
    const el=to.el,slot=document.createElement('div');
    slot.className='wallet-motion-slot'+(to.front?' wallet-motion-front-slot':'');
    slot.style.height=to.height+'px';
    const compact=el.querySelector('.wallet-compact'),peekArt=el.querySelector('.wallet-peek-art');
    const face=[...el.children].filter(c=>c.classList.contains('art-wallet-head')||c.classList.contains('art-wallet-value')||c.classList.contains('wallet-reserved'));
    el.replaceWith(slot);
    layer.append(el);
    el.classList.add('wallet-motion-card');
    el.style.width=to.width+'px';el.style.height=to.height+'px';
    const item={id,el,slot,compact,peekArt,face,from,to};
    moving.items.push(item);
  }
  if(!moving.items.length){walletMotions.delete(stack);return;}
  stack.append(layer);
  const rail=stack.querySelector('.wallet-scroll-stack');
  let begin=null,done=false;
  function finish(){
    if(done)return;done=true;cancelAnimationFrame(moving.frame);
    const focus=moving.items.find(item=>item.el===document.activeElement)?.el;
    for(const {el,slot,compact,peekArt,face} of moving.items){
      el.classList.remove('wallet-motion-card');
      for(const k of ['width','height','transform','zIndex'])el.style[k]='';
      if(compact)compact.style.opacity='';
      if(peekArt)peekArt.style.opacity='';
      for(const part of face)part.style.opacity='';
      slot.replaceWith(el);
    }
    layer.remove();walletMotions.delete(stack);
    rail?.removeEventListener('scroll',finish);
    window.removeEventListener('resize',finish);
    if(focus&&stack.isConnected)focus.focus({preventScroll:true});
  }
  moving.finish=finish;
  function paint(t){
    for(const item of moving.items){
      const {id,el,compact,peekArt,face,from,to}=item;
      const pose=walletPose(from,to,t,id===incoming,id===outgoing);
      pose.width=to.width;pose.height=to.height;
      moving.poses.set(id,pose);
      el.style.transform=`translate3d(${pose.x.toFixed(3)}px,${pose.y.toFixed(3)}px,0) rotate(${pose.rotation.toFixed(3)}deg)`;
      if(compact)compact.style.opacity=1-pose.open;
      if(peekArt)peekArt.style.opacity=1-pose.open;
      for(const part of face)part.style.opacity=pose.open;
    }
    [...moving.items].sort((a,b)=>moving.poses.get(a.id).z-moving.poses.get(b.id).z)
      .forEach((item,i)=>item.el.style.zIndex=String(i+1));
  }
  paint(0);
  function tick(now){
    if(!stack.isConnected){finish();return;}
    if(begin===null)begin=now;
    const t=Math.min(1,(now-begin)/WALLET_DURATION);
    paint(t);
    if(t<1)moving.frame=requestAnimationFrame(tick);else finish();
  }
  rail?.addEventListener('scroll',finish,{once:true,passive:true});
  window.addEventListener('resize',finish,{once:true});
  moving.frame=requestAnimationFrame(tick);
}

let renderId=0,returnFocus=null,monthTransition=null;
const MONTH_DURATION=820;
function cancelMonthTransition(){
  const active=monthTransition;
  monthTransition=null;
  active?.skipTransition();
  document.documentElement.classList.remove('month-transition');
}
// Only month-dependent content crossfades; controls and scroll position stay put.
// Each new interaction cancels the previous snapshot, so fast taps never queue
// animations or expose a stale snapshot when amounts are hidden.
async function render({monthChange=false,walletChange=false}={}){
  const id=++renderId;
  cancelMonthTransition();
  if(state.modal&&!document.querySelector('.modal')){
    const active=document.activeElement;
    returnFocus=active?.matches('button')?{text:active.textContent,action:active.dataset.action,attrs:JSON.stringify(active.dataset)}:null;
  }
  // Selecting a wallet changes only the view; do not delay the first frame
  // with an unrelated IndexedDB read.
  if(!walletChange)await load();
  if(id!==renderId)return;
  const samePage=document.querySelector('main')?.dataset.currentPage===state.page;
  const crossfade=monthChange&&samePage&&!state.modal&&state.page!=='spending'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(crossfade&&typeof document.startViewTransition==='function'){
    document.documentElement.classList.add('month-transition');
    let transition;
    try{
      transition=document.startViewTransition(()=>{if(id===renderId)renderDOM({monthChange,walletChange});});
    }catch(_){
      document.documentElement.classList.remove('month-transition');
    }
    if(transition){
      monthTransition=transition;
      const done=()=>{if(monthTransition===transition){monthTransition=null;document.documentElement.classList.remove('month-transition');}};
      transition.ready.catch(()=>{}); // A skipped transition is normal during rapid switching.
      transition.finished.then(done,done);
      await transition.updateCallbackDone;
      return;
    }
  }
  renderDOM({monthChange,walletChange});
  if(crossfade){
    // Older browsers: a subtle content-only reveal, no lateral slide or blank frame.
    for(const el of document.querySelectorAll('main [data-month-region]')){
      el.animate?.([{opacity:.72},{opacity:1}],{duration:MONTH_DURATION,easing:'cubic-bezier(.25,.1,.25,1)'});
    }
  }
}
function renderDOM({monthChange=false,walletChange=false}={}){
  cancelAnimationFrame(ringFrame);
  const previous=new Map();
  if(!privateAmounts)for(const el of document.querySelectorAll('.spend-ring circle[data-spend-pick],.spend-ring circle[data-spend-ghost]')){
    const key=el.dataset.spendPick||el.dataset.spendGhost;
    previous.set(key,{node:el.cloneNode(false),style:ringStyle(el)});
  }
  const old=document.querySelector('[data-ring-value]');
  const oldValue=old&&old.dataset.ringValue!==''?Number(old.dataset.displayed??old.dataset.ringValue):null;
  document.documentElement.classList.toggle('private-amounts',privateAmounts);
  const prior=document.querySelector('main');
  const trendScroll=prior?.dataset.currentPage===state.page?prior.querySelector('.trend-v2')?.scrollLeft:undefined;
  const samePage=prior?.dataset.currentPage===state.page;
  const offset=samePage?prior.scrollTop:0;
  const activeMonth=monthChange&&samePage?document.activeElement?.closest('.month-switcher'):null;
  const monthFocus=activeMonth?(document.activeElement.id==='homeMonth'?'#homeMonth':document.activeElement.dataset.action==='prevMonth'?'[data-action=prevMonth]':'[data-action=nextMonth]'):null;
  const homeScroll=samePage?prior.querySelector('.home-wallet-scroll')?.scrollLeft:undefined;
  const backScroll=samePage?prior.querySelector('.wallet-back-stack')?.scrollTop:undefined;
  const animateWallet=walletChange&&samePage&&state.page==='accounts'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  const oldWallets=animateWallet?walletSnapshot(prior):new Map();
  $app.innerHTML=pageHTML();
  enhanceFormSheets();
  document.querySelector('main').scrollTop=offset;
  if(monthFocus)document.querySelector(monthFocus)?.focus({preventScroll:true});
  const trend=document.querySelector('.trend-v2');
  if(trend&&trendScroll!==undefined)trend.scrollLeft=trendScroll;
  const homeRail=document.querySelector('.home-wallet-scroll');
  if(homeRail&&homeScroll!==undefined)homeRail.scrollLeft=homeScroll;
  const backRail=document.querySelector('.wallet-back-stack');
  if(backRail&&backScroll!==undefined)backRail.scrollTop=backScroll;
  if(walletChange&&state.page==='accounts'){
    if(animateWallet)animateWalletSelection(document.querySelector('main'),oldWallets);
    document.querySelector('.wallet-front')?.focus({preventScroll:true});
  }
  animateRing(previous,oldValue);
  bind();
  if(state.modal?.type==='tx')syncCategorySelect();
  if(state.modal?.type==='template')syncTemplateCategorySelect();
  const modal=document.querySelector('.modal');
  if(!modal&&returnFocus){
    const target=[...document.querySelectorAll('button')].find(b=>b.textContent===returnFocus.text&&JSON.stringify(b.dataset)===returnFocus.attrs);
    (target||document.querySelector('nav.nav .active'))?.focus({preventScroll:true});
    returnFocus=null;
  }
  if(modal){
    document.querySelectorAll('.app-shell > :is(header,main,nav,.floating-add)').forEach(el=>{if(!el.contains(modal))el.inert=true;});
    modal.querySelector('button:enabled')?.focus({preventScroll:true});
    modal.onkeydown=e=>{
      if(e.key==='Escape'){e.preventDefault();modal.querySelector('[data-action=closeModal]')?.click();}
      if(e.key==='Tab'){
        const items=[...modal.querySelectorAll('input,select,button,textarea,a[href]')].filter(x=>!x.disabled&&x.getClientRects().length);
        if(items.length&&document.activeElement===(e.shiftKey?items[0]:items.at(-1))){e.preventDefault();(e.shiftKey?items.at(-1):items[0]).focus();}
      }
    };
  }
}
// Persist at most one submission per rendered form. Do not leave a user able
// to tap Save twice or dismiss a sheet while its write is still in flight.
function bindFormSubmit(form,handler){
  if(!form)return;
  let pending=false;
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(pending)return;
    pending=true;
    const buttons=[...form.closest('.modal').querySelectorAll('button[type=submit],[data-action=closeModal]')].filter(b=>!b.disabled);
    buttons.forEach(b=>b.disabled=true);
    try{await handler(event);}
    finally{pending=false;buttons.forEach(b=>b.disabled=false);}
  });
}
function bind(){
  document.querySelectorAll('[data-entry-filters]').forEach(b=>b.onclick=()=>{state.modal={type:'entryFilters'};render();});
  document.querySelector('#entryResetFilters')?.addEventListener('click',()=>{for(const [id,value] of [['entryType','all'],['entryAccount','all'],['entryCategory','all'],['entrySort','newest']])document.querySelector('#'+id).value=value;});
  document.querySelector('#entryFilterForm')?.addEventListener('submit',e=>{e.preventDefault();state.txFilter={...state.txFilter,type:document.querySelector('#entryType').value,accountId:document.querySelector('#entryAccount').value,categoryId:document.querySelector('#entryCategory').value,sort:document.querySelector('#entrySort').value};state.modal=null;render();});
  document.querySelectorAll('[data-pick-file]').forEach(b=>b.onclick=()=>{const input=document.getElementById(b.dataset.pickFile);if(input)input.click();});
  document.querySelectorAll('[data-theme-choice]').forEach(b=>b.onclick=()=>{applyTheme(b.dataset.themeChoice);render();});
  const entryMain=document.querySelector('main[data-current-page="transactions"]'),fab=document.querySelector('.entry-floating-add'),entryHead=document.querySelector('#entryHeading');
  if(entryMain&&fab&&entryHead){const sync=()=>{fab.hidden=entryHead.getBoundingClientRect().bottom>=entryMain.getBoundingClientRect().top;};entryMain.addEventListener('scroll',sync,{passive:true});sync();}

  document.querySelectorAll('[data-loan-history]').forEach(b=>b.onclick=()=>{state.modal={type:'loanHistory',loanId:b.dataset.loanHistory};render();});
  document.querySelectorAll('[data-goal-history]').forEach(b=>b.onclick=()=>{state.modal={type:'goalHistory',goalId:b.dataset.goalHistory};render();});
  document.querySelectorAll('[data-rec-history]').forEach(b=>b.onclick=()=>{state.modal={type:'recurringHistory',recId:b.dataset.recHistory};render();});
  document.querySelectorAll('[data-category-tab]').forEach(b=>b.onclick=()=>{categoryTab=b.dataset.categoryTab;categoryQuery='';render();});
  document.querySelector('#categorySearch')?.addEventListener('input',e=>{categoryQuery=e.target.value;let visible=0;document.querySelectorAll('[data-cat-search]').forEach(r=>{r.hidden=!r.dataset.catSearch.includes(categoryQuery.toLowerCase());if(!r.hidden)visible++;});document.querySelector('#categoryEmpty').hidden=visible>0;});
  document.querySelectorAll("[data-trend-scale]").forEach(b=>b.onclick=()=>{trendScale=b.dataset.trendScale;trendPick=0;render();});
  document.querySelectorAll("[data-trend-pick]").forEach(b=>b.onclick=()=>{trendPick=Number(b.dataset.trendPick);render();});
  document.querySelector('#homeMonth')?.addEventListener('change',e=>{
    const [y,m]=e.target.value.split('-').map(Number);
    const delta=(y-state.reportYear)*12+m-state.reportMonth;
    if(!delta)return;
    state.reportYear=y;state.reportMonth=m;spendingPick=null;render({monthChange:true});
  });
  document.querySelectorAll('[data-home-wallet]').forEach(b=>b.onclick=()=>{state.walletSelectedId=b.dataset.homeWallet;state.page='accounts';render();});
  document.querySelectorAll('[data-wallet-select]').forEach(b=>b.onclick=()=>{
    if(state.walletSelectedId===b.dataset.walletSelect)return;
    state.walletSelectedId=b.dataset.walletSelect;
    render({walletChange:true});
  });
  const rail=document.querySelector('.home-wallet-scroll');
  if(rail){
    const dots=[...document.querySelectorAll('[data-wallet-dot]')], cards=[...rail.querySelectorAll('[data-home-wallet]')];
    const positions=()=>cards.map(card=>Math.max(0,Math.min(rail.scrollWidth-rail.clientWidth,card.offsetLeft-cards[0].offsetLeft)));
    const sync=()=>{
      const offsets=positions(), unique=offsets.map((x,i)=>i===0||x>offsets[i-1]+1);
      const active=offsets.reduce((best,x,i)=>unique[i]&&Math.abs(x-rail.scrollLeft)<Math.abs(offsets[best]-rail.scrollLeft)?i:best,0);
      dots.forEach((b,i)=>{b.hidden=!unique[i]||rail.scrollWidth<=rail.clientWidth+1;b.classList.toggle('active',i===active);b.setAttribute('aria-current',String(i===active));});
    };
    rail.addEventListener('scroll',sync,{passive:true});sync();
    dots.forEach((b,i)=>b.onclick=()=>rail.scrollTo({left:positions()[i],behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}));
  }
  document.querySelector('[data-home-view-entries]')?.addEventListener('click',()=>{
    state.txFilter={sort:'newest',scope:'month',q:'',type:'all',accountId:'all',categoryId:'all'};state.page='transactions';render();
  });
  document.querySelectorAll('[data-home-tx]').forEach(b=>b.onclick=()=>{
    const tx=state.data.transactions.find(t=>t.id===b.dataset.homeTx);
    if(tx){state.modal={type:'tx',editId:tx.id,values:{...tx,note:tx.note||''}};render();}
  });
  document.querySelector('#compareYearB')?.addEventListener('change',e=>{const y=Number(e.target.value);if(Number.isInteger(y)&&y>0){compareYearB=y;render();}});
  document.querySelectorAll('[data-spend-pick]').forEach(b=>{b.onclick=()=>{spendingPick=spendingPick===b.dataset.spendPick?null:b.dataset.spendPick;render();};if(b.tagName.toLowerCase()==='circle')b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();b.onclick();}};});
  document.querySelector('[data-spend-history]')?.addEventListener('click',()=>{state.txFilter={sort:'newest',scope:'month',q:'',type:'expense',accountId:'all',categoryId:spendingPick||'all'};state.page='transactions';render();});
  document.querySelectorAll('.month-switcher,.spend-ring').forEach(el=>{let x,y;el.addEventListener('touchstart',e=>{x=e.touches[0].clientX;y=e.touches[0].clientY;},{passive:true});el.addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-x,dy=e.changedTouches[0].clientY-y;if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy))changeMonth(dx<0?1:-1);},{passive:true});});

  document.querySelectorAll('.field').forEach(field=>{const label=field.querySelector(':scope > label:not([for])'),control=field.querySelector(':scope > input[id], :scope > select[id], :scope > textarea[id]');if(label&&control)label.htmlFor=control.id;});
  document.querySelectorAll('.modal').forEach(modal=>{modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label',modal.querySelector('h2')?.textContent||'Edit');});

  document.querySelector('#mergeBackupFile')?.addEventListener('change',async e=>{try{const file=e.target.files[0];if(!file)return;const p=JSON.parse(await file.text()),errors=validateBackup(p);if(errors.length)throw Error(errors.join('\n'));const current=await readLedger();const merged=mergeBackupData(current,p.data);if(!await ask('Merge non-conflicting records? A recovery snapshot will be created.','Merge'))return;const expectedCurrent=await takeSnapshot('Before backup merge',current);await restoreAll(merged,{expectedCurrent});toast('Backup merged');}catch(err){tell(err.message);}finally{e.target.value='';}});

  bindRecurring();
  document.querySelector('[data-new-goal]')?.addEventListener('click',()=>{state.modal={type:'goal'};render();});
  document.querySelectorAll('[data-edit-goal],[data-move-goal]').forEach(b=>b.onclick=()=>{state.modal={type:b.dataset.moveGoal?'goalMove':'goal',goalId:b.dataset.moveGoal||b.dataset.editGoal};render();});
  document.querySelectorAll('[data-archive-goal]').forEach(b=>b.onclick=async()=>{const g=goalRecords().find(x=>x.id===b.dataset.archiveGoal);try{await db.put('settings',{...g,archived:!g.archived});toast('Goal updated');}catch(e){await render();tell(e.message);}});
  bindFormSubmit(document.querySelector('#goalForm'),async e=>{e.preventDefault();try{const old=goalRecords().find(x=>x.id===state.modal.goalId);const g={...old,id:old?.id||id('goal'),name:document.querySelector('#goalName').value.trim(),target:Number(document.querySelector('#goalTarget').value),deadline:document.querySelector('#goalDeadline').checked?readDate('goalDue'):null,archived:old?.archived||false,movements:old?.movements||[]};validateGoal(g);await db.put('settings',g);state.modal=null;toast('Goal saved');}catch(err){tell(err.message);}});
  const deadline=document.querySelector('#goalDeadline');if(deadline){const sync=()=>{const fields=document.querySelector('#goalDueFields');fields.hidden=!deadline.checked;fields.querySelectorAll('input,select').forEach(i=>i.disabled=!deadline.checked);};deadline.addEventListener('change',sync);sync();}
  const goalMode=document.querySelector('#goalMode');if(goalMode){const sync=()=>{document.querySelector('#goalSavingsAccount').closest('.field').hidden=goalMode.value!=='transfer';};goalMode.addEventListener('change',sync);sync();}
  document.querySelectorAll('[data-edit-movement]').forEach(b=>b.onclick=()=>{state.modal={type:'goalMove',goalId:b.dataset.editMovement,moveIndex:Number(b.dataset.movementIndex)};render();});
  async function saveGoalMovement(old,movements){const g={...old,movements};validateGoal(g);for(const a of state.data.accounts){const delta=savingsAccountDelta([g],a.id)-savingsAccountDelta([old],a.id);const reservedDelta=reservedSavings([g],a.id)-reservedSavings([old],a.id);if(delta-reservedDelta<0&&toCents(accountBalance(a.id)+delta-reservedSavings(state.data.settings,a.id)-reservedDelta)<0)throw new Error('Insufficient balance in '+a.name);}await db.put('settings',g);}
  document.querySelectorAll('[data-delete-movement]').forEach(b=>b.onclick=async()=>{try{const old=goalRecords().find(g=>g.id===b.dataset.deleteMovement);if(!await ask('Delete this savings movement and reverse its financial effect?'))return;await saveGoalMovement(old,old.movements.filter((_,i)=>i!==Number(b.dataset.movementIndex)));toast('Movement deleted');}catch(e){tell(e.message);}});
  bindFormSubmit(document.querySelector('#goalMoveForm'),async e=>{e.preventDefault();try{const old=goalRecords().find(x=>x.id===state.modal.goalId);if(!old||old.archived)throw new Error('Goal unavailable.');const accountId=document.querySelector('#goalAccount').value;if(!accountObj(accountId))throw new Error('Select an account.');const mode=document.querySelector('#goalMode').value;const savingsAccountId=document.querySelector('#goalSavingsAccount').value;if(mode==='transfer'&&!accountObj(savingsAccountId))throw new Error('Select a savings account.');const movement={accountId,mode,...(mode==='transfer'?{savingsAccountId}:{}),amount:Number(document.querySelector('#goalAmount').value)*Number(document.querySelector('#goalDirection').value),date:readDate('goalMove')};const movements=[...old.movements];if(state.modal.moveIndex===undefined)movements.push(movement);else movements[state.modal.moveIndex]=movement;await saveGoalMovement(old,movements);state.modal=null;toast('Savings recorded');}catch(err){tell(err.message);}});
  const parentSelect=document.querySelector('#catParent'),catType=document.querySelector('#catType');
  if(parentSelect&&catType){const sync=()=>{for(const opt of parentSelect.options){opt.disabled=!!opt.value&&opt.dataset.categoryType!==catType.value;opt.hidden=opt.disabled;}if(parentSelect.selectedOptions[0]?.disabled)parentSelect.value='';};catType.addEventListener('change',sync);sync();}
  document.querySelectorAll('[data-convert-group]').forEach(b=>b.onclick=async()=>{
    const group=b.dataset.convertGroup;
    if(!await ask(`Convert ${group} to a parent category? Existing subtrees are retained.`, 'Convert'))return;
    try{await takeSnapshot('Before category group conversion');const changes=groupConversion(state.data.categories,group,id('cat'));const conn=await openDB();await new Promise((resolve,reject)=>{const tx=conn.transaction('categories','readwrite');tx.oncomplete=()=>{conn.close();resolve();};tx.onabort=()=>{conn.close();reject(tx.error);};changes.forEach(c=>tx.objectStore('categories').put(c));});toast('Category group converted');}catch(err){tell(err.message||'Conversion failed');}
  });
  document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{
    const next=b.dataset.page;
    if(next==='accountHistory'&&state.page!==next)state.walletHistoryYear=state.reportYear;
    state.page=next;state.modal=null;window.scrollTo(0,0);render();
  });
  document.querySelectorAll('[data-history-year]').forEach(b=>b.onclick=()=>{state.walletHistoryYear=Math.max(1,(state.walletHistoryYear??state.reportYear)+Number(b.dataset.historyYear));render();});
  document.querySelectorAll('[data-breakdown]').forEach(b=>b.onclick=()=>{state.modal={type:'breakdown',breakdownType:b.dataset.breakdown};render();});
  document.querySelectorAll('[data-trend-bar]').forEach(b=>b.onclick=()=>{
    const wasActive=b.classList.contains('active');
    document.querySelectorAll('[data-trend-bar]').forEach(x=>{x.classList.remove('active');x.setAttribute('aria-pressed','false');});
    if(!wasActive){b.classList.add('active');b.setAttribute('aria-pressed','true');}
  });
  document.querySelectorAll('[data-open-breakdown-entries]').forEach(b=>b.onclick=()=>{state.txFilter.scope='month';state.txFilter.type=b.dataset.openBreakdownEntries;state.txFilter.accountId='all';state.txFilter.categoryId='all';state.txFilter.q='';state.modal=null;state.page='transactions';render();});
  document.querySelectorAll('[data-action]').forEach(b=>b.onclick=async()=>{
    const a=b.dataset.action;
    if(a==='privacy'){privateAmounts=!privateAmounts;if(privateAmounts){cancelAnimationFrame(ringFrame);$app.style.visibility="hidden";}render().finally(()=>{$app.style.visibility="";});return;}
    if(a==='addTx'||a==='addIncome'){ const prefs=await getPrefs(); const defAccount=(prefs.lastAccountId && state.data.accounts.some(x=>x.id===prefs.lastAccountId))?prefs.lastAccountId:(state.data.accounts[0]?.id||''); state.modal={type:'tx', values:{type:a==='addIncome'?'income':'expense',amount:'',categoryId:prefs.lastCategoryId?.[a==='addIncome'?'income':'expense']||'',accountId:defAccount,note:'',date:currentEthiopianDate()}}; }
    if(a==='addLoan') state.modal={type:'loan'};
    if(a==='addAccount') state.modal={type:'account'};
    if(a==='addTransfer') state.modal={type:'transfer',fromAccountId:state.page==='accounts'?state.walletSelectedId:null};
    if(a==='addCategory') state.modal={type:'category',categoryType:categoryTab};
    if(a==='editBudget') state.modal={type:'budget'};
    if(a==='annualMonths'||a==='savingsRules')state.modal={type:a};
    if(a==='breakdownEntries'||a==='backToBreakdown')state.modal={type:a==='breakdownEntries'?'breakdownEntries':'breakdown',breakdownType:state.modal.breakdownType};
    if(a==='addTemplate') state.modal={type:'template'};
    if(a==='toggleTheme'){ toggleTheme(); return render(); }
    if(a==='closeModal') state.modal=null;
    if(a==='prevMonth') return changeMonth(-1);
    if(a==='nextMonth') return changeMonth(1);
    if(a==='exportBackup') await exportBackup();
    if(a==='exportCsv') exportCSV();
    if(a==='addAmount'){ const inp=document.querySelector('#txAmount'); const cur=Number(inp.value)||0; inp.value=String(cur+Number(b.dataset.amount)); return; }
    if(a==='clearAmount'){ const inp=document.querySelector('#txAmount'); if(inp) inp.value=''; return; }
    if(a==='txToday'){ const d=currentEthiopianDate(); const y=document.querySelector('#txYear'),m=document.querySelector('#txMonth'),day=document.querySelector('#txDay'); if(y)y.value=d.year;if(m)m.value=d.month;if(day)day.value=d.day; return; }
    if(a==='pickEmoji'){ const target=document.querySelector(`#${b.dataset.target}`); if(target){target.value=b.dataset.emoji;target.dispatchEvent(new Event('input',{bubbles:true}));} return; }
    if(a==='wipe'){ if(await ask('Delete all local BirrTrack data? This keeps a recovery snapshot on this device, but export a backup first.','Delete all')){ try{ const expectedCurrent=await takeSnapshot('Before deleting all data'); await restoreAll({},{expectedCurrent,allowEmpty:true}); }catch(err){ tell('Nothing was deleted. '+(err?.message||'')); return; } await seed(); toast('Local data deleted'); return; } }
    if(a==='confirmImport'){ if(b.disabled)return; b.disabled=true; const p=state.modal.payload; try{ const errors=validateBackup(p);if(errors.length)throw Error(errors.join('\n'));const expectedCurrent=await takeSnapshot('Before restoring a file'); await restoreAll(p.data,{expectedCurrent}); }catch(err){ b.disabled=false; tell('Restore failed. Your existing data was not changed. '+(err?.message||'')); return; } state.modal=null; toast('Backup restored'); return; }
    render();
  });
  const extrasButton=document.querySelector('[data-tx-extras]'),extrasPanel=document.querySelector('#txExtras');
  if(extrasButton&&extrasPanel){
    const setExtras=open=>{extrasPanel.hidden=!open;extrasButton.setAttribute('aria-expanded',String(open));extrasButton.querySelector('span').textContent=open?'Hide additional options':'Tags, split & recent entries';};
    extrasButton.onclick=()=>setExtras(extrasPanel.hidden);
    // If a partially filled allocation is collapsed, reveal its invalid
    // field before native form validation tries to focus it.
    document.querySelector('#txForm')?.addEventListener('invalid',e=>{if(extrasPanel.hidden&&extrasPanel.contains(e.target))setExtras(true);},true);
  }
  document.querySelector('#txType')?.addEventListener('change',syncCategorySelect);
  document.querySelector('#startSplit')?.addEventListener('click',()=>{addSplitRow();addSplitRow();});
  document.querySelector('#addSplit')?.addEventListener('click',()=>addSplitRow());
  document.querySelector('#clearSplit')?.addEventListener('click',()=>{document.querySelector('#splitRows').replaceChildren();syncSplitEditor();});
  if(document.querySelector('#splitRows'))(state.modal?.values?.splits||[]).forEach(addSplitRow);
  document.querySelectorAll('[data-set-tx-type]').forEach(b=>b.onclick=()=>{const sel=document.querySelector('#txType');if(!sel)return;sel.value=b.dataset.setTxType;document.querySelectorAll('[data-set-tx-type]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b));});syncCategorySelect();});
  document.querySelectorAll('[data-set-amount]').forEach(b=>b.onclick=()=>{const inp=document.querySelector('#txAmount');if(inp)inp.value=b.dataset.setAmount;});
  document.querySelectorAll('[data-repeat-recent]').forEach(b=>b.onclick=()=>{const tx=state.data.transactions.find(x=>x.id===b.dataset.repeatRecent);if(!tx)return;const type=document.querySelector('#txType'),amount=document.querySelector('#txAmount'),account=document.querySelector('#txAccount'),note=document.querySelector('#txNote');if(type)type.value=tx.type;if(amount)amount.value=tx.amount;if(account)account.value=tx.accountId;if(note)note.value=tx.note||'';document.querySelector('#txTags').value=(tx.tags||[]).join(', ');document.querySelector('#splitRows').replaceChildren();(tx.splits||[]).forEach(addSplitRow);syncSplitEditor();state.modal.values={...(state.modal.values||{}),categoryId:tx.categoryId};document.querySelectorAll('[data-set-tx-type]').forEach(x=>{const active=x.dataset.setTxType===tx.type;x.classList.toggle('active',active);x.setAttribute('aria-pressed',String(active));});syncCategorySelect();});
  document.querySelector('#tplType')?.addEventListener('change',syncTemplateCategorySelect);
  document.querySelector('#compareYear')?.addEventListener('change',e=>{state.reportYear=Number(e.target.value);render();});
  document.querySelector('#compareA')?.addEventListener('change',e=>{state.compareA=Number(e.target.value);render();});
  document.querySelector('#compareB')?.addEventListener('change',e=>{state.compareB=Number(e.target.value);render();});
  document.querySelectorAll('[data-compare-metric]').forEach(b=>b.onclick=()=>{state.compareMetric=b.dataset.compareMetric;render();});
  document.querySelectorAll('[data-view-compare-month]').forEach(b=>b.onclick=()=>{state.reportMonth=Number(b.dataset.viewCompareMonth);state.txFilter.scope='month';state.page='transactions';render();});
  document.querySelectorAll('[data-compare-month]').forEach(b=>b.onclick=()=>{
    const month=Number(b.dataset.compareMonth);
    const t=monthTotals(state.reportYear,month);
    state.compareSelectedMonth=month;
    document.querySelectorAll('[data-compare-month]').forEach(x=>{const active=Number(x.dataset.compareMonth)===month;x.classList.toggle('active',active);x.setAttribute('aria-pressed',active?'true':'false');});
    const title=document.querySelector('#compareSelectedTitle'), count=document.querySelector('#compareSelectedCount'), income=document.querySelector('#compareSelectedIncome'), expense=document.querySelector('#compareSelectedExpense'), net=document.querySelector('#compareSelectedNet'), view=document.querySelector('[data-view-compare-month]');
    if(title) title.textContent=MONTHS[month-1]+(month===12?' + ጳጉሜ':'');
    if(count) count.textContent=`${t.tx.length} ${t.tx.length===1?'entry':'entries'}`;
    if(income) income.innerHTML=financialAmount(t.income);
    if(expense) expense.innerHTML=financialAmount(t.expense);
    if(net){ net.innerHTML=financialAmount(t.net); net.classList.toggle('good',t.net>=0); net.classList.toggle('bad',t.net<0); }
    if(view) view.dataset.viewCompareMonth=String(month);
    const ytd=yearTotals(state.reportYear).slice(0,month).reduce((o,x)=>({income:o.income+x.income,expense:o.expense+x.expense,net:o.net+x.net}),{income:0,expense:0,net:0});
    const period=document.querySelector('#compareYtdPeriod'),yi=document.querySelector('#compareYtdIncome'),ye=document.querySelector('#compareYtdExpense'),yn=document.querySelector('#compareYtdNet');
    if(period)period.textContent='Through '+MONTHS[month-1];
    if(yi)yi.innerHTML=financialAmount(ytd.income);
    if(ye)ye.innerHTML=financialAmount(ytd.expense);
    if(yn){yn.innerHTML=financialAmount(ytd.net);yn.classList.toggle('good',ytd.net>=0);yn.classList.toggle('bad',ytd.net<0);}

  });
  document.querySelector('#importFile')?.addEventListener('change',async e=>{ try{const text=await e.target.files[0].text(); const p=JSON.parse(text); const problems=validateBackup(p); if(problems.length) throw new Error(`Backup not restored:\n${problems.slice(0,8).join('\n')}${problems.length>8?`\n…and ${problems.length-8} more`:''}`); state.modal={type:'importPreview',payload:p};render();}catch(err){tell(err.message);} });
  document.querySelectorAll('[data-tx-scope]').forEach(b=>b.onclick=()=>{ state.txFilter.scope=b.dataset.txScope; render(); });
  document.querySelector('#txSearch')?.addEventListener('input',e=>{ state.txFilter.q=e.target.value; refreshTxList(); });




  if(state.page==='transactions') bindTxRowActions();
  document.querySelectorAll('[data-edit-loan]').forEach(b=>b.onclick=()=>{state.modal={type:'loan',loanId:b.dataset.editLoan};render();});
  document.querySelectorAll('[data-delete-loan]').forEach(b=>b.onclick=async()=>{if(await ask('Delete this loan and its repayment history?')){await removeWithUndo('loans',b.dataset.deleteLoan,'Loan deleted');}});
  document.querySelectorAll('[data-repay-loan]').forEach(b=>b.onclick=()=>{state.modal={type:'repay',loanId:b.dataset.repayLoan};render();});
  document.querySelectorAll('[data-edit-repayment]').forEach(b=>b.onclick=()=>{state.modal={type:'repay',loanId:b.dataset.loanId,repaymentId:b.dataset.editRepayment};render();});
  document.querySelectorAll('[data-delete-repayment]').forEach(b=>b.onclick=async()=>{if(!await ask('Delete this repayment?'))return;const l=state.data.loans.find(x=>x.id===b.dataset.loanId);const gone=(l.repayments||[]).find(r=>r.id===b.dataset.deleteRepayment);l.repayments=(l.repayments||[]).filter(r=>r!==gone);try{await db.put('loans',l);}catch(e){await render();return tell(e.message);}await render();offerUndo('Repayment deleted',async()=>{const now=(await db.all('loans')).find(x=>x.id===l.id);if(!now||!accountObj(gone.accountId)||loanOutstanding(now)+0.000001<Number(gone.amount))throw new Error('Cannot undo: the loan or account has changed.');now.repayments=[...(now.repayments||[]),gone];await db.put('loans',now);});});
  document.querySelectorAll('[data-restore-snapshot]').forEach(b=>b.onclick=async()=>{const snap=state.data.snapshots.find(x=>x.id===Number(b.dataset.restoreSnapshot));if(!snap||!await ask('Replace current data with this snapshot? Your current data is saved as a new snapshot first.','Restore'))return;try{const expectedCurrent=await takeSnapshot('Before restoring a snapshot');await restoreAll(snap.data,{expectedCurrent});toast('Snapshot restored');}catch(err){tell('Restore failed. Your data was not changed. '+(err?.message||''));}});
  bindFormSubmit(document.querySelector('#budgetForm'),async e=>{e.preventDefault();try{const parse=i=>{const v=Number(i.value);if(!Number.isFinite(v)||v<0||Math.abs(v*100-Math.round(v*100))>1e-6)throw Error('Use nonnegative amounts with up to two decimal places.');return v;};const limits={};document.querySelectorAll('[data-limit]').forEach(i=>{const v=parse(i);if(v>0)limits[i.dataset.limit]=v;});const total=parse(document.querySelector('#budgetTotal'));await db.put('settings',{id:budgetId(state.reportYear,state.reportMonth),total:total||null,limits});state.modal=null;toast('Budget saved');}catch(err){tell(err.message);}});
  document.querySelector('[data-copy-budget]')?.addEventListener('click',async()=>{let y=state.reportYear,m=state.reportMonth-1;if(!m){m=12;y--;}const prev=findBudget(y,m);if(!prev)return tell('The previous month has no budget.');if(findBudget(state.reportYear,state.reportMonth)&&!await ask('Replace this month’s budget with last month’s?','Replace'))return;try{await db.put('settings',{...prev,id:budgetId(state.reportYear,state.reportMonth)},state.data);toast('Budget copied');}catch(e){await render();tell(e.message);}});
  document.querySelectorAll('[data-reconcile]').forEach(b=>b.onclick=()=>{state.modal={type:'reconcile',accountId:b.dataset.reconcile};render();});
  document.querySelector('#recActual')?.addEventListener('input',e=>{const d=toCents(Number(e.target.value)-Number(e.target.dataset.calculated));document.querySelector('#recDiff').textContent=e.target.value===''?'':d===0?'Balances match.':`Difference: ${d>0?'+':''}${money(d)}`;});
  bindFormSubmit(document.querySelector('#reconcileForm'),async e=>{e.preventDefault();const input=document.querySelector('#recActual');const calculated=Number(input.dataset.calculated),actual=Number(input.value),accountId=state.modal.accountId;try{await db.put('adjustments',{id:id('adj'),accountId,date:currentEthiopianDate(),calculated,actual,amount:toCents(actual-calculated),note:document.querySelector('#recNote').value.trim()},state.data);state.modal=null;toast('Account reconciled');}catch(e){tell(e.message);}});
  document.querySelectorAll('[data-delete-adjustment]').forEach(b=>b.onclick=async()=>{if(await ask('Delete this reconciliation? The account balance will change back.')){await removeWithUndo('adjustments',b.dataset.deleteAdjustment,'Reconciliation deleted');}});
  document.querySelectorAll('[data-edit-account]').forEach(b=>b.onclick=()=>{state.modal={type:'account',accountId:b.dataset.editAccount};render();});
  document.querySelectorAll('[data-delete-account]').forEach(b=>b.onclick=async()=>{const aid=b.dataset.deleteAccount;if(recurringRecords().some(r=>r.accountId===aid))return tell('Account is used by a recurring schedule.');if(state.data.accounts.length<=1){tell('Keep at least one account so transactions and loans always have somewhere to be recorded.');return;}const u=accountUsage(aid);if(accountUsageTotal(u)>0){const used=Object.entries(u).filter(([,n])=>n).map(([k,n])=>`${n} ${k}`).join(', ');tell(`This account is still used by ${used}. Move or delete those records first, then delete the account.`);return;}const a=accountObj(aid);if(await ask(`Delete ${a?.name||'this account'}?`)){await db.del('accounts',aid);const prefs=await getPrefs();if(prefs.lastAccountId===aid){prefs.lastAccountId=null;await savePrefs(prefs);}if(state.walletSelectedId===aid)state.walletSelectedId=null;if(state.page==='accountManage')state.page='accounts';toast('Account deleted');}});
  document.querySelectorAll('[data-edit-transfer]').forEach(b=>b.onclick=()=>{state.modal={type:'transfer',transferId:b.dataset.editTransfer};render();});
  document.querySelectorAll('[data-delete-transfer]').forEach(b=>b.onclick=async()=>{if(await ask('Delete this transfer?')){await removeWithUndo('transfers',b.dataset.deleteTransfer,'Transfer deleted');}});
  document.querySelectorAll('[data-log-template]').forEach(b=>b.onclick=()=>{ const t=state.data.templates.find(x=>x.id===b.dataset.logTemplate); state.modal={type:'tx', values:{type:t.type,amount:t.amount||'',categoryId:t.categoryId,accountId:t.accountId,note:t.note||'',date:currentEthiopianDate()}}; render(); });
  document.querySelectorAll('[data-edit-template]').forEach(b=>b.onclick=()=>{state.modal={type:'template',templateId:b.dataset.editTemplate};render();});
  document.querySelectorAll('[data-delete-template]').forEach(b=>b.onclick=async()=>{ if(await ask('Delete this template?')){try{await db.del('templates',b.dataset.deleteTemplate);toast('Template deleted');}catch(err){tell(err.message);}} });
  document.querySelectorAll('[data-edit-category]').forEach(b=>b.onclick=()=>{state.modal={type:'category',categoryId:b.dataset.editCategory};render();});
  document.querySelectorAll('[data-delete-category]').forEach(b=>b.onclick=async()=>{ const cid=b.dataset.deleteCategory;if(recurringRecords().some(r=>r.categoryId===cid))return tell('Category is used by a recurring schedule.'); const inUse=state.data.transactions.some(t=>allocations(t).some(s=>s.categoryId===cid))||state.data.templates.some(t=>t.categoryId===cid)||state.data.categories.some(c=>c.parentId===cid)||state.data.settings.some(s=>Object.hasOwn(s.limits||{},cid)); if(inUse){ tell("This category is used by transactions, templates, budgets or subcategories, so it can't be deleted. You can rename it instead."); return; } if(await ask('Delete this category?')){ try{await db.del('categories',cid);toast('Category deleted');}catch(err){tell(err.message);} } });

  bindFormSubmit(document.querySelector('#txForm'),async e=>{
    e.preventDefault();
    try{
      const type=document.querySelector('#txType').value;
      const amount=Number(document.querySelector('#txAmount').value);
      const accountId=document.querySelector('#txAccount').value;
      let categoryId=document.querySelector('#txCategory').value;
      const isEdit=!!state.modal.editId;
      const splits=[...document.querySelectorAll('#splitRows .split-row')].map(r=>({categoryId:r.querySelector('select').value,amount:Number(r.querySelector('input').value)}));
      if(splits.length)categoryId=splits[0].categoryId;
      const tags=[...new Set(document.querySelector('#txTags').value.split(',').map(s=>s.trim()).filter(Boolean))];
      const record={id:isEdit?state.modal.editId:id('tx'),type,amount,categoryId,accountId,date:readDate('tx'),note:document.querySelector('#txNote').value.trim(),tags,...(splits.length?{splits}:{})};
      if(!Number.isFinite(amount)||amount<=0||!state.data.categories.some(c=>c.id===categoryId&&c.type===type))throw Error("Choose a valid category and amount.");
      validateSplit(record,state.data.categories);
      if(!isEdit && findDuplicate(state.data.transactions,record) && !await ask('An entry with the same amount, category, account and date already exists. Save it anyway?','Save anyway')) return;
      await db.put('transactions',record);
      // The ledger write succeeded. Remembering the last choices is optional:
      // failure to save preferences must not encourage saving the entry twice.
      state.modal=null;
      try{const prefs=await getPrefs(); prefs.lastAccountId=accountId; prefs.lastCategoryId={...(prefs.lastCategoryId||{}),[type]:categoryId}; await savePrefs(prefs);}
      catch(err){console.warn('Entry saved; could not remember form preferences.',err);}
      toast(isEdit?'Transaction updated':'Transaction saved');
    }catch(err){tell(err.message);}
  });
  bindFormSubmit(document.querySelector('#loanForm'),async e=>{e.preventDefault();try{const existing=state.modal.loanId?state.data.loans.find(x=>x.id===state.modal.loanId):null;const amount=Number(document.querySelector('#loanAmount').value);const paid=existing?loanPaid(existing):0;if(amount+0.000001<paid)throw new Error(`Loan amount cannot be below the ${money(paid)} already repaid.`);await db.put('loans',{id:existing?.id||id('loan'),person:document.querySelector('#loanPerson').value.trim(),amount,accountId:document.querySelector('#loanAccount').value,date:readDate('loan'),note:document.querySelector('#loanNote').value.trim(),repayments:existing?.repayments||[]});state.modal=null;toast(existing?'Loan updated':'Loan saved');}catch(err){tell(err.message);}});
  bindFormSubmit(document.querySelector('#repayForm'),async e=>{e.preventDefault();try{const l=state.data.loans.find(x=>x.id===state.modal.loanId);const existing=state.modal.repaymentId?(l.repayments||[]).find(x=>x.id===state.modal.repaymentId):null;const amount=Number(document.querySelector('#repayAmount').value);const maxAmount=loanOutstanding(l)+(existing?Number(existing.amount):0);if(amount>maxAmount+0.000001) throw new Error('Repayment is larger than the available principal.');const repayment={id:existing?.id||id('repay'),amount,accountId:document.querySelector('#repayAccount').value,date:readDate('repay'),note:document.querySelector('#repayNote').value.trim()};l.repayments=existing?(l.repayments||[]).map(r=>r.id===existing.id?repayment:r):[...(l.repayments||[]),repayment];await db.put('loans',l);state.modal=null;toast(existing?'Repayment updated':'Repayment saved');}catch(err){tell(err.message);}});
  bindFormSubmit(document.querySelector('#accountForm'),async e=>{e.preventDefault();const existing=state.modal.accountId?state.data.accounts.find(x=>x.id===state.modal.accountId):null;const accType=document.querySelector('#accType').value;try{await db.put('accounts',{id:existing?.id||id('acc'),name:document.querySelector('#accName').value.trim(),type:accType,openingBalance:Number(document.querySelector('#accOpening').value)||0,emoji:document.querySelector('#accEmojiInput').value.trim()||ACC_EMOJI[accType]||'💳'});state.modal=null;toast('Account saved');}catch(e){tell(e.message);}});
  bindFormSubmit(document.querySelector('#transferForm'),async e=>{e.preventDefault();try{const existing=state.modal.transferId?state.data.transfers.find(x=>x.id===state.modal.transferId):null;const from=document.querySelector('#trFrom').value,to=document.querySelector('#trTo').value;if(from===to)throw new Error('Choose two different accounts.');await db.put('transfers',{id:existing?.id||id('tr'),fromAccountId:from,toAccountId:to,amount:Number(document.querySelector('#trAmount').value),date:readDate('tr'),note:document.querySelector('#trNote').value.trim()});state.modal=null;toast(existing?'Transfer updated':'Transfer saved');}catch(err){tell(err.message);}});
  bindFormSubmit(document.querySelector('#categoryForm'),async e=>{e.preventDefault();const existing=state.modal.categoryId?state.data.categories.find(x=>x.id===state.modal.categoryId):null;const name=document.querySelector('#catName').value.trim();if(!name)return;const type=document.querySelector('#catType').value;const parentId=document.querySelector('#catParent').value||null;const parent=categoryObj(parentId);if(parentId&&(!parent||parent.type!==type||categoryMatches(parentId,existing?.id,state.data.categories)))return tell('Choose a parent of the same type without a cycle.');if(existing&&existing.type!==type)return tell('Existing category type cannot be changed. Create a new category instead.');try{await db.put('categories',{...existing,parentId,id:existing?.id||id('cat'),group:document.querySelector('#catGroup').value.trim(),name,type,emoji:document.querySelector('#catEmojiInput').value.trim()||(type==='income'?'💰':'💸')});state.modal=null;toast(existing?'Category updated':'Category added');}catch(err){tell(err.message);}});
  bindFormSubmit(document.querySelector('#templateForm'),async e=>{e.preventDefault();const existing=state.modal.templateId?state.data.templates.find(x=>x.id===state.modal.templateId):null;const label=document.querySelector('#tplLabel').value.trim();if(!label)return;const amountVal=document.querySelector('#tplAmount').value;try{await db.put('templates',{id:existing?.id||id('tpl'),label,type:document.querySelector('#tplType').value,categoryId:document.querySelector('#tplCategory').value,accountId:document.querySelector('#tplAccount').value,amount:amountVal?Number(amountVal):null,note:document.querySelector('#tplNote').value.trim()});state.modal=null;toast(existing?'Template updated':'Template added');}catch(err){tell(err.message);}});
}

function showUpdate(worker){
  if(document.querySelector('.update-bar')) return;
  const bar=document.createElement('div'); bar.className='update-bar'; bar.setAttribute('role','status');
  bar.innerHTML='<span>A new version is ready.</span><button class="btn small">Update now</button>';
  bar.querySelector('button').onclick=async()=>{
    if(state.modal){ tell('Save or close the open form first, then update.'); return; }
    try{await takeSnapshot('Before application update');}catch(e){return tell('Update paused: recovery snapshot failed. Export a backup and retry.');}
    navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});
    worker.postMessage('SKIP_WAITING');
  };
  document.body.appendChild(bar);
}
async function watchForUpdates(){
  if(!('serviceWorker' in navigator)) return;
  try{
    const reg=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
    const check=w=>{ if(w?.state==='installed' && navigator.serviceWorker.controller) showUpdate(w); };
    const observe=w=>{if(!w)return;check(w);w.addEventListener('statechange',()=>{check(w);if(w.state==='redundant')console.warn('BirrTrack offline update could not finish installing.');});};
    check(reg.waiting);
    observe(reg.installing);
    reg.addEventListener('updatefound',()=>observe(reg.installing));
    document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible') reg.update().catch(()=>{}); });
  }catch(err){console.warn('BirrTrack offline worker could not register.',err);}
}
async function init(){
  applyTheme(currentTheme(),false);
  const d=currentEthiopianDate(); state.reportYear=d.year; state.reportMonth=Math.min(d.month,12); state.compareSelectedMonth=state.reportMonth;
  try{await seed();await render();watchForUpdates();}
  catch(err){
    console.error('BirrTrack startup failed',err);
    $app.innerHTML='<main><section class="card"><h1>BirrTrack could not open</h1><p>Your existing records have not been cleared. Close other BirrTrack tabs and retry.</p><button class="btn" id="retryOpen">Retry</button></section></main>';
    document.querySelector('#retryOpen')?.addEventListener('click',()=>location.reload());
  }
}
init();

function recurringRecords(){return state.data.settings.filter(s=>s.id.startsWith('rec_'));}
function recurringCard(){const today=dateKey(currentEthiopianDate());const rows=recurringRecords().filter(s=>!s.paused).map(s=>({s,next:nextRecurring(s,state.data.transactions)})).filter(x=>x.next).sort((a,b)=>dateKey(a.next.date)-dateKey(b.next.date));return `<section class="card" style="margin-top:12px"><div class="section-title"><h2>Recurring payments</h2><button class="chip" data-page="recurring">Manage</button></div>${rows.slice(0,5).map(({s,next})=>`<div class="statline"><span>${esc(s.name)} · ${dateText(next.date)}${dateKey(next.date)<today?' · Overdue':''}</span><strong>${money(s.amount)}</strong></div>`).join('')||'<p>No active schedules.</p>'}</section>`;}
function recurring(){
  const today=dateKey(currentEthiopianDate()),items=recurringRecords().map(s=>({s,next:nextRecurring(s,state.data.transactions),paid:state.data.transactions.filter(t=>t.id.startsWith(`tx_${s.id}_`))}));
  const active=items.filter(({s})=>!s.paused).sort((a,b)=>(a.next?dateKey(a.next.date):Infinity)-(b.next?dateKey(b.next.date):Infinity)||a.s.name.localeCompare(b.s.name));
  const paused=items.filter(({s})=>s.paused),due=active.filter(({next})=>next&&dateKey(next.date)<=today),late=due.filter(({next})=>dateKey(next.date)<today);
  function card({s,next,paid}){
    const dueKey=next?dateKey(next.date):null, status=s.paused?'Paused':!next?'No pending occurrence':dueKey<today?'Overdue':dueKey===today?'Due today':'Upcoming';
    const tone=s.paused||!next?'status-muted':dueKey<=today?'status-bad':'status-brand';
    return `<article class="planning-card recurring-plan-card">
      <header class="planning-card-head"><span class="planning-icon ${s.type==='income'?'rec-income':'rec-expense'}">${uiIcon(s.type==='income'?'down':'up')}</span><div class="planning-card-title"><h2>${esc(s.name)}</h2><small>${esc(s.frequency[0].toUpperCase()+s.frequency.slice(1))} · ${s.type==='income'?'Income':'Expense'}</small></div><span class="planning-status ${tone}">${status}</span></header>
      <div class="planning-card-value"><span>Scheduled amount</span><strong class="${s.type==='income'?'income-text':'expense-text'}">${financialAmount(s.amount)}</strong></div>
      <div class="planning-facts">${planningFact('Account',accountLabel(s.accountId))}${planningFact(s.paused?'Next unresolved':'Next due',next?dateText(next.date):'—')}</div>
      <div class="planning-controls">${next&&!s.paused?`<button class="btn planning-primary" data-rec-pay="${esc(s.id)}">${uiIcon('check')} Confirm ${s.type==='income'?'receipt':'payment'}</button>`:''}
        <div class="planning-secondary">${planningAction('data-rec-edit',s.id,'edit','Edit')}${planningAction('data-rec-pause',s.id,s.paused?'play':'pause',s.paused?'Resume':'Pause')}${next&&!s.paused?planningAction('data-rec-skip',s.id,'skip','Skip'):''}</div></div>
      ${planningHistory('data-rec-history',s.id,`History (${paid.length} recorded, ${s.skipped.length} skipped)`)}
    </article>`;
  }
  return layout(`<div class="manage-heading"><h1>Recurring payments</h1><button class="btn manage-primary" data-rec-new>${uiIcon('plus')} New schedule</button></div>
    <section class="planning-summary recurring-summary"><div class="planning-summary-head"><span>Due for confirmation</span><span class="planning-icon">${uiIcon('calendar')}</span></div><div class="recurring-due-value"><strong class="planning-summary-value">${due.length}</strong><span>${due.length===1?'schedule':'schedules'}</span></div><div class="planning-summary-facts">${planningFact('Overdue',String(late.length),late.length?'expense-text':'')}${planningFact('Active schedules',String(active.length))}</div></section>
    <div class="planning-section-head"><h2>Active schedules</h2><span>${active.length}</span></div>
    ${active.length?`<div class="planning-list">${active.map(card).join('')}</div>`:planningEmpty('calendar','No active schedules')}
    ${paused.length?`<div class="planning-section-head"><h2>Paused schedules</h2><span>${paused.length}</span></div><div class="planning-list">${paused.map(card).join('')}</div>`:''}`);
}
function recurringModal(m){const s=recurringRecords().find(r=>r.id===m.recId),pay=m.type==='recurringPay';return `<div class="modal-wrap"><div class="modal"><div class="section-title"><h2>${pay?'Confirm actual transaction':s?'Edit schedule':'New schedule'}</h2><button class="icon-btn" data-action="closeModal">Close</button></div><form id="recurringForm"><div class="form-grid">${pay?'':`<div class="field full"><label>Name</label><input id="recName" required maxlength="100" value="${esc(s?.name||'')}"></div><div class="field"><label>Type</label><select id="recType"><option value="expense">Expense</option><option value="income" ${s?.type==='income'?'selected':''}>Income</option></select></div><div class="field"><label>Frequency</label><select id="recFrequency" ${s?'disabled':''}>${['weekly','monthly','quarterly','annually'].map(f=>`<option ${s?.frequency===f?'selected':''}>${f}</option>`).join('')}</select></div>`}<div class="field"><label>Amount (ETB)</label><input id="recAmount" type="${privateAmounts?'password':'number'}" min="0.01" step="0.01" required value="${esc(s?.amount||'')}"></div><div class="field"><label>Account</label><select id="recAccount" required>${state.data.accounts.map(a=>`<option value="${esc(a.id)}" ${s?.accountId===a.id?'selected':''}>${esc(a.name)}</option>`).join('')}</select></div><div class="field full"><label>Category</label><select id="recCategory" required></select></div>${!s||pay?dateFields('recDate',currentEthiopianDate()):`<p>First due: ${dateText(s.start)} (fixed)</p>`}</div><button class="btn">${pay?'Record transaction':'Save schedule'}</button></form></div></div>`;}
function bindRecurring(){
  const find=b=>recurringRecords().find(s=>s.id===b);
  document.querySelector('[data-rec-new]')?.addEventListener('click',()=>{state.modal={type:'recurring'};render();});
  for(const [attr,type] of [['rec-edit','recurring'],['rec-pay','recurringPay']])document.querySelectorAll(`[data-${attr}]`).forEach(b=>b.onclick=()=>{const s=find(b.getAttribute(`data-${attr}`));state.modal={type,recId:s.id,occurrence:nextRecurring(s,state.data.transactions)?.n};render();});
  document.querySelectorAll('[data-rec-pause]').forEach(b=>b.onclick=async()=>{const s=find(b.dataset.recPause);try{await db.put('settings',{...s,paused:!s.paused});toast('Schedule updated');}catch(e){await render();tell(e.message);}});
  document.querySelectorAll('[data-rec-skip]').forEach(b=>b.onclick=async()=>{const s=find(b.dataset.recSkip),n=nextRecurring(s,state.data.transactions)?.n;if(n===undefined||!await ask('Skip this occurrence?'))return;try{await db.put('settings',{...s,skipped:[...s.skipped,n]},state.data);toast('Occurrence skipped');}catch(e){await render();tell(e.message);}});
  document.querySelectorAll('[data-rec-unskip]').forEach(b=>b.onclick=async()=>{const s=find(b.dataset.recUnskip);try{await db.put('settings',{...s,skipped:s.skipped.filter(n=>n!==Number(b.dataset.occurrence))});toast('Occurrence reopened');}catch(e){await render();tell(e.message);}});
  const form=document.querySelector('#recurringForm');if(!form)return;
  const s=find(state.modal.recId),pay=state.modal.type==='recurringPay',type=()=>pay?s.type:document.querySelector('#recType').value;
  const sync=()=>{const sel=document.querySelector('#recCategory');sel.innerHTML=state.data.categories.filter(c=>c.type===type()).map(c=>`<option value="${esc(c.id)}">${esc(categoryPath(c.id,state.data.categories))}</option>`).join('');if(s&&[...sel.options].some(o=>o.value===s.categoryId))sel.value=s.categoryId;};sync();document.querySelector('#recType')?.addEventListener('change',sync);
  bindFormSubmit(form,async e=>{e.preventDefault();try{const amount=Number(document.querySelector('#recAmount').value),accountId=document.querySelector('#recAccount').value,categoryId=document.querySelector('#recCategory').value;
    const r={...s,id:s?.id||id('rec'),name:pay?s.name:document.querySelector('#recName').value.trim(),type:type(),amount,accountId,categoryId,frequency:s?.frequency||document.querySelector('#recFrequency').value,start:s?.start||readDate('recDate'),skipped:s?.skipped||[],paused:s?.paused||false};validateRecurring(r,state.data.accounts,state.data.categories);
    if(pay){const n=state.modal.occurrence,tid=recurringId(s,n);if(!Number.isInteger(n)||s.paused||s.skipped.includes(n)||(await db.all('transactions')).some(t=>t.id===tid))throw Error('Occurrence already resolved.');const record={id:tid,type:r.type,amount,accountId,categoryId,date:readDate('recDate'),note:s.name};if(findDuplicate(state.data.transactions,record)&&!await ask('A similar transaction exists. Record anyway?'))return;await db.put('transactions',record,state.data);}else await db.put('settings',r);
    state.modal=null;toast(pay?'Transaction recorded':'Schedule saved');}catch(err){tell(err.message);}});
}
