import pkg from '@prisma/client';

const { Decimal } = pkg.Prisma;
const DAY_MS = 24 * 60 * 60 * 1000;
const GST_RATE = 0.18;
const MINERAL_SET_LITRES = 15141;
const REFILL_TREATED_LITRES = 24;

export const dec = (value) => new Decimal(value ?? 0);
export const sumBy = (rows, pick) => (rows || []).reduce((sum, row) => sum.plus(pick(row)), new Decimal(0));

/** Money received excludes SECURITY_DEPOSIT: that is deposit money already held, applied to a bill */
export const RECEIVED_PAYMENT_FILTER = { type: { not: 'SECURITY_DEPOSIT' } };

/** Order value before GST */
export const orderNetAmount = (order) => sumBy(order.items, (i) => dec(i.price).times(i.quantity || 0));

/** Order value the customer is billed, with GST when it applies */
export const orderBillAmount = (order) => {
  const net = orderNetAmount(order);
  return order.withGst ? net.plus(Math.round(net.times(GST_RATE).toNumber())) : net;
};

/** Total and received amounts of a counter sale, including older rows that only filled the legacy columns */
export const spotSaleAmounts = (sale) => {
  const received = dec(sale.amountPaid).isZero() ? dec(sale.cashCollected) : dec(sale.amountPaid);
  const debt = Decimal.max(dec(sale.debtAmount), dec(sale.creditAmount));
  const total = dec(sale.totalAmount).isZero() ? received.plus(debt) : dec(sale.totalAmount);
  return { total, received, debt };
};

/**
 * Builds the material cost model: weighted-average purchase cost per material, applied through recipes.
 * Returnable 19L bottles are not a cost of sale. Materials never purchased cost zero and are listed.
 */
export const createCostModel = ({ purchaseItems, recipeItems, rawMaterials }) => {
  const purchased = new Map();
  for (const row of purchaseItems) {
    const quantity = dec(row.quantity);
    if (quantity.lte(0)) continue;
    const total = dec(row.total).isZero() ? quantity.times(dec(row.unitPrice)) : dec(row.total);
    const current = purchased.get(row.itemId) || { total: new Decimal(0), quantity: new Decimal(0) };
    purchased.set(row.itemId, { total: current.total.plus(total), quantity: current.quantity.plus(quantity) });
  }
  const materialCost = (id) => {
    const entry = purchased.get(id);
    return entry ? entry.total.div(entry.quantity) : new Decimal(0);
  };

  const productCosts = new Map();
  const unpriced = new Set();
  for (const recipe of recipeItems) {
    const material = recipe.rawMaterial;
    if (!material) continue;
    const name = (material.name || '').toLowerCase();
    if (material.isReturnable || (name.includes('19') && name.includes('bottle'))) continue;
    const cost = materialCost(recipe.rawMaterialId);
    if (cost.isZero()) unpriced.add(material.name);
    productCosts.set(
      recipe.finishedGoodId,
      (productCosts.get(recipe.finishedGoodId) || new Decimal(0)).plus(cost.times(dec(recipe.quantityPerUnit)))
    );
  }
  const productCost = (id) => productCosts.get(id) || new Decimal(0);

  const costByName = (word) => {
    const match = rawMaterials.find((m) => (m.name || '').toLowerCase().includes(word));
    return match ? materialCost(match.id) : new Decimal(0);
  };
  const mineralCostPerLitre = costByName('calcium').times(2)
    .plus(costByName('magnesium'))
    .plus(costByName('sodium').times(0.5))
    .div(MINERAL_SET_LITRES);
  const capCost = costByName('cap');

  const spotSaleLineCost = (line) => {
    const quantity = dec(line.quantity);
    const packSize = Math.max(1, Number(line.item?.packSize || 1));
    switch (line.saleType) {
      case 'CUSTOM_WATER': return quantity.times(mineralCostPerLitre);
      case 'WATER_REFILL': return quantity.times(REFILL_TREATED_LITRES).times(mineralCostPerLitre);
      case 'EXTRA_CAP': return quantity.times(capCost);
      case 'EXTRA_CHARGE': return new Decimal(0);
      case 'RAW_MATERIAL': return quantity.times(materialCost(line.itemId));
      case 'BOTTLE':
      case 'UNIT': return quantity.times(productCost(line.itemId)).div(packSize);
      default: return quantity.times(productCost(line.itemId));
    }
  };

  return {
    orderCost: (order) => sumBy(order.items, (i) => productCost(i.itemId).times(i.quantity || 0)),
    spotSaleCost: (sale) => sumBy(sale.items, spotSaleLineCost),
    unpricedMaterials: [...unpriced].sort()
  };
};

/**
 * Money paid against one order can also clear a customer's older debt. The customer balance already
 * reflects that, the older bills do not, so the difference is taken off the oldest bills first.
 */
export const applyAccountCredit = (bills) => {
  const byCustomer = Map.groupBy(bills, (bill) => bill.customer.id);
  return [...byCustomer.values()].flatMap((customerBills) => {
    const billed = sumBy(customerBills, (bill) => bill.due);
    let credit = Decimal.max(billed.minus(dec(customerBills[0].customer.currentBalance)), 0);
    return [...customerBills].sort((a, b) => a.billedAt - b.billedAt).map((bill) => {
      const used = Decimal.min(credit, bill.due);
      credit = credit.minus(used);
      return { ...bill, due: bill.due.minus(used) };
    });
  }).filter((bill) => bill.due.gt(0));
};

/**
 * Loads every open customer bill: delivered orders with money still due after part-payments, and
 * counter sales with remaining debt. Undelivered and cancelled orders are not yet, or no longer, owed.
 */
export const loadOpenBills = async (db, prefix) => {
  const customer = { select: { id: true, name: true, phone: true, type: true, creditDuration: true, currentBalance: true } };
  const [orders, spotSales] = await Promise.all([
    db[`${prefix}Order`].findMany({
      where: {
        deliveryStatus: 'DELIVERED',
        paymentStatus: { in: ['UNPAID', 'PARTIAL'] },
        customer: { archivedAt: null }
      },
      select: {
        createdAt: true,
        withGst: true,
        customer,
        items: { select: { price: true, quantity: true } },
        payments: { select: { amount: true } },
        // Later rows can be payments or bottle returns, so the first one is the delivery itself
        deliveries: { select: { deliveredAt: true }, orderBy: { deliveredAt: 'asc' }, take: 1 }
      }
    }),
    db[`${prefix}SpotSale`].findMany({
      where: { customer: { archivedAt: null }, OR: [{ debtAmount: { gt: 0 } }, { creditAmount: { gt: 0 } }] },
      select: { createdAt: true, debtAmount: true, creditAmount: true, customer }
    })
  ]);

  const bills = [
    ...orders.map((o) => ({
      customer: o.customer,
      billedAt: o.deliveries[0]?.deliveredAt || o.createdAt,
      due: orderBillAmount(o).minus(sumBy(o.payments, (p) => dec(p.amount)))
    })),
    ...spotSales.map((s) => ({ customer: s.customer, billedAt: s.createdAt, due: spotSaleAmounts(s).debt }))
  ].filter((bill) => bill.customer && bill.due.gt(0));
  return applyAccountCredit(bills);
};

/** Bills are overdue 7 days after delivery unless a caller applies the customer's own credit period */
export const OVERDUE_AFTER_DAYS = 7;

/**
 * Groups overdue bills by customer, largest amount first.
 *
 * @param {Array} bills - Rows from loadOpenBills.
 * @param {Date} now - Current time.
 * @param {(customer: object) => number} [limitDays] - Days a customer may take to pay.
 */
export const groupOverdueBills = (bills, now, limitDays = () => OVERDUE_AFTER_DAYS) => {
  const byCustomer = new Map();
  for (const { customer, billedAt, due } of bills) {
    if (now - billedAt < limitDays(customer) * DAY_MS) continue;
    const entry = byCustomer.get(customer.id) || { customer, amount: new Decimal(0), billCount: 0, oldestAt: billedAt };
    entry.amount = entry.amount.plus(due);
    entry.billCount += 1;
    if (billedAt < entry.oldestAt) entry.oldestAt = billedAt;
    byCustomer.set(customer.id, entry);
  }
  return [...byCustomer.values()]
    .map((entry) => ({ ...entry, oldestDays: Math.floor((now - entry.oldestAt) / DAY_MS) }))
    .sort((a, b) => b.amount.comparedTo(a.amount));
};
