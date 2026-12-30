import { prisma } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getTenantPrefix } from '../utils/tenant.js';
import { sendSuccess } from '../utils/response.js';
import { RECEIVED_PAYMENT_FILTER, spotSaleAmounts } from '../services/finance.service.js';

/** Daily financial summary for a target date */
export const getDailySummary = asyncHandler(async (req, res) => {
  const prefix = getTenantPrefix(req);
  const { date } = req.query;
  if (!date) throw new ApiError(400, 'Date is required');

  const targetDate = new Date(date);
  targetDate.setUTCHours(0, 0, 0, 0);
  const nextDate = new Date(targetDate);
  nextDate.setDate(nextDate.getDate() + 1);

  const [deliveryPayments, expensesAgg, creditSalesAgg, vendorCashPayments, spotSalesTotalAgg, paymentsByMethodList, todaysOrders, spotSalesList] = await Promise.all([
    prisma[`${prefix}Payment`].aggregate({
      _sum: { amount: true },
      where: { createdAt: { gte: targetDate, lt: nextDate }, ...RECEIVED_PAYMENT_FILTER }
    }),
    prisma[`${prefix}Expense`].aggregate({
      _sum: { amount: true },
      where: { createdAt: { gte: targetDate, lt: nextDate } }
    }),
    prisma[`${prefix}SpotSale`].aggregate({
      _sum: { creditAmount: true },
      where: { createdAt: { gte: targetDate, lt: nextDate }, creditAmount: { gt: 0 } }
    }),
    prisma[`${prefix}VendorPayment`].aggregate({
      _sum: { amount: true },
      where: { createdAt: { gte: targetDate, lt: nextDate }, paymentMethod: { equals: 'CASH', mode: 'insensitive' } }
    }),
    prisma[`${prefix}SpotSale`].aggregate({
      _sum: { totalLitres: true, litresSold: true, totalBottles: true, totalCaps: true },
      where: { createdAt: { gte: targetDate, lt: nextDate } }
    }),
    prisma[`${prefix}Payment`].groupBy({
      by: ['type'],
      where: { createdAt: { gte: targetDate, lt: nextDate }, ...RECEIVED_PAYMENT_FILTER },
      _sum: { amount: true }
    }),
    prisma[`${prefix}Order`].findMany({
      where: { createdAt: { gte: targetDate, lt: nextDate }, deliveryStatus: { not: 'CANCELLED' } },
      select: {
        payments: { where: RECEIVED_PAYMENT_FILTER, select: { amount: true } },
        items: { select: { quantity: true, price: true, item: { select: { name: true } } } }
      }
    }),
    prisma[`${prefix}SpotSale`].findMany({
      where: { createdAt: { gte: targetDate, lt: nextDate } },
      select: {
        amountPaid: true,
        cashCollected: true,
        paymentMethod: true,
        totalAmount: true,
        creditAmount: true,
        debtAmount: true,
        items: {
          select: {
            quantity: true,
            unitPrice: true,
            subtotal: true,
            item: { select: { name: true } }
          }
        }
      }
    })
  ]);

  const totalDeliveryAmount = parseFloat(deliveryPayments._sum.amount || 0);
  const totalSpotSales = spotSalesList.reduce((sum, s) => sum + spotSaleAmounts(s).received.toNumber(), 0);
  const totalCreditSales = parseFloat(creditSalesAgg._sum.creditAmount || 0);
  const totalExpenses = parseFloat(expensesAgg._sum.amount || 0);
  const totalVendorCash = parseFloat(vendorCashPayments._sum.amount || 0);
  const totalLitres = parseFloat(spotSalesTotalAgg._sum.totalLitres || spotSalesTotalAgg._sum.litresSold || 0);
  const totalBottles = parseInt(spotSalesTotalAgg._sum.totalBottles || 0, 10);
  const totalCaps = parseInt(spotSalesTotalAgg._sum.totalCaps || 0, 10);
  const netCash = totalDeliveryAmount + totalSpotSales - totalExpenses - totalVendorCash;

  // Physical CASH-only drawer calculations matching dailyClose.controller.js closeDay
  const ordersCashOnly = paymentsByMethodList
    .filter(p => (p.type || 'CASH').toUpperCase() === 'CASH')
    .reduce((sum, p) => sum + parseFloat(p._sum.amount || 0), 0);
  const spotSalesCashOnly = spotSalesList
    .filter(s => (s.paymentMethod || 'CASH').toUpperCase() === 'CASH')
    .reduce((sum, s) => sum + parseFloat(s.cashCollected !== undefined && s.cashCollected !== null ? s.cashCollected : (s.amountPaid || 0)), 0);
  const expectedDrawerCash = ordersCashOnly + spotSalesCashOnly - totalExpenses - totalVendorCash;

  const cashByMethod = { CASH: 0, BANK_TRANSFER: 0, EASYPAISA: 0, JAZZCASH: 0, CHEQUE: 0 };
  paymentsByMethodList.forEach(p => {
    const m = (p.type || 'CASH').toUpperCase();
    if (cashByMethod[m] !== undefined) {
      cashByMethod[m] += parseFloat(p._sum.amount || 0);
    } else {
      cashByMethod.CASH += parseFloat(p._sum.amount || 0);
    }
  });

  spotSalesList.forEach(s => {
    const m = (s.paymentMethod || 'CASH').toUpperCase();
    const amt = spotSaleAmounts(s).received.toNumber();
    if (cashByMethod[m] !== undefined) {
      cashByMethod[m] += amt;
    } else {
      cashByMethod.CASH += amt;
    }
  });

  const salesBySize = { '19L': 0, '1.5L': 0, '0.5L': 0 };
  const cashBySize = { '19L': 0, '1.5L': 0, '0.5L': 0 };

  spotSalesList.forEach(s => {
    const amounts = spotSaleAmounts(s);
    const sCash = amounts.received.toNumber();
    const sTotal = amounts.total.toNumber();

    const items = (s.items || []).map(it => {
      const n = (it.item?.name || '').toLowerCase();
      let sz = null;
      if (n.includes('19l') || n.includes('19 l')) sz = '19L';
      else if (n.includes('1.5') || n.includes('1500')) sz = '1.5L';
      else if (n.includes('0.5') || n.includes('500')) sz = '0.5L';
      const sub = parseFloat(it.subtotal || 0) || (parseFloat(it.unitPrice || 0) * (it.quantity || 0));
      return { sz: sz || '19L', sub };
    });

    const totalItemsRev = items.reduce((sum, x) => sum + x.sub, 0) || sTotal || 1;
    if (items.length > 0) {
      items.forEach(({ sz, sub }) => {
        const ratio = sub / totalItemsRev;
        salesBySize[sz] = (salesBySize[sz] || 0) + Math.round(sTotal * ratio);
        cashBySize[sz] = (cashBySize[sz] || 0) + Math.round(sCash * ratio);
      });
    } else {
      salesBySize['19L'] = (salesBySize['19L'] || 0) + Math.round(sTotal);
      cashBySize['19L'] = (cashBySize['19L'] || 0) + Math.round(sCash);
    }
  });

  todaysOrders.forEach(o => {
    const orderPaid = o.payments?.reduce((s, p) => s + parseFloat(p.amount || 0), 0) || 0;
    const items = (o.items || []).map(it => {
      const n = (it.item?.name || '').toLowerCase();
      let sz = null;
      if (n.includes('19l') || n.includes('19 l')) sz = '19L';
      else if (n.includes('1.5') || n.includes('1500')) sz = '1.5L';
      else if (n.includes('0.5') || n.includes('500')) sz = '0.5L';
      return { sz, rev: parseFloat(it.price || 0) * (it.quantity || 0) };
    }).filter(x => x.sz);
    const totalOrderRev = items.reduce((s, x) => s + x.rev, 0) || 1;
    items.forEach(({ sz, rev }) => {
      salesBySize[sz] = (salesBySize[sz] || 0) + rev;
      cashBySize[sz] = (cashBySize[sz] || 0) + Math.round(orderPaid * (rev / totalOrderRev));
    });
  });

  return sendSuccess(res, {
    totalDeliveryAmount,
    totalSpotSales,
    totalCreditSales,
    totalExpenses,
    totalVendorCash,
    vendorCash: totalVendorCash,
    ordersCashOnly,
    spotSalesCashOnly,
    expectedDrawerCash,
    totalLitres,
    counterSales: {
      totalLitres,
      totalBottles,
      totalCaps
    },
    cashByMethod,
    salesBySize,
    cashBySize,
    netCash,
    date: targetDate.toISOString().split('T')[0]
  });
});
