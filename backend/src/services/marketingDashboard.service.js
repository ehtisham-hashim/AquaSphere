import {
  loadBottlesWithCustomers, loadDailyClose, loadDeliveredOrders, loadInactiveCustomers, loadOpenOrders, loadOrders,
  loadPeriod, loadSpotSales
} from './dashboardData.service.js';
import {
  DAY_MS, WORK_LIST_LIMIT, bucketsFor, dailyCloseStatus, figureFor, inRange, listUnitsSold, openOrderList, openOrderStatus,
  overdueBillList, periodInfo, rank, seriesFor, splitTotals, totalAmount
} from './dashboardFigures.service.js';
import { dec, loadOpenBills } from './finance.service.js';

const isDelivered = (order) => order.deliveryStatus === 'DELIVERED';
const ORDER_SERIES = { delivered: (o) => (isDelivered(o) ? 1 : 0), open: (o) => (isDelivered(o) ? 0 : 1) };

/** Turns loaded rows into the Marketing dashboard. Its only rupee amounts are overdue bills and the deposit for the bottle reminder. */
export const buildMarketingDashboard = (rows, { now, period, range }) => {
  const figure = figureFor(range);
  const ordersIn = (part) => rows.orders.filter(inRange(part));
  const unitsIn = (part) => listUnitsSold({ orders: ordersIn(part), spotSales: rows.spotSales.filter(inRange(part)) });
  const orders = ordersIn(range);
  const units = unitsIn(range);
  const buckets = bucketsFor({ now, range }, [...orders, ...units]);

  return {
    ...periodInfo({ period, range }),
    figures: {
      orders: figure((part) => dec(ordersIn(part).length)),
      delivered: figure((part) => dec(rows.deliveredOrders.filter(inRange(part)).length)),
      unitsSold: figure((part) => totalAmount(unitsIn(part))),
      customers: figure((part) => dec(new Set(ordersIn(part).map((o) => o.customerId)).size))
    },
    unitsSoldTrend: seriesFor(buckets, range.bucket, units, { units: (u) => u.amount }),
    ordersTrend: seriesFor(buckets, range.bucket, orders, ORDER_SERIES),
    ordersSplit: splitTotals(orders, ORDER_SERIES),
    topProducts: rank(units.map((u) => [u.product, u.amount])),
    topCustomers: rank(units.filter((u) => u.customer).map((u) => [u.customer, u.amount])),
    rightNow: {
      openOrders: openOrderStatus(rows.openOrders, now),
      bottlesWithCustomers: rows.bottlesWithCustomers,
      dailyClose: dailyCloseStatus(rows.dailyClose)
    },
    workList: {
      openOrders: openOrderList(rows.openOrders, now),
      overdueBills: overdueBillList(rows.openBills, now),
      bottlesToCollect: rows.bottleHolders && {
        total: rows.bottleHolders.total,
        rows: rows.bottleHolders.rows.map((c) => ({
          id: c.id,
          name: c.name,
          phone: c.phone,
          bottles: c.cachedBottleBalance,
          deposit: c.deposit,
          daysSinceDelivery: c.lastDeliveryAt && Math.floor((now - c.lastDeliveryAt) / DAY_MS)
        }))
      },
      inactiveCustomers: rows.inactiveCustomers,
      followUps: rows.followUps
    }
  };
};

const loadCustomerList = async (db, prefix, where, orderBy, select) => {
  const [total, customers] = await Promise.all([
    db[`${prefix}Customer`].count({ where }),
    db[`${prefix}Customer`].findMany({ where, orderBy, take: WORK_LIST_LIMIT, select: { id: true, name: true, phone: true, ...select } })
  ]);
  return { total, rows: customers };
};

/** Loads and builds the Marketing dashboard for one company and period */
export const getMarketingDashboardData = async (db, prefix, period, now = new Date()) => {
  const { range, dates } = await loadPeriod(db, prefix, period, now, [['Order', 'createdAt'], ['SpotSale', 'createdAt']]);
  const [
    orders, spotSales, deliveredOrders, openOrders, openBills, dailyClose, inactiveCustomers, bottlesWithCustomers, bottleHolders, followUps
  ] = await Promise.all([
    loadOrders(db, prefix, dates),
    loadSpotSales(db, prefix, dates),
    loadDeliveredOrders(db, prefix, dates),
    loadOpenOrders(db, prefix, now),
    loadOpenBills(db, prefix),
    loadDailyClose(db, prefix, now),
    loadInactiveCustomers(db, prefix, now),
    loadBottlesWithCustomers(db, prefix),
    prefix === 'wadaana'
      ? null
      : loadCustomerList(db, prefix, { cachedBottleBalance: { gt: 0 } }, { cachedBottleBalance: 'desc' }, { cachedBottleBalance: true, lastDeliveryAt: true, deposit: true }),
    loadCustomerList(db, prefix, { archivedAt: null, remarks: { notIn: ['', ' '] } }, { updatedAt: 'desc' }, { remarks: true })
  ]);

  return buildMarketingDashboard({
    orders, spotSales, deliveredOrders, openOrders, openBills, dailyClose, inactiveCustomers, bottlesWithCustomers, bottleHolders, followUps
  }, { now, period, range });
};
