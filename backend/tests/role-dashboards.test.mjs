// backend/tests/role-dashboards.test.mjs
import '../src/config/timezone.js';
import test from 'node:test';
import assert from 'node:assert/strict';

import { buildAccountsDashboard } from '../src/services/accountsDashboard.service.js';
import { buildAdminDashboard } from '../src/services/adminDashboard.service.js';
import { dailyCloseRange, loadExpectedCash } from '../src/services/dailyClose.service.js';
import { dec } from '../src/services/finance.service.js';
import { buildMarketingDashboard } from '../src/services/marketingDashboard.service.js';
import { buildOwnerDashboard } from '../src/services/ownerDashboard.service.js';
import { mineralCoverLitres, readBatch } from '../src/services/production.service.js';
import { buildProductionDashboard } from '../src/services/productionDashboard.service.js';
import { buildTransportDashboard } from '../src/services/transportDashboard.service.js';
import { resolvePeriod } from '../src/utils/businessTime.js';

const at = (text) => new Date(`${text}+05:00`);
const NOW = at('2026-03-31T14:30:00');
const SECRET_PRICE = 7777;

const context = (prefix = 'aquasphere', period = 'month') => ({
  prefix, now: NOW, period, range: resolvePeriod(period, NOW, at('2026-01-10T09:00:00'))
});
const noOpenOrders = { total: 0, late: 0, dueToday: 0, rows: [] };
const emptyList = { total: 0, rows: [] };
const emptyRows = () => ({
  orders: [], spotSales: [], payments: [], expenses: [], supplierPayments: [], purchases: [], unpaidPurchases: [],
  purchaseItems: [], recipeItems: [], rawMaterials: [], finishedGoods: [], batches: [], waitingBatches: [], waitingTotal: 0, users: [],
  deliveredOrders: [], vehicles: [], openOrders: noOpenOrders, openBills: [], dailyClose: null, drawerCash: dec(0),
  customerDebt: dec(0), supplierDebt: dec(0), bottlesWithCustomers: 0, bottleHolders: emptyList, inactiveCustomers: emptyList, followUps: emptyList
});
const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);

const tradingRows = () => ({
  ...emptyRows(),
  orders: [
    {
      createdAt: at('2026-03-02T10:00:00'), customerId: 'a', customer: { name: 'Ali' }, deliveryStatus: 'DELIVERED', withGst: true,
      items: [{ itemId: 'w', price: SECRET_PRICE, quantity: 3, item: { name: '19L Refill' } }]
    },
    {
      createdAt: at('2026-03-30T23:30:00'), customerId: 'a', customer: { name: 'Ali' }, deliveryStatus: 'PENDING', withGst: false,
      items: [{ itemId: 'p', price: SECRET_PRICE, quantity: 2, item: { name: '0.5L PET' } }]
    }
  ],
  spotSales: [{
    createdAt: at('2026-03-05T10:00:00'), customer: null, totalAmount: SECRET_PRICE, amountPaid: SECRET_PRICE, paymentMethod: 'JAZZCASH',
    items: [
      { saleType: 'WATER_REFILL', quantity: 9, unitPrice: 0 },
      { saleType: 'BOTTLE', quantity: 6, unitPrice: SECRET_PRICE / 6, item: { name: '0.5L PET', packSize: 12 } }
    ]
  }],
  payments: [{ createdAt: at('2026-03-03T10:00:00'), amount: SECRET_PRICE, type: 'CASH' }],
  expenses: [{ id: 'e', createdAt: at('2026-03-04T10:00:00'), amount: 500, category: 'Rent' }],
  supplierPayments: [{ createdAt: at('2026-03-04T10:00:00'), amount: 1200 }]
});

test('Owner, Admin and Accounts show the same sales and money received', () => {
  const rows = tradingRows();
  const [owner, admin, accounts] = [buildOwnerDashboard(rows, context()), buildAdminDashboard(rows, context()), buildAccountsDashboard(rows, context())];
  for (const role of [admin, accounts]) {
    assert.deepEqual(role.figures.sales, owner.figures.sales);
    assert.deepEqual(role.figures.received, owner.figures.received);
    assert.equal(sum(role.salesTrend, 'sales'), role.figures.sales.value);
  }
  assert.equal(owner.figures.sales.value, SECRET_PRICE * 6);
});

test('Accounts: cash, methods, categories and GST add up', () => {
  const data = buildAccountsDashboard(tradingRows(), context());
  assert.equal(data.figures.paidOut.value, 1700);
  assert.equal(data.figures.netCash.value, data.figures.received.value - 1700);
  assert.deepEqual(data.receivedSplit, { cash: SECRET_PRICE, bank: SECRET_PRICE });
  assert.equal(sum(data.receivedTrend, 'cash') + sum(data.receivedTrend, 'bank'), data.figures.received.value);
  assert.deepEqual(data.receivedByMethod.map((m) => m.name), ['Cash', 'JazzCash']);
  assert.deepEqual(data.paidOutByCategory, [{ name: 'Supplier payments', amount: 1200 }, { name: 'Rent', amount: 500 }]);
  assert.equal(data.balances.gstBilled, Math.round(SECRET_PRICE * 3 * 0.18));
});

test('Accounts: bills turn overdue exactly where the first age group ends', () => {
  const customer = { id: 'a', name: 'Ali' };
  const bill = (date) => ({ customer, billedAt: at(date), due: dec(10) });
  const { rightNow, workList } = buildAccountsDashboard({
    ...emptyRows(),
    openBills: [bill('2026-03-24T14:31:00'), bill('2026-03-24T14:30:00'), bill('2026-03-01T14:31:00'), bill('2026-03-01T14:30:00')]
  }, context());
  const { recent, late, old, overdue } = rightNow.unpaidBills;
  assert.deepEqual([recent.count, late.count, old.count, overdue], [1, 2, 1, 3]);
  assert.equal(workList.overdueBills.rows[0].billCount, overdue);
});

test('Accounts: supplier invoices show what is still due after part payments', () => {
  const invoice = (id, paid) => ({
    id, invoiceNo: id, grandTotal: 1000, purchaseDate: new Date('2026-03-10T00:00:00Z'), vendor: { name: 'Caps Ltd' }, ledgerEntries: [{ amount: paid }]
  });
  const { supplierInvoices } = buildAccountsDashboard({ ...emptyRows(), unpaidPurchases: [invoice('part', 400), invoice('settled', 1000)] }, context()).workList;
  assert.equal(supplierInvoices.total, 1);
  assert.deepEqual(supplierInvoices.rows[0], { id: 'part', vendorName: 'Caps Ltd', invoiceNo: 'part', date: '2026-03-10', due: 600, total: 1000 });
});

test('drawer cash is cash in minus cash out over the daily close range, and may be negative', async () => {
  const calls = [];
  const table = (field, amount) => ({ aggregate: async ({ where }) => { calls.push(where.createdAt); return { _sum: { [field]: amount } }; } });
  const db = {
    aquaspherePayment: table('amount', 100), aquasphereSpotSale: table('cashCollected', 50),
    aquasphereExpense: table('amount', 400), aquasphereVendorPayment: table('amount', null)
  };
  assert.equal(Number(await loadExpectedCash(db, 'aquasphere', dailyCloseRange('2026-03-31'))), -250);
  assert.ok(calls.every((c) => c.gte.getTime() === at('2026-03-31T05:00:00').getTime() && c.lt.getTime() === at('2026-04-01T05:00:00').getTime()));
});

test('Marketing holds no rupee amounts, and its cards match its charts', () => {
  const data = buildMarketingDashboard(tradingRows(), context());
  assert.ok(!JSON.stringify(data).includes(String(SECRET_PRICE)));
  assert.equal(data.figures.orders.value, sum(data.ordersTrend, 'delivered') + sum(data.ordersTrend, 'open'));
  assert.deepEqual(data.ordersSplit, { delivered: 1, open: 1 });
  assert.equal(data.figures.unitsSold.value, sum(data.unitsSoldTrend, 'units'));
  // Six loose bottles are half a pack, and counter refills are not a product
  assert.equal(data.figures.unitsSold.value, 5.5);
  assert.equal(data.figures.customers.value, 1);
  assert.deepEqual(data.topCustomers, [{ name: 'Ali', amount: 5 }]);
});

const batch = (fields) => ({
  id: 'b', batchDate: new Date('2026-03-10T00:00:00Z'), createdAt: at('2026-03-10T16:20:00'), status: 'COMPLETED', wasteQuantity: 0, remarks: null, ...fields
});
const summary = (row, prefix) => {
  const { main, other, broken, brokenSmall } = readBatch(row, prefix);
  return { main, other, broken, brokenSmall };
};

test('a batch is read the same way whichever fields it was saved in', () => {
  const remarks = JSON.stringify({ producedItems: [{ name: '19L Refill', quantity: 40 }, { name: '0.5L PET', quantity: 10 }] });
  assert.deepEqual(summary(batch({ remarks, quantity: 40, packs05L: 10, wasteQuantity: 5, brokenBottles05L: 3 }), 'aquasphere'), { main: 40, other: 10, broken: 5, brokenSmall: 3 });
  assert.deepEqual(summary(batch({ quantity: 40, packs05L: 10, brokenBottles05L: 3, brokenBottles15L: 1 }), 'aquasphere'), { main: 40, other: 10, broken: 4, brokenSmall: 3 });
  assert.deepEqual(summary(batch({ quantity: 10, packs05L: 10, outputItemId: 'p', outputItem: { name: '0.5L PET' } }), 'aquasphere'), { main: 0, other: 10, broken: 0, brokenSmall: 0 });
  assert.deepEqual(summary(batch({ qtyPure05L: 100, qtyMix15L: 60, brokenMix05L: 2 }), 'wadaana'), { main: 100, other: 60, broken: 2, brokenSmall: 2 });
  assert.deepEqual(summary(batch({ remarks: 'typed by hand', quantity: 5 }), 'aquasphere'), { main: 5, other: 0, broken: 0, brokenSmall: 0 });
});

test('a batch counts at the hour it was entered, or on its own day when entered later', () => {
  assert.deepEqual(readBatch(batch({}), 'aquasphere').madeAt, at('2026-03-10T16:20:00'));
  assert.deepEqual(readBatch(batch({ createdAt: at('2026-03-12T09:00:00') }), 'aquasphere').madeAt, at('2026-03-10T05:00:00'));
});

test('Production: cards match charts, and lost materials add up over batches', () => {
  const remarks = JSON.stringify({
    producedItems: [{ name: '19L Refill', quantity: 40 }],
    lossDetails: { wasteItems: [{ name: 'Large Caps', quantityLost: 2, unit: 'cap' }] }
  });
  const data = buildProductionDashboard({
    ...emptyRows(),
    batches: [batch({ id: '1', remarks, wasteQuantity: 2 }), batch({ id: '2', remarks, wasteQuantity: 2 }), batch({ id: '3', packs05L: 7, brokenBottles05L: 4 })],
    rawMaterials: [
      { id: 'o', name: 'Label', unit: 'kg', cachedQty: 0, reorderLevel: 5 },
      { id: 'l', name: 'Cap', unit: 'cap', cachedQty: 4, reorderLevel: 5 },
      { id: 'e', name: 'Wrap', unit: 'kg', cachedQty: 5, reorderLevel: 5 }
    ],
    finishedGoods: [{ name: '0.5L PET', packSize: 12, cachedQty: 120, factoryQty: 84, warehouseQty: 36 }, { name: 'Old stock', packSize: 1, cachedQty: 9, factoryQty: 0, warehouseQty: 0 }]
  }, context());
  assert.deepEqual([data.figures.main.value, data.figures.other.value, data.figures.batches.value, data.figures.broken.value], [80, 7, 3, 8]);
  assert.equal(sum(data.unitsMadeTrend, 'units'), 87);
  assert.deepEqual([sum(data.brokenTrend, 'small'), sum(data.brokenTrend, 'other')], [4, 4]);
  assert.deepEqual(data.brokenSplit, { small: 4, other: 4 });
  assert.deepEqual(data.rightNow.materials, { total: 3, available: 1, low: 1, out: 1 });
  assert.equal(data.workList.lowStock.total, 2);
  assert.deepEqual(data.finishedStock, [{ name: '0.5L PET', amount: 10, factory: 7, warehouse: 3 }, { name: 'Old stock', amount: 9, factory: 9, warehouse: 0 }]);
  assert.deepEqual(data.materialsLost.rows.map((m) => [m.name, m.quantity]), [['0.5L Empty Bottles', 4], ['Large Caps', 4], ['Small Caps', 4]]);
});

test('minerals cover as much water as the scarcest one allows', () => {
  const stock = (calcium, magnesium, sodium) => [
    { name: 'Calcium Chloride', cachedQty: calcium }, { name: 'Magnesium Sulphate', cachedQty: magnesium }, { name: 'Sodium Bicarbonate', cachedQty: sodium }
  ];
  assert.equal(mineralCoverLitres(stock(4, 1, 5)), 15141);
  assert.equal(mineralCoverLitres(stock(4, 1, 5).slice(0, 2)), 0);
});

const delivered = (fields) => ({ expectedDelivery: null, items: [{ quantity: 4 }], deliveries: [], ...fields });

test('Transport: a delivery counts once, on its own day, and returned bottles on theirs', () => {
  const returned = (deliveredAt, good, broken = 0) => ({ deliveredAt: at(deliveredAt), bottlesReturnedGood: good, bottlesReturnedBroken: broken });
  const data = buildTransportDashboard({
    ...emptyRows(),
    deliveredOrders: [
      delivered({ createdAt: at('2026-02-20T10:00:00'), deliveries: [returned('2026-02-20T10:00:00', 1), returned('2026-03-06T10:00:00', 5)] }),
      delivered({ createdAt: at('2026-03-09T10:00:00'), expectedDelivery: new Date('2026-03-09T00:00:00Z'), deliveries: [returned('2026-03-09T10:00:00', 2, 1)] }),
      delivered({ createdAt: at('2026-03-10T00:30:00'), expectedDelivery: new Date('2026-03-09T00:00:00Z'), deliveries: [returned('2026-03-10T00:30:00', 0)] })
    ],
    expenses: [{ id: 'f', createdAt: at('2026-03-08T10:00:00'), amount: 900, category: 'Fuel', vehicleId: 'v', vehicle: { name: 'Shehzore', plateNumber: 'LEA-1' } }],
    vehicles: [{ id: 'v', name: 'Shehzore', plateNumber: 'LEA-1', isActive: true }, { id: 'x', name: 'Loader', plateNumber: 'LEB-2', isActive: false }]
  }, context());
  assert.deepEqual([data.figures.delivered.value, data.figures.bottlesReturned.value, data.figures.costPerDelivery.value], [2, 8, 450]);
  assert.deepEqual([sum(data.deliveriesTrend, 'onTime'), sum(data.deliveriesTrend, 'late'), sum(data.unitsDeliveredTrend, 'units')], [1, 1, 8]);
  assert.deepEqual(data.deliveriesSplit, { onTime: 1, late: 1 });
  assert.deepEqual(data.rightNow.vehicles, { total: 2, active: 1 });
  assert.deepEqual(data.workList.vehicles.rows.map((v) => v.cost), [900, 0]);
});

test('Transport: cost per delivery is left out when nothing was delivered', () => {
  const { figures } = buildTransportDashboard(emptyRows(), context('wadaana'));
  assert.deepEqual(figures.costPerDelivery, { value: null, change: null });
  assert.equal(figures.unitsDelivered.value, 0);
});
