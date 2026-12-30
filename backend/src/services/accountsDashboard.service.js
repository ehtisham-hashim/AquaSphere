import { toDateKey } from '../utils/businessTime.js';
import { dailyCloseRange, loadExpectedCash } from './dailyClose.service.js';
import {
  loadCustomerDebt, loadDailyClose, loadExpenses, loadOrders, loadPayments, loadPeriod, loadPurchases, loadSpotSales,
  loadSupplierDebt, loadSupplierPayments
} from './dashboardData.service.js';
import {
  CASH_BANK_SERIES, DAY_MS, WORK_LIST_LIMIT, bucketsFor, dailyCloseStatus, figureFor, inRange, listReceipts, listSales,
  money, overdueBillList, periodInfo, rank, receiptMethodEntries, seriesFor, splitTotals,
  totalAmount
} from './dashboardFigures.service.js';
import { OVERDUE_AFTER_DAYS, dec, loadOpenBills, orderBillAmount, orderNetAmount, sumBy } from './finance.service.js';

const OLD_BILL_DAYS = 30;

/** Splits unpaid bills by age. Bills become overdue exactly where the first group ends. */
const unpaidBillStatus = (openBills, now) => {
  const age = (bill) => Math.floor((now - bill.billedAt) / DAY_MS);
  const group = (from, to) => {
    const bills = openBills.filter((bill) => age(bill) >= from && age(bill) < to);
    return { count: bills.length, amount: money(sumBy(bills, (bill) => bill.due)) };
  };
  const [recent, late, old] = [group(-Infinity, OVERDUE_AFTER_DAYS), group(OVERDUE_AFTER_DAYS, OLD_BILL_DAYS), group(OLD_BILL_DAYS, Infinity)];
  return { total: openBills.length, overdue: late.count + old.count, recent, late, old };
};

const supplierInvoiceList = (purchases) => {
  const unpaid = purchases
    .map((p) => ({ ...p, due: dec(p.grandTotal).minus(sumBy(p.ledgerEntries, (e) => dec(e.amount))) }))
    .filter((p) => p.due.gt(0));
  return {
    total: unpaid.length,
    rows: unpaid.slice(0, WORK_LIST_LIMIT).map((p) => ({
      id: p.id,
      vendorName: p.vendor?.name || 'Unknown supplier',
      invoiceNo: p.invoiceNo,
      date: toDateKey(p.purchaseDate),
      due: money(p.due),
      total: money(dec(p.grandTotal))
    }))
  };
};

/** Turns loaded rows into the Accounts dashboard */
export const buildAccountsDashboard = (rows, { now, period, range }) => {
  const figure = figureFor(range);
  const within = (part) => ({
    orders: rows.orders.filter(inRange(part)),
    spotSales: rows.spotSales.filter(inRange(part)),
    payments: rows.payments.filter(inRange(part)),
    expenses: rows.expenses.filter(inRange(part)),
    supplierPayments: rows.supplierPayments.filter(inRange(part))
  });
  const received = (part) => totalAmount(listReceipts(within(part)));
  const paidOut = (part) => {
    const { expenses, supplierPayments } = within(part);
    return sumBy([...expenses, ...supplierPayments], (row) => dec(row.amount));
  };

  const current = within(range);
  const sales = listSales(current);
  const receipts = listReceipts(current);
  const buckets = bucketsFor({ now, range }, [...sales, ...receipts]);

  return {
    ...periodInfo({ period, range }),
    figures: {
      sales: figure((part) => totalAmount(listSales(within(part)))),
      received: figure(received),
      paidOut: figure(paidOut),
      netCash: figure((part) => received(part).minus(paidOut(part)))
    },
    salesTrend: seriesFor(buckets, range.bucket, sales, { sales: (r) => r.amount }),
    receivedTrend: seriesFor(buckets, range.bucket, receipts, CASH_BANK_SERIES),
    receivedSplit: splitTotals(receipts, CASH_BANK_SERIES),
    receivedByMethod: rank(receiptMethodEntries(receipts)),
    paidOutByCategory: rank([
      ...current.expenses.map((e) => [e.category, dec(e.amount)]),
      ...current.supplierPayments.map((p) => ['Supplier payments', dec(p.amount)])
    ]),
    rightNow: {
      unpaidBills: unpaidBillStatus(rows.openBills, now),
      drawerCash: money(rows.drawerCash),
      dailyClose: dailyCloseStatus(rows.dailyClose)
    },
    workList: {
      overdueBills: overdueBillList(rows.openBills, now),
      supplierInvoices: supplierInvoiceList(rows.unpaidPurchases),
      expenses: {
        total: current.expenses.length,
        rows: current.expenses.slice(0, WORK_LIST_LIMIT).map((e) => ({
          id: e.id,
          category: e.category,
          remarks: e.remarks,
          vehicleName: e.vehicle?.name || null,
          date: toDateKey(e.createdAt),
          amount: money(dec(e.amount))
        }))
      }
    },
    balances: {
      customersOwe: money(rows.customerDebt),
      owedToSuppliers: money(rows.supplierDebt),
      purchases: money(sumBy(rows.purchases.filter(inRange(range, 'purchaseDate')), (p) => dec(p.grandTotal))),
      gstBilled: money(sumBy(current.orders, (o) => orderBillAmount(o).minus(orderNetAmount(o))))
    }
  };
};

/** Loads and builds the Accounts dashboard for one company and period */
export const getAccountsDashboardData = async (db, prefix, period, now = new Date()) => {
  const { range, dates } = await loadPeriod(db, prefix, period, now, [
    ['Order', 'createdAt'], ['SpotSale', 'createdAt'], ['Payment', 'createdAt'], ['Expense', 'createdAt'], ['VendorPayment', 'createdAt']
  ]);
  const [
    orders, spotSales, payments, expenses, supplierPayments, purchases, unpaidPurchases, openBills, drawerCash, dailyClose,
    customerDebt, supplierDebt
  ] = await Promise.all([
    loadOrders(db, prefix, dates),
    loadSpotSales(db, prefix, dates),
    loadPayments(db, prefix, dates),
    loadExpenses(db, prefix, dates),
    loadSupplierPayments(db, prefix, dates),
    loadPurchases(db, prefix, dates),
    db[`${prefix}Purchase`].findMany({
      where: { paymentStatus: { in: ['CREDIT', 'PARTIAL'] }, status: { not: 'CANCELLED' } },
      orderBy: { purchaseDate: 'asc' },
      select: {
        id: true, invoiceNo: true, grandTotal: true, purchaseDate: true,
        vendor: { select: { name: true } },
        ledgerEntries: { where: { type: 'PAYMENT' }, select: { amount: true } }
      }
    }),
    loadOpenBills(db, prefix),
    loadExpectedCash(db, prefix, dailyCloseRange(toDateKey(now))),
    loadDailyClose(db, prefix, now),
    loadCustomerDebt(db, prefix),
    loadSupplierDebt(db, prefix)
  ]);

  return buildAccountsDashboard({
    orders, spotSales, payments, expenses, supplierPayments, purchases, unpaidPurchases, openBills, drawerCash, dailyClose,
    customerDebt, supplierDebt
  }, { now, period, range });
};
