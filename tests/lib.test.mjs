import test from 'node:test';
import assert from 'node:assert/strict';
import { SORTS, newestFirst, createdAt, validateBackup, daysInEthMonth, dateKey } from '../lib.js';

const id = (p, n) => `${p}_${(1.79e12 + n).toString(36)}_x`;
const date = (month, day, year = 2019) => ({ year, month, day });
const tx = (n, d, amount = 10) => ({ id: id('tx', n), type: 'expense', amount, date: d, accountId: 'acc_a', categoryId: 'cat_a' });
const backup = () => ({ backupVersion: 1, calendar: 'ethiopian', data: {
  accounts: [{ id: 'acc_a' }, { id: 'acc_b' }], categories: [{ id: 'cat_a' }], settings: [{ id: 'prefs' }],
  transactions: [tx(1, date(4, 14))],
  transfers: [{ id: id('tr', 2), fromAccountId: 'acc_a', toAccountId: 'acc_b', amount: 5, date: date(13, 5) }],
  loans: [{ id: id('loan', 3), accountId: 'acc_a', amount: 100, date: date(1, 1), repayments: [{ id: id('repay', 4), accountId: 'acc_b', amount: 40, date: date(2, 1) }] }]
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
    p => p.backupVersion = 3, p => p.data.extra = [], p => p.data.accounts = [],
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
