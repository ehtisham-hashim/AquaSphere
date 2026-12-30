import { dec } from './finance.service.js';

/** Resolves a YYYY-MM-DD date to the range one daily close covers */
export const dailyCloseRange = (date) => {
  const start = new Date(date);
  start.setUTCHours(0, 0, 0, 0);
  const next = new Date(start);
  next.setDate(next.getDate() + 1);
  return { start, next, dateKey: start.toISOString().split('T')[0] };
};

/** Cash that should be in the drawer: cash received minus all expenses and cash paid to suppliers. Can be negative. */
export const loadExpectedCash = async (db, prefix, { start, next }) => {
  const createdAt = { gte: start, lt: next };
  const paidInCash = { paymentMethod: { equals: 'CASH', mode: 'insensitive' } };
  const [payments, counterSales, expenses, supplierPayments] = await Promise.all([
    db[`${prefix}Payment`].aggregate({ _sum: { amount: true }, where: { createdAt, type: 'CASH' } }),
    db[`${prefix}SpotSale`].aggregate({ _sum: { cashCollected: true }, where: { createdAt, ...paidInCash } }),
    db[`${prefix}Expense`].aggregate({ _sum: { amount: true }, where: { createdAt } }),
    db[`${prefix}VendorPayment`].aggregate({ _sum: { amount: true }, where: { createdAt, ...paidInCash } })
  ]);
  return dec(payments._sum.amount)
    .plus(dec(counterSales._sum.cashCollected))
    .minus(dec(expenses._sum.amount))
    .minus(dec(supplierPayments._sum.amount));
};
