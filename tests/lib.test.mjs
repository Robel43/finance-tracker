import test from 'node:test';
import assert from 'node:assert/strict';
import { SORTS, newestFirst, createdAt, validateBackup, daysInEthMonth, dateKey } from '../lib.js';

const id = (p, n) => `${p}_${(1.79e12 + n).toString(36)}_x`;
const date = (month, day, year = 2019) => ({ year, month, day });
const tx = (n, d, amount = 10) => ({ id: id('tx', n), type: 'expense', amount, date: d, accountId: 'acc_a', categoryId: 'cat_a' });
const backup = () => ({ backupVersion: 1, calendar: 'ethiopian', data: {
  accounts: [{ id: 'acc_a', name:'Cash',type:'Cash',openingBalance:0 }, { id: 'acc_b', name:'Bank',type:'Checking',openingBalance:0 }], categories: [{ id: 'cat_a', name:'Food',type:'expense' }], settings: [{ id: 'prefs' }],
  transactions: [tx(1, date(4, 14))],
  transfers: [{ id: id('tr', 2), fromAccountId: 'acc_a', toAccountId: 'acc_b', amount: 5, date: date(13, 5) }],
  loans: [{ id: id('loan', 3), accountId: 'acc_a', person:'Sample borrower', amount: 100, date: date(1, 1), repayments: [{ id: id('repay', 4), accountId: 'acc_b', amount: 40, date: date(2, 1) }] }]
}});

test('same-day, backdated and recently added ordering', () => {
  const a = tx(1, date(4, 14), 50), b = tx(2, date(4, 14), 5), old = tx(3, date(4, 1), 500);
  const run = k => [a, b, old].sort(SORTS[k][1]);
  assert.deepEqual(run('newest'), [b, a, old]);
  assert.deepEqual(run('added'), [old, b, a]);
  assert.deepEqual(run('oldest'), [old, a, b]);
  assert.deepEqual(run('high'), [old, a, b]);
  assert.deepEqual(run('low'), [b, a, old]);
});
test('malformed ids have a stable fallback', () => {
  const x = { id: 'legacy', date: date(1, 1) }, y = { id: 'tx_zz_1', date: date(1, 1) };
  assert.equal(createdAt(x), 0);
  assert.deepEqual([x, y].sort(newestFirst), [y, x].sort(newestFirst));
});
test('Ethiopian calendar boundaries', () => {
  assert.equal(daysInEthMonth(2019, 13), 6);
  assert.equal(daysInEthMonth(2018, 13), 5);
  assert.ok(dateKey(date(13, 6)) < dateKey(date(1, 1, 2020)));
});
test('valid v1 backup is accepted and not modified', () => {
  const p = backup(), before = JSON.stringify(p);
  assert.deepEqual(validateBackup(p), []);
  assert.equal(JSON.stringify(p), before);
});
test('invalid backups are rejected', () => {
  const cases = [
    p => p.backupVersion = 7, p => p.data.extra = [], p => p.data.accounts = [],
    p => p.data.transactions[0].amount = 'x', p => p.data.transactions[0].accountId = 'gone',
    p => p.data.transactions.push(p.data.transactions[0]), p => p.data.transfers[0].date = date(13, 7),
    p => p.data.loans[0].repayments = [null]
  ];
  for (const change of cases) { const p = backup(); change(p); assert.ok(validateBackup(p).length, String(change)); }
});

test('adjustments: cutoff, version 2 backup and validation', async () => {
  const { adjustmentTotal } = await import('../lib.js');
  const list = [{ id: id('adj', 9), accountId: 'acc_a', date: date(4, 14), amount: -650, calculated: 1000, actual: 350 }];
  assert.equal(adjustmentTotal(list, 'acc_a'), -650);
  assert.equal(adjustmentTotal(list, 'acc_a', dateKey(date(3, 30))), 0);
  assert.equal(adjustmentTotal(list, 'acc_b'), 0);
  const p = backup(); p.backupVersion = 2; p.data.adjustments = list;
  assert.deepEqual(validateBackup(p), []);
  p.data.adjustments = [{ ...list[0], accountId: 'gone' }];
  assert.ok(validateBackup(p).length);
});

test('duplicate detection', async () => {
  const { findDuplicate } = await import('../lib.js');
  const a = tx(1, date(4, 14));
  assert.ok(findDuplicate([a], { ...a, id: 'new' }));
  assert.equal(findDuplicate([a], a), undefined);
  assert.equal(findDuplicate([a], { ...a, id: 'new', amount: 11 }), undefined);
});

test('budget summary', async () => {
  const { budgetSummary } = await import('../lib.js');
  const s = budgetSummary({ limits: { a: 100, b: 50 } }, { a: 120, c: 5 });
  assert.equal(s.total, 150);
  assert.equal(s.spent, 125);
  assert.equal(budgetSummary({ total: 500, limits: { a: 100 } }, {}).total, 500);
});

import { allocations, validateSplit, categoryPath, categoryMatches } from '../lib.js';
import { test as splitTest } from 'node:test';
import { strict as splitAssert } from 'node:assert';
splitTest('split allocations and category hierarchy',()=>{
 const cats=[{id:'a',name:'Home',type:'expense'},{id:'b',name:'Food',type:'expense',parentId:'a'}];
 const t={type:'expense',categoryId:'a',amount:2500,splits:[{categoryId:'a',amount:1500},{categoryId:'b',amount:1000}]};
 validateSplit(t,cats);splitAssert.equal(allocations(t).reduce((n,s)=>n+s.amount,0),2500);
 splitAssert.throws(()=>validateSplit({...t,amount:2499},cats));
 splitAssert.equal(categoryPath('b',cats),'Home / Food');splitAssert.ok(categoryMatches('b','a',cats));
 splitAssert.deepEqual(allocations({categoryId:'a',amount:5}),[{categoryId:'a',amount:5}]);
});

test('v3 split backup validation',()=>{const p=backup();p.backupVersion=3;p.data.categories=[{id:'cat_a',type:'expense',name:'Home'},{id:'cat_b',type:'expense',name:'Food',parentId:'cat_a'}];Object.assign(p.data.transactions[0],{tags:['essential'],splits:[{categoryId:'cat_a',amount:4},{categoryId:'cat_b',amount:6}]});assert.deepEqual(validateBackup(p),[]);p.data.transactions[0].splits[1].amount=7;assert.ok(validateBackup(p).length);p.data.transactions[0].splits[1].amount=6;p.data.categories[0].parentId='cat_b';assert.ok(validateBackup(p).length);});

import { groupConversion, categoryRollup } from '../lib.js';
test('group conversion preserves ids and rolls up direct and descendant amounts once',()=>{
 const cats=[{id:'e',name:'Electricity',type:'expense',group:'Utilities'},{id:'w',name:'Wifi',type:'expense',group:'Utilities'}];
 const converted=groupConversion(cats,'Utilities','u');
 assert.equal(converted.length,3);assert.equal(converted[1].parentId,'u');assert.equal(converted[2].parentId,'u');
 assert.equal(categoryRollup('u',converted,{e:150,w:100,u:20}),270);
});

import { validateGoal, goalProgress } from '../lib.js';
test('goal contributions, withdrawals, completion and validation',()=>{
 const g={id:'goal_a',name:'Emergency',target:100,deadline:date(13,5),archived:false,movements:[{amount:120,date:date(1,1)},{amount:-20,date:date(1,2)}]};
 assert.deepEqual(goalProgress(g),{saved:100,remaining:0,percent:100,complete:true});
 assert.throws(()=>validateGoal({...g,movements:[{amount:-1,date:date(1,1)}]}));
 assert.throws(()=>validateGoal({...g,deadline:date(13,6,2018)}));
 assert.throws(()=>validateGoal({...g,target:0}));
 const p=backup();p.backupVersion=3;p.data.settings.push(g);assert.deepEqual(validateBackup(p),[]);g.target=-1;assert.ok(validateBackup(p).length);
});

import { savingsEntries, savingsAccountDelta, fundedSavings, reservedSavings } from '../lib.js';
test('linked savings account effects, non-expense movements and legacy safety',()=>{
 const g={id:'goal_a',name:'Repayment',target:360000,deadline:null,archived:false,movements:[{amount:10000,date:date(1,1),accountId:'acc_a'},{amount:-3000,date:date(1,2),accountId:'acc_b'},{amount:500,date:date(1,3)}]};
 assert.equal(fundedSavings(g),7000);assert.equal(savingsAccountDelta([g],'acc_a'),-10000);assert.equal(savingsAccountDelta([g],'acc_b'),3000);assert.equal(savingsEntries([g]).reduce((n,m)=>n+m.amount,0),7000);assert.ok(savingsEntries([g]).every(m=>m.type==='savings'));assert.equal(savingsAccountDelta([g],'acc_b',dateKey(date(1,1))),0);
 const p=backup();p.backupVersion=4;p.data.settings.push(g);assert.deepEqual(validateBackup(p),[]);p.backupVersion=3;assert.ok(validateBackup(p).length);p.backupVersion=4;g.movements[0].accountId='missing';assert.ok(validateBackup(p).length);
 assert.throws(()=>validateGoal({...g,movements:[{amount:100,date:date(1,1)},{amount:-50,date:date(1,2),accountId:'acc_a'}]}));
});

import { recurringDate, recurringId, nextRecurring, validateRecurring } from '../lib.js';
test('recurring dates clamp short months and preserve anchor',()=>{
 const s={start:date(12,30),frequency:'monthly'};
 assert.deepEqual(recurringDate(s,1),date(13,6));assert.deepEqual(recurringDate(s,2),date(1,30,2020));
 assert.deepEqual(recurringDate({...s,frequency:'weekly'},1),date(1,1,2020));
 assert.deepEqual(recurringDate({...s,frequency:'annually'},1),date(12,30,2020));
});
test('recurring occurrence resolution and backup validation',()=>{
 const b=backup();b.backupVersion=5;b.data.categories[0].type='expense';
 const s={id:'rec_test',name:'Rent',type:'expense',amount:100,accountId:'acc_a',categoryId:'cat_a',start:date(1,1),frequency:'monthly',skipped:[1]};
 validateRecurring(s,b.data.accounts,b.data.categories);b.data.settings.push(s);
 assert.equal(nextRecurring(s,[]).n,0);assert.equal(nextRecurring(s,[{id:recurringId(s,0)}]).n,2);
 assert.deepEqual(validateBackup(b),[]);b.backupVersion=4;assert.ok(validateBackup(b).length);b.backupVersion=5;s.amount=-1;assert.ok(validateBackup(b).length);
});

test('conservative merge deduplicates and rejects conflicts', async()=>{
  const {mergeBackupData}=await import('../lib.js');
  const a={accounts:[{id:'a',name:'Cash'}]};
  assert.equal(mergeBackupData(a,a).accounts.length,1);
  assert.throws(()=>mergeBackupData(a,{accounts:[{id:'a',name:'Bank'}]}),/Conflict/);
});

test('reserve and transfer preserve total assets and isolate savings locations',()=>{
 const g={id:'goal_a',name:'Goal',target:10000,deadline:null,archived:false,movements:[{mode:'reserve',accountId:'acc_a',amount:2000,date:date(1,1)},{mode:'transfer',accountId:'acc_a',savingsAccountId:'acc_b',amount:3000,date:date(1,2)},{mode:'transfer',accountId:'acc_a',savingsAccountId:'acc_b',amount:-500,date:date(1,3)}]};
 assert.equal(validateGoal(g),4500);assert.equal(savingsAccountDelta([g],'acc_a'),-2500);assert.equal(savingsAccountDelta([g],'acc_b'),2500);assert.equal(reservedSavings([g],'acc_a'),2000);assert.equal(reservedSavings([g],'acc_b'),2500);assert.equal(fundedSavings(g),0);assert.equal(savingsEntries([g]).filter(m=>m.type==='expense').length,0);
 const p=backup();p.backupVersion=6;p.data.settings.push(g);assert.deepEqual(validateBackup(p),[]);p.backupVersion=5;assert.ok(validateBackup(p).length);
 assert.throws(()=>validateGoal({...g,movements:[...g.movements,{mode:'reserve',accountId:'acc_b',amount:-100,date:date(1,4)}]}));
});

test('reserved funds guard blocks worsening shortfall and permits release',async()=>{
 const {assertReservedFunds}=await import('../lib.js');
 const d={accounts:[{id:'a',name:'Cash',openingBalance:100}],transactions:[],loans:[],transfers:[],adjustments:[],settings:[{id:'goal_test',name:'Goal',target:100,movements:[{amount:80,accountId:'a',mode:'reserve',date:{year:2019,month:1,day:1}}]}]};
 const after=structuredClone(d);after.transactions.push({accountId:'a',type:'expense',amount:21});
 assert.throws(()=>assertReservedFunds(d,after),/reserved savings/);
 after.transactions[0].amount=20;assert.doesNotThrow(()=>assertReservedFunds(d,after));
});

test('transfer-funded savings guard protects destination and allows partial repair',async()=>{
 const {assertReservedFunds}=await import('../lib.js');
 const d={accounts:[{id:'a',name:'Cash',openingBalance:100},{id:'b',name:'Bank',openingBalance:0}],transactions:[],loans:[],transfers:[],adjustments:[],settings:[{id:'goal_test',movements:[{amount:80,accountId:'a',savingsAccountId:'b',mode:'transfer',date:{year:2019,month:1,day:1}}]}]};
 const after=structuredClone(d);after.transfers.push({fromAccountId:'b',toAccountId:'a',amount:1});assert.throws(()=>assertReservedFunds(d,after),/reserved savings/);
 const repair=structuredClone(after);repair.transactions.push({accountId:'b',type:'income',amount:1});assert.doesNotThrow(()=>assertReservedFunds(after,repair));
});

