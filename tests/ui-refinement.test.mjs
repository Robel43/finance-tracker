import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync('app.js','utf8'),css=readFileSync('interaction-ui.css','utf8'),baseCSS=readFileSync('styles.css','utf8');
globalThis.document={documentElement:{dataset:{theme:'dark',channel:'beta'}},querySelector:()=>null};
// Execute the actual render functions with a synthetic ledger, without opening IndexedDB.
const moduleSource=source.replace(/'\.\/lib\.js(?:\?[^']*)?'/g,JSON.stringify(new URL('../lib.js',import.meta.url).href)).replace('\ninit();','\n')+
  '\nexport {state,entryRecord,entryDetail,txListHTML,modalHTML,compare,analytics,dashboard,spending};export function privacy(v){privateAmounts=v;}';
const m=await import('data:text/javascript;base64,'+Buffer.from(moduleSource).toString('base64'));
const date={year:2019,month:4,day:1};
const makeLedger=()=>({
  accounts:[{id:'bank',name:'CBE',type:'Checking',openingBalance:5000},{id:'cash',name:'Cash',type:'Cash',openingBalance:100}],
  categories:[{id:'food',name:'Lunch',type:'expense'},{id:'home',name:'Home',type:'expense'},{id:'salary',name:'Salary',type:'income'}],
  transactions:[
    {id:'tx1',type:'expense',accountId:'bank',categoryId:'food',date,amount:150,note:'Lunch & <rice>',tags:['essential'],splits:[{categoryId:'food',amount:100},{categoryId:'home',amount:50}]},
    {id:'tx2',type:'income',accountId:'cash',categoryId:'salary',date,amount:5000,note:'Work'},
    {id:'tx3',type:'expense',accountId:'cash',categoryId:'home',date:{...date,month:2},amount:550}
  ],settings:[],adjustments:[],transfers:[],loans:[],templates:[],snapshots:[]
});
function reset(){Object.assign(m.state,{data:makeLedger(),reportYear:2019,reportMonth:4,compareSelectedMonth:4,compareA:1,compareB:2,compareMetric:'income-expense',page:'transactions',modal:null,txFilter:{sort:'newest',scope:'month',q:'',type:'all',accountId:'all',categoryId:'all'}});m.privacy(false)}
test('Entries show compact touch targets; details retain all actions and metadata',()=>{
  reset();const before=JSON.stringify(m.state.data),html=m.txListHTML();
  assert.equal((html.match(/data-entry-detail=/g)||[]).length,2);
  assert.match(html,/data-entry-detail="tx1"/);assert.match(html,/2 categories/);
  assert.doesNotMatch(html,/data-(?:edit|delete|duplicate)-tx=|entry-footer|entry-allocations/);
  m.state.modal={type:'entryDetail',entryId:'tx1'};const details=m.modalHTML();
  for(const attr of ['edit','delete','duplicate'])assert.match(details,new RegExp('data-'+attr+'-tx="tx1"'));
  assert.match(details,/Lunch &amp; &lt;rice&gt;/);assert.match(details,/essential/);assert.match(details,/Allocations/);assert.match(details,/100 ETB/);assert.match(details,/50 ETB/);
  assert.equal(JSON.stringify(m.state.data),before);
  m.state.modal=null;m.state.txFilter.q='work';assert.match(m.txListHTML(),/data-entry-detail="tx2"/);assert.doesNotMatch(m.txListHTML(),/data-entry-detail="tx1"/);
});
test('Savings detail provides history, never ordinary ledger edit/delete; privacy hides values',()=>{
  reset();m.privacy(true);const tx={...m.state.data.transactions[0],type:'savings',goalId:'goal_1',amount:1234567,splits:[]};
  const html=m.entryDetail(tx);assert.match(html,/Savings history/);assert.doesNotMatch(html,/data-(edit|delete|duplicate)-tx|1,234,567|1234567/);
  assert.doesNotMatch(m.entryDetail(m.state.data.transactions[0]),/150 ETB|100 ETB|50 ETB/);
});
test('Add form keeps note among essential fields; quick amounts never wrap, optional inputs remain available',()=>{
  reset();m.state.modal={type:'tx',values:{type:'expense',amount:'',accountId:'bank',categoryId:'food',date}};
  const html=m.modalHTML();
  assert.ok(html.indexOf('id="txNote"')<html.indexOf('id="txExtras"'));
  assert.match(html,/id="txExtras" class="tx-extras" hidden/);
  assert.equal((html.match(/data-action="addAmount"/g)||[]).length,5);
  for(const id of ['txAmount','txAccount','txCategory','txYear','txMonth','txDay','txNote','txTags','splitRows','startSplit'])assert.match(html,new RegExp('id="'+id+'"'));
  assert.match(css,/\.tx-modal\.form-sheet \.amount-chips\{display:flex;flex-wrap:nowrap;overflow-x:auto/);
  m.state.modal={type:'tx',editId:'tx1',values:m.state.data.transactions[0]};
  assert.match(m.modalHTML(),/id="txExtras" class="tx-extras" >/);
  assert.match(m.modalHTML(),/value="essential"/);
});
test('Insights chart precedes the single compact YTD panel and totals use actual selected period',()=>{
  reset();m.state.page='compare';let html=m.compare();
  assert.ok(html.indexOf('compare-chart-card')<html.indexOf('compare-ytd-card'));
  assert.equal((html.match(/compare-ytd-card/g)||[]).length,1);
  assert.doesNotMatch(html,/grid compare-ytd/);
  assert.match(html,/id="compareYtdIncome" class="income-text"><span class="amount-number">5,000/);
  assert.match(html,/id="compareYtdExpense" class="expense-text"><span class="amount-number">700/);
  m.state.compareSelectedMonth=2;html=m.compare();assert.match(html,/id="compareYtdExpense" class="expense-text"><span class="amount-number">550/);
  assert.match(source,/if\(ye\)ye\.innerHTML=financialAmount\(ytd\.expense\)/);
});
test('Semantic chart and Home colors share theme tokens; both themes render without modifying ledger',()=>{
  reset();const before=JSON.stringify(m.state.data);
  assert.doesNotMatch(baseCSS,/--chart-series-income:#75b9ff|--chart-series-expense:#ffb78b/);
  assert.match(css,/\.home-flow-item\.income \.flow-text strong\{color:var\(--chart-income\)}/);
  assert.match(css,/\.home-flow-item\.expense \.flow-text strong\{color:var\(--chart-expense\)}/);
  for(const theme of ['light','dark']){document.documentElement.dataset.theme=theme;for(const page of ['dashboard','compare','analytics','spending']){m.state.page=page;assert.match(m[page](),/<main data-current-page=/)}}
  assert.equal(JSON.stringify(m.state.data),before);
});
test('Compare summary keeps full numbers separate from currency, even after month selection',()=>{
  reset();m.state.page='compare';
  m.state.data.transactions[1].amount=61464.25;
  m.state.data.transactions[0].amount=65489;
  let html=m.compare();
  assert.match(html,/id="compareSelectedIncome"><span class="amount-number">61,464\.25<\/span><span class="amount-unit">ETB<\/span>/);
  assert.match(html,/id="compareSelectedExpense"><span class="amount-number">65,489<\/span>/);
  assert.match(html,/id="compareSelectedNet"><span class="amount-number">-4,024\.75<\/span>/);
  for(const part of ['income','expense','net'])assert.ok(source.includes('innerHTML=financialAmount(t.'+part+')'));
  assert.match(css,/\.chart-summary-grid \.chart-stat,[\s\S]*?min-width:min-content;display:flex;flex-direction:column/);
  assert.match(css,/\.chart-stat \.amount-number,[\s\S]*?white-space:nowrap;overflow-wrap:normal/);
  m.privacy(true);html=m.compare();
  assert.match(html,/id="compareSelectedIncome"><span class="amount-number">••••••<\/span>/);
});
