/**
 * Business time zone. Must be the first import of every process entry point: it makes every
 * local date calculation (start of day, week, month) follow Pakistan time on any server.
 * Stored timestamps stay in UTC. `DailyClose.date` keeps its own UTC date key.
 */
export const BUSINESS_TIME_ZONE = 'Asia/Karachi';

process.env.TZ = BUSINESS_TIME_ZONE;
