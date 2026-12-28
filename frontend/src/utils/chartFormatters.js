/**
 * Utility number and currency formatters for Recharts and KPI cards.
 */

const shortNumber = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

/** Short axis numbers, such as 12.5K */
export const formatShortNumber = (val) => shortNumber.format(Number(val || 0));

export const formatCompactNumber = (val) => {
  const num = Number(val || 0);
  if (Math.abs(num) >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (Math.abs(num) >= 1_000) return `${(num / 1_000).toFixed(1)}k`;
  return num.toLocaleString();
};

export const formatCurrency = (val) => {
  const num = Number(val || 0);
  return `Rs. ${num.toLocaleString('en-PK', { maximumFractionDigits: 0 })}`;
};
