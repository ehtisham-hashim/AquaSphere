import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveEvent } from '../context/SSEContext';
import { useTenant } from '../context/TenantContext';
import { API_URL } from '../utils/api';

const LIVE_EVENTS = [
  'ORDER_UPDATED',
  'COUNTER_SALE_CREATED',
  'CUSTOMER_UPDATED',
  'BOTTLE_UPDATED',
  'EXPENSE_LOGGED',
  'DAILY_CLOSE_CHANGED',
  'PURCHASE_CREATED',
  'VENDOR_UPDATED',
  'INVENTORY_CHANGED',
  'PRODUCTION_UPDATED',
  'VEHICLE_UPDATED'
];
// One action often sends several events; wait for the burst to end before reloading
const RELOAD_DELAY_MS = 500;

/**
 * Loads one role's dashboard for the current company and the chosen period. The last loaded numbers stay
 * available while another period loads, and `isStale` marks them as belonging to the earlier period.
 *
 * @param {'owner'|'admin'|'accounts'|'production'|'marketing'|'transport'} name - Which dashboard to load.
 */
export function useDashboard(name) {
  const { tenant } = useTenant();
  const [period, setPeriod] = useState('month');
  const [state, setState] = useState({ tenant: null, data: null, failed: false });
  const requestRef = useRef(null);
  const timerRef = useRef(null);

  const load = useCallback(async () => {
    requestRef.current?.abort();
    const request = new AbortController();
    requestRef.current = request;
    try {
      const res = await fetch(`${API_URL}/analytics/${name}-dashboard?period=${period}`, {
        headers: { 'x-tenant': tenant },
        credentials: 'include',
        cache: 'no-store',
        signal: request.signal
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || 'Dashboard request failed');
      if (!request.signal.aborted) setState({ tenant, data: json.data, failed: false });
    } catch (err) {
      if (request.signal.aborted) return;
      console.error(`Error loading the ${name} dashboard:`, err);
      setState((prev) => ({ tenant, data: prev.tenant === tenant ? prev.data : null, failed: true }));
    }
  }, [name, tenant, period]);

  useEffect(() => {
    setState((prev) => ({ ...prev, failed: false }));
    load();
    return () => {
      requestRef.current?.abort();
      clearTimeout(timerRef.current);
    };
  }, [load]);

  useLiveEvent(LIVE_EVENTS, () => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(load, RELOAD_DELAY_MS);
  });

  const reload = () => {
    setState((prev) => ({ ...prev, failed: false }));
    load();
  };

  const data = state.tenant === tenant ? state.data : null;
  return { period, setPeriod, data, isStale: Boolean(data) && data.period !== period, failed: state.failed, reload };
}
