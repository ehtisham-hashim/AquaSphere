import { BUSINESS_TIME_ZONE } from '../config/timezone.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const pad = (n) => String(n).padStart(2, '0');

/** Formats a date as YYYY-MM-DD in business time */
export const toDateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Converts a YYYY-MM-DD key to the UTC-midnight value used by date-only columns */
export const dateKeyToDbDate = (key) => new Date(`${key}T00:00:00.000Z`);

export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const endOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

export const DASHBOARD_PERIODS = ['today', 'week', 'month', 'all'];

/**
 * Resolves a dashboard period to its range, the equally long range before it, and its chart bucket.
 *
 * @param {'today'|'week'|'month'|'all'} period - Requested period.
 * @param {Date} now - Current time.
 * @param {Date|null} firstRecordAt - Oldest business record, used by "all".
 * @returns {{ start: Date, end: Date, previous: { start: Date, end: Date, label: string }|null, bucket: 'hour'|'day'|'month' }}
 */
export const resolvePeriod = (period, now, firstRecordAt = null) => {
  const end = endOfDay(now);
  const shiftDays = (d, days) => new Date(d.getTime() - days * DAY_MS);

  if (period === 'today') {
    const start = startOfDay(now);
    return { start, end, bucket: 'hour', previous: { start: shiftDays(start, 1), end: shiftDays(now, 1), label: 'the same time yesterday' } };
  }
  if (period === 'week') {
    const start = shiftDays(startOfDay(now), 6);
    return { start, end, bucket: 'day', previous: { start: shiftDays(start, 7), end: shiftDays(now, 7), label: 'the 7 days before' } };
  }
  if (period === 'month') {
    const [y, m] = [now.getFullYear(), now.getMonth()];
    const sameMoment = new Date(y, m - 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());
    const lastMoment = new Date(y, m, 0, 23, 59, 59, 999);
    return {
      start: new Date(y, m, 1),
      end,
      bucket: 'day',
      previous: { start: new Date(y, m - 1, 1), end: sameMoment > lastMoment ? lastMoment : sameMoment, label: 'same days last month' }
    };
  }
  const first = firstRecordAt && firstRecordAt < now ? firstRecordAt : now;
  return { start: new Date(first.getFullYear(), first.getMonth(), 1), end, bucket: 'month', previous: null };
};

/** Returns the chart bucket key a date belongs to */
export const bucketKey = (d, bucket) => {
  if (bucket === 'hour') return `${toDateKey(d)}T${pad(d.getHours())}`;
  return bucket === 'day' ? toDateKey(d) : toDateKey(d).slice(0, 7);
};

const format = (d, options) => new Intl.DateTimeFormat('en-GB', { timeZone: BUSINESS_TIME_ZONE, ...options }).format(d);
const hourLabel = (h) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;

const describeBucket = (d, bucket) => {
  if (bucket === 'hour') {
    return {
      label: hourLabel(d.getHours()),
      fullLabel: `${format(d, { day: 'numeric', month: 'short' })}, ${hourLabel(d.getHours())} to ${hourLabel((d.getHours() + 1) % 24)}`
    };
  }
  if (bucket === 'day') {
    return {
      label: format(d, { day: 'numeric', month: 'short' }),
      fullLabel: format(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    };
  }
  return { label: format(d, { month: 'short', year: '2-digit' }), fullLabel: format(d, { month: 'long', year: 'numeric' }) };
};

/** Lists every bucket between two dates, so empty hours, days and months are never skipped */
export const listBuckets = (start, end, bucket) => {
  const buckets = [];
  let cursor = new Date(start);
  while (cursor <= end) {
    buckets.push({ key: bucketKey(cursor, bucket), ...describeBucket(cursor, bucket) });
    const [y, m, d, h] = [cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), cursor.getHours()];
    if (bucket === 'hour') cursor = new Date(y, m, d, h + 1);
    else cursor = bucket === 'day' ? new Date(y, m, d + 1) : new Date(y, m + 1, 1);
  }
  return buckets;
};
