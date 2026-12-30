import { bucketKey, dateKeyToDbDate, listBuckets, toDateKey } from '../utils/businessTime.js';
import { dec, groupOverdueBills, orderNetAmount, spotSaleAmounts, sumBy } from './finance.service.js';

export const DAY_MS = 24 * 60 * 60 * 1000;
/** Most rows a work list sends; its total still counts every row */
export const WORK_LIST_LIMIT = 100;
export const RANKING_SIZE = 5;

const NON_CASH_METHODS = { BANK_TRANSFER: 'Bank transfer', EASYPAISA: 'Easypaisa', JAZZCASH: 'JazzCash', CHEQUE: 'Cheque' };
const COUNTER_LINE_NAMES = {
  CUSTOM_WATER: 'Custom water',
  WATER_REFILL: '19L water refill',
  EXTRA_CAP: 'Extra caps',
  EXTRA_CHARGE: 'Extra charges'
};
// Counter lines that are not a finished product, so they do not count as units sold
const NOT_PRODUCT_LINES = [...Object.keys(COUNTER_LINE_NAMES), 'RAW_MATERIAL'];
const LOOSE_BOTTLE_LINES = ['BOTTLE', 'UNIT'];

export const money = (decimal) => decimal.toDecimalPlaces(2).toNumber();
export const inRange = (range, field = 'createdAt') => (row) => row[field] >= range.start && row[field] <= range.end;
export const toDay = (dbDate) => (dbDate ? dbDate.toISOString().slice(0, 10) : null);

// Figures

/** A percentage only makes sense against a positive starting value; otherwise only the amount is given */
const compare = (current, previous) => ({
  value: current && money(current),
  change: current && previous && {
    amount: money(current.minus(previous)),
    percent: previous.gt(0) ? current.minus(previous).div(previous).times(100).toDecimalPlaces(1).toNumber() : null
  }
});

/** Measures the period and the equally long period before it. A measure returns null when it does not apply. */
export const figureFor = (range) => (measure) => compare(measure(range), range.previous && measure(range.previous));

/** What every dashboard says about its period */
export const periodInfo = ({ period, range }) => ({ period, bucket: range.bucket, comparisonLabel: range.previous?.label || null });

/** Buckets of the period up to now, or up to the latest record when one is dated later today */
export const bucketsFor = ({ now, range }, rows) => {
  const lastAt = rows.reduce((latest, row) => (row.createdAt > latest ? row.createdAt : latest), now);
  return listBuckets(range.start, lastAt, range.bucket);
};

/**
 * Adds rows up per bucket and series, keeping empty buckets as zero.
 *
 * @param {Array} buckets - From bucketsFor.
 * @param {string} bucket - Bucket size of the period.
 * @param {Array<{ createdAt: Date }>} rows - Rows inside the period.
 * @param {Record<string, (row: object) => import('@prisma/client').Prisma.Decimal|number>} series - Amount a row adds to each series.
 */
export const seriesFor = (buckets, bucket, rows, series) => {
  const names = Object.keys(series);
  const totals = new Map(buckets.map((b) => [b.key, Object.fromEntries(names.map((name) => [name, dec(0)]))]));
  for (const row of rows) {
    const entry = totals.get(bucketKey(row.createdAt, bucket));
    for (const name of names) entry[name] = entry[name].plus(series[name](row));
  }
  return buckets.map((b) => ({ ...b, ...Object.fromEntries(names.map((name) => [name, money(totals.get(b.key)[name])])) }));
};

/** Totals of the same series over all rows */
export const splitTotals = (rows, series) =>
  Object.fromEntries(Object.entries(series).map(([name, amount]) => [name, money(sumBy(rows, amount))]));

/** Adds [name, amount] entries up by name and returns the five largest */
export const rank = (entries) => {
  const totals = new Map();
  for (const [name, amount] of entries) totals.set(name, (totals.get(name) || dec(0)).plus(amount));
  return [...totals]
    .filter(([, amount]) => amount.gt(0))
    .sort((a, b) => b[1].comparedTo(a[1]) || a[0].localeCompare(b[0]))
    .slice(0, RANKING_SIZE)
    .map(([name, amount]) => ({ name, amount: money(amount) }));
};

// Sales and money received

const isBankReceipt = (receipt) => String(receipt.method || 'CASH').toUpperCase() in NON_CASH_METHODS;

/** Every sale before GST, from orders and the counter */
export const listSales = ({ orders, spotSales }) => [
  ...orders.map((o) => ({ createdAt: o.createdAt, amount: orderNetAmount(o) })),
  ...spotSales.map((s) => ({ createdAt: s.createdAt, amount: spotSaleAmounts(s).total }))
];

/** All money received, from order payments and the counter */
export const listReceipts = ({ payments, spotSales }) => [
  ...payments.map((p) => ({ createdAt: p.createdAt, amount: dec(p.amount), method: p.type, source: 'orders' })),
  ...spotSales.map((s) => ({ createdAt: s.createdAt, amount: spotSaleAmounts(s).received, method: s.paymentMethod, source: 'counter' }))
];

export const totalAmount = (rows) => sumBy(rows, (row) => row.amount);

/** Series that split money received into cash and bank */
export const CASH_BANK_SERIES = {
  cash: (receipt) => (isBankReceipt(receipt) ? 0 : receipt.amount),
  bank: (receipt) => (isBankReceipt(receipt) ? receipt.amount : 0)
};

export const receiptMethodEntries = (receipts) => receipts.map((r) => [
  isBankReceipt(r) ? NON_CASH_METHODS[String(r.method).toUpperCase()] : 'Cash',
  r.amount
]);

export const productSalesEntries = ({ orders, spotSales }) => {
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

// Units

export const orderUnits = (order) => order.items.reduce((sum, i) => sum + (i.quantity || 0), 0);

/** Products sold, in packs or bottles as they are sold; loose bottles count as part of a pack */
export const listUnitsSold = ({ orders, spotSales }) => [
  ...orders.flatMap((o) => o.items.map((i) => ({
    createdAt: o.createdAt, product: i.item?.name || 'Unnamed product', customer: o.customer?.name, amount: dec(i.quantity)
  }))),
  ...spotSales.flatMap((s) => s.items.filter((i) => !NOT_PRODUCT_LINES.includes(i.saleType)).map((i) => ({
    createdAt: s.createdAt,
    product: i.item?.name || 'Unnamed product',
    customer: s.customer?.name,
    amount: LOOSE_BOTTLE_LINES.includes(i.saleType) ? dec(i.quantity).div(Math.max(1, i.item?.packSize || 1)) : dec(i.quantity)
  })))
];

// Current state

const daysLate = (order, now) => {
  const today = toDateKey(now);
  const due = toDay(order.expectedDelivery);
  return due && due < today ? Math.round((dateKeyToDbDate(today) - dateKeyToDbDate(due)) / DAY_MS) : 0;
};

export const openOrderStatus = ({ total, late, dueToday, rows }, now) => ({
  total,
  late,
  dueToday,
  dueLater: total - late - dueToday,
  // The list starts with the earliest due date
  mostDaysLate: rows.length > 0 ? daysLate(rows[0], now) : 0
});

export const openOrderList = ({ total, rows }, now, extra = () => ({})) => ({
  total,
  rows: rows.map((o) => ({
    id: o.id,
    customerName: o.customer?.name || 'Unknown customer',
    items: o.items.map((i) => `${i.quantity} x ${i.item?.name || 'Item'}`).join(', '),
    dueDate: toDay(o.expectedDelivery),
    daysLate: daysLate(o, now),
    ...extra(o)
  }))
});

export const overdueBillList = (openBills, now) => {
  const overdue = groupOverdueBills(openBills, now);
  return {
    total: overdue.length,
    rows: overdue.slice(0, WORK_LIST_LIMIT).map((entry) => ({
      id: entry.customer.id,
      name: entry.customer.name,
      phone: entry.customer.phone,
      amount: money(entry.amount),
      billCount: entry.billCount,
      oldestDays: entry.oldestDays
    }))
  };
};

/** Splits materials with a reorder level into out of stock, low and enough. At the level itself is still enough. */
export const materialStock = (rawMaterials) => {
  const tracked = rawMaterials.filter((m) => dec(m.reorderLevel).gt(0));
  const share = (m) => dec(m.cachedQty).div(dec(m.reorderLevel));
  const low = tracked.filter((m) => share(m).lt(1)).sort((a, b) => share(a).comparedTo(share(b)));
  const out = low.filter((m) => dec(m.cachedQty).lte(0)).length;
  return {
    status: { total: tracked.length, available: tracked.length - low.length, low: low.length - out, out },
    lowStock: {
      total: low.length,
      rows: low.slice(0, WORK_LIST_LIMIT).map((m) => ({
        id: m.id,
        name: m.name,
        unit: m.unit,
        quantity: dec(m.cachedQty).toNumber(),
        reorderLevel: dec(m.reorderLevel).toNumber()
      }))
    }
  };
};

/** Departments that confirmed today's daily close */
export const dailyCloseStatus = (dailyClose) => {
  const steps = [
    ['Production', dailyClose?.pmConfirmed],
    ['Marketing', dailyClose?.mmConfirmed],
    ['Transport', dailyClose?.tmConfirmed],
    ['Admin', dailyClose?.adminConfirmed]
  ];
  const waitingFor = steps.filter(([, done]) => !done).map(([name]) => name);
  return { total: steps.length, confirmed: steps.length - waitingFor.length, waitingFor };
};
