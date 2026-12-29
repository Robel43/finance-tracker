import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {STORES,validMoney,validateBackup,assertLedgerChange,assertSameLedger,mergeBackupData,assertReservedFunds,goalProgress,reservedSavings,nextRecurring} from '../lib.js';

const date={year:2019,month:4,day:1};
const fixture=()=>({
  accounts:[{id:'bank',name:'CBE',type:'Checking',openingBalance:5000,emoji:'🏦'},
    {id:'cash',name:'Cash',type:'Cash',openingBalance:100}],
  categories:[{id:'food',name:'ምሳ',type:'expense',emoji:'🍽️'},
    {id:'home',name:'Home',type:'expense'},{id:'salary',name:'Salary',type:'income'}],
  transactions:[
    {id:'income1',type:'income',categoryId:'salary',accountId:'bank',amount:2000,date,note:'ደመወዝ'},
    {id:'expense1',type:'expense',categoryId:'food',accountId:'bank',amount:300,date,splits:[{categoryId:'food',amount:150},{categoryId:'home',amount:150}]},
    {id:'pagumen',type:'expense',categoryId:'food',accountId:'cash',amount:20,date:{year:2019,month:13,day:6}}],
  transfers:[{id:'transfer1',fromAccountId:'bank',toAccountId:'cash',amount:100,date}],
  loans:[{id:'loan1',person:'Test borrower',accountId:'bank',amount:500,date,repayments:[{id:'repay1',accountId:'cash',amount:200,date}]}],
  adjustments:[{id:'adjust1',accountId:'cash',amount:10,actual:410,calculated:400,date}],
  templates:[{id:'tpl1',label:'Lunch',type:'expense',categoryId:'food',accountId:'bank',amount:100}],
  settings:[{id:'goal_1',name:'Reserve',target:1000,deadline:null,archived:false,movements:[{date,amount:500,accountId:'bank',mode:'reserve'}]},
    {id:'rec_1',name:'Lunch schedule',type:'expense',amount:100,frequency:'monthly',start:date,accountId:'bank',categoryId:'food',paused:false,skipped:[]},
    {id:'budget_2019_4',total:700,limits:{food:300,home:400}}]
});
const backup=(data,backupVersion=6)=>({backupVersion,calendar:'ethiopian',data});
test('decimal fields accept cents but reject coercion, excess precision and invalid amounts',()=>{
  for(const x of [0,1.01,-2.99,'0',' 1.23 ','1.','.5'])assert.ok(validMoney(x),String(x));
  for(const x of [NaN,Infinity,1.001,'1.001','1e2','0x10',null,true,[],{},'', '1,000',Number.MAX_SAFE_INTEGER])assert.equal(validMoney(x),false,String(x));
  assert.equal(validMoney(-1,{min:0}),false);
  assert.equal(validMoney(101,{max:100}),false);
});
test('valid v6 and realistic legacy v1 backups pass unchanged',()=>{
  const f=fixture(),before=JSON.stringify(f);
  assert.deepEqual(validateBackup(backup(f)),[]);
  assert.equal(JSON.stringify(f),before);
  const old=structuredClone(f);delete old.adjustments;delete old.templates;old.settings=[];delete old.transactions[1].splits;
  assert.deepEqual(validateBackup(backup(old,1)),[]);
});
const invalid=[
  ['unknown account',d=>d.transactions[0].accountId='missing'],
  ['wrong category type',d=>d.transactions[0].categoryId='home'],
  ['bad Ethiopian date',d=>d.transactions[2].date.year=2018],
  ['negative amount',d=>d.transactions[0].amount=-1],
  ['duplicate record',d=>d.transactions.push({...d.transactions[0]})],
  ['split mismatch',d=>d.transactions[1].splits[1].amount=149],
  ['self-transfer',d=>d.transfers[0].toAccountId='bank'],
  ['overpayment',d=>d.loans[0].repayments[0].amount=501],
  ['invalid repayment account',d=>d.loans[0].repayments[0].accountId='missing'],
  ['reconciliation mismatch',d=>d.adjustments[0].actual=99],
  ['unsafe emoji',d=>d.accounts[0].emoji='<img src=x onerror=alert(1)>'],
  ['reserved property id',d=>d.categories.push({id:'__proto__',name:'x',type:'expense'})],
  ['cyclic category',d=>{d.categories[0].parentId='home';d.categories[1].parentId='food';}],
  ['invalid template',d=>d.templates[0].categoryId='missing'],
  ['invalid goal movement',d=>d.settings[0].movements[0].amount=-500],
  ['bad recurring schedule',d=>d.settings[1].frequency='daily'],
  ['bad budget limit',d=>d.settings[2].limits.food=-1],
  ['non-array store',d=>d.accounts={}]
];
for(const [name,mutate] of invalid)test('rejects '+name+' before it reaches storage',()=>{
  const before=fixture(),after=structuredClone(before);mutate(after);
  assert.ok(validateBackup(backup(after)).length);
  const saved=JSON.stringify(after);
  assert.throws(()=>assertLedgerChange(before,after));
  assert.equal(JSON.stringify(after),saved);
});
test('legacy errors remain repairable, referential deletions are blocked, and merge is conservative',()=>{
  const valid=fixture(),bad=structuredClone(valid);bad.accounts[0].emoji='<legacy>';
  assert.doesNotThrow(()=>assertLedgerChange(bad,valid));
  const missing=structuredClone(valid);missing.accounts.shift();
  assert.throws(()=>assertLedgerChange(valid,missing),/missing record/);
  assert.deepEqual(mergeBackupData(valid,valid),valid);
  const conflicting=structuredClone(valid);conflicting.transactions[0].amount=1000;
  assert.throws(()=>mergeBackupData(valid,conflicting),/Conflict/);
});
test('restore checks the full ledger, including reference data and settings',()=>{
  const f=fixture(),reordered=structuredClone(f);reordered.transactions.reverse();
  assert.doesNotThrow(()=>assertSameLedger(f,reordered));
  for(const key of STORES){const changed=structuredClone(f);changed[key][0].name='changed';assert.throws(()=>assertSameLedger(f,changed),/Nothing was replaced/);}
});
test('reserved savings cannot be spent; plans do not post transactions',()=>{
  const f=fixture(),changed=structuredClone(f);
  assert.equal(goalProgress(f.settings[0]).saved,500);
  assert.equal(reservedSavings(f.settings,'bank'),500);
  assert.deepEqual(nextRecurring(f.settings[1],f.transactions),{n:0,date});
  changed.transactions.push({id:'big',type:'expense',categoryId:'food',accountId:'bank',date,amount:5601});
  assert.throws(()=>assertReservedFunds(f,changed),/reserved savings/);
});
const source=readFileSync('app.js','utf8');
globalThis.document={documentElement:{dataset:{theme:'dark',channel:'beta'}},querySelector:()=>null};
const moduleSource=source.replace(/'\.\/lib\.js(?:\?[^']*)?'/g,JSON.stringify(new URL('../lib.js',import.meta.url).href)).replace('\ninit();','\n')+
  '\nexport {state,pageHTML,modalHTML,accountBalance,accountBalanceAt,totalAccountBalance,monthTotals,categoryExpenseTotals,bindFormSubmit};export function privacy(v){privateAmounts=v;}';
const m=await import('data:text/javascript;base64,'+Buffer.from(moduleSource).toString('base64'));
function reset(){Object.assign(m.state,{data:{...fixture(),snapshots:[]},reportYear:2019,reportMonth:4,compareSelectedMonth:4,compareA:1,compareB:2,compareMetric:'income-expense',walletSelectedId:'bank',walletHistoryYear:2019,modal:null,txFilter:{sort:'newest',scope:'month',q:'',type:'all',accountId:'all',categoryId:'all'}});m.privacy(false);}
test('combined income, expense, split, transfer, loan, repayment, reconciliation and Pagumen stay correct',()=>{
  reset();const t=m.monthTotals(2019,4);
  assert.deepEqual([t.income,t.expense,t.net],[2000,300,1700]);
  assert.deepEqual(m.categoryExpenseTotals(2019,4),{food:150,home:150});
  assert.equal(m.accountBalance('bank'),6100);
  assert.equal(m.accountBalance('cash'),390);
  assert.equal(m.totalAccountBalance(),6490);
  assert.equal(m.accountBalanceAt('cash',2019,4),410);
  assert.equal(m.monthTotals(2019,12).expense,20);
});
test('every application page renders populated data in both approved themes without mutating ledger',()=>{
  reset();const before=JSON.stringify(m.state.data);
  const pages=['dashboard','transactions','accounts','accountHistory','accountManage','transferHistory','reconciliationHistory','compare','analytics','spending','more','plan','goals','recurring','loans','settings','categories','templates','backup'];
  for(const theme of ['light','dark'])for(const privacy of [false,true]){
    document.documentElement.dataset.theme=theme;m.privacy(privacy);
    for(const page of pages){m.state.page=page;const html=m.pageHTML();assert.ok(html.includes('<main'),page);assert.doesNotMatch(html,/>NaN(?: |<)|>undefined</,page);}
  }
  assert.equal(JSON.stringify(m.state.data),before);
});
test('private monetary form inputs are masked in all forms, and breakdown values do not leak',()=>{
  reset();m.privacy(true);
  for(const [modal,input] of [
    [{type:'tx',editId:'income1',values:m.state.data.transactions[0]},'txAmount'],
    [{type:'account',accountId:'bank'},'accOpening'],
    [{type:'transfer'},'trAmount'],
    [{type:'loan'},'loanAmount'],
    [{type:'repay',loanId:'loan1'},'repayAmount'],
    [{type:'reconcile',accountId:'cash'},'recActual'],
    [{type:'template',templateId:'tpl1'},'tplAmount'],
    [{type:'goal',goalId:'goal_1'},'goalTarget'],
    [{type:'goalMove',goalId:'goal_1'},'goalAmount'],
    [{type:'recurring',recId:'rec_1'},'recAmount'],
    [{type:'budget'},'budgetTotal']
  ]){m.state.modal=modal;assert.match(m.modalHTML(),new RegExp('<input[^>]*id="'+input+'"[^>]*type="password"'),input);}
  m.state.modal={type:'breakdown',breakdownType:'income'};
  const html=m.modalHTML();assert.match(html,/••••••/);assert.doesNotMatch(html,/2,000/);
});

test('save lock prevents a second click or closing a form during a pending write and unlocks after completion',async()=>{
  let listener,finish,calls=0;
  const buttons=[{disabled:false},{disabled:false}];
  const form={addEventListener:(type,fn)=>{assert.equal(type,'submit');listener=fn;},closest:()=>({querySelectorAll:()=>buttons})};
  m.bindFormSubmit(form,async()=>{calls++;await new Promise(r=>finish=r);});
  const event={preventDefault(){}};
  const first=listener(event);
  assert.ok(buttons.every(b=>b.disabled));
  await listener(event);assert.equal(calls,1);
  finish();await first;assert.ok(buttons.every(b=>!b.disabled));
  const second=listener(event);assert.equal(calls,2);finish();await second;
});
