import { VEHICLE_COST_FILTER } from '../constants/expenseCategories.js';
import { toDateKey } from '../utils/businessTime.js';
import {
  loadDailyClose, loadDeliveredOrders, loadExpenses, loadOpenOrders, loadPeriod
} from './dashboardData.service.js';
import {
  WORK_LIST_LIMIT, bucketsFor, dailyCloseStatus, figureFor, inRange, money, openOrderList, openOrderStatus, orderUnits,
  periodInfo, rank, seriesFor, splitTotals, toDay
} from './dashboardFigures.service.js';
import { dec, orderBillAmount, sumBy } from './finance.service.js';

const NO_VEHICLE = 'No vehicle given';
const DISPATCH_FIELDS = {
  createdAt: true, withGst: true, paymentStatus: true, remarks: true,
  customer: { select: { name: true, phone: true, address: true, mapLink: true, homePictureUrl: true } },
  items: { select: { quantity: true, price: true, item: { select: { name: true, unit: true, packSize: true, type: true } } } },
  payments: { select: { amount: true } }
};

const isLate = (order) => Boolean(order.expectedDelivery) && toDateKey(order.createdAt) > toDay(order.expectedDelivery);
const DELIVERY_SERIES = { onTime: (o) => (isLate(o) ? 0 : 1), late: (o) => (isLate(o) ? 1 : 0) };

/** What the driver's WhatsApp message needs */
const dispatchDetails = (order) => ({
  dispatch: {
    id: order.id,
    createdAt: order.createdAt,
    deliveryDate: order.expectedDelivery,
    paymentStatus: order.paymentStatus,
    remarks: order.remarks,
    customer: order.customer,
    items: order.items,
    totalAmount: money(orderBillAmount(order)),
    paidAmount: money(sumBy(order.payments, (p) => dec(p.amount)))
  }
});

/** Turns loaded rows into the Transport dashboard */
export const buildTransportDashboard = (rows, { prefix, now, period, range }) => {
  const figure = figureFor(range);
  const deliveriesIn = (part) => rows.deliveredOrders.filter(inRange(part));
  const costsIn = (part) => sumBy(rows.expenses.filter(inRange(part)), (e) => dec(e.amount));
  // Bottles can come back after the delivery itself, so each return counts on its own day
  const returns = rows.deliveredOrders.flatMap((o) => o.deliveries.map((d) => ({
    createdAt: d.deliveredAt,
    amount: d.bottlesReturnedGood + d.bottlesReturnedBroken
  })));
  const deliveries = deliveriesIn(range);
  const expenses = rows.expenses.filter(inRange(range));
  const buckets = bucketsFor({ now, range }, deliveries);
  const costOf = (vehicleId) => money(sumBy(expenses.filter((e) => e.vehicleId === vehicleId), (e) => dec(e.amount)));

  return {
    ...periodInfo({ period, range }),
    figures: {
      delivered: figure((part) => dec(deliveriesIn(part).length)),
      ...(prefix === 'wadaana'
        ? { unitsDelivered: figure((part) => sumBy(deliveriesIn(part), orderUnits)) }
        : { bottlesReturned: figure((part) => sumBy(returns.filter(inRange(part)), (r) => r.amount)) }),
      costs: figure(costsIn),
      costPerDelivery: figure((part) => {
        const count = deliveriesIn(part).length;
        return count > 0 ? costsIn(part).div(count) : null;
      })
    },
    unitsDeliveredTrend: seriesFor(buckets, range.bucket, deliveries, { units: orderUnits }),
    deliveriesTrend: seriesFor(buckets, range.bucket, deliveries, DELIVERY_SERIES),
    deliveriesSplit: splitTotals(deliveries, DELIVERY_SERIES),
    costsByVehicle: rank(expenses.map((e) => [
      e.vehicle ? `${e.vehicle.name} (${e.vehicle.plateNumber})` : NO_VEHICLE,
      dec(e.amount)
    ])),
    costsByCategory: rank(expenses.map((e) => [e.category, dec(e.amount)])),
    rightNow: {
      openOrders: openOrderStatus(rows.openOrders, now),
      vehicles: { total: rows.vehicles.length, active: rows.vehicles.filter((v) => v.isActive).length },
      dailyClose: dailyCloseStatus(rows.dailyClose)
    },
    workList: {
      openOrders: openOrderList(rows.openOrders, now, dispatchDetails),
      vehicles: {
        total: rows.vehicles.length,
        rows: rows.vehicles.slice(0, WORK_LIST_LIMIT).map((v) => ({
          id: v.id, name: v.name, plateNumber: v.plateNumber, isActive: v.isActive, cost: costOf(v.id)
        }))
      },
      expenses: {
        total: expenses.length,
        rows: expenses.slice(0, WORK_LIST_LIMIT).map((e) => ({
          id: e.id,
          category: e.category,
          remarks: e.remarks,
          vehicleName: e.vehicle?.name || NO_VEHICLE,
          date: toDateKey(e.createdAt),
          amount: money(dec(e.amount)),
          receiptUrl: e.receiptUrl
        }))
      }
    }
  };
};

/** Loads and builds the Transport dashboard for one company and period */
export const getTransportDashboardData = async (db, prefix, period, now = new Date()) => {
  const { range, dates } = await loadPeriod(db, prefix, period, now, [['Delivery', 'deliveredAt'], ['Expense', 'createdAt']]);
  const [deliveredOrders, expenses, vehicles, openOrders, dailyClose] = await Promise.all([
    loadDeliveredOrders(db, prefix, dates),
    loadExpenses(db, prefix, dates, VEHICLE_COST_FILTER),
    db[`${prefix}Vehicle`].findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      select: { id: true, name: true, plateNumber: true, isActive: true }
    }),
    loadOpenOrders(db, prefix, now, DISPATCH_FIELDS),
    loadDailyClose(db, prefix, now)
  ]);

  return buildTransportDashboard({ deliveredOrders, expenses, vehicles, openOrders, dailyClose }, { prefix, now, period, range });
};
