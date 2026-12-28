import { bucketKey, dateKeyToDbDate, listBuckets, resolvePeriod, toDateKey } from '../utils/businessTime.js';
import {
  RECEIVED_PAYMENT_FILTER,
  createCostModel,
  dec,
  groupOverdueBills,
  loadOpenBills,
  orderNetAmount,
  spotSaleAmounts,
  sumBy
} from './finance.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const RANKING_SIZE = 5;
const WORK_LIST_LIMIT = 100;
const OPEN_ORDER = { deliveryStatus: { in: ['PENDING', 'PARTIAL'] } };
const NON_CASH_METHODS = ['BANK_TRANSFER', 'EASYPAISA', 'JAZZCASH', 'CHEQUE'];
const COUNTER_LINE_NAMES = {
  CUSTOM_WATER: 'Custom water',
  WATER_REFILL: '19L water refill',
  EXTRA_CAP: 'Extra caps',
  EXTRA_CHARGE: 'Extra charges'
};

const isBankReceipt = (receipt) => NON_CASH_METHODS.includes(String(receipt.method || 'CASH').toUpperCase());
const money = (decimal) => decimal.toDecimalPlaces(2).toNumber();
const inRange = (range) => (row) => row.createdAt >= range.start && row.createdAt <= range.end;

/** Splits order payments and counter receipts into one list of money received */
const listReceipts = ({ payments, spotSales }) => [
  ...payments.map((p) => ({ createdAt: p.createdAt, amount: dec(p.amount), method: p.type })),
  ...spotSales.map((s) => ({ createdAt: s.createdAt, amount: spotSaleAmounts(s).received, method: s.paymentMethod }))
];

const listSales = ({ orders, spotSales }) => [
  ...orders.map((o) => ({ createdAt: o.createdAt, amount: orderNetAmount(o) })),
  ...spotSales.map((s) => ({ createdAt: s.createdAt, amount: spotSaleAmounts(s).total }))
];

const totalsFor = (rows, costs, range) => {
  const orders = rows.orders.filter(inRange(range));
  const spotSales = rows.spotSales.filter(inRange(range));
  const sales = sumBy(listSales({ orders, spotSales }), (r) => r.amount);
  const received = sumBy(listReceipts({ payments: rows.payments.filter(inRange(range)), spotSales }), (r) => r.amount);
  const expenses = sumBy(rows.expenses.filter(inRange(range)), (e) => dec(e.amount));
  const materialCost = sumBy(orders, costs.orderCost).plus(sumBy(spotSales, costs.spotSaleCost));
  return { sales, received, expenses, profit: sales.minus(materialCost).minus(expenses) };
};

/** A percentage only makes sense against a positive starting value; otherwise only the amount is given */
const compare = (current, previous) => ({
  value: money(current),
  change: previous && {
    amount: money(current.minus(previous)),
    percent: previous.gt(0) ? current.minus(previous).div(previous).times(100).toDecimalPlaces(1).toNumber() : null
  }
});

const rank = (entries) => {
  const totals = new Map();
  for (const [name, amount] of entries) totals.set(name, (totals.get(name) || dec(0)).plus(amount));
  return [...totals]
    .filter(([, amount]) => amount.gt(0))
    .sort((a, b) => b[1].comparedTo(a[1]) || a[0].localeCompare(b[0]))
    .slice(0, RANKING_SIZE)
    .map(([name, amount]) => ({ name, amount: money(amount) }));
};

const productEntries = ({ orders, spotSales }) => {
  const entries = orders.flatMap((o) => o.items.map((i) => [i.item?.name || 'Unnamed product', dec(i.price).times(i.quantity || 0)]));
  for (const sale of spotSales) {
    const lines = sale.items.map((i) => [
      COUNTER_LINE_NAMES[i.saleType] || i.item?.name || 'Unnamed product',
      dec(i.unitPrice).times(dec(i.quantity))
    ]);
    // Older counter sales have a total but no product lines; keep them so products add up to sales
    const remainder = spotSaleAmounts(sale).total.minus(sumBy(lines, ([, amount]) => amount));
    entries.push(...lines, ['Other counter sales', remainder]);
  }
  return entries;
};

const seriesFor = (buckets, bucket, rows, shape) => {
  const byKey = new Map(buckets.map((b) => [b.key, { ...b, ...shape.empty() }]));
  for (const row of rows) shape.add(byKey.get(bucketKey(row.createdAt, bucket)), row);
  return [...byKey.values()].map((b) => Object.fromEntries(
    Object.entries(b).map(([key, value]) => [key, typeof value === 'string' ? value : money(value)])
  ));
};

/**
 * Turns loaded rows into the Owner dashboard. Pure: no database access and no clock.
 *
 * @param {object} rows - Rows covering both the period and the period before it, plus the current state.
 * @param {{ now: Date, period: string, range: object }} context - Resolved period from resolvePeriod.
 */
export const buildOwnerDashboard = (rows, { now, period, range }) => {
  const costs = createCostModel(rows);
  const current = totalsFor(rows, costs, range);
  const previous = range.previous && totalsFor(rows, costs, range.previous);
  const figure = (key) => compare(current[key], previous && previous[key]);

  const periodRows = {
    orders: rows.orders.filter(inRange(range)),
    spotSales: rows.spotSales.filter(inRange(range)),
    payments: rows.payments.filter(inRange(range))
  };
  const sales = listSales(periodRows);
  const receipts = listReceipts(periodRows);
  const lastRecordAt = [...sales, ...receipts].reduce((latest, r) => (r.createdAt > latest ? r.createdAt : latest), now);
  const buckets = listBuckets(range.start, lastRecordAt, range.bucket);

  const todayKey = toDateKey(now);
  const overdue = groupOverdueBills(rows.openBills, now);
  const trackedMaterials = rows.rawMaterials.filter((m) => dec(m.reorderLevel).gt(0));
  const lowStock = trackedMaterials
    .filter((m) => dec(m.cachedQty).lt(dec(m.reorderLevel)))
    .sort((a, b) => dec(a.cachedQty).div(dec(a.reorderLevel)).comparedTo(dec(b.cachedQty).div(dec(b.reorderLevel))));
  const daysLate = (order) => {
    const dueKey = order.expectedDelivery?.toISOString().slice(0, 10);
    return dueKey && dueKey < todayKey ? Math.round((dateKeyToDbDate(todayKey) - dateKeyToDbDate(dueKey)) / DAY_MS) : 0;
  };
  const { total: openTotal, late, dueToday } = rows.openOrderCounts;
  const steps = [
    { name: 'Production', done: Boolean(rows.dailyClose?.pmConfirmed) },
    { name: 'Marketing', done: Boolean(rows.dailyClose?.mmConfirmed) },
    { name: 'Transport', done: Boolean(rows.dailyClose?.tmConfirmed) },
    { name: 'Admin', done: Boolean(rows.dailyClose?.adminConfirmed) }
  ];
  const ledger = (type) => dec(rows.vendorLedger.find((entry) => entry.type === type)?._sum.amount);
  const payable = ledger('PURCHASE').minus(ledger('PAYMENT'));

  return {
    period,
    bucket: range.bucket,
    comparisonLabel: range.previous?.label || null,
    figures: {
      sales: figure('sales'),
      received: figure('received'),
      expenses: figure('expenses'),
      profit: figure('profit')
    },
    unpricedMaterials: costs.unpricedMaterials,
    salesTrend: seriesFor(buckets, range.bucket, sales, {
      empty: () => ({ sales: dec(0) }),
      add: (b, row) => { b.sales = b.sales.plus(row.amount); }
    }),
    receivedTrend: seriesFor(buckets, range.bucket, receipts, {
      empty: () => ({ cash: dec(0), bank: dec(0) }),
      add: (b, row) => {
        const key = isBankReceipt(row) ? 'bank' : 'cash';
        b[key] = b[key].plus(row.amount);
      }
    }),
    receivedSplit: {
      cash: money(sumBy(receipts.filter((r) => !isBankReceipt(r)), (r) => r.amount)),
      bank: money(sumBy(receipts.filter(isBankReceipt), (r) => r.amount))
    },
    topProducts: rank(productEntries(periodRows)),
    topExpenses: rank(rows.expenses.filter(inRange(range)).map((e) => [e.category, dec(e.amount)])),
    rightNow: {
      openOrders: {
        total: openTotal,
        late,
        dueToday,
        dueLater: openTotal - late - dueToday,
        // The list starts with the earliest due date
        mostDaysLate: rows.openOrders.length > 0 ? daysLate(rows.openOrders[0]) : 0
      },
      materials: { total: trackedMaterials.length, available: trackedMaterials.length - lowStock.length },
      dailyClose: { total: steps.length, confirmed: steps.filter((s) => s.done).length, waitingFor: steps.filter((s) => !s.done).map((s) => s.name) }
    },
    workList: {
      openOrders: {
        total: openTotal,
        rows: rows.openOrders.map((o) => ({
          id: o.id,
          customerName: o.customer?.name || 'Unknown customer',
          items: o.items.map((i) => `${i.quantity} x ${i.item?.name || 'Item'}`).join(', '),
          dueDate: o.expectedDelivery ? o.expectedDelivery.toISOString().slice(0, 10) : null,
          daysLate: daysLate(o)
        }))
      },
      overdueBills: {
        total: overdue.length,
        rows: overdue.slice(0, WORK_LIST_LIMIT).map((entry) => ({
          id: entry.customer.id,
          name: entry.customer.name,
          phone: entry.customer.phone,
          amount: money(entry.amount),
          billCount: entry.billCount,
          oldestDays: entry.oldestDays
        }))
      },
      lowStock: {
        total: lowStock.length,
        rows: lowStock.slice(0, WORK_LIST_LIMIT).map((m) => ({
          id: m.id,
          name: m.name,
          unit: m.unit,
          quantity: dec(m.cachedQty).toNumber(),
          reorderLevel: dec(m.reorderLevel).toNumber()
        }))
      }
    },
    balances: {
      customersOwe: money(dec(rows.receivables._sum.currentBalance)),
      owedToSuppliers: money(payable.gt(0) ? payable : dec(0)),
      bottlesWithCustomers: rows.bottles ? rows.bottles._sum.cachedBottleBalance || 0 : null
    }
  };
};

const oldestRecordDate = async (db, prefix) => {
  const oldest = await Promise.all(['Order', 'SpotSale', 'Payment', 'Expense'].map((model) =>
    db[`${prefix}${model}`].findFirst({ orderBy: { createdAt: 'asc' }, select: { createdAt: true } })
  ));
  const dates = oldest.filter(Boolean).map((row) => row.createdAt);
  return dates.length > 0 ? new Date(Math.min(...dates)) : null;
};

/** Loads and builds the Owner dashboard for one tenant and period */
export const getOwnerDashboardData = async (db, prefix, period, now = new Date()) => {
  const range = resolvePeriod(period, now, period === 'all' ? await oldestRecordDate(db, prefix) : null);
  const createdAt = { gte: range.previous?.start || range.start, lte: range.end };
  const todayDbDate = dateKeyToDbDate(toDateKey(now));
  const tomorrowDbDate = new Date(todayDbDate.getTime() + DAY_MS);
  const countOpenOrders = (where) => db[`${prefix}Order`].count({ where: { ...OPEN_ORDER, ...where } });

  const [
    orders, spotSales, payments, expenses, purchaseItems, recipeItems, rawMaterials,
    openTotal, late, dueToday, openOrders, openBills, dailyClose, receivables, vendorLedger, bottles
  ] = await Promise.all([
    db[`${prefix}Order`].findMany({
      where: { createdAt, deliveryStatus: { not: 'CANCELLED' } },
      select: { createdAt: true, items: { select: { itemId: true, price: true, quantity: true, item: { select: { name: true } } } } }
    }),
    db[`${prefix}SpotSale`].findMany({
      where: { createdAt },
      select: {
        createdAt: true, amountPaid: true, cashCollected: true, debtAmount: true, creditAmount: true, totalAmount: true, paymentMethod: true,
        items: { select: { itemId: true, saleType: true, quantity: true, unitPrice: true, item: { select: { name: true, packSize: true } } } }
      }
    }),
    db[`${prefix}Payment`].findMany({
      where: { createdAt, ...RECEIVED_PAYMENT_FILTER },
      select: { createdAt: true, amount: true, type: true }
    }),
    db[`${prefix}Expense`].findMany({ where: { createdAt }, select: { createdAt: true, amount: true, category: true } }),
    db[`${prefix}PurchaseItem`].findMany({
      where: { purchase: { status: { not: 'CANCELLED' } } },
      select: { itemId: true, quantity: true, unitPrice: true, total: true }
    }),
    db[`${prefix}RecipeItem`].findMany({
      select: { finishedGoodId: true, rawMaterialId: true, quantityPerUnit: true, rawMaterial: { select: { name: true, isReturnable: true } } }
    }),
    db[`${prefix}Item`].findMany({
      where: { type: 'RAW_MATERIAL', archivedAt: null },
      select: { id: true, name: true, unit: true, cachedQty: true, reorderLevel: true }
    }),
    countOpenOrders(),
    countOpenOrders({ expectedDelivery: { lt: todayDbDate } }),
    countOpenOrders({ expectedDelivery: { gte: todayDbDate, lt: tomorrowDbDate } }),
    db[`${prefix}Order`].findMany({
      where: OPEN_ORDER,
      orderBy: [{ expectedDelivery: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      take: WORK_LIST_LIMIT,
      select: {
        id: true, expectedDelivery: true,
        customer: { select: { name: true } },
        items: { select: { quantity: true, item: { select: { name: true } } } }
      }
    }),
    loadOpenBills(db, prefix),
    db[`${prefix}DailyClose`].findUnique({ where: { date: todayDbDate } }),
    db[`${prefix}Customer`].aggregate({ _sum: { currentBalance: true }, where: { currentBalance: { gt: 0 }, archivedAt: null } }),
    db[`${prefix}VendorLedgerEntry`].groupBy({ by: ['type'], _sum: { amount: true } }),
    prefix === 'wadaana'
      ? null
      : db[`${prefix}Customer`].aggregate({ _sum: { cachedBottleBalance: true }, where: { cachedBottleBalance: { gt: 0 } } })
  ]);

  return buildOwnerDashboard({
    orders, spotSales, payments, expenses, purchaseItems, recipeItems, rawMaterials,
    openOrderCounts: { total: openTotal, late, dueToday }, openOrders, openBills, dailyClose, receivables, vendorLedger, bottles
  }, { now, period, range });
};
