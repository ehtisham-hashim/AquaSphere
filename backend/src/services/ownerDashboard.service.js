import {
  loadBottlesWithCustomers, loadCustomerDebt, loadDailyClose, loadExpenses, loadOpenOrders, loadOrders, loadPayments,
  loadPeriod, loadRawMaterials, loadSpotSales, loadSupplierDebt
} from './dashboardData.service.js';
import {
  CASH_BANK_SERIES, bucketsFor, dailyCloseStatus, figureFor, inRange, listReceipts, listSales, materialStock, money,
  openOrderList, openOrderStatus, overdueBillList, periodInfo, productSalesEntries, rank, seriesFor, splitTotals,
  totalAmount
} from './dashboardFigures.service.js';
import { createCostModel, dec, loadOpenBills, sumBy } from './finance.service.js';

/**
 * Turns loaded rows into the Owner dashboard. Pure: no database access and no clock.
 *
 * @param {object} rows - Rows covering both the period and the period before it, plus the current state.
 * @param {{ now: Date, period: string, range: object }} context - Resolved period from resolvePeriod.
 */
export const buildOwnerDashboard = (rows, { now, period, range }) => {
  const costs = createCostModel(rows);
  const figure = figureFor(range);
  const within = (part) => ({
    orders: rows.orders.filter(inRange(part)),
    spotSales: rows.spotSales.filter(inRange(part)),
    payments: rows.payments.filter(inRange(part)),
    expenses: rows.expenses.filter(inRange(part))
  });
  const spent = (part) => sumBy(within(part).expenses, (e) => dec(e.amount));
  const profit = (part) => {
    const { orders, spotSales } = within(part);
    const materialCost = sumBy(orders, costs.orderCost).plus(sumBy(spotSales, costs.spotSaleCost));
    return totalAmount(listSales({ orders, spotSales })).minus(materialCost).minus(spent(part));
  };

  const current = within(range);
  const sales = listSales(current);
  const receipts = listReceipts(current);
  const buckets = bucketsFor({ now, range }, [...sales, ...receipts]);
  const { status: materials, lowStock } = materialStock(rows.rawMaterials);

  return {
    ...periodInfo({ period, range }),
    figures: {
      sales: figure((part) => totalAmount(listSales(within(part)))),
      received: figure((part) => totalAmount(listReceipts(within(part)))),
      expenses: figure(spent),
      profit: figure(profit)
    },
    unpricedMaterials: costs.unpricedMaterials,
    salesTrend: seriesFor(buckets, range.bucket, sales, { sales: (r) => r.amount }),
    receivedTrend: seriesFor(buckets, range.bucket, receipts, CASH_BANK_SERIES),
    receivedSplit: splitTotals(receipts, CASH_BANK_SERIES),
    topProducts: rank(productSalesEntries(current)),
    topExpenses: rank(current.expenses.map((e) => [e.category, dec(e.amount)])),
    rightNow: {
      openOrders: openOrderStatus(rows.openOrders, now),
      materials,
      dailyClose: dailyCloseStatus(rows.dailyClose)
    },
    workList: {
      openOrders: openOrderList(rows.openOrders, now),
      overdueBills: overdueBillList(rows.openBills, now),
      lowStock
    },
    balances: {
      customersOwe: money(rows.customerDebt),
      owedToSuppliers: money(rows.supplierDebt),
      bottlesWithCustomers: rows.bottlesWithCustomers
    }
  };
};

/** Loads and builds the Owner dashboard for one company and period */
export const getOwnerDashboardData = async (db, prefix, period, now = new Date()) => {
  const { range, dates } = await loadPeriod(db, prefix, period, now, [
    ['Order', 'createdAt'], ['SpotSale', 'createdAt'], ['Payment', 'createdAt'], ['Expense', 'createdAt']
  ]);
  const [
    orders, spotSales, payments, expenses, purchaseItems, recipeItems, rawMaterials,
    openOrders, openBills, dailyClose, customerDebt, supplierDebt, bottlesWithCustomers
  ] = await Promise.all([
    loadOrders(db, prefix, dates),
    loadSpotSales(db, prefix, dates),
    loadPayments(db, prefix, dates),
    loadExpenses(db, prefix, dates),
    db[`${prefix}PurchaseItem`].findMany({
      where: { purchase: { status: { not: 'CANCELLED' } } },
      select: { itemId: true, quantity: true, unitPrice: true, total: true }
    }),
    db[`${prefix}RecipeItem`].findMany({
      select: { finishedGoodId: true, rawMaterialId: true, quantityPerUnit: true, rawMaterial: { select: { name: true, isReturnable: true } } }
    }),
    loadRawMaterials(db, prefix),
    loadOpenOrders(db, prefix, now),
    loadOpenBills(db, prefix),
    loadDailyClose(db, prefix, now),
    loadCustomerDebt(db, prefix),
    loadSupplierDebt(db, prefix),
    loadBottlesWithCustomers(db, prefix)
  ]);

  return buildOwnerDashboard({
    orders, spotSales, payments, expenses, purchaseItems, recipeItems, rawMaterials,
    openOrders, openBills, dailyClose, customerDebt, supplierDebt, bottlesWithCustomers
  }, { now, period, range });
};
