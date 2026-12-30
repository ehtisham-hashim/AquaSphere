import { dateKeyToDbDate, resolvePeriod, toDateKey } from '../utils/businessTime.js';
import { DAY_MS, WORK_LIST_LIMIT } from './dashboardFigures.service.js';
import { RECEIVED_PAYMENT_FILTER, dec } from './finance.service.js';

const OPEN_ORDER = { deliveryStatus: { in: ['PENDING', 'PARTIAL'] } };
const NOT_CANCELLED = { deliveryStatus: { not: 'CANCELLED' } };
const INACTIVE_AFTER_DAYS = 7;

/**
 * Resolves the period, and the dates to load so the period before it is covered too.
 *
 * @param {Array<[string, string]>} dated - Models and date fields that decide where "all time" starts.
 */
export const loadPeriod = async (db, prefix, period, now, dated) => {
  let firstRecordAt = null;
  if (period === 'all') {
    const oldest = await Promise.all(dated.map(([model, field]) =>
      db[`${prefix}${model}`].findFirst({ orderBy: { [field]: 'asc' }, select: { [field]: true } })
    ));
    const dates = oldest.flatMap((row) => (row ? Object.values(row) : []));
    if (dates.length > 0) firstRecordAt = new Date(Math.min(...dates));
  }
  const range = resolvePeriod(period, now, firstRecordAt);
  return { range, dates: { gte: range.previous?.start || range.start, lte: range.end } };
};

// Records of the period

export const loadOrders = (db, prefix, createdAt) => db[`${prefix}Order`].findMany({
  where: { createdAt, ...NOT_CANCELLED },
  select: {
    createdAt: true, customerId: true, deliveryStatus: true, withGst: true,
    customer: { select: { name: true } },
    items: { select: { itemId: true, price: true, quantity: true, item: { select: { name: true } } } }
  }
});

export const loadSpotSales = (db, prefix, createdAt) => db[`${prefix}SpotSale`].findMany({
  where: { createdAt },
  select: {
    createdAt: true, amountPaid: true, cashCollected: true, debtAmount: true, creditAmount: true, totalAmount: true, paymentMethod: true,
    customer: { select: { name: true } },
    items: { select: { itemId: true, saleType: true, quantity: true, unitPrice: true, item: { select: { name: true, packSize: true } } } }
  }
});

export const loadPayments = (db, prefix, createdAt) => db[`${prefix}Payment`].findMany({
  where: { createdAt, ...RECEIVED_PAYMENT_FILTER },
  select: { createdAt: true, amount: true, type: true }
});

export const loadExpenses = (db, prefix, createdAt, where = {}) => db[`${prefix}Expense`].findMany({
  where: { createdAt, ...where },
  orderBy: { createdAt: 'desc' },
  select: {
    id: true, createdAt: true, amount: true, category: true, remarks: true, receiptUrl: true, vehicleId: true,
    vehicle: { select: { name: true, plateNumber: true } }
  }
});

export const loadSupplierPayments = (db, prefix, createdAt) => db[`${prefix}VendorPayment`].findMany({
  where: { createdAt },
  select: { createdAt: true, amount: true }
});

export const loadPurchases = (db, prefix, purchaseDate) => db[`${prefix}Purchase`].findMany({
  where: { purchaseDate, status: { not: 'CANCELLED' } },
  select: { purchaseDate: true, grandTotal: true }
});

export const loadBatches = (db, prefix, batchDate) => db[`${prefix}ProductionBatch`].findMany({
  where: { batchDate },
  orderBy: [{ batchDate: 'desc' }, { createdAt: 'desc' }],
  include: { outputItem: { select: { name: true } } }
});

/** Delivered orders with the delivery itself first; later rows are payments or returned bottles */
export const loadDeliveredOrders = async (db, prefix, deliveredAt) => {
  const orders = await db[`${prefix}Order`].findMany({
    where: { deliveryStatus: 'DELIVERED', deliveries: { some: { deliveredAt } } },
    select: {
      expectedDelivery: true,
      items: { select: { quantity: true } },
      deliveries: {
        select: { deliveredAt: true, bottlesReturnedGood: true, bottlesReturnedBroken: true },
        orderBy: { deliveredAt: 'asc' }
      }
    }
  });
  return orders.map((o) => ({ ...o, createdAt: o.deliveries[0].deliveredAt }));
};

// Current state

export const loadOpenOrders = async (db, prefix, now, extraFields = {}) => {
  const today = dateKeyToDbDate(toDateKey(now));
  const count = (where) => db[`${prefix}Order`].count({ where: { ...OPEN_ORDER, ...where } });
  const [total, late, dueToday, rows] = await Promise.all([
    count(),
    count({ expectedDelivery: { lt: today } }),
    count({ expectedDelivery: { gte: today, lt: new Date(today.getTime() + DAY_MS) } }),
    db[`${prefix}Order`].findMany({
      where: OPEN_ORDER,
      orderBy: [{ expectedDelivery: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      take: WORK_LIST_LIMIT,
      select: {
        id: true, expectedDelivery: true,
        customer: { select: { name: true } },
        items: { select: { quantity: true, item: { select: { name: true } } } },
        ...extraFields
      }
    })
  ]);
  return { total, late, dueToday, rows };
};

export const loadRawMaterials = (db, prefix) => db[`${prefix}Item`].findMany({
  where: { type: 'RAW_MATERIAL', archivedAt: null },
  select: { id: true, name: true, unit: true, cachedQty: true, reorderLevel: true }
});

export const loadDailyClose = (db, prefix, now) =>
  db[`${prefix}DailyClose`].findUnique({ where: { date: dateKeyToDbDate(toDateKey(now)) } });

export const loadCustomerDebt = async (db, prefix) => {
  const { _sum } = await db[`${prefix}Customer`].aggregate({
    _sum: { currentBalance: true },
    where: { currentBalance: { gt: 0 }, archivedAt: null }
  });
  return dec(_sum.currentBalance);
};

export const loadSupplierDebt = async (db, prefix) => {
  const ledger = await db[`${prefix}VendorLedgerEntry`].groupBy({ by: ['type'], _sum: { amount: true } });
  const sumOf = (type) => dec(ledger.find((entry) => entry.type === type)?._sum.amount);
  const owed = sumOf('PURCHASE').minus(sumOf('PAYMENT'));
  return owed.gt(0) ? owed : dec(0);
};

/** Returnable 19L bottles still with customers. Null for Wadaana, which has none. */
export const loadBottlesWithCustomers = async (db, prefix) => {
  if (prefix === 'wadaana') return null;
  const { _sum } = await db[`${prefix}Customer`].aggregate({
    _sum: { cachedBottleBalance: true },
    where: { cachedBottleBalance: { gt: 0 } }
  });
  return _sum.cachedBottleBalance || 0;
};

/**
 * Customers with no order or delivery for more than 7 days, most recently active first.
 *
 * @param {number} [limit] - Most rows to load; the total counts every inactive customer.
 */
export const loadInactiveCustomers = async (db, prefix, now, limit = WORK_LIST_LIMIT) => {
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - INACTIVE_AFTER_DAYS);
  const where = {
    archivedAt: null,
    createdAt: { lt: cutoff },
    OR: [{ lastDeliveryAt: null }, { lastDeliveryAt: { lt: cutoff } }],
    orders: { none: { createdAt: { gte: cutoff } } }
  };
  const [total, customers] = await Promise.all([
    db[`${prefix}Customer`].count({ where }),
    db[`${prefix}Customer`].findMany({
      where,
      orderBy: [{ lastDeliveryAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      take: limit,
      select: {
        id: true, name: true, phone: true, lastDeliveryAt: true, createdAt: true,
        orders: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } }
      }
    })
  ]);
  return {
    total,
    rows: customers.map((c) => {
      const lastActiveAt = [c.lastDeliveryAt, c.orders[0]?.createdAt].filter(Boolean).sort((a, b) => b - a)[0] || null;
      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        createdAt: c.createdAt,
        lastActiveAt,
        daysInactive: lastActiveAt && Math.floor((now - lastActiveAt) / DAY_MS)
      };
    })
  };
};
