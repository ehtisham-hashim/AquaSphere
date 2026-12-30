import { toDateKey } from '../utils/businessTime.js';
import {
  loadBatches, loadCustomerDebt, loadDailyClose, loadInactiveCustomers, loadOpenOrders, loadOrders, loadPayments,
  loadPeriod, loadRawMaterials, loadSpotSales
} from './dashboardData.service.js';
import {
  bucketsFor, dailyCloseStatus, figureFor, inRange, listReceipts, listSales, materialStock, money, openOrderList,
  openOrderStatus, overdueBillList, periodInfo, productSalesEntries, rank, receiptMethodEntries, seriesFor,
  splitTotals, totalAmount
} from './dashboardFigures.service.js';
import { dec, loadOpenBills, sumBy } from './finance.service.js';
import { readBatch } from './production.service.js';

const LATEST_BATCHES = 3;
const MADE_SERIES = { main: (b) => b.main, other: (b) => b.other };

/** Turns loaded rows into the Admin dashboard. Holds no profit or material cost: Admin may not see them. */
export const buildAdminDashboard = (rows, { prefix, now, period, range }) => {
  const figure = figureFor(range);
  const batches = rows.batches.map((b) => readBatch(b, prefix)).map((b) => ({ ...b, createdAt: b.madeAt }));
  const within = (part) => ({
    orders: rows.orders.filter(inRange(part)),
    spotSales: rows.spotSales.filter(inRange(part)),
    payments: rows.payments.filter(inRange(part)),
    batches: batches.filter(inRange(part))
  });

  const current = within(range);
  const sales = listSales(current);
  const receipts = listReceipts(current);
  const buckets = bucketsFor({ now, range }, [...sales, ...current.batches]);
  const receivedFrom = (source) => money(totalAmount(receipts.filter((r) => r.source === source)));
  const { status: materials, lowStock } = materialStock(rows.rawMaterials);

  return {
    ...periodInfo({ period, range }),
    figures: {
      orders: figure((part) => dec(within(part).orders.length)),
      sales: figure((part) => totalAmount(listSales(within(part)))),
      received: figure((part) => totalAmount(listReceipts(within(part)))),
      unitsMade: figure((part) => sumBy(within(part).batches, (b) => b.total))
    },
    salesTrend: seriesFor(buckets, range.bucket, sales, { sales: (r) => r.amount }),
    unitsMadeTrend: seriesFor(buckets, range.bucket, current.batches, MADE_SERIES),
    unitsMadeSplit: splitTotals(current.batches, MADE_SERIES),
    receivedByMethod: rank(receiptMethodEntries(receipts)),
    topProducts: rank(productSalesEntries(current)),
    rightNow: {
      openOrders: openOrderStatus(rows.openOrders, now),
      materials,
      dailyClose: dailyCloseStatus(rows.dailyClose)
    },
    workList: {
      openOrders: openOrderList(rows.openOrders, now),
      overdueBills: overdueBillList(rows.openBills, now),
      lowStock,
      inactiveCustomers: rows.inactiveCustomers
    },
    customersOwe: money(rows.customerDebt),
    receivedFrom: { orders: receivedFrom('orders'), counter: receivedFrom('counter') },
    latestBatches: current.batches.slice(0, LATEST_BATCHES).map((b) => ({
      id: b.id,
      date: toDateKey(b.batchDate),
      products: b.products,
      status: b.status
    }))
  };
};

/** Loads and builds the Admin dashboard for one company and period */
export const getAdminDashboardData = async (db, prefix, period, now = new Date()) => {
  const { range, dates } = await loadPeriod(db, prefix, period, now, [
    ['Order', 'createdAt'], ['SpotSale', 'createdAt'], ['Payment', 'createdAt'], ['ProductionBatch', 'batchDate']
  ]);
  const [
    orders, spotSales, payments, batches, rawMaterials, openOrders, openBills, dailyClose, customerDebt, inactiveCustomers
  ] = await Promise.all([
    loadOrders(db, prefix, dates),
    loadSpotSales(db, prefix, dates),
    loadPayments(db, prefix, dates),
    loadBatches(db, prefix, dates),
    loadRawMaterials(db, prefix),
    loadOpenOrders(db, prefix, now),
    loadOpenBills(db, prefix),
    loadDailyClose(db, prefix, now),
    loadCustomerDebt(db, prefix),
    loadInactiveCustomers(db, prefix, now)
  ]);

  return buildAdminDashboard({
    orders, spotSales, payments, batches, rawMaterials, openOrders, openBills, dailyClose, customerDebt, inactiveCustomers
  }, { prefix, now, period, range });
};
