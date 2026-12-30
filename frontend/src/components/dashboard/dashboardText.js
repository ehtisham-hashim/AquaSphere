import { formatCurrency } from '../../utils/chartFormatters';

/** Counts and quantities, with at most two decimals */
export const formatCount = (value) => Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 });

export const plural = (count, word) => `${formatCount(count)} ${word}${count === 1 ? '' : 's'}`;

/** Short date of a YYYY-MM-DD key, such as 4 Mar */
export const formatDate = (key) => new Date(`${key}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Names of the two product groups the server splits production into */
export const productGroups = (isWadaana) => (isWadaana
  ? { main: 'Pure bottles', other: 'Mix and other' }
  : { main: '19L bottles', other: 'Other products' });

// Charts that several dashboards share

export const CASH_BANK = [{ key: 'cash', name: 'Cash' }, { key: 'bank', name: 'Bank and mobile' }];

export const SALES_TREND = {
  title: 'Sales',
  rows: 'salesTrend',
  series: { key: 'sales', name: 'Sales' },
  format: formatCurrency,
  note: 'without GST',
  emptyText: 'No sales came in during this period.'
};
