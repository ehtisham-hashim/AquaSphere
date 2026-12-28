// backend/tests/owner-dashboard.test.mjs
import '../src/config/timezone.js';
import test from 'node:test';
import assert from 'node:assert/strict';

import { listBuckets, resolvePeriod, toDateKey } from '../src/utils/businessTime.js';
import { applyAccountCredit, createCostModel, dec, groupOverdueBills, orderBillAmount, spotSaleAmounts } from '../src/services/finance.service.js';
import { buildOwnerDashboard } from '../src/services/ownerDashboard.service.js';

const at = (text) => new Date(`${text}+05:00`);
const NOW = at('2026-03-31T14:30:00');

const emptyRows = () => ({
  orders: [], spotSales: [], payments: [], expenses: [], purchaseItems: [], recipeItems: [], rawMaterials: [],
  openOrderCounts: { total: 0, late: 0, dueToday: 0 }, openOrders: [], openBills: [], dailyClose: null,
  receivables: { _sum: { currentBalance: null } }, vendorLedger: [], bottles: null
});
const build = (rows, period = 'month', now = NOW) =>
  buildOwnerDashboard({ ...emptyRows(), ...rows }, { now, period, range: resolvePeriod(period, now, at('2026-01-10T09:00:00')) });
const order = (createdAt, price, quantity = 1) => ({
  createdAt: at(createdAt),
  items: [{ itemId: 'fg', price, quantity, item: { name: '19L Water Bottle' } }]
});

test('dates use Pakistan time, not UTC', () => {
  assert.equal(toDateKey(new Date('2026-03-30T20:00:00Z')), '2026-03-31');
});

test('month is compared with the same days of the month before, capped at its last day', () => {
  const { start, previous } = resolvePeriod('month', NOW);
  assert.deepEqual([start, previous.start], [at('2026-03-01T00:00:00'), at('2026-02-01T00:00:00')]);
  assert.deepEqual(previous.end, at('2026-02-28T23:59:59.999'));
});

test('today and week are compared up to the same time of day', () => {
  assert.deepEqual(resolvePeriod('today', NOW).previous.end, at('2026-03-30T14:30:00'));
  const week = resolvePeriod('week', NOW);
  assert.deepEqual([week.start, week.previous.start, week.previous.end], [at('2026-03-25T00:00:00'), at('2026-03-18T00:00:00'), at('2026-03-24T14:30:00')]);
});

test('empty hours, days and months stay in the chart as zero', () => {
  assert.equal(listBuckets(at('2026-03-01T00:00:00'), NOW, 'day').length, 31);
  assert.deepEqual(build({}, 'all').salesTrend.map((b) => [b.key, b.sales]), [['2026-01', 0], ['2026-02', 0], ['2026-03', 0]]);
  assert.equal(build({}, 'today').salesTrend.length, 15);
});

test('totals agree between cards, trend, split and ranking', () => {
  const data = build({
    orders: [order('2026-03-01T00:10:00', 250, 4), order('2026-03-30T23:50:00', 100, 2), order('2026-02-10T10:00:00', 600)],
    spotSales: [{ createdAt: at('2026-03-05T10:00:00'), totalAmount: 300, amountPaid: 200, debtAmount: 100, paymentMethod: 'JAZZCASH', items: [{ saleType: 'WATER_REFILL', quantity: 2, unitPrice: 100 }] }],
    payments: [{ createdAt: at('2026-03-02T10:00:00'), amount: 500, type: 'CASH' }]
  });
  assert.deepEqual(data.figures.sales, { value: 1500, change: { amount: 900, percent: 150 } });
  assert.equal(data.salesTrend.reduce((sum, b) => sum + b.sales, 0), 1500);
  assert.equal(data.salesTrend[0].sales, 1000);
  assert.deepEqual(data.receivedSplit, { cash: 500, bank: 200 });
  assert.equal(data.figures.received.value, 700);
  assert.deepEqual(data.topProducts, [
    { name: '19L Water Bottle', amount: 1200 }, { name: '19L water refill', amount: 200 }, { name: 'Other counter sales', amount: 100 }
  ]);
});

test('no percentage is given when the earlier period was zero', () => {
  const { sales } = build({ orders: [order('2026-03-10T10:00:00', 400)] }).figures;
  assert.deepEqual(sales.change, { amount: 400, percent: null });
});

test('older counter sales fall back to the legacy columns', () => {
  const { total, received, debt } = spotSaleAmounts({ amountPaid: dec(0), cashCollected: dec(80), debtAmount: dec(0), creditAmount: dec(20), totalAmount: dec(0) });
  assert.deepEqual([total, received, debt].map(Number), [100, 80, 20]);
});

test('GST is added to the bill as a whole-rupee amount', () => {
  assert.equal(Number(orderBillAmount({ withGst: true, items: [{ price: 105, quantity: 1 }] })), 124);
});

test('overdue bills are grouped per customer and respect the day limit', () => {
  const ali = { id: 'a' };
  const sara = { id: 's' };
  const bills = [
    { customer: ali, billedAt: at('2026-03-01T14:30:00'), due: dec(100) },
    { customer: ali, billedAt: at('2026-03-24T14:30:00'), due: dec(50) },
    { customer: ali, billedAt: at('2026-03-30T10:00:00'), due: dec(999) },
    { customer: sara, billedAt: at('2026-03-20T10:00:00'), due: dec(400) }
  ];
  const summary = groupOverdueBills(bills, NOW).map((g) => [g.customer.id, Number(g.amount), g.billCount, g.oldestDays]);
  assert.deepEqual(summary, [['s', 400, 1, 11], ['a', 150, 2, 30]]);
  assert.equal(groupOverdueBills(bills, NOW, () => 60).length, 0);
});

test('money that cleared older debt is taken off the oldest bills first', () => {
  const ali = { id: 'a', currentBalance: dec(120) };
  const opening = { id: 'o', currentBalance: dec(900) };
  const bills = applyAccountCredit([
    { customer: ali, billedAt: at('2026-03-20T10:00:00'), due: dec(100) },
    { customer: ali, billedAt: at('2026-03-01T10:00:00'), due: dec(100) },
    { customer: opening, billedAt: at('2026-03-01T10:00:00'), due: dec(50) }
  ]);
  assert.deepEqual(bills.map((b) => [b.customer.id, b.billedAt.getDate(), Number(b.due)]), [['a', 1, 20], ['a', 20, 100], ['o', 1, 50]]);
});

test('material cost uses the weighted purchase price and lists materials without one', () => {
  const costs = createCostModel({
    purchaseItems: [{ itemId: 'cap', quantity: 100, total: 1000 }, { itemId: 'cap', quantity: 100, total: 2000 }],
    rawMaterials: [{ id: 'cap', name: '19L Caps' }],
    recipeItems: [
      { finishedGoodId: 'fg', rawMaterialId: 'cap', quantityPerUnit: 1, rawMaterial: { name: '19L Caps' } },
      { finishedGoodId: 'fg', rawMaterialId: 'label', quantityPerUnit: 1, rawMaterial: { name: 'Label' } },
      { finishedGoodId: 'fg', rawMaterialId: 'bottle', quantityPerUnit: 1, rawMaterial: { name: 'Empty 19L Bottles', isReturnable: true } }
    ]
  });
  assert.equal(Number(costs.orderCost({ items: [{ itemId: 'fg', quantity: 10 }] })), 150);
  assert.deepEqual(costs.unpricedMaterials, ['Label']);
});

test('materials at the reorder level are not low, and materials without a level are not tracked', () => {
  const material = (id, cachedQty, reorderLevel) => ({ id, name: id, unit: 'kg', cachedQty, reorderLevel });
  const { rightNow, workList } = build({ rawMaterials: [material('low', 4, 5), material('equal', 5, 5), material('untracked', 0, 0)] });
  assert.deepEqual(rightNow.materials, { total: 2, available: 1 });
  assert.deepEqual(workList.lowStock.rows.map((m) => m.id), ['low']);
});

test('an order due today is not late', () => {
  const open = (id, day) => ({ id, expectedDelivery: new Date(`${day}T00:00:00Z`), customer: { name: id }, items: [] });
  const { rightNow, workList } = build({
    openOrders: [open('late', '2026-03-29'), open('today', '2026-03-31')],
    openOrderCounts: { total: 3, late: 1, dueToday: 1 }
  });
  assert.deepEqual(workList.openOrders.rows.map((o) => o.daysLate), [2, 0]);
  assert.deepEqual(rightNow.openOrders, { total: 3, late: 1, dueToday: 1, dueLater: 1, mostDaysLate: 2 });
});
