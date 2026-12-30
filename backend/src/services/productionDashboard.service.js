import { toDateKey } from '../utils/businessTime.js';
import { loadBatches, loadDailyClose, loadPeriod, loadRawMaterials } from './dashboardData.service.js';
import {
  RANKING_SIZE, WORK_LIST_LIMIT, bucketsFor, dailyCloseStatus, figureFor, inRange, materialStock, money, periodInfo, rank,
  seriesFor, splitTotals
} from './dashboardFigures.service.js';
import { dec, sumBy } from './finance.service.js';
import { mineralCoverLitres, readBatch } from './production.service.js';

const BROKEN_SERIES = { small: (b) => b.brokenSmall, other: (b) => b.broken - b.brokenSmall };

const sumLosses = (batches) => {
  const lost = new Map();
  for (const { name, unit, quantity } of batches.flatMap((b) => b.losses)) {
    lost.set(name, { name, unit, quantity: (lost.get(name)?.quantity || dec(0)).plus(quantity) });
  }
  const materials = [...lost.values()].filter((m) => m.quantity.gt(0)).sort((a, b) => b.quantity.comparedTo(a.quantity) || a.name.localeCompare(b.name));
  return {
    total: materials.length,
    rows: materials.slice(0, RANKING_SIZE).map((m) => ({ ...m, quantity: money(m.quantity) }))
  };
};

/** Finished stock in packs or bottles as it is sold, with its two locations */
const finishedStock = (items) => items
  .map((item) => {
    const inPacks = (quantity) => money(dec(quantity).div(Math.max(1, item.packSize)));
    // Items without a location split are at the factory
    const unsplit = dec(item.factoryQty).isZero() && dec(item.warehouseQty).isZero();
    return {
      name: item.name,
      amount: inPacks(item.cachedQty),
      factory: inPacks(unsplit ? item.cachedQty : item.factoryQty),
      warehouse: inPacks(item.warehouseQty)
    };
  })
  .filter((item) => item.amount > 0)
  .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
  .slice(0, RANKING_SIZE);

/** Turns loaded rows into the Production dashboard. Holds no prices or costs: Production may not see them. */
export const buildProductionDashboard = (rows, { prefix, now, period, range }) => {
  const figure = figureFor(range);
  const read = (batch) => readBatch(batch, prefix);
  const batches = rows.batches.map(read).map((b) => ({ ...b, createdAt: b.madeAt }));
  const sumIn = (part, pick) => sumBy(batches.filter(inRange(part)), pick);
  const current = batches.filter(inRange(range));
  const buckets = bucketsFor({ now, range }, current);
  const { status: materials, lowStock } = materialStock(rows.rawMaterials);
  const userNames = new Map(rows.users.map((u) => [u.id, u.name]));
  const batchList = (list, total) => ({
    total,
    rows: list.map((b) => ({
      id: b.id,
      date: toDateKey(b.batchDate),
      products: b.products,
      broken: b.broken,
      status: b.status,
      loggedBy: userNames.get(b.producedBy) || null
    }))
  });

  return {
    ...periodInfo({ period, range }),
    figures: {
      main: figure((part) => sumIn(part, (b) => b.main)),
      other: figure((part) => sumIn(part, (b) => b.other)),
      batches: figure((part) => sumIn(part, () => 1)),
      broken: figure((part) => sumIn(part, (b) => b.broken))
    },
    unitsMadeTrend: seriesFor(buckets, range.bucket, current, { units: (b) => b.total }),
    brokenTrend: seriesFor(buckets, range.bucket, current, BROKEN_SERIES),
    brokenSplit: splitTotals(current, BROKEN_SERIES),
    mostMade: rank(current.flatMap((b) => b.products.map((p) => [p.name, dec(p.quantity)]))),
    finishedStock: finishedStock(rows.finishedGoods),
    rightNow: {
      materials,
      mineralLitres: prefix === 'wadaana' ? null : mineralCoverLitres(rows.rawMaterials),
      dailyClose: dailyCloseStatus(rows.dailyClose)
    },
    workList: {
      lowStock,
      waitingBatches: batchList(rows.waitingBatches.map(read), rows.waitingTotal),
      recentBatches: batchList(current.slice(0, WORK_LIST_LIMIT), current.length)
    },
    materialsLost: sumLosses(current)
  };
};

/** Loads and builds the Production dashboard for one company and period */
export const getProductionDashboardData = async (db, prefix, period, now = new Date()) => {
  const { range, dates } = await loadPeriod(db, prefix, period, now, [['ProductionBatch', 'batchDate']]);
  const waiting = { status: 'PENDING' };
  const [batches, waitingBatches, waitingTotal, rawMaterials, finishedGoods, dailyClose] = await Promise.all([
    loadBatches(db, prefix, dates),
    db[`${prefix}ProductionBatch`].findMany({
      where: waiting,
      orderBy: { batchDate: 'asc' },
      take: WORK_LIST_LIMIT,
      include: { outputItem: { select: { name: true } } }
    }),
    db[`${prefix}ProductionBatch`].count({ where: waiting }),
    loadRawMaterials(db, prefix),
    db[`${prefix}Item`].findMany({
      where: { type: 'FINISHED_GOOD', archivedAt: null },
      select: { name: true, packSize: true, cachedQty: true, factoryQty: true, warehouseQty: true }
    }),
    loadDailyClose(db, prefix, now)
  ]);
  const userIds = [...new Set([...batches, ...waitingBatches].map((b) => b.producedBy).filter(Boolean))];
  const users = await db[`${prefix}User`].findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });

  return buildProductionDashboard({
    batches, waitingBatches, waitingTotal, rawMaterials, finishedGoods, dailyClose, users
  }, { prefix, now, period, range });
};
