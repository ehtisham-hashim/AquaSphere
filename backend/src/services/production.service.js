import { BOTTLE_19L_SPECS } from '../constants/productMappings.js';
import { dec } from './finance.service.js';

/** Main products of each company on the dashboards: 19L bottles, or the Pure range. The rest is the second group. */
const IS_MAIN_PRODUCT = {
  aquasphere: (name) => name.includes('19l') || name.includes('19 l'),
  wadaana: (name) => name.includes('pure') || name.includes('aquasphere')
};

// Batches saved before products were listed by name only filled these columns
const LEGACY_OUTPUT = [
  ['packs05L', '0.5L PET'], ['packs15L', '1.5L PET'],
  ['qtyPure05L', 'Pure 0.5L'], ['qtyPure15L', 'Pure 1.5L'], ['qtyMix05L', 'Mix 0.5L'], ['qtyMix15L', 'Mix 1.5L']
];
const SMALL_BOTTLES = ['brokenBottles05L', 'brokenPure05L', 'brokenMix05L'];
const LARGE_BOTTLES = ['brokenBottles15L', 'brokenPure15L', 'brokenMix15L'];

// Material lost per broken bottle, for batches completed before the loss was saved with the batch
const LEGACY_LOSSES = {
  brokenBottles05L: [['0.5L Empty Bottles', 'bottle', 1], ['Small Caps', 'cap', 1]],
  brokenBottles15L: [['1.5L Empty Bottles', 'bottle', 1], ['Small Caps', 'cap', 1]],
  brokenPure05L: [['Pure Preform 0.5L (Blue)', 'kg', 0.015]],
  brokenPure15L: [['Pure Preform 1.5L (Blue)', 'kg', 0.03]],
  brokenMix05L: [['Mix Preform 0.5L (Blue)', 'kg', 0.013]],
  brokenMix15L: [['Mix Preform 1.5L (Blue)', 'kg', 0.027]]
};

const countOf = (batch, columns) => columns.reduce((sum, column) => sum + (batch[column] || 0), 0);

const parseRemarks = (remarks) => {
  try {
    return JSON.parse(remarks) || {};
  } catch {
    return {};
  }
};

const listProducts = (batch, { producedItems }) => {
  if (Array.isArray(producedItems) && producedItems.length > 0) {
    return producedItems.map((p) => ({ name: p.name || 'Unnamed product', quantity: Number(p.quantity) || 0 }));
  }
  const products = LEGACY_OUTPUT.map(([column, name]) => ({ name, quantity: batch[column] || 0 })).filter((p) => p.quantity > 0);
  // With a single product set, the quantity column repeats what is already counted above
  const repeatsColumns = products.length > 0 && batch.outputItemId;
  if (batch.quantity && !repeatsColumns) products.push({ name: batch.outputItem?.name || '19L Refill', quantity: batch.quantity });
  return products;
};

const listLosses = (batch, { lossDetails }) => {
  if (batch.status !== 'COMPLETED') return [];
  if (Array.isArray(lossDetails?.wasteItems) && lossDetails.wasteItems.length > 0) {
    return lossDetails.wasteItems.map((i) => ({ name: i.name, unit: i.unit, quantity: dec(i.quantityLost) }));
  }
  return Object.entries(LEGACY_LOSSES).flatMap(([column, materials]) =>
    materials.map(([name, unit, perBottle]) => ({ name, unit, quantity: dec(perBottle).times(batch[column] || 0) }))
  );
};

/**
 * Reads what a batch made, broke and lost, whichever way it was saved.
 *
 * @param {object} batch - Production batch row.
 * @param {string} prefix - Company prefix, used to split products into its two groups.
 */
export const readBatch = (batch, prefix) => {
  const remarks = parseRemarks(batch.remarks);
  const products = listProducts(batch, remarks);
  const main = products.filter((p) => IS_MAIN_PRODUCT[prefix](p.name.toLowerCase())).reduce((sum, p) => sum + p.quantity, 0);
  const total = products.reduce((sum, p) => sum + p.quantity, 0);
  const brokenSmall = countOf(batch, SMALL_BOTTLES);
  const broken = batch.wasteQuantity || brokenSmall + countOf(batch, LARGE_BOTTLES);
  return {
    id: batch.id,
    // Batches logged for a day carry no time of day, so the time they were entered is used when it is the same day
    madeAt: batch.createdAt?.toDateString() === batch.batchDate.toDateString() ? batch.createdAt : batch.batchDate,
    batchDate: batch.batchDate,
    status: batch.status,
    producedBy: batch.producedBy,
    products,
    main,
    other: total - main,
    total,
    broken,
    brokenSmall: Math.min(brokenSmall, broken),
    losses: listLosses(batch, remarks)
  };
};

/** Litres of water the minerals in stock can still treat, limited by the mineral that runs out first */
export const mineralCoverLitres = (rawMaterials) => {
  const sets = Object.values(BOTTLE_19L_SPECS.MINERALS).map(({ factor, searchKeywords }) => {
    const mineral = rawMaterials.find((m) => searchKeywords.some((word) => m.name.toLowerCase().includes(word)));
    return dec(mineral?.cachedQty).div(factor);
  });
  const fewest = sets.reduce((min, count) => (count.lt(min) ? count : min));
  return fewest.gt(0) ? fewest.times(BOTTLE_19L_SPECS.WATER_PER_MINERAL_SET).round().toNumber() : 0;
};
